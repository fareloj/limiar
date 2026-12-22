//! Catálogo compartilhado de provedores, decisões e embeddings.
//!
//! `src-tauri/data/provider_models.json` é a fonte única para Rust e TypeScript.
//! O arquivo é embutido no binário e validado uma única vez no carregamento.
#![cfg_attr(not(test), allow(dead_code))]

use crate::decisions::ApiResult;
use crate::i18n::{Locale, current, tr};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashSet},
    sync::LazyLock,
};

const PROVIDER_MODELS_JSON: &str = include_str!("../data/provider_models.json");

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    Go,
    OpenRouter,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ModelKind {
    Decision,
    Embedding,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaRule {
    #[serde(rename = "type")]
    pub r#type: String,
    pub mimes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecisionSpec {
    pub key: String,
    pub provider: Provider,
    pub remote_id: String,
    pub name: String,
    pub input_key: String,
    pub description_key: String,
    #[serde(default)]
    pub canonical_slugs: Vec<String>,
    pub media: Vec<MediaRule>,
    pub questions: Vec<String>,
    pub context: u64,
    #[serde(default)]
    pub decision_index: Option<f64>,
    pub price_per_million: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EmbeddingSpec {
    pub key: String,
    pub provider: Provider,
    pub remote_id: String,
    pub name: String,
    pub description_key: String,
    #[serde(default)]
    pub canonical_slugs: Vec<String>,
    pub dimensions: Vec<usize>,
    pub default_dimensions: Option<usize>,
    pub max_dimensions: usize,
    pub context: u64,
    pub price_per_million: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProviderConfig {
    env_key: String,
    decision_endpoint: String,
    embedding_endpoint: String,
    key_status_endpoint: String,
    #[serde(default)]
    decision_catalog_endpoint: Option<String>,
    #[serde(default)]
    embedding_catalog_endpoint: Option<String>,
}

#[derive(Debug)]
pub struct Catalog {
    pub decisions: Vec<DecisionSpec>,
    pub embeddings: Vec<EmbeddingSpec>,
    providers: BTreeMap<Provider, ProviderConfig>,
}

impl Catalog {
    fn load(json: &str) -> Result<Self, String> {
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct RawCatalog {
            providers: BTreeMap<Provider, ProviderConfig>,
            decisions: Vec<DecisionSpec>,
            embeddings: Vec<EmbeddingSpec>,
        }

        let raw: RawCatalog = serde_json::from_str(json)
            .map_err(|error| format!("invalid provider registry: {error}"))?;
        for provider in [Provider::Go, Provider::OpenRouter] {
            if !raw.providers.contains_key(&provider) {
                return Err(format!("missing provider configuration: {provider:?}"));
            }
        }
        let mut decision_keys = HashSet::new();
        for spec in &raw.decisions {
            if !decision_keys.insert(spec.key.as_str()) {
                return Err(format!("duplicate decision key: {}", spec.key));
            }
            if !raw.providers.contains_key(&spec.provider) {
                return Err(format!(
                    "unknown provider for decision {}: {:?}",
                    spec.key, spec.provider
                ));
            }
        }
        let mut embedding_keys = HashSet::new();
        for spec in &raw.embeddings {
            if !embedding_keys.insert(spec.key.as_str()) {
                return Err(format!("duplicate embedding key: {}", spec.key));
            }
            if !raw.providers.contains_key(&spec.provider) {
                return Err(format!(
                    "unknown provider for embedding {}: {:?}",
                    spec.key, spec.provider
                ));
            }
        }
        Ok(Self {
            decisions: raw.decisions,
            embeddings: raw.embeddings,
            providers: raw.providers,
        })
    }
}

static CATALOG: LazyLock<Catalog> = LazyLock::new(|| {
    Catalog::load(PROVIDER_MODELS_JSON).expect("embedded provider_models.json must be valid")
});

pub fn catalog() -> &'static Catalog {
    &CATALOG
}

pub fn decision(key: &str) -> Option<&'static DecisionSpec> {
    catalog().decisions.iter().find(|spec| spec.key == key)
}

pub fn embedding(key: &str) -> Option<&'static EmbeddingSpec> {
    catalog().embeddings.iter().find(|spec| spec.key == key)
}

impl Provider {
    fn config(&self) -> &'static ProviderConfig {
        catalog()
            .providers
            .get(self)
            .expect("provider configuration missing from embedded registry")
    }

    pub fn env_key(&self) -> &'static str {
        &self.config().env_key
    }

    pub fn decision_endpoint(&self) -> &'static str {
        &self.config().decision_endpoint
    }

    pub fn embedding_endpoint(&self) -> &'static str {
        &self.config().embedding_endpoint
    }

    pub fn key_status_endpoint(&self) -> &'static str {
        &self.config().key_status_endpoint
    }

    pub fn catalog_endpoint(&self, kind: ModelKind) -> Option<&'static str> {
        match kind {
            ModelKind::Decision => self.config().decision_catalog_endpoint.as_deref(),
            ModelKind::Embedding => self.config().embedding_catalog_endpoint.as_deref(),
        }
    }
}

