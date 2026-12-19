use crate::decisions::{ApiResult, Service};
use crate::i18n::tr;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use std::{collections::HashSet, sync::OnceLock};
use tauri::State;

pub(crate) const MODELS_ENDPOINT: &str = "https://opencode.ai/inference/go/v1/models";
pub(crate) const GO_PREFIX: &str = "https://opencode.ai/inference/go/";
const FALLBACK_CATALOG_JSON: &str = include_str!("../data/chat_models_fallback.json");
const MAX_MODEL_ID_LEN: usize = 128;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum ChatProtocol {
    ChatCompletions,
    Messages,
    Responses,
    Interactions,
    GenerateContent,
}

impl ChatProtocol {
    fn from_key(key: &str) -> Option<Self> {
        match key {
            "chat-completions" => Some(Self::ChatCompletions),
            "messages" => Some(Self::Messages),
            "responses" => Some(Self::Responses),
            "interactions" => Some(Self::Interactions),
            "generate-content" => Some(Self::GenerateContent),
            _ => None,
        }
    }

    fn endpoint_for(self, base_url: &str, model_id: &str) -> String {
        let base = base_url.trim_end_matches('/');
        match self {
            Self::ChatCompletions => format!("{base}/chat/completions"),
            Self::Messages => format!("{base}/messages"),
            Self::Responses => format!("{base}/responses"),
            Self::Interactions => format!("{base}/interactions"),
            Self::GenerateContent => format!("{base}/models/{model_id}:generateContent"),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ChatModelInfo {
    pub id: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub family: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    pub protocol: ChatProtocol,
    pub endpoint: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub input_price: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub output_price: Option<f64>,
    #[serde(default)]
    pub has_peak_multiplier: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub peak_factor: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub context_limit: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub output_limit: Option<u64>,
    #[serde(default)]
    pub featured: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ChatCatalogResponse {
    pub models: Vec<ChatModelInfo>,
    pub source: &'static str,
}

#[derive(Clone, Copy, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Role {
    User,
    Assistant,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Message {
    pub role: Role,
    pub content: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TextReply {
    pub text: String,
    pub duration_ms: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub usage: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub finish_reason: Option<String>,
}

pub(crate) fn valid_model_id(id: &str) -> bool {
    if id.is_empty() || id.len() > MAX_MODEL_ID_LEN || id.contains("..") {
        return false;
    }
    let mut bytes = id.bytes();
    let Some(first) = bytes.next() else {
        return false;
    };
    first.is_ascii_alphanumeric()
        && bytes.all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-' | b':' | b'/'))
}

pub(crate) fn fallback_chat_catalog() -> Vec<ChatModelInfo> {
    static FALLBACK: OnceLock<Vec<ChatModelInfo>> = OnceLock::new();
    FALLBACK
        .get_or_init(|| {
            serde_json::from_str(FALLBACK_CATALOG_JSON)
                .expect("embedded chat_models_fallback.json must be valid")
        })
        .clone()
}

fn valid_go_base_url(base_url: &str) -> bool {
    if !base_url.starts_with(GO_PREFIX)
        || base_url.contains("..")
        || base_url.contains('\\')
        || base_url.contains('%')
        || base_url.contains('?')
        || base_url.contains('#')
        || base_url.contains('@')
        || base_url.bytes().any(|b| b <= 0x20 || b == 0x7f)
    {
        return false;
    }
    let rest = &base_url[GO_PREFIX.len()..];
    !rest.is_empty()
        && !rest.starts_with('/')
        && !rest.contains("//")
        && rest
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-' | b'/'))
}

fn valid_generate_content_model(id: &str) -> bool {
    valid_model_id(id) && !id.contains(':') && !id.contains('/')
}

fn non_negative_price(value: Option<&Value>) -> Option<f64> {
    value
        .and_then(Value::as_f64)
        .filter(|v| v.is_finite() && *v >= 0.0)
        .map(|v| if v == 0.0 { 0.0 } else { v })
}

fn non_empty_string(value: Option<&Value>) -> Option<String> {
    value
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
}

fn resolve_protocol_endpoint(entry: &Value, id: &str) -> Option<(ChatProtocol, String)> {
    let apis = entry.get("api").and_then(Value::as_object)?;
    let mut order: Vec<(&str, ChatProtocol)> = Vec::new();
    // Prefer generate-content over interactions when a model offers both:
    // Go's live Gemini text endpoint is generateContent (interactions returned HTTP 400).
    let rec = entry.get("recommended_api").and_then(Value::as_str);
    if rec == Some("interactions") && apis.contains_key("generate-content") {
        order.push(("generate-content", ChatProtocol::GenerateContent));
    }
    if let Some(rec_key) = rec
        && let Some(proto) = ChatProtocol::from_key(rec_key)
        && !order.iter().any(|(existing, _)| *existing == rec_key)
    {
        order.push((rec_key, proto));
    }
    for (key, proto) in [
        ("chat-completions", ChatProtocol::ChatCompletions),
        ("messages", ChatProtocol::Messages),
        ("responses", ChatProtocol::Responses),
        ("generate-content", ChatProtocol::GenerateContent),
        ("interactions", ChatProtocol::Interactions),
    ] {
        if !order.iter().any(|(existing, _)| *existing == key) {
            order.push((key, proto));
        }
    }
    for (key, proto) in order {
        let Some(base_url) = apis
            .get(key)
            .and_then(|v| v.get("base_url"))
            .and_then(Value::as_str)
        else {
            continue;
        };
        if !valid_go_base_url(base_url) {
            continue;
        }
        if proto == ChatProtocol::GenerateContent && !valid_generate_content_model(id) {
            continue;
        }
        return Some((proto, proto.endpoint_for(base_url, id)));
    }
    None
}

pub(crate) fn parse_chat_catalog(body: &Value) -> ApiResult<Vec<ChatModelInfo>> {
    let data = body.get("data").and_then(Value::as_array).ok_or_else(|| {
        tr(
            "O Go retornou um catálogo de modelos inesperado.",
            "Go returned an unexpected model catalog.",
        )
    })?;
    let mut models = Vec::new();
    let mut seen = HashSet::new();
    for entry in data {
        if entry.get("type").and_then(Value::as_str) != Some("chat") {
            continue;
        }
        let Some(id) = entry
            .get("id")
            .and_then(Value::as_str)
            .filter(|s| valid_model_id(s))
        else {
            continue;
        };
        if !seen.insert(id.to_owned()) {
            continue;
        }
        let Some((protocol, endpoint)) = resolve_protocol_endpoint(entry, id) else {
            continue;
        };
        let name = non_empty_string(entry.get("name")).unwrap_or_else(|| id.to_owned());
        let family = non_empty_string(entry.get("family"));
        let description = non_empty_string(entry.get("description"));
        let input_price = non_negative_price(entry.pointer("/cost/text/input/price"));
        let output_price = non_negative_price(entry.pointer("/cost/text/output/price"));
        let multipliers = entry.pointer("/cost/multipliers").and_then(Value::as_array);
        let has_peak_multiplier = multipliers.is_some_and(|list| !list.is_empty());
        let peak_factor = multipliers
            .and_then(|list| list.first())
            .and_then(|item| item.get("factor"))
            .and_then(Value::as_f64)
            .filter(|v| v.is_finite() && *v > 0.0);
        let context_limit = entry.pointer("/limit/context").and_then(Value::as_u64);
        let output_limit = entry.pointer("/limit/output").and_then(Value::as_u64);
        let featured = entry
            .pointer("/go/featured")
            .and_then(Value::as_bool)
            .unwrap_or(false);
        models.push(ChatModelInfo {
            id: id.to_owned(),
            name,
            family,
            description,
            protocol,
            endpoint,
            input_price,
            output_price,
            has_peak_multiplier,
            peak_factor,
            context_limit,
            output_limit,
            featured,
        });
    }
    if models.is_empty() {
        return Err(tr(
            "O catálogo do Go não retornou modelos de conversa compatíveis.",
            "The Go catalog did not return any compatible chat models.",
        )
        .into());
    }
    Ok(models)
}

fn google_contents(messages: &[Message]) -> Vec<Value> {
    messages
        .iter()
        .map(|message| {
            let role = match message.role {
                Role::User => "user",
                Role::Assistant => "model",
            };
            json!({
                "role": role,
                "parts": [{ "text": message.content }],
            })
        })
        .collect()
}

pub(crate) fn build_chat_request(
    model: &str,
    protocol: ChatProtocol,
    messages: &[Message],
) -> Value {
    match protocol {
        ChatProtocol::ChatCompletions | ChatProtocol::Messages => json!({
            "model": model,
            "messages": messages,
            "stream": false,
            "max_tokens": 4096,
        }),
        ChatProtocol::Responses => json!({
            "model": model,
            "input": messages,
            "stream": false,
            "max_output_tokens": 4096,
        }),
        ChatProtocol::Interactions => json!({
            "model": model,
            "store": false,
            "input": google_contents(messages),
            "generation_config": {
                "max_output_tokens": 4096,
            },
        }),
        ChatProtocol::GenerateContent => json!({
            "contents": google_contents(messages),
            "generationConfig": {
                "maxOutputTokens": 4096,
            },
        }),
    }
}

fn add_token_aliases(map: &mut Map<String, Value>, input_keys: &[&str], output_keys: &[&str]) {
    if map.get("prompt_tokens").is_none_or(Value::is_null)
        && let Some(input) = input_keys
            .iter()
            .find_map(|key| map.get(*key).filter(|v| !v.is_null()).cloned())
    {
        map.insert("prompt_tokens".into(), input);
    }
    if map.get("completion_tokens").is_none_or(Value::is_null)
        && let Some(output) = output_keys
            .iter()
            .find_map(|key| map.get(*key).filter(|v| !v.is_null()).cloned())
    {
        map.insert("completion_tokens".into(), output);
    }
}

pub(crate) fn normalize_messages_usage(raw: Option<Value>) -> Option<Value> {
    let Value::Object(mut map) = raw? else {
        return None;
    };
    add_token_aliases(&mut map, &["input_tokens"], &["output_tokens"]);
    Some(Value::Object(map))
}

fn normalize_responses_usage(raw: Option<Value>) -> Option<Value> {
    let Value::Object(mut map) = raw? else {
        return None;
    };
    add_token_aliases(&mut map, &["input_tokens"], &["output_tokens"]);
    Some(Value::Object(map))
}

fn normalize_interactions_usage(raw: Option<Value>) -> Option<Value> {
    let Value::Object(mut map) = raw? else {
        return None;
    };
    add_token_aliases(
        &mut map,
        &["total_input_tokens", "input_tokens"],
        &["total_output_tokens", "output_tokens"],
    );
    Some(Value::Object(map))
}

fn normalize_generate_content_usage(
    raw_usage: Option<Value>,
    metadata: Option<&Value>,
) -> Option<Value> {
    let mut map = match raw_usage {
        Some(Value::Object(existing)) => existing,
        _ => Map::new(),
    };
    if let Some(Value::Object(meta)) = metadata {
        if map.get("input_tokens").is_none_or(Value::is_null)
            && let Some(v) = meta
                .get("promptTokenCount")
                .filter(|v| !v.is_null())
                .cloned()
        {
            map.insert("input_tokens".into(), v);
        }
        if map.get("output_tokens").is_none_or(Value::is_null)
            && let Some(v) = meta
                .get("candidatesTokenCount")
                .filter(|v| !v.is_null())
                .cloned()
        {
            map.insert("output_tokens".into(), v);
        }
        if map.get("total_tokens").is_none_or(Value::is_null)
            && let Some(v) = meta
                .get("totalTokenCount")
                .filter(|v| !v.is_null())
                .cloned()
        {
            map.insert("total_tokens".into(), v);
        }
    }
    if map.is_empty() {
        return None;
    }
    add_token_aliases(&mut map, &["input_tokens"], &["output_tokens"]);
    Some(Value::Object(map))
}

pub(crate) fn decode_messages_reply(
    mut response: Value,
) -> (String, Option<Value>, Option<String>) {
    let text = response["content"]
        .as_array()
        .map(|blocks| {
            blocks
                .iter()
                .filter(|block| block["type"] == "text")
                .filter_map(|block| block["text"].as_str())
                .collect::<Vec<_>>()
                .join("\n")
        })
        .unwrap_or_default();
    let usage = normalize_messages_usage(response.get_mut("usage").map(Value::take));
    let stop = response["stop_reason"].as_str().map(|reason| {
        if reason == "max_tokens" {
            "length"
        } else {
            reason
        }
    });
    (text, usage, stop.map(str::to_owned))
}

pub(crate) fn decode_responses_reply(
    mut response: Value,
) -> (String, Option<Value>, Option<String>) {
    let text = response["output"]
        .as_array()
        .map(|items| {
            items
                .iter()
                .filter(|item| item["type"] == "message")
                .filter_map(|item| item["content"].as_array())
                .flatten()
                .filter(|block| matches!(block["type"].as_str(), Some("output_text" | "text")))
                .filter_map(|block| block["text"].as_str())
                .collect::<Vec<_>>()
                .join("\n")
        })
        .unwrap_or_default();
    let usage = normalize_responses_usage(response.get_mut("usage").map(Value::take));
    let reason = response
        .pointer("/incomplete_details/reason")
        .and_then(Value::as_str)
        .map(|r| {
            if r == "max_output_tokens" {
                "length"
            } else {
                r
            }
        })
        .or_else(|| match response.get("status").and_then(Value::as_str) {
            Some("completed") => Some("stop"),
            Some("incomplete") => Some("length"),
            Some(other) => Some(other),
            None => None,
        })
        .map(str::to_owned);
    (text, usage, reason)
}

pub(crate) fn decode_interactions_reply(
    mut response: Value,
) -> (String, Option<Value>, Option<String>) {
    let mut parts = Vec::new();
    if let Some(steps) = response.get("steps").and_then(Value::as_array) {
        for step in steps {
            if step.get("step_type").and_then(Value::as_str) != Some("model_output") {
                continue;
            }
            if let Some(content) = step.get("content").and_then(Value::as_array) {
                for block in content {
                    if block.get("type").and_then(Value::as_str) == Some("text")
                        && block.get("thought").and_then(Value::as_bool) != Some(true)
                        && let Some(text) = block.get("text").and_then(Value::as_str)
                    {
                        parts.push(text.to_owned());
                    }
                }
            }
        }
    }
    if parts.is_empty()
        && let Some(outputs) = response.get("outputs").and_then(Value::as_array)
    {
        for block in outputs {
            if block.get("type").and_then(Value::as_str) == Some("text")
                && block.get("thought").and_then(Value::as_bool) != Some(true)
                && let Some(text) = block.get("text").and_then(Value::as_str)
            {
                parts.push(text.to_owned());
            }
        }
    }
    let usage = normalize_interactions_usage(response.get_mut("usage").map(Value::take));
    let finish_reason = match response.get("status").and_then(Value::as_str) {
        Some("completed") => Some("stop".to_owned()),
        Some("incomplete") => Some("length".to_owned()),
        Some(other) => Some(other.to_owned()),
        None => None,
    };
    (parts.join("\n"), usage, finish_reason)
}

pub(crate) fn decode_generate_content_reply(
    mut response: Value,
) -> (String, Option<Value>, Option<String>) {
    let text = response
        .pointer("/candidates/0/content/parts")
        .and_then(Value::as_array)
        .map(|parts| {
            parts
                .iter()
                .filter(|part| part.get("thought").and_then(Value::as_bool) != Some(true))
                .filter_map(|part| part.get("text").and_then(Value::as_str))
                .collect::<Vec<_>>()
                .join("\n")
        })
        .unwrap_or_default();
    let raw_usage = response.get_mut("usage").map(Value::take);
    let usage = normalize_generate_content_usage(raw_usage, response.get("usageMetadata"));
    let finish_reason = response
        .pointer("/candidates/0/finishReason")
        .and_then(Value::as_str)
        .map(|reason| match reason {
            "MAX_TOKENS" => "length".to_owned(),
            "STOP" => "stop".to_owned(),
            other => other.to_lowercase(),
        });
    (text, usage, finish_reason)
}

pub(crate) fn decode_chat_reply(
    protocol: ChatProtocol,
    mut response: Value,
) -> (String, Option<Value>, Option<String>) {
    match protocol {
        ChatProtocol::ChatCompletions => {
            let text = match response.pointer("/choices/0/message/content") {
                Some(Value::String(s)) => s.clone(),
                Some(Value::Array(parts)) => parts
                    .iter()
                    .filter(|part| part.get("type").and_then(Value::as_str) == Some("text"))
                    .filter_map(|part| part.get("text").and_then(Value::as_str))
                    .collect::<Vec<_>>()
                    .join("\n"),
                _ => String::new(),
            };
            (
                text,
                response.get_mut("usage").map(Value::take),
                response
                    .pointer("/choices/0/finish_reason")
                    .and_then(Value::as_str)
                    .map(str::to_owned),
            )
        }
        ChatProtocol::Messages => decode_messages_reply(response),
        ChatProtocol::Responses => decode_responses_reply(response),
        ChatProtocol::Interactions => decode_interactions_reply(response),
        ChatProtocol::GenerateContent => decode_generate_content_reply(response),
    }
}

fn validate_chat_inputs(session_id: &str, model: &str, messages: &[Message]) -> ApiResult<()> {
    if !valid_model_id(model) {
        return Err(tr(
            "Identificador de modelo inválido.",
            "Invalid model identifier.",
        )
        .into());
    }
    if session_id.len() != 36
        || !session_id
            .bytes()
            .all(|b| b.is_ascii_hexdigit() || b == b'-')
    {
        return Err(tr(
            "Identificador de conversa inválido.",
            "Invalid conversation ID.",
        )
        .into());
    }
    if messages.is_empty()
        || messages.len() > 61
        || messages.first().is_none_or(|m| m.role != Role::User)
        || messages.last().is_none_or(|m| m.role != Role::User)
        || messages.windows(2).any(|pair| pair[0].role == pair[1].role)
    {
        return Err(tr(
            "Alterne mensagens do usuário e do assistente, começando e terminando pelo usuário.",
            "Alternate user and assistant messages, starting and ending with the user.",
        )
        .into());
    }
    if messages.iter().any(|m| m.content.trim().is_empty())
        || messages.iter().map(|m| m.content.len()).sum::<usize>() > 256 * 1024
    {
        return Err(tr(
            "Use até 30 interações anteriores e 256 KiB de texto no total.",
            "Use up to 30 previous turns and 256 KiB of text in total.",
        )
        .into());
    }
    Ok(())
}

#[cfg(test)]
pub(crate) async fn generate_with_endpoint(
    service: &Service,
    request_id: String,
    session_id: String,
    model: &str,
    protocol: ChatProtocol,
    endpoint: &str,
    messages: Vec<Message>,
) -> ApiResult<TextReply> {
    validate_chat_inputs(&session_id, model, &messages)?;
    let body = build_chat_request(model, protocol, &messages);
    let output = service
        .with_slot(
            request_id,
            service.post_json_ext(
                endpoint,
                &body,
                Some(&session_id),
                protocol == ChatProtocol::Messages,
            ),
        )
        .await?;
    let (text, usage, finish_reason) = decode_chat_reply(protocol, output.response);
    if text.trim().is_empty() {
        if finish_reason.as_deref() == Some("length") {
            return Err(tr(
                "O modelo atingiu o limite de tokens (incluindo raciocínio) antes de produzir texto.",
                "The model reached the token limit (including reasoning) before producing text.",
            )
            .into());
        }
        return Err(tr(
            "O modelo não devolveu texto. Tente uma pergunta mais curta ou outro modelo.",
            "The model did not return text. Try a shorter question or another model.",
        )
        .into());
    }
    Ok(TextReply {
        text,
        duration_ms: output.duration_ms,
        usage,
        finish_reason,
    })
}

pub(crate) async fn generate(
    service: &Service,
    request_id: String,
    session_id: String,
    model: String,
    messages: Vec<Message>,
) -> ApiResult<TextReply> {
    validate_chat_inputs(&session_id, &model, &messages)?;
    // Resolve o catálogo dentro do mesmo slot para que Parar cancele antes de qualquer POST cobrável.
    service
        .with_slot(request_id, async {
            let info = service.resolve_chat_model(&model).await?;
            let body = build_chat_request(&info.id, info.protocol, &messages);
            let output = service
                .post_json_ext(
                    &info.endpoint,
                    &body,
                    Some(&session_id),
                    info.protocol == ChatProtocol::Messages,
                )
                .await?;
            let (text, usage, finish_reason) = decode_chat_reply(info.protocol, output.response);
            if text.trim().is_empty() {
                if finish_reason.as_deref() == Some("length") {
                    return Err(tr(
                        "O modelo atingiu o limite de tokens (incluindo raciocínio) antes de produzir texto.",
                        "The model reached the token limit (including reasoning) before producing text.",
                    )
                    .into());
                }
                return Err(tr(
                    "O modelo não devolveu texto. Tente uma pergunta mais curta ou outro modelo.",
                    "The model did not return text. Try a shorter question or another model.",
                )
                .into());
            }
            Ok(TextReply {
                text,
                duration_ms: output.duration_ms,
                usage,
                finish_reason,
            })
        })
        .await
}

#[tauri::command]
pub(crate) async fn chat_models(service: State<'_, Service>) -> Result<ChatCatalogResponse, ()> {
    Ok(service.load_chat_catalog().await)
}

#[tauri::command]
pub(crate) async fn generate_text(
    request_id: String,
    session_id: String,
    model: String,
    messages: Vec<Message>,
    service: State<'_, Service>,
) -> ApiResult<TextReply> {
    generate(&service, request_id, session_id, model, messages).await
}
