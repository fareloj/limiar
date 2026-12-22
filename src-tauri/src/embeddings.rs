use crate::decisions::{ApiResult, Service};
use crate::i18n::tr;
use crate::providers::{self, EmbeddingSpec, Provider};
use serde::Serialize;
use serde_json::{Value, json};
use tauri::State;

pub(crate) const MAX_INPUT_BYTES: usize = 8192;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct EmbeddingReply {
    pub vectors: Vec<Vec<f64>>,
    pub dimensions: usize,
    pub duration_ms: u64,
    pub usage: Option<Value>,
}

pub(crate) fn embedding_body(
    spec: &EmbeddingSpec,
    input: Vec<String>,
    dimensions: Option<usize>,
) -> ApiResult<Value> {
    if !(2..=9).contains(&input.len())
        || input
            .iter()
            .any(|text| text.trim().is_empty() || text.len() > MAX_INPUT_BYTES)
    {
        return Err(tr(
            "Use uma consulta e de 1 a 8 textos, com até 8 KiB por entrada.",
            "Use one query and 1 to 8 texts, with up to 8 KiB per input.",
        )
        .into());
    }
    let dimensions = spec.requested_dimensions(dimensions)?;
    let mut body = json!({
        "model": spec.remote_id,
        "input": input,
        "encoding_format": "float"
    });
    if let Some(size) = dimensions {
        body["dimensions"] = json!(size);
    }
    Ok(body)
}

fn invalid_vectors_error(provider: Provider) -> String {
    match provider {
        Provider::Go => tr(
            "O Go devolveu vetores com formato ou dimensões inesperados.",
            "Go returned vectors with unexpected format or dimensions.",
        ),
        Provider::OpenRouter => tr(
            "O OpenRouter devolveu vetores com formato ou dimensões inesperados.",
            "OpenRouter returned vectors with unexpected format or dimensions.",
        ),
    }
    .to_owned()
}

fn zero_vector_error(provider: Provider) -> String {
    match provider {
        Provider::Go => tr(
            "O Go devolveu um vetor nulo. Não foi possível comparar por cosseno.",
            "Go returned a zero vector. Could not compare by cosine.",
        ),
        Provider::OpenRouter => tr(
            "O OpenRouter devolveu um vetor nulo. Não foi possível comparar por cosseno.",
            "OpenRouter returned a zero vector. Could not compare by cosine.",
        ),
    }
    .to_owned()
}

fn model_mismatch_error(provider: Provider) -> String {
    match provider {
        Provider::Go => tr(
            "O Go respondeu com um modelo de embedding diferente do solicitado.",
            "Go responded with a different embedding model than requested.",
        ),
        Provider::OpenRouter => tr(
            "O OpenRouter respondeu com um modelo de embedding diferente do solicitado.",
            "OpenRouter responded with a different embedding model than requested.",
        ),
    }
    .to_owned()
}

pub(crate) fn decode_vectors(
    response: &Value,
    count: usize,
    spec: &EmbeddingSpec,
) -> ApiResult<(Vec<Vec<f64>>, usize)> {
    let invalid = || invalid_vectors_error(spec.provider);
    let rows = response["data"]
        .as_array()
        .filter(|rows| rows.len() == count)
        .ok_or_else(invalid)?;
    let mut ordered = vec![Vec::new(); count];
    let mut seen = vec![false; count];
    let mut actual_dimensions = None;
    for row in rows {
        let index = row["index"]
            .as_u64()
            .and_then(|index| usize::try_from(index).ok())
            .filter(|&index| index < count && !seen[index])
            .ok_or_else(invalid)?;
        let values = row["embedding"].as_array().ok_or_else(invalid)?;
        if values.is_empty()
            || values.len() > spec.max_dimensions
            || actual_dimensions.is_some_and(|size| size != values.len())
        {
            return Err(invalid());
        }
        actual_dimensions = Some(values.len());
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
            return Err(zero_vector_error(spec.provider));
        }
        seen[index] = true;
        ordered[index] = vector;
    }
    if seen.iter().any(|found| !found) {
        return Err(invalid());
    }
    Ok((ordered, actual_dimensions.unwrap_or(0)))
}

async fn embed_with_endpoint(
    service: &Service,
    id: String,
    input: Vec<String>,
    spec: &'static EmbeddingSpec,
    dimensions: Option<usize>,
    url: &str,
) -> ApiResult<EmbeddingReply> {
    let count = input.len();
    let payload = embedding_body(spec, input, dimensions)?;
    let provider = spec.provider;
    let result = service
        .with_slot(
            id,
            service.post_json_for(provider, url, &payload, None, false),
        )
        .await?;
    let returned = result.response.get("model").and_then(Value::as_str);
    let model_matches = match provider {
        Provider::Go => returned.is_none_or(|model| spec.matches_response_model(model)),
        Provider::OpenRouter => returned.is_some_and(|model| spec.matches_response_model(model)),
    };
    if !model_matches {
        return Err(model_mismatch_error(provider));
    }
    let (vectors, actual_dimensions) = decode_vectors(&result.response, count, spec)?;
    Ok(EmbeddingReply {
        vectors,
        dimensions: actual_dimensions,
        duration_ms: result.duration_ms,
        usage: result.response.get("usage").cloned(),
    })
}

pub(crate) async fn embed(
    service: &Service,
    id: String,
    input: Vec<String>,
    spec: &'static EmbeddingSpec,
    dimensions: Option<usize>,
) -> ApiResult<EmbeddingReply> {
    embed_with_endpoint(
        service,
        id,
        input,
        spec,
        dimensions,
        spec.provider.embedding_endpoint(),
    )
    .await
}

#[cfg(test)]
pub(crate) async fn embed_at(
    service: &Service,
    id: String,
    input: Vec<String>,
    spec: &'static EmbeddingSpec,
    dimensions: Option<usize>,
    url: &str,
) -> ApiResult<EmbeddingReply> {
    embed_with_endpoint(service, id, input, spec, dimensions, url).await
}

#[tauri::command]
pub(crate) async fn generate_embeddings(
    request_id: String,
    input: Vec<String>,
    model: String,
    dimensions: Option<usize>,
    service: State<'_, Service>,
) -> ApiResult<EmbeddingReply> {
    let spec = providers::embedding(&model).ok_or_else(|| {
        tr(
            "Modelo de embedding não disponível no Limiar.",
            "Embedding model not available in Limiar.",
        )
        .to_owned()
    })?;
    embed(&service, request_id, input, spec, dimensions).await
}
