//! Fronteira entre a estrutura do Google e o transporte System One do Go.
use crate::i18n::tr;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

#[cfg(test)]
pub const MODEL: &str = "gemini-decision-2";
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

#[derive(Debug, Serialize)]
pub struct GoBody {
    pub model: &'static str,
    pub state: Value,
    pub questions: Map<String, Value>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum DecisionModel {
    GeminiDecision2,
    GeminiDecision1,
    Gpt6LunaDecision,
    Jev116,
    Jev114,
}

impl DecisionModel {
    fn parse(id: &str) -> Option<Self> {
        match id {
            "gemini-decision-2" => Some(Self::GeminiDecision2),
            "gemini-decision-1" => Some(Self::GeminiDecision1),
            "gpt-6-luna-decision" => Some(Self::Gpt6LunaDecision),
            "jev-1.16" => Some(Self::Jev116),
            "jev-1.14" => Some(Self::Jev114),
            _ => None,
        }
    }

    fn id(self) -> &'static str {
        match self {
            Self::GeminiDecision2 => "gemini-decision-2",
            Self::GeminiDecision1 => "gemini-decision-1",
            Self::Gpt6LunaDecision => "gpt-6-luna-decision",
            Self::Jev116 => "jev-1.16",
            Self::Jev114 => "jev-1.14",
        }
    }

    fn accepts(self, kind: &str, mime: &str) -> bool {
        match self {
            Self::GeminiDecision2 | Self::GeminiDecision1 => match kind {
                "image" => matches!(
                    mime,
                    "image/png"
                        | "image/jpeg"
                        | "image/webp"
                        | "image/gif"
                        | "image/heic"
                        | "image/heif"
                        | "image/bmp"
                        | "image/tiff"
                ),
                "audio" => matches!(
                    mime,
                    "audio/wav"
                        | "audio/mp3"
                        | "audio/mpeg"
                        | "audio/aiff"
                        | "audio/aac"
                        | "audio/ogg"
                        | "audio/flac"
                        | "audio/m4a"
                        | "audio/opus"
                        | "audio/webm"
                        | "audio/l16"
                        | "audio/alaw"
                        | "audio/mulaw"
                ),
                "video" => matches!(
                    mime,
                    "video/mp4"
                        | "video/mpeg"
                        | "video/mov"
                        | "video/avi"
                        | "video/webm"
                        | "video/wmv"
                        | "video/x-flv"
                        | "video/3gpp"
                ),
                "document" => mime == "application/pdf",
                _ => false,
            },
            Self::Gpt6LunaDecision => {
                kind == "image"
                    && matches!(
                        mime,
                        "image/png" | "image/jpeg" | "image/webp" | "image/gif"
                    )
            }
            Self::Jev116 | Self::Jev114 => {
                kind == "image" && matches!(mime, "image/png" | "image/jpeg")
            }
        }
    }
}

impl Decision {
    pub fn for_go(self) -> Result<GoBody, &'static str> {
        let model = DecisionModel::parse(&self.model).ok_or_else(|| {
            tr(
                "Modelo de decisão não disponível no Limiar.",
                "Decision model not available in Limiar.",
            )
        })?;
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
        }
        let mut attachment_bytes = 0;
        let state = match self.input {
            Value::String(s) if !s.trim().is_empty() => Value::String(s),
            Value::Array(parts) if !parts.is_empty() => {
                let mut items = parts
                    .into_iter()
                    .map(|part| go_part(part, &mut attachment_bytes, model))
                    .collect::<Result<Vec<_>, _>>()?;
                if items.len() == 1 && items[0].is_string() {
                    items.remove(0)
                } else {
                    Value::Array(items)
                }
            }
            Value::Object(_) => {
                let item = go_part(self.input, &mut attachment_bytes, model)?;
                if item.is_string() {
                    item
                } else {
                    Value::Array(vec![item])
                }
            }
            _ => {
                return Err(tr(
                    "Informe o texto ou anexe um arquivo para avaliação.",
                    "Provide text or attach a file for evaluation.",
                ));
            }
        };
        Ok(GoBody {
            model: model.id(),
            state,
            questions: self.questions,
        })
    }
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

fn go_part(
    mut part: Value,
    bytes: &mut usize,
    model: DecisionModel,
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
    if !model.accepts(part["type"].as_str().unwrap_or(""), mime) {
        return Err(tr(
            "O modelo escolhido não aceita este tipo ou formato de arquivo.",
            "The selected model does not accept this file type or format.",
        ));
    }
    let url = || format!("data:{mime};base64,{data}");
    // As partes de mídia seguem a compatibilidade media_input=state do catálogo do Go.
    Ok(match part["type"].as_str() {
        Some("image") => json!({"type":"image_url","image_url":{"url":url()}}),
        Some("video") => json!({"type":"video_url","video_url":{"url":url()}}),
        Some("audio") => {
            json!({"type":"input_audio","input_audio":{"data":data,"format":&mime[6..]}})
        }
        _ => json!({"type":"file","file":{"file_data":url()}}),
    })
}

fn probability(v: &Value) -> bool {
    v.as_f64().is_some_and(|p| (0.0..=1.0).contains(&p))
}

// Preserva a resposta original (inclusive campos adicionais de uso) para o inspetor.
pub fn valid_response(body: &GoBody, response: &Value) -> bool {
    if let Some(model) = response.get("model")
        && model.as_str() != Some(body.model)
    {
        return false;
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
        if let Some(options) = q["criteria"].as_object() {
            return a["choice"]
                .as_str()
                .is_some_and(|key| options.contains_key(key) && probs.contains_key(key))
                && probs.keys().all(|key| options.contains_key(key));
        }
        let Some(levels) = q["criteria"].as_array() else {
            return false;
        };
        a["score"]
            .as_f64()
            .is_some_and(|s| (0.0..=(levels.len() - 1) as f64).contains(&s))
            && probs
                .keys()
                .all(|k| k.parse::<usize>().is_ok_and(|n| n < levels.len()))
    })
}
