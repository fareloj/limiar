//! Fronteira entre a estrutura do Google e o transporte nativo de cada provedor.
use crate::i18n::tr;
use crate::providers::{self, DecisionSpec, Provider};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

#[cfg(test)]
pub const MODEL: &str = "gemini-decision-2";
#[cfg_attr(not(test), allow(dead_code))]
pub const GO_ENDPOINT: &str = "https://opencode.ai/inference/go/systemone/v1/systemone";
#[cfg_attr(not(test), allow(dead_code))]
pub const GO_USAGE: &str = "https://opencode.ai/inference/go/v1/usage";

// Limite do aplicativo para o corpo serializado, incluindo a expansão de base64.
pub const MAX_BYTES: usize = 16 * 1024 * 1024;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Decision {
    model: String,
    input: Value,
    questions: Map<String, Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct DecisionBody {
    pub model: String,
    pub state: Value,
    pub questions: Map<String, Value>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DecisionPreview {
    pub provider: Provider,
    pub endpoint: &'static str,
    pub body: DecisionBody,
}

fn unavailable_model() -> &'static str {
    tr(
        "Modelo de decisão não disponível no Limiar.",
        "Decision model not available in Limiar.",
    )
}

impl Decision {
    pub fn spec(&self) -> Result<&'static DecisionSpec, &'static str> {
        providers::decision(&self.model).ok_or_else(unavailable_model)
    }

    #[cfg_attr(not(test), allow(dead_code))]
    pub fn for_go(self) -> Result<DecisionBody, &'static str> {
        let spec = self
            .spec()
            .ok()
            .filter(|spec| spec.provider == Provider::Go)
            .ok_or_else(unavailable_model)?;
        self.for_model(spec)
    }

    pub fn for_model(self, spec: &'static DecisionSpec) -> Result<DecisionBody, &'static str> {
        if self.model != spec.key {
            return Err(unavailable_model());
        }
        if !(1..=1000).contains(&self.questions.len()) {
            return Err(tr(
                "Envie de 1 a 1.000 perguntas.",
                "Send 1 to 1,000 questions.",
            ));
        }
        for (key, question) in &self.questions {
            if !(1..=64).contains(&key.len())
                || !key
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
            {
                return Err(tr(
                    "Use até 64 letras sem acento, dígitos, hífen ou sublinhado por ID.",
                    "Use up to 64 unaccented letters, digits, hyphens, or underscores per ID.",
                ));
            }
            validate_question(question)?;
            let kind = question["type"].as_str().unwrap_or("");
            if !spec.questions.iter().any(|accepted| accepted == kind) {
                return Err(tr(
                    "O modelo escolhido não aceita este tipo de pergunta.",
                    "The selected model does not accept this question type.",
                ));
            }
        }
        let mut attachment_bytes = 0;
        let state = build_state(self.input, spec, &mut attachment_bytes)?;
        let questions = match spec.provider {
            Provider::Go => self.questions,
            Provider::OpenRouter => self
                .questions
                .into_iter()
                .map(|(id, question)| (id, openrouter_question(question)))
                .collect(),
        };
        Ok(DecisionBody {
            model: spec.remote_id.clone(),
            state,
            questions,
        })
    }
}

fn build_state(
    input: Value,
    spec: &'static DecisionSpec,
    attachment_bytes: &mut usize,
) -> Result<Value, &'static str> {
    match input {
        Value::String(s) if !s.trim().is_empty() => Ok(Value::String(s)),
        Value::Array(parts) if !parts.is_empty() => {
            let mut items = parts
                .into_iter()
                .map(|part| decision_part(part, attachment_bytes, spec))
                .collect::<Result<Vec<_>, _>>()?;
            if items.len() == 1 && items[0].is_string() {
                Ok(items.remove(0))
            } else {
                Ok(Value::Array(items))
            }
        }
        Value::Object(_) => {
            let item = decision_part(input, attachment_bytes, spec)?;
            if item.is_string() {
                Ok(item)
            } else {
                Ok(Value::Array(vec![item]))
            }
        }
        _ => Err(tr(
            "Informe o texto ou anexe um arquivo para avaliação.",
            "Provide text or attach a file for evaluation.",
        )),
    }
}

