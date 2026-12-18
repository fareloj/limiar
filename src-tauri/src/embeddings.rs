use crate::decisions::{ApiResult, Service};
use serde::Serialize;
use serde_json::{Value, json};
use tauri::State;

pub(crate) const MODEL: &str = "gemini-embedding-2";
pub(crate) const ENDPOINT: &str = "https://opencode.ai/inference/go/openai/v1/embeddings";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct EmbeddingReply {
    pub vectors: Vec<Vec<f64>>,
    pub duration_ms: u64,
    pub usage: Option<Value>,
}

pub(crate) fn embedding_body(input: Vec<String>, dimensions: usize) -> ApiResult<Value> {
    if !(2..=9).contains(&input.len())
        || input
            .iter()
            .any(|text| text.trim().is_empty() || text.len() > 8192)
    {
        return Err("Use uma consulta e de 1 a 8 textos, com até 8 KiB por entrada.".into());
    }
    if !matches!(dimensions, 768 | 1536 | 3072) {
        return Err("Escolha 768, 1.536 ou 3.072 dimensões.".into());
    }
    Ok(json!({
        "model": MODEL,
        "input": input,
        "dimensions": dimensions,
        "encoding_format": "float"
    }))
}

pub(crate) fn decode_vectors(
    response: &Value,
    count: usize,
    dimensions: usize,
) -> ApiResult<Vec<Vec<f64>>> {
    let invalid =
        || "O Go devolveu vetores com formato, tamanho ou índices inesperados.".to_owned();
    let rows = response["data"]
        .as_array()
        .filter(|rows| rows.len() == count)
        .ok_or_else(invalid)?;
    let mut ordered = vec![Vec::new(); count];
    for row in rows {
        let index = row["index"]
            .as_u64()
            .and_then(|index| usize::try_from(index).ok())
            .filter(|&index| index < count && ordered[index].is_empty())
            .ok_or_else(invalid)?;
        let values = row["embedding"]
            .as_array()
            .filter(|values| values.len() == dimensions)
            .ok_or_else(invalid)?;
        let vector = values
            .iter()
            .map(|value| {
                value
                    .as_f64()
                    .filter(|value| value.is_finite())
                    .ok_or_else(invalid)
            })
            .collect::<ApiResult<Vec<_>>>()?;
        if !vector.iter().any(|&value| value != 0.0) {
            return Err(
                "O Go devolveu um vetor nulo. Não foi possível comparar por cosseno.".into(),
            );
        }
        ordered[index] = vector;
    }
    Ok(ordered)
}

pub(crate) async fn embed(
    service: &Service,
    id: String,
    input: Vec<String>,
    dimensions: usize,
) -> ApiResult<EmbeddingReply> {
    let count = input.len();
    let payload = embedding_body(input, dimensions)?;
    let result = service
        .with_slot(id, service.post_json(ENDPOINT, &payload, None))
        .await?;
    Ok(EmbeddingReply {
        vectors: decode_vectors(&result.response, count, dimensions)?,
        duration_ms: result.duration_ms,
        usage: result.response.get("usage").cloned(),
    })
}

#[tauri::command]
pub(crate) async fn generate_embeddings(
    request_id: String,
    input: Vec<String>,
    dimensions: usize,
    service: State<'_, Service>,
) -> ApiResult<EmbeddingReply> {
    embed(&service, request_id, input, dimensions).await
}