fn dated_version(remote_id: &str, returned: &str) -> bool {
    returned
        .strip_prefix(&format!("{remote_id}-"))
        .is_some_and(|date| date.len() == 8 && date.bytes().all(|byte| byte.is_ascii_digit()))
}

fn matches_model(
    provider: Provider,
    remote_id: &str,
    canonical_slugs: &[String],
    returned: &str,
) -> bool {
    match provider {
        Provider::Go => returned == remote_id,
        Provider::OpenRouter => {
            returned == remote_id
                || canonical_slugs.iter().any(|slug| slug == returned)
                || dated_version(remote_id, returned)
        }
    }
}

impl DecisionSpec {
    pub fn accepts_media(&self, kind: &str, mime: &str) -> bool {
        self.media
            .iter()
            .any(|rule| rule.r#type == kind && rule.mimes.iter().any(|accepted| accepted == mime))
    }

    pub fn matches_response_model(&self, returned: &str) -> bool {
        matches_model(
            self.provider,
            &self.remote_id,
            &self.canonical_slugs,
            returned,
        )
    }
}

impl EmbeddingSpec {
    pub fn matches_response_model(&self, returned: &str) -> bool {
        matches_model(
            self.provider,
            &self.remote_id,
            &self.canonical_slugs,
            returned,
        )
    }

    pub fn requested_dimensions(&self, value: Option<usize>) -> ApiResult<Option<usize>> {
        match self.provider {
            Provider::Go => self.requested_go_dimensions(value),
            Provider::OpenRouter => self.requested_openrouter_dimensions(value),
        }
    }

    fn requested_go_dimensions(&self, value: Option<usize>) -> ApiResult<Option<usize>> {
        match self.key.as_str() {
            "gemini-embedding-2" => match value {
                Some(size) if self.dimensions.contains(&size) => Ok(Some(size)),
                _ => Err(tr(
                    "Escolha 768, 1.536 ou 3.072 dimensões para Gemini Embedding 2.",
                    "Choose 768, 1,536, or 3,072 dimensions for Gemini Embedding 2.",
                )
                .into()),
            },
            "text-embedding-3-small" => match value {
                Some(size) if (1..=self.max_dimensions).contains(&size) => Ok(Some(size)),
                _ => Err(tr(
                    "Use de 1 a 1.536 dimensões para text-embedding-3-small.",
                    "Use 1 to 1,536 dimensions for text-embedding-3-small.",
                )
                .into()),
            },
            "qwen3-embedding-8b" => match value {
                None => Ok(None),
                Some(_) => Err(tr(
                    "Qwen3 Embedding 8B usa a dimensão nativa do modelo; não envie dimensions.",
                    "Qwen3 Embedding 8B uses the model's native dimension; do not send dimensions.",
                )
                .into()),
            },
            _ => Err(tr(
                "Modelo de embedding não disponível no Limiar.",
                "Embedding model not available in Limiar.",
            )
            .into()),
        }
    }

    fn requested_openrouter_dimensions(&self, value: Option<usize>) -> ApiResult<Option<usize>> {
        let locale = current();
        if self.dimensions.is_empty() {
            return match value {
                None => Ok(None),
                Some(_) => Err(match locale {
                    Locale::PtBr => format!(
                        "OpenRouter {} usa a dimensão nativa do modelo; não envie dimensions.",
                        self.name
                    ),
                    Locale::En => format!(
                        "OpenRouter {} uses the model's native dimension; do not send dimensions.",
                        self.name
                    ),
                }),
            };
        }
        match value {
            Some(size) if self.dimensions.contains(&size) => Ok(Some(size)),
            _ => {
                let pt = locale == Locale::PtBr;
                let options = format_dimension_options(&self.dimensions, pt);
                Err(match locale {
                    Locale::PtBr => {
                        format!("Escolha {options} dimensões para OpenRouter {}.", self.name)
                    }
                    Locale::En => {
                        format!("Choose {options} dimensions for OpenRouter {}.", self.name)
                    }
                })
            }
        }
    }
}

fn format_dimension_options(dimensions: &[usize], pt: bool) -> String {
    let values: Vec<String> = dimensions
        .iter()
        .map(|value| format_dimension_value(*value, pt))
        .collect();
    match values.as_slice() {
        [] => String::new(),
        [only] => only.clone(),
        [first, second] => format!("{first}{} {second}", if pt { "ou" } else { "or" }),
        [rest @ .., last] => format!(
            "{}{}{}",
            rest.join(", "),
            if pt { " ou " } else { ", or " },
            last
        ),
    }
}

fn format_dimension_value(value: usize, pt: bool) -> String {
    let digits = value.to_string();
    let mut formatted = String::with_capacity(digits.len() + digits.len() / 3);
    for (index, digit) in digits.chars().enumerate() {
        if index > 0 && (digits.len() - index).is_multiple_of(3) {
            formatted.push(if pt { '.' } else { ',' });
        }
        formatted.push(digit);
    }
    formatted
}