fn openrouter_question(mut question: Value) -> Value {
    if question["type"] == "noul"
        && let Some(criteria) = question.get_mut("criteria").and_then(Value::as_object_mut)
    {
        let mut translated = Map::new();
        if let Some(description) = criteria.get("true_description") {
            translated.insert("true".into(), description.clone());
        }
        if let Some(description) = criteria.get("false_description") {
            translated.insert("false".into(), description.clone());
        }
        *criteria = translated;
    }
    question
}

fn nonempty(value: &Value) -> bool {
    value.as_str().is_some_and(|s| !s.trim().is_empty())
}

fn validate_question(q: &Value) -> Result<(), &'static str> {
    if !nonempty(&q["instructions"]) {
        return Err(tr(
            "Escreva a instrução de cada pergunta.",
            "Write the instruction for each question.",
        ));
    }
    if q.as_object().is_some_and(|obj| {
        obj.keys()
            .any(|k| !matches!(k.as_str(), "type" | "instructions" | "criteria"))
    }) {
        return Err(tr(
            "Há campos desconhecidos em uma pergunta.",
            "A question contains unknown fields.",
        ));
    }
    let criteria = &q["criteria"];
    match q["type"].as_str() {
        Some("noul") => {
            if q.get("criteria").is_some()
                && !criteria.as_object().is_some_and(|items| {
                    items.iter().all(|(id, desc)| {
                        matches!(id.as_str(), "true_description" | "false_description")
                            && desc.is_string()
                    })
                })
            {
                return Err(tr(
                    "Os critérios binários aceitam true_description e false_description.",
                    "Binary criteria accept true_description and false_description.",
                ));
            }
        }
        Some("choice") => {
            let valid = criteria.as_object().is_some_and(|items| {
                (2..=255).contains(&items.len())
                    && items.iter().all(|(name, desc)| {
                        desc.is_string()
                            && (1..=128).contains(&name.chars().count())
                            && name.trim() == name
                            && !name
                                .chars()
                                .any(|ch| ch.is_control() || (ch.is_whitespace() && ch != ' '))
                    })
            });
            if !valid {
                return Err(tr(
                    "Use de 2 a 255 alternativas com nomes válidos e descrições em texto.",
                    "Use 2 to 255 choices with valid names and text descriptions.",
                ));
            }
        }
        Some("score") => {
            if !criteria
                .as_array()
                .is_some_and(|items| (2..=255).contains(&items.len()) && items.iter().all(nonempty))
            {
                return Err(tr(
                    "Descreva de 2 a 255 níveis, do menor ao maior.",
                    "Describe 2 to 255 levels, from lowest to highest.",
                ));
            }
        }
        _ => {
            return Err(tr(
                "Use escolha, sim ou não ou escala.",
                "Use choice, yes or no, or scale.",
            ));
        }
    }
    Ok(())
}

fn only_part_keys(part: &Value, allowed: &[&str]) -> Result<(), &'static str> {
    if part
        .as_object()
        .is_some_and(|object| object.keys().any(|key| !allowed.contains(&key.as_str())))
    {
        return Err(tr(
            "Há campos não reconhecidos em uma parte da entrada.",
            "An input part contains unknown fields.",
        ));
    }
    Ok(())
}

