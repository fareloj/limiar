use crate::decisions::{Credential, Service};
use crate::decisions::{extract_key, go_client};
use crate::embeddings;
use crate::protocol::{Decision, GO_ENDPOINT, GO_USAGE, GoBody, MODEL, valid_response};
use reqwest::{Client, redirect::Policy};
use serde_json::{Value, json};
use std::{
    io::{BufRead, BufReader, Read, Write},
    net::TcpListener,
    thread,
    time::Duration,
};

fn sample() -> Value {
    json!({
        "model":MODEL,
        "input":"A cobrança apareceu duas vezes.",
        "questions":{
            "urgente":{"type":"noul","instructions":"É urgente?"},
            "equipe":{"type":"choice","instructions":"Qual equipe atende?","criteria":{"Cobranças":"","Técnica":""}},
            "impacto":{"type":"score","instructions":"Qual o impacto?","criteria":["Baixo","Médio","Alto"]}
        }
    })
}

#[test]
fn reads_only_the_explicit_go_key() {
    assert_eq!(extract_key("ENDPOINT_OPENCODE=https://invalid"), None);
    assert_eq!(extract_key("OPENCODE_API_KEY=other"), None);
    assert_eq!(extract_key("# OPENCODE_GO_KEY=ignored"), None);
    assert_eq!(
        extract_key("export OPENCODE_GO_KEY='abc=123' # local"),
        Some("abc=123")
    );
    assert_eq!(
        extract_key("\u{feff}OPENCODE_GO_KEY = abc # local"),
        Some("abc")
    );
}

#[test]
fn embeddings_reorder_batch_and_reject_missing_vectors() {
    let payload = embeddings::embedding_body(vec!["consulta".into(), "texto".into()], 768).unwrap();
    assert_eq!(payload["model"], "gemini-embedding-2");
    assert_eq!(payload["encoding_format"], "float");
    assert_eq!(payload["input"][0], "consulta");
    assert!(embeddings::embedding_body(vec!["consulta".into(), " ".into()], 768).is_err());
    let mut response = json!({"data":[
        {"index":1,"embedding":[0.0,1.0]},
        {"index":0,"embedding":[1.0,0.0]}
    ]});
    assert_eq!(
        embeddings::decode_vectors(&response, 2, 2).unwrap(),
        vec![vec![1.0, 0.0], vec![0.0, 1.0]]
    );
    response["data"][1]["index"] = json!(1);
    assert!(embeddings::decode_vectors(&response, 2, 2).is_err());
    response["data"][1] = json!({"index":0,"embedding":[0,0]});
    assert!(embeddings::decode_vectors(&response, 2, 2).is_err());
}

#[tokio::test]
#[ignore = "Envia consultas e trechos sintéticos e usa a cota do Go"]
async fn live_embeddings() {
    let service = Service::new(go_client(), Credential::local());
    for dimensions in [768, 1536, 3072] {
        let reply = embeddings::embed(
            &service,
            "embed".into(),
            vec![
                "How to get a refund for a duplicate payment?".into(),
                "A duplicate credit card payment can be reversed by billing support.".into(),
                "A blue square moves from left to right.".into(),
            ],
            dimensions,
        )
        .await
        .unwrap();
        assert_eq!(reply.vectors.len(), 3);
        let query = &reply.vectors[0];
        let cosine = |item: &[f64]| {
            let length = |v: &[f64]| v.iter().map(|f| f * f).sum::<f64>().sqrt();
            query.iter().zip(item).map(|(l, r)| l * r).sum::<f64>() / (length(query) * length(item))
        };
        let relevant = cosine(&reply.vectors[1]);
        let unrelated = cosine(&reply.vectors[2]);
        println!(
            "Gemini Embedding 2 · {dimensions} dimensões · {} ms · cossenos {relevant:.4} / {unrelated:.4}",
            reply.duration_ms
        );
        assert!(relevant > unrelated);
    }
}

