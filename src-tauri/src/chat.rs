use crate::decisions::{ApiResult, Service};
use crate::i18n::tr;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::State;

pub(crate) const CHAT_ENDPOINT: &str =
    "https://opencode.ai/inference/go/openai/v1/chat/completions";
pub(crate) const MESSAGES_ENDPOINT: &str = "https://opencode.ai/inference/go/anthropic/v1/messages";

#[derive(Clone, Copy, Deserialize, Serialize)]
pub(crate) enum ChatModel {
    #[serde(rename = "glm-5.3-flash")]
    Glm,
    #[serde(rename = "mimo-v2.6-flash")]
    Mimo,
    #[serde(rename = "kimi-k3")]
    Kimi,
    #[serde(rename = "kimi-k3.1-pro")]
    KimiPro,
    #[serde(rename = "deepseek-v4.1-flash")]
    DeepSeek,
    #[serde(rename = "qwen3.8-flash")]
    Qwen,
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

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TextReply {
    pub text: String,
    pub duration_ms: u64,
    pub usage: Option<Value>,
    pub finish_reason: Option<String>,
}

pub(crate) fn normalize_messages_usage(raw: Option<Value>) -> Option<Value> {
    let Value::Object(mut map) = raw? else {
        return None;
    };
    if !map.contains_key("prompt_tokens")
        && let Some(input) = map.get("input_tokens").cloned()
    {
        map.insert("prompt_tokens".into(), input);
    }
    if !map.contains_key("completion_tokens")
        && let Some(output) = map.get("output_tokens").cloned()
    {
        map.insert("completion_tokens".into(), output);
    }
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

pub(crate) async fn generate(
    service: &Service,
    request_id: String,
    session_id: String,
    model: ChatModel,
    messages: Vec<Message>,
) -> ApiResult<TextReply> {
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
    let body = serde_json::json!({
        "model":model,
        "messages":messages,
        "stream":false,
        "max_tokens":4096
    });
    let endpoint = if matches!(model, ChatModel::Qwen) {
        MESSAGES_ENDPOINT
    } else {
        CHAT_ENDPOINT
    };
    let output = service
        .with_slot(
            request_id,
            service.post_json(endpoint, &body, Some(&session_id)),
        )
        .await?;
    let mut response = output.response;
    let (text, usage, finish_reason) = if matches!(model, ChatModel::Qwen) {
        decode_messages_reply(response)
    } else {
        (
            response
                .pointer("/choices/0/message/content")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_owned(),
            response.get_mut("usage").map(Value::take),
            response
                .pointer("/choices/0/finish_reason")
                .and_then(Value::as_str)
                .map(str::to_owned),
        )
    };
    if text.trim().is_empty() {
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

#[tauri::command]
pub(crate) async fn generate_text(
    request_id: String,
    session_id: String,
    model: ChatModel,
    messages: Vec<Message>,
    service: State<'_, Service>,
) -> ApiResult<TextReply> {
    generate(&service, request_id, session_id, model, messages).await
}