fn decision_part(
    mut part: Value,
    bytes: &mut usize,
    spec: &'static DecisionSpec,
) -> Result<Value, &'static str> {
    if part["type"] == "text" {
        only_part_keys(&part, &["type", "text"])?;
        if nonempty(&part["text"]) {
            return Ok(part["text"].take());
        }
        return Err(tr(
            "O bloco de texto está vazio.",
            "The text block is empty.",
        ));
    }
    only_part_keys(&part, &["type", "mime_type", "data"])?;
    let mime = part["mime_type"].as_str().unwrap_or("");
    let data = part["data"].as_str().ok_or_else(|| {
        tr(
            "Use dados locais em base64 para os anexos.",
            "Use local base64 data for attachments.",
        )
    })?;
    let raw = data.trim_end_matches('=');
    let padding = data.len() - raw.len();
    if raw.is_empty()
        || !data.len().is_multiple_of(4)
        || padding > 2
        || !raw
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'/' | b'+'))
    {
        return Err(tr(
            "O anexo não contém dados em base64 válidos.",
            "The attachment does not contain valid base64 data.",
        ));
    }
    *bytes += data.len() / 4 * 3 - padding;
    if *bytes > 8 * 1024 * 1024 {
        return Err(tr(
            "Use no máximo 8 MiB de anexos por cenário.",
            "Use at most 8 MiB of attachments per scenario.",
        ));
    }
    if !spec.accepts_media(part["type"].as_str().unwrap_or(""), mime) {
        return Err(tr(
            "O modelo escolhido não aceita este tipo ou formato de arquivo.",
            "The selected model does not accept this file type or format.",
        ));
    }
    let url = || format!("data:{mime};base64,{data}");
    // As partes de mídia seguem a compatibilidade media_input=state dos provedores.
    Ok(match part["type"].as_str() {
        Some("image") => json!({"type":"image_url","image_url":{"url":url()}}),
        Some("video") => json!({"type":"video_url","video_url":{"url":url()}}),
        Some("audio") => {
            let format = mime.split_once('/').map_or(mime, |(_, subtype)| subtype);
            json!({"type":"input_audio","input_audio":{"data":data,"format":format}})
        }
        _ => json!({"type":"file","file":{"file_data":url()}}),
    })
}

fn probability(v: &Value) -> bool {
    v.as_f64().is_some_and(|p| (0.0..=1.0).contains(&p))
}

// Preserva a resposta original (inclusive campos adicionais de uso) para o inspetor.
pub fn valid_response(body: &DecisionBody, response: &Value, spec: &DecisionSpec) -> bool {
    match spec.provider {
        Provider::Go => {
            if let Some(model) = response.get("model")
                && model.as_str() != Some(body.model.as_str())
            {
                return false;
            }
        }
        Provider::OpenRouter => {
            if !response
                .get("model")
                .and_then(Value::as_str)
                .is_some_and(|model| spec.matches_response_model(model))
            {
                return false;
            }
        }
    }
    let Some(answers) = response["answers"].as_object() else {
        return false;
    };
    if answers.len() != body.questions.len() {
        return false;
    }
    body.questions.iter().all(|(id, q)| {
        let Some(a) = answers.get(id) else {
            return false;
        };
        if a["type"] == "refusal" {
            return a.get("message").is_none_or(Value::is_string);
        }
        if a["type"] != q["type"] || a.get("confidence").is_some_and(|v| !probability(v)) {
            return false;
        }
        if q["type"] == "noul" {
            return probability(&a["noul"]);
        }
        let Some(probs) = a["probabilities"].as_object() else {
            return false;
        };
        if !probs.values().all(probability) || probs.is_empty() {
            return false;
        }
        match q["type"].as_str() {
            Some("choice") => {
                let Some(options) = q["criteria"].as_object() else {
                    return false;
                };
                let Some(choice) = a["choice"].as_str() else {
                    return false;
                };
                if !options.contains_key(choice) {
                    return false;
                }
                match spec.provider {
                    Provider::Go => {
                        probs.contains_key(choice)
                            && probs.keys().all(|key| options.contains_key(key))
                    }
                    Provider::OpenRouter => {
                        probs.len() == options.len()
                            && probs.keys().all(|key| options.contains_key(key))
                            && options.keys().all(|key| probs.contains_key(key))
                    }
                }
            }
            Some("score") => {
                let Some(levels) = q["criteria"].as_array() else {
                    return false;
                };
                if levels.is_empty() {
                    return false;
                }
                let score_in_range = a["score"]
                    .as_f64()
                    .is_some_and(|s| (0.0..=(levels.len() - 1) as f64).contains(&s));
                if !score_in_range {
                    return false;
                }
                match spec.provider {
                    Provider::Go => probs
                        .keys()
                        .all(|k| k.parse::<usize>().is_ok_and(|level| level < levels.len())),
                    Provider::OpenRouter => {
                        probs.len() == levels.len()
                            && (0..levels.len()).all(|level| probs.contains_key(&level.to_string()))
                            && probs
                                .keys()
                                .all(|k| k.parse::<usize>().is_ok_and(|level| level < levels.len()))
                    }
                }
            }
            _ => false,
        }
    })
}
