use crate::decisions::{ApiResult, Service};
use crate::i18n::tr;
use serde::Serialize;
use serde_json::{Value, json};
use tauri::State;

pub(crate) const ENDPOINT: &str = "https://opencode.ai/inference/go/openai/v1/embeddings";
pub(crate) const MAX_INPUT_BYTES: usize = 8192;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum EmbeddingModel {
    GeminiEmbedding2,
    Qwen3Embedding8b,
    TextEmbedding3Small,
}

impl EmbeddingModel {
    pub(crate) fn parse(id: &str) -> Option<Self> {
        match id {
            "gemini-embedding-2" => Some(Self::GeminiEmbedding2),
            "qwen3-embedding-8b" => Some(Self::Qwen3Embedding8b),
            "text-embedding-3-small" => Some(Self::TextEmbedding3Small),
            _ => None,
        }
    }

    pub(crate) fn id(self) -> &'static str {
        match self {
            Self::GeminiEmbedding2 => "gemini-embedding-2",
            Self::Qwen3Embedding8b => "qwen3-embedding-8b",
            Self::TextEmbedding3Small => "text-embedding-3-small",
        }
    }

    pub(crate) fn dimensions(self) -> &'static [usize] {
        match self {
            Self::GeminiEmbedding2 => &[768, 1536, 3072],
            Self::Qwen3Embedding8b => &[],
            Self::TextEmbedding3Small => &[512, 1536],
        }
    }

    pub(crate) fn max_dimensions(self) -> usize {
        match self {
            Self::GeminiEmbedding2 => 3072,
            Self::Qwen3Embedding8b => 4096,
            Self::TextEmbedding3Small => 1536,
        }
    }

    pub(crate) fn requested_dimensions(self, value: Option<usize>) -> ApiResult<Option<usize>> {
        match self {
            Self::GeminiEmbedding2 => match value {
                Some(size) if self.dimensions().contains(&size) => Ok(Some(size)),
                _ => Err(tr(
                    "Escolha 768, 1.536 ou 3.072 dimensões para Gemini Embedding 2.",
                    "Choose 768, 1,536, or 3,072 dimensions for Gemini Embedding 2.",
                )
                .into()),
            },
            Self::TextEmbedding3Small => match value {
                Some(size) if (1..=self.max_dimensions()).contains(&size) => Ok(Some(size)),
                _ => Err(tr(
                    "Use de 1 a 1.536 dimensões para text-embedding-3-small.",
                    "Use 1 to 1,536 dimensions for text-embedding-3-small.",
                )
                .into()),
            },
            Self::Qwen3Embedding8b => match value {
                None => Ok(None),
                Some(_) => Err(tr(
                    "Qwen3 Embedding 8B usa a dimensão nativa do modelo; não envie dimensions.",
                    "Qwen3 Embedding 8B uses the model's native dimension; do not send dimensions.",
                )
                .into()),
            },
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct EmbeddingReply {
    pub vectors: Vec<Vec<f64>>,
    pub dimensions: usize,
    pub duration_ms: u64,
    pub usage: Option<Value>,
}

pub(crate) fn embedding_body(
    model: EmbeddingModel,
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
    let dimensions = model.requested_dimensions(dimensions)?;
    let mut body = json!({
        "model": model.id(),
        "input": input,
        "encoding_format": "float"
    });
    if let Some(size) = dimensions {
        body["dimensions"] = json!(size);
    }
    Ok(body)
}

pub(crate) fn decode_vectors(
    response: &Value,
    count: usize,
    max_dimensions: usize,
) -> ApiResult<(Vec<Vec<f64>>, usize)> {
    let invalid = || {
        tr(
            "O Go devolveu vetores com formato ou dimensões inesperados.",
            "Go returned vectors with unexpected format or dimensions.",
        )
        .to_owned()
    };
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
            || values.len() > max_dimensions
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
            return Err(tr(
                "O Go devolveu um vetor nulo. Não foi possível comparar por cosseno.",
                "Go returned a zero vector. Could not compare by cosine.",
            )
            .into());
        }
        seen[index] = true;
        ordered[index] = vector;
    }
    if seen.iter().any(|found| !found) {
        return Err(invalid());
    }
    Ok((ordered, actual_dimensions.unwrap_or(0)))
}

pub(crate) async fn embed(
    service: &Service,
    id: String,
    input: Vec<String>,
    model: EmbeddingModel,
    dimensions: Option<usize>,
) -> ApiResult<EmbeddingReply> {
    let count = input.len();
    let payload = embedding_body(model, input, dimensions)?;
    let result = service
        .with_slot(id, service.post_json(ENDPOINT, &payload, None))
        .await?;
    if let Some(returned) = result.response.get("model").and_then(Value::as_str)
        && returned != model.id()
    {
        return Err(tr(
            "O Go respondeu com um modelo de embedding diferente do solicitado.",
            "Go responded with a different embedding model than requested.",
        )
        .into());
    }
    let (vectors, actual_dimensions) =
        decode_vectors(&result.response, count, model.max_dimensions())?;
    Ok(EmbeddingReply {
        vectors,
        dimensions: actual_dimensions,
        duration_ms: result.duration_ms,
        usage: result.response.get("usage").cloned(),
    })
}

#[tauri::command]
pub(crate) async fn generate_embeddings(
    request_id: String,
    input: Vec<String>,
    model: String,
    dimensions: Option<usize>,
    service: State<'_, Service>,
) -> ApiResult<EmbeddingReply> {
    let model = EmbeddingModel::parse(&model).ok_or_else(|| {
        tr(
            "Modelo de embedding não disponível no Limiar.",
            "Embedding model not available in Limiar.",
        )
        .to_owned()
    })?;
    embed(&service, request_id, input, model, dimensions).await
}