#[tokio::test]
#[ignore = "Envia os arquivos sintéticos incluídos no laboratório e usa a cota do Go"]
async fn live_multimodal_cases() {
    use base64::prelude::*;
    let cases: Value = serde_json::from_str(include_str!("../../fixtures/decisions.json")).unwrap();
    let service = Service::new(go_client(), Credential::local());
    let mut failures = Vec::new();
    for case in cases.as_array().unwrap() {
        let id = case["id"].as_str().unwrap();
        let mut input = vec![json!({"type":"text","text":case["text"]})];
        for name in case["files"].as_array().unwrap() {
            let (kind, mime, bytes): (&str, &str, &[u8]) = match name.as_str().unwrap() {
                "triangulo.png" => (
                    "image",
                    "image/png",
                    include_bytes!("../../fixtures/media/triangulo.png"),
                ),
                "codigo.wav" => (
                    "audio",
                    "audio/wav",
                    include_bytes!("../../fixtures/media/codigo.wav"),
                ),
                "quadrado.mp4" => (
                    "video",
                    "video/mp4",
                    include_bytes!("../../fixtures/media/quadrado.mp4"),
                ),
                "inspecao.pdf" => (
                    "document",
                    "application/pdf",
                    include_bytes!("../../fixtures/media/inspecao.pdf"),
                ),
                _ => panic!("Arquivo desconhecido"),
            };
            input.push(json!({"type":kind,"mime_type":mime,"data":BASE64_STANDARD.encode(bytes)}));
        }
        let request = body(json!({"model":MODEL,"input":input,"questions":case["questions"]}));
        let output = match service.execute(id.to_owned(), request, GO_ENDPOINT).await {
            Ok(output) => output,
            Err(err) => {
                println!("{id}: {err}");
                failures.push(id);
                continue;
            }
        };
        let expected = case["expected"].as_object().unwrap();
        let hits = expected
            .iter()
            .filter(|(key, expected)| {
                let answer = &output.response["answers"][key.as_str()];
                if let Some(desired) = expected.as_bool() {
                    return answer["noul"]
                        .as_f64()
                        .is_some_and(|p| if desired { p > 0.5 } else { p < 0.5 });
                }
                if expected.is_string() {
                    return &answer["choice"] == *expected;
                }
                let Some(values) = answer["probabilities"].as_object() else {
                    return false;
                };
                let level = expected.to_string();
                values
                    .get(&level)
                    .and_then(Value::as_f64)
                    .is_some_and(|target| {
                        target > 0.0
                            && values.iter().all(|(key, value)| {
                                key == &level || value.as_f64().is_some_and(|other| other < target)
                            })
                    })
            })
            .count();
        println!(
            "{id}: {hits}/{} resultados esperados em {} ms",
            expected.len(),
            output.duration_ms
        );
        if hits != expected.len() {
            failures.push(id);
        }
    }
    assert!(failures.is_empty(), "Casos fora do esperado: {failures:?}");
}

#[tokio::test]
#[ignore = "Envia uma pergunta de programação por modelo e usa a cota do Go"]
async fn live_text_chat() {
    use crate::chat::{ChatModel, Message, Role, generate};
    let key = Credential::local().expect("Configure OPENCODE_GO_KEY para este teste.");
    let service = Service::new(go_client(), Some(key));
    for (label, model) in [
        ("glm-5.3-flash", ChatModel::Glm),
        ("mimo-v2.6-flash", ChatModel::Mimo),
        ("kimi-k3", ChatModel::Kimi),
    ] {
        let reply = generate(
            &service,
            label.into(),
            "0f9a388f-533c-45fc-9b8f-d35b2536937a".into(),
            model,
            vec![Message {
                role: Role::User,
                content: "Em Rust, qual método retorna o tamanho de um Vec? Responda em uma linha."
                    .into(),
            }],
        )
        .await
        .unwrap_or_else(|e| panic!("{label}: {e}"));
        assert!(!reply.text.is_empty());
        println!(
            "{label}: {} ms, {} caracteres de resposta.",
            reply.duration_ms,
            reply.text.chars().count()
        );
    }
}

#[tokio::test]
#[ignore = "Usa a cota do Go com uma pergunta sintética"]
async fn live_qwen_messages() {
    use crate::chat::{ChatModel, Message, Role, generate};
    let service = Service::new(go_client(), Credential::local());
    let reply = generate(
        &service,
        "qwen".into(),
        "2bde3a05-194b-43aa-94c2-ac513e1a344a".into(),
        ChatModel::Qwen,
        vec![Message {
            role: Role::User,
            content: "What does Vec::len() return in Rust? One sentence.".into(),
        }],
    )
    .await
    .unwrap();
    assert!(!reply.text.is_empty());
    println!(
        "Qwen 3.8 Flash · {} ms · {} caracteres",
        reply.duration_ms,
        reply.text.chars().count()
    );
}

