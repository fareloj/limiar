use crate::decisions::{ApiResult, Service};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::State;

pub(crate) const CHAT_ENDPOINT: &str =
    "https://opencode.ai/inference/go/openai/v1/chat/completions";

#[derive(Clone, Copy, Deserialize, Serialize)]
pub(crate) enum ChatModel {
    #[serde(rename = "glm-5.3-flash")]
    Glm,
    #[serde(rename = "mimo-v2.6-flash")]
    Mimo,
    #[serde(rename = "kimi-k3")]
    Kimi,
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
        return Err("Identificador de conversa inválido.".into());
    }
    if messages.is_empty()
        || messages.len() > 61
        || messages.last().is_none_or(|m| m.role != Role::User)
        || messages.iter().any(|m| m.content.trim().is_empty())
        || messages.iter().map(|m| m.content.len()).sum::<usize>() > 256 * 1024
    {
        return Err("Use até 30 interações anteriores e 256 KiB de texto no total.".into());
    }
    let body = serde_json::json!({
        "model":model,
        "messages":messages,
        "stream":false,
        "max_tokens":4096
    });
    let output = service
        .with_slot(
            request_id,
            service.post_json(CHAT_ENDPOINT, &body, Some(&session_id)),
        )
        .await?;
    let mut response = output.response;
    let text = response
        .pointer("/choices/0/message/content")
        .and_then(Value::as_str)
        .filter(|text| !text.trim().is_empty())
        .ok_or("O modelo não devolveu texto. Tente uma pergunta mais curta ou outro modelo.")?
        .to_owned();
    Ok(TextReply {
        text,
        duration_ms: output.duration_ms,
        usage: response.get_mut("usage").map(Value::take),
        finish_reason: response
            .pointer("/choices/0/finish_reason")
            .and_then(Value::as_str)
            .map(str::to_owned),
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
