use crate::decisions::{ApiResult, Service};
use crate::i18n::tr;
use crate::providers::{self, ModelKind, Provider};
use serde::Serialize;
use serde_json::Value;
use std::{
    collections::BTreeMap,
    time::{Duration, Instant},
};
use tauri::State;

const CATALOG_TTL: Duration = Duration::from_secs(600);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum CatalogSource {
    Live,
    Cache,
    Fallback,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LiveModelEntry {
    pub key: String,
    pub available: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub canonical_slug: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context_length: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub input_modalities: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub input_price_per_million: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub decision_index: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ModelCatalogSection {
    pub source: CatalogSource,
    pub entries: BTreeMap<String, LiveModelEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ModelCatalogResponse {
    pub decisions: ModelCatalogSection,
    pub embeddings: ModelCatalogSection,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct LiveCatalogModel {
    pub id: String,
    pub canonical_slug: Option<String>,
    pub context_length: Option<u64>,
    pub input_modalities: Option<Vec<String>>,
    pub input_price_per_million: Option<f64>,
    pub decision_index: Option<f64>,
}

fn parse_price_per_million(value: Option<&Value>) -> Option<f64> {
    let per_token = match value? {
        Value::Number(number) => number.as_f64()?,
        Value::String(text) => text.trim().parse::<f64>().ok()?,
        _ => return None,
    };
    if !per_token.is_finite() || per_token < 0.0 {
        return None;
    }
    let per_million = per_token * 1_000_000.0;
    if !per_million.is_finite() {
        return None;
    }
    // Evita ruído binário (ex.: 0.0000002 * 1e6 = 0.19999999999999998).
    let scaled = per_million * 1e9;
    let rounded = if scaled.is_finite() {
        scaled.round() / 1e9
    } else {
        per_million
    };
    Some(if rounded == 0.0 { 0.0 } else { rounded })
}

fn parse_finite_number(value: Option<&Value>) -> Option<f64> {
    value
        .and_then(Value::as_f64)
        .filter(|value| value.is_finite())
        .map(|value| if value == 0.0 { 0.0 } else { value })
}

fn parse_modalities(value: Option<&Value>) -> Option<Vec<String>> {
    value.and_then(Value::as_array).map(|items| {
        items
            .iter()
            .filter_map(Value::as_str)
            .map(str::to_owned)
            .collect()
    })
}

pub(crate) fn parse_openrouter_catalog(
    body: &Value,
    kind: ModelKind,
) -> ApiResult<Vec<LiveCatalogModel>> {
    let data = body.get("data").and_then(Value::as_array).ok_or_else(|| {
        tr(
            "O OpenRouter retornou um catálogo de modelos inesperado.",
            "OpenRouter returned an unexpected model catalog.",
        )
        .to_owned()
    })?;
    let mut models = Vec::new();
    for entry in data {
        let Some(id) = entry
            .get("id")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|id| !id.is_empty())
        else {
            continue;
        };
        let canonical_slug = entry
            .get("canonical_slug")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|slug| !slug.is_empty())
            .map(str::to_owned);
        let context_length = entry.get("context_length").and_then(Value::as_u64);
        let input_modalities = parse_modalities(entry.pointer("/architecture/input_modalities"));
        let input_price_per_million = parse_price_per_million(entry.pointer("/pricing/prompt"));
        let decision_index = match kind {
            ModelKind::Decision => {
                parse_finite_number(entry.pointer("/benchmarks/artificial_analysis/decision_index"))
            }
            ModelKind::Embedding => None,
        };
        models.push(LiveCatalogModel {
            id: id.to_owned(),
            canonical_slug,
            context_length,
            input_modalities,
            input_price_per_million,
            decision_index,
        });
    }
    Ok(models)
}

pub(crate) fn merge_catalog(
    kind: ModelKind,
    live: &[LiveCatalogModel],
) -> BTreeMap<String, LiveModelEntry> {
    let live_by_id: BTreeMap<&str, &LiveCatalogModel> = live
        .iter()
        .map(|model| (model.id.as_str(), model))
        .collect();
    let curated: Vec<(&str, &str)> = match kind {
        ModelKind::Decision => providers::catalog()
            .decisions
            .iter()
            .filter(|spec| spec.provider == Provider::OpenRouter)
            .map(|spec| (spec.key.as_str(), spec.remote_id.as_str()))
            .collect(),
        ModelKind::Embedding => providers::catalog()
            .embeddings
            .iter()
            .filter(|spec| spec.provider == Provider::OpenRouter)
            .map(|spec| (spec.key.as_str(), spec.remote_id.as_str()))
            .collect(),
    };
    curated
        .into_iter()
        .map(|(key, remote_id)| {
            let entry = match live_by_id.get(remote_id) {
                Some(model) => LiveModelEntry {
                    key: key.to_owned(),
                    available: true,
                    canonical_slug: model.canonical_slug.clone(),
                    context_length: model.context_length,
                    input_modalities: model.input_modalities.clone(),
                    input_price_per_million: model.input_price_per_million,
                    decision_index: match kind {
                        ModelKind::Decision => model.decision_index,
                        ModelKind::Embedding => None,
                    },
                },
                None => LiveModelEntry {
                    key: key.to_owned(),
                    available: false,
                    canonical_slug: None,
                    context_length: None,
                    input_modalities: None,
                    input_price_per_million: None,
                    decision_index: None,
                },
            };
            (key.to_owned(), entry)
        })
        .collect()
}

impl Service {
    async fn fetch_model_catalog(
        &self,
        kind: ModelKind,
        url: &str,
    ) -> ApiResult<BTreeMap<String, LiveModelEntry>> {
        let body = self.fetch_public_json(Provider::OpenRouter, url).await?;
        let live = parse_openrouter_catalog(&body, kind)?;
        Ok(merge_catalog(kind, &live))
    }

    async fn load_catalog_section(&self, kind: ModelKind, url: &str) -> ModelCatalogSection {
        let cache = match kind {
            ModelKind::Decision => &self.decision_catalog,
            ModelKind::Embedding => &self.embedding_catalog,
        };
        if let Some((fetched_at, entries)) = cache.lock().await.as_ref()
            && fetched_at.elapsed() < CATALOG_TTL
        {
            return ModelCatalogSection {
                source: CatalogSource::Cache,
                entries: entries.clone(),
            };
        }
        match self.fetch_model_catalog(kind, url).await {
            Ok(entries) => {
                *cache.lock().await = Some((Instant::now(), entries.clone()));
                ModelCatalogSection {
                    source: CatalogSource::Live,
                    entries,
                }
            }
            Err(_) => ModelCatalogSection {
                source: CatalogSource::Fallback,
                entries: BTreeMap::new(),
            },
        }
    }

    pub(crate) async fn load_model_catalog_at(
        &self,
        decision_url: &str,
        embedding_url: &str,
    ) -> ModelCatalogResponse {
        let (decisions, embeddings) = tokio::join!(
            self.load_catalog_section(ModelKind::Decision, decision_url),
            self.load_catalog_section(ModelKind::Embedding, embedding_url),
        );
        ModelCatalogResponse {
            decisions,
            embeddings,
        }
    }

    pub(crate) async fn load_model_catalog(&self) -> ModelCatalogResponse {
        let decision_url = Provider::OpenRouter
            .catalog_endpoint(ModelKind::Decision)
            .expect("embedded OpenRouter decision catalog endpoint must be configured");
        let embedding_url = Provider::OpenRouter
            .catalog_endpoint(ModelKind::Embedding)
            .expect("embedded OpenRouter embedding catalog endpoint must be configured");
        self.load_model_catalog_at(decision_url, embedding_url)
            .await
    }
}

#[tauri::command]
pub(crate) async fn model_catalog(service: State<'_, Service>) -> Result<ModelCatalogResponse, ()> {
    Ok(service.load_model_catalog().await)
}