#[tokio::test]
#[ignore = "Envia uma requisição real e usa a cota do Go"]
async fn live_go() {
    let key = Credential::local().expect("Configure OPENCODE_GO_KEY para este teste.");
    let service = Service::new(go_client(), Some(key));
    let output = service
        .execute("live".into(), body(sample()), GO_ENDPOINT)
        .await
        .unwrap();
    let response = &output.response;
    println!(
        "modelo={} duração={}ms tokens={} tipos={}/{}/{} cobrança={}",
        response["model"],
        output.duration_ms,
        response["usage"]["input_tokens"],
        response["answers"]["equipe"]["type"],
        response["answers"]["urgente"]["type"],
        response["answers"]["impacto"]["type"],
        response["usage"]["opencode"]["billing_source"]
    );
    assert!(response["answers"]["equipe"]["choice"].is_string());
    assert!(response["answers"]["urgente"]["noul"].is_number());
    assert!(response["answers"]["impacto"]["score"].is_number());
    assert_eq!(response["model"], MODEL);
    assert_eq!(response["usage"]["opencode"]["billing_source"], "go");
}

#[tokio::test]
#[ignore = "Envia somente o ícone público do app como mídia e usa a cota do Go"]
async fn live_image() {
    use base64::prelude::*;
    let key = Credential::local().expect("Configure OPENCODE_GO_KEY para este teste.");
    let image = BASE64_STANDARD.encode(include_bytes!("../icons/128x128.png"));
    let request = json!({
        "model": MODEL,
        "input": [
            {"type":"text","text":"Observe a imagem do ícone."},
            {"type":"image","mime_type":"image/png","data":image}
        ],
        "questions":{"icone":{"type":"noul","instructions":"A imagem contém formas geométricas?"}}
    });
    let output = Service::new(go_client(), Some(key))
        .execute("image".into(), body(request), GO_ENDPOINT)
        .await
        .unwrap();
    assert_eq!(output.response["model"], MODEL);
    assert!(output.response["answers"]["icone"]["noul"].is_number());
    assert_eq!(output.response["usage"]["opencode"]["billing_source"], "go");
    println!("PNG aceito pelo Go em {} ms.", output.duration_ms);
}

fn body(v: Value) -> GoBody {
    serde_json::from_value::<Decision>(v)
        .unwrap()
        .for_go()
        .unwrap()
}

fn answer() -> Value {
    json!({"answers":{
        "equipe":{"type":"choice","choice":"Cobranças","probabilities":{"Técnica":0.1,"Cobranças":0.9},"confidence":0.9},
        "impacto":{"type":"score","score":1.1,"probabilities":{"0":0.1,"1":0.7,"2":0.2},"confidence":0.64},
        "urgente":{"type":"noul","noul":0.004}
    },"usage":{"input_tokens":89,"output_tokens":0}})
}

#[test]
fn go_only_and_no_chat_envelope() {
    assert_eq!(
        GO_ENDPOINT,
        "https://opencode.ai/inference/go/systemone/v1/systemone"
    );
    assert_eq!(GO_USAGE, "https://opencode.ai/inference/go/v1/usage");
    let v = sample();
    assert_eq!(
        serde_json::to_value(body(v.clone())).unwrap(),
        json!({
            "model":"gemini-decision-2","state":v["input"],"questions":v["questions"]
        })
    );
}

#[test]
fn multimedia_matches_system_one_state() {
    let mut v = sample();
    v["input"] = json!([
        {"type":"text","text":"Mensagem"},
        {"type":"image","mime_type":"image/png","data":"eA=="},
        {"type":"document","mime_type":"application/pdf","data":"eA=="},
        {"type":"audio","mime_type":"audio/wav","data":"eA=="},
        {"type":"video","mime_type":"video/mp4","data":"eA=="}
    ]);
    assert_eq!(
        body(v).state,
        json!([
            "Mensagem",
            {"type":"image_url","image_url":{"url":"data:image/png;base64,eA=="}},
            {"type":"file","file":{"file_data":"data:application/pdf;base64,eA=="}},
            {"type":"input_audio","input_audio":{"format":"wav","data":"eA=="}},
            {"type":"video_url","video_url":{"url":"data:video/mp4;base64,eA=="}}
        ])
    );
}

#[test]
fn validation_rejects_invalid_requests_before_io() {
    for (field, value) in [
        ("model", json!("gemini-decision-1")),
        ("input", json!(" ")),
        (
            "input",
            json!([{"type":"image","mime_type":"image/png","data":"a=b="}]),
        ),
        (
            "input",
            json!([{"type":"image","uri":"https://example.org/1"}]),
        ),
        (
            "input",
            json!({"type":"image","mime_type":"video/mp4","data":"eA=="}),
        ),
        ("questions", json!({})),
        (
            "questions",
            json!({"id com espaço":{"type":"noul","instructions":"Sim?"}}),
        ),
        (
            "questions",
            json!({"a":{"type":"choice","instructions":"Qual?","criteria":{"A":""}}}),
        ),
        (
            "questions",
            json!({"a":{"type":"choice","instructions":"Qual?","criteria":{"A":""," B":""}}}),
        ),
        (
            "questions",
            json!({"a":{"type":"score","instructions":"Qual?","criteria":["Um",""]}}),
        ),
        (
            "questions",
            json!({"a":{"type":"noul","instructions":"Qual?","criteria":{"yes":""}}}),
        ),
    ] {
        let mut v = sample();
        v[field] = value;
        assert!(
            serde_json::from_value::<Decision>(v)
                .unwrap()
                .for_go()
                .is_err()
        );
    }
}

#[test]
fn accepts_full_decision_2_probability_range_and_refusals() {
    let b = body(sample());
    let mut a = answer();
    for p in [0.0, 0.004, 0.5, 0.997, 1.0] {
        a["answers"]["urgente"]["noul"] = json!(p);
        assert!(valid_response(&b, &a));
    }
    a["answers"]["urgente"] = json!({"type":"refusal","message":"Sem resultado."});
    assert!(valid_response(&b, &a));
    a["answers"]["impacto"]["probabilities"]["9"] = json!(0.45);
    assert!(!valid_response(&b, &a));
    assert!(!valid_response(&b, &json!({"answers":{}})));
}

fn client() -> Service {
    Service::new(
        Client::builder()
            .no_proxy()
            .redirect(Policy::none())
            .timeout(Duration::from_secs(4))
            .build()
            .unwrap(),
        Some(Credential::new("local-test-only", "session").unwrap()),
    )
}

// Um provedor HTTP descartável, restrito ao loopback, para inspecionar o que o cliente envia.
fn endpoint(status: u16, reply: Value) -> (String, thread::JoinHandle<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/systemone", listener.local_addr().unwrap());
    let handle = thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(4)))
            .unwrap();
        let mut reader = BufReader::new(&mut stream);
        let mut headers = String::new();
        loop {
            let mut line = String::new();
            assert!(reader.read_line(&mut line).unwrap() > 0);
            if line == "\r\n" {
                break;
            }
            headers.push_str(&line.to_lowercase());
        }
        assert!(headers.starts_with("post /systemone "));
        assert!(headers.contains("authorization: bearer local-test-only\r\n"));
        assert!(headers.contains("content-type: application/json\r\n"));
        let len: usize = headers
            .lines()
            .find_map(|line| line.strip_prefix("content-length: "))
            .unwrap()
            .parse()
            .unwrap();
        let mut bytes = vec![0; len];
        reader.read_exact(&mut bytes).unwrap();
        let sent = serde_json::from_slice::<Value>(&bytes).unwrap();
        assert_eq!(sent, serde_json::to_value(body(sample())).unwrap());
        let out = reply.to_string();
        write!(
            stream,
            "HTTP/1.1 {status} Test\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{out}",
            out.len()
        )
        .unwrap();
    });
    (url, handle)
}

#[tokio::test]
async fn http_sends_authenticated_request_and_preserves_response() {
    let (url, server) = endpoint(200, answer());
    let result = client()
        .execute("test".into(), body(sample()), &url)
        .await
        .unwrap();
    server.join().unwrap();
    assert_eq!(result.response, answer());
}

#[tokio::test]
async fn errors_and_invalid_keys_do_not_leak_data() {
    assert!(Credential::new("bad\nsecret", "session").is_err());
    assert!(Credential::new("Bearer xyz", "session").is_err());
    let service = client();
    for code in [401, 403, 429, 503] {
        let (url, server) = endpoint(code, json!({"error":{"message":"local-test-only"}}));
        let error = service
            .execute("test".into(), body(sample()), &url)
            .await
            .unwrap_err();
        server.join().unwrap();
        assert!(error.contains(&code.to_string()));
        assert!(!error.contains("local-test-only"));
    }
}

#[tokio::test]
async fn cancel_is_scoped_and_does_not_lock_the_next_call() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let service = client();
    let work = service.execute("first".into(), body(sample()), &url);
    let interrupt = async {
        service.cancel("unrelated").await;
        let second = service.execute("second".into(), body(sample()), &url).await;
        assert!(second.unwrap_err().contains("andamento"));
        service.cancel("first").await;
    };
    let (result, ()) = tokio::join!(biased; work, interrupt);
    assert!(result.unwrap_err().contains("interrompida"));
    let (url, server) = endpoint(200, answer());
    service
        .execute("new".into(), body(sample()), &url)
        .await
        .unwrap();
    server.join().unwrap();
}
