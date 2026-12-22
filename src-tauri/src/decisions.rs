use crate::credentials::{Credential, ProviderAuth, ProviderOrigins};
use crate::i18n::{Locale, current, tr, tr_for};
use crate::protocol::{Decision, DecisionBody, DecisionPreview, MAX_BYTES, valid_response};
use crate::providers::{DecisionSpec, Provider};
use reqwest::{
    Client, Response,
    header::{AUTHORIZATION, HeaderValue},
    redirect::Policy,
};
use serde::Serialize;
use serde_json::{Map, Value};
use std::{
    collections::BTreeMap,
    time::{Duration, Instant},
};
use tauri::{Manager, State};
use tokio::sync::{Mutex, oneshot};

pub(crate) type ApiResult<T> = Result<T, String>;

const CHAT_CATALOG_TTL: Duration = Duration::from_secs(600);

pub(crate) struct Service {
    http: Client,
    auth: Mutex<ProviderAuth>,
    running: Mutex<Option<(String, oneshot::Sender<()>)>>,
    chat_catalog: Mutex<Option<(Instant, Vec<crate::chat::ChatModelInfo>)>>,
    pub(crate) decision_catalog:
        Mutex<Option<(Instant, BTreeMap<String, crate::catalog::LiveModelEntry>)>>,
    pub(crate) embedding_catalog:
        Mutex<Option<(Instant, BTreeMap<String, crate::catalog::LiveModelEntry>)>>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct UsageMeter {
    pub status: String,
    pub percent: f64,
    pub resets_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct GoUsage {
    pub rolling: UsageMeter,
    pub weekly: UsageMeter,
    pub monthly: UsageMeter,
}

fn parse_usage_meter(usage: &Value, key: &str) -> ApiResult<UsageMeter> {
    let meter = usage.get(key).and_then(Value::as_object).ok_or_else(|| {
        tr(
            "O Go retornou um formato de uso inesperado.",
            "Go returned an unexpected usage format.",
        )
    })?;
    let status = meter
        .get("status")
        .and_then(Value::as_str)
        .filter(|s| matches!(*s, "ok" | "rate-limited"))
        .ok_or_else(|| {
            tr(
                "O Go retornou um formato de uso inesperado.",
                "Go returned an unexpected usage format.",
            )
        })?;
    let percent = meter
        .get("percent")
        .and_then(Value::as_f64)
        .filter(|v| v.is_finite() && (0.0..=100.0).contains(v))
        .map(|v| if v == 0.0 { 0.0 } else { v })
        .ok_or_else(|| {
            tr(
                "O Go retornou um formato de uso inesperado.",
                "Go returned an unexpected usage format.",
            )
        })?;
    let resets_at = meter
        .get("resetsAt")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| {
            tr(
                "O Go retornou um formato de uso inesperado.",
                "Go returned an unexpected usage format.",
            )
        })?;
    Ok(UsageMeter {
        status: status.to_owned(),
        percent,
        resets_at: resets_at.to_owned(),
    })
}

pub(crate) fn parse_go_usage(body: &Value) -> ApiResult<GoUsage> {
    let usage = body.get("usage").filter(|v| v.is_object()).ok_or_else(|| {
        tr(
            "O Go não confirmou o acesso desta chave.",
            "Go did not confirm access with this key.",
        )
    })?;
    Ok(GoUsage {
        rolling: parse_usage_meter(usage, "rolling")?,
        weekly: parse_usage_meter(usage, "weekly")?,
        monthly: parse_usage_meter(usage, "monthly")?,
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum LimitReset {
    Daily,
    Weekly,
    Monthly,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct OpenRouterUsage {
    pub usage: f64,
    pub limit: Option<f64>,
    pub limit_remaining: Option<f64>,
    pub limit_reset: Option<LimitReset>,
    pub usage_daily: Option<f64>,
    pub usage_weekly: Option<f64>,
    pub usage_monthly: Option<f64>,
    pub is_free_tier: bool,
    pub budget_resets_at: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(tag = "provider", rename_all = "lowercase")]
pub(crate) enum KeyStatus {
    Go {
        #[serde(flatten)]
        meters: GoUsage,
    },
    OpenRouter {
        #[serde(flatten)]
        usage: OpenRouterUsage,
    },
}

fn openrouter_usage_error() -> String {
    tr(
        "O OpenRouter retornou um formato de uso inesperado.",
        "OpenRouter returned an unexpected usage format.",
    )
    .to_owned()
}

fn parse_non_negative_number(value: &Value) -> Option<f64> {
    value
        .as_f64()
        .filter(|value| value.is_finite() && *value >= 0.0)
        .map(|value| if value == 0.0 { 0.0 } else { value })
}

fn required_openrouter_number(data: &Map<String, Value>, key: &str) -> ApiResult<f64> {
    data.get(key)
        .and_then(parse_non_negative_number)
        .ok_or_else(openrouter_usage_error)
}

fn optional_openrouter_number(data: &Map<String, Value>, key: &str) -> ApiResult<Option<f64>> {
    match data.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(value) => parse_non_negative_number(value)
            .map(Some)
            .ok_or_else(openrouter_usage_error),
    }
}

pub(crate) fn parse_openrouter_usage(body: &Value) -> ApiResult<OpenRouterUsage> {
    let data = body
        .get("data")
        .and_then(Value::as_object)
        .ok_or_else(openrouter_usage_error)?;
    let usage = required_openrouter_number(data, "usage")?;
    let limit = optional_openrouter_number(data, "limit")?;
    let limit_remaining = optional_openrouter_number(data, "limit_remaining")?;
    let usage_daily = optional_openrouter_number(data, "usage_daily")?;
    let usage_weekly = optional_openrouter_number(data, "usage_weekly")?;
    let usage_monthly = optional_openrouter_number(data, "usage_monthly")?;
    let limit_reset = match data.get("limit_reset") {
        None | Some(Value::Null) => None,
        Some(Value::String(value)) => Some(match value.as_str() {
            "daily" => LimitReset::Daily,
            "weekly" => LimitReset::Weekly,
            "monthly" => LimitReset::Monthly,
            _ => return Err(openrouter_usage_error()),
        }),
        Some(_) => return Err(openrouter_usage_error()),
    };
    let is_free_tier = match data.get("is_free_tier") {
        None | Some(Value::Null) => false,
        Some(Value::Bool(value)) => *value,
        Some(_) => return Err(openrouter_usage_error()),
    };
    let budget_resets_at = match data.get("effective_budget") {
        None | Some(Value::Null) => None,
        Some(Value::Object(budget)) => match budget.get("resets_at") {
            None | Some(Value::Null) => None,
            Some(Value::String(value)) => {
                let trimmed = value.trim();
                (!trimmed.is_empty()).then(|| trimmed.to_owned())
            }
            Some(_) => return Err(openrouter_usage_error()),
        },
        Some(_) => return Err(openrouter_usage_error()),
    };
    Ok(OpenRouterUsage {
        usage,
        limit,
        limit_remaining,
        limit_reset,
        usage_daily,
        usage_weekly,
        usage_monthly,
        is_free_tier,
        budget_resets_at,
    })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Execution {
    pub response: Value,
    pub duration_ms: u64,
}

pub(crate) fn status_error_message(
    provider: Provider,
    status: u16,
    locale: Locale,
) -> &'static str {
    match provider {
        Provider::Go => match status {
            400 | 422 => tr_for(
                locale,
                "O Go rejeitou a requisição. Confira a entrada e tente novamente.",
                "Go rejected the request. Check the input and try again.",
            ),
            401 => tr_for(
                locale,
                "Chave inválida ou expirada. Atualize a chave do OpenCode Go.",
                "Invalid or expired key. Update your OpenCode Go key.",
            ),
            402 => tr_for(
                locale,
                "O Go informou saldo ou cota insuficiente. Confira seu plano.",
                "Go reported insufficient balance or quota. Check your plan.",
            ),
            403 => tr_for(
                locale,
                "Acesso negado. Confira sua assinatura Go e as permissões da chave.",
                "Access denied. Check your Go subscription and key permissions.",
            ),
            404 => tr_for(
                locale,
                "O endpoint ou modelo não está disponível no OpenCode Go.",
                "The endpoint or model is not available on OpenCode Go.",
            ),
            408 => tr_for(
                locale,
                "O OpenCode Go demorou para responder. Confira a conexão antes de repetir.",
                "OpenCode Go took too long to respond. Check your connection before trying again.",
            ),
            413 => tr_for(
                locale,
                "Entrada muito grande. Reduza o texto ou os anexos.",
                "Input too large. Reduce the text or attachments.",
            ),
            429 => tr_for(
                locale,
                "Limite do OpenCode Go atingido. Aguarde antes de executar novamente.",
                "OpenCode Go rate limit reached. Wait before running again.",
            ),
            500..=599 => tr_for(
                locale,
                "O serviço está temporariamente indisponível. Tente novamente mais tarde.",
                "The service is temporarily unavailable. Try again later.",
            ),
            _ => tr_for(
                locale,
                "O OpenCode Go não aceitou a requisição.",
                "OpenCode Go did not accept the request.",
            ),
        },
        Provider::OpenRouter => match status {
            400 | 422 => tr_for(
                locale,
                "O OpenRouter rejeitou a requisição. Confira a entrada, o modelo e os anexos e tente novamente.",
                "OpenRouter rejected the request. Check the input, model, and attachments and try again.",
            ),
            401 => tr_for(
                locale,
                "Chave inválida ou expirada. Atualize a chave do OpenRouter.",
                "Invalid or expired key. Update your OpenRouter key.",
            ),
            402 => tr_for(
                locale,
                "O OpenRouter informou créditos insuficientes ou limite da chave atingido. Confira seus créditos e o limite da chave no OpenRouter.",
                "OpenRouter reported insufficient credits or key limit reached. Check your OpenRouter credits and key limit.",
            ),
            403 => tr_for(
                locale,
                "Acesso negado. Confira as permissões da chave e a disponibilidade do modelo.",
                "Access denied. Check your key permissions and model availability.",
            ),
            404 => tr_for(
                locale,
                "O endpoint ou modelo não está disponível no OpenRouter.",
                "The endpoint or model is not available on OpenRouter.",
            ),
            408 => tr_for(
                locale,
                "O OpenRouter demorou para responder. Confira a conexão antes de repetir.",
                "OpenRouter took too long to respond. Check your connection before trying again.",
            ),
            413 => tr_for(
                locale,
                "Entrada muito grande. Reduza o texto ou os anexos.",
                "Input too large. Reduce the text or attachments.",
            ),
            429 => tr_for(
                locale,
                "Limite do OpenRouter atingido. Aguarde ou confira o limite da chave.",
                "OpenRouter rate limit reached. Wait or check your key limit.",
            ),
            500..=599 => tr_for(
                locale,
                "O serviço está temporariamente indisponível. Tente novamente mais tarde.",
                "The service is temporarily unavailable. Try again later.",
            ),
            _ => tr_for(
                locale,
                "O OpenRouter não aceitou a requisição.",
                "OpenRouter did not accept the request.",
            ),
        },
    }
}

fn network_error(provider: Provider, e: reqwest::Error) -> String {
    match provider {
        Provider::Go => {
            if e.is_timeout() {
                tr(
                    "O OpenCode Go demorou para responder. Confira a conexão antes de repetir.",
                    "OpenCode Go took too long to respond. Check your connection before trying again.",
                )
            } else {
                tr(
                    "Não foi possível completar a conexão com o OpenCode Go. Verifique sua rede e tente novamente.",
                    "Could not complete the connection to OpenCode Go. Check your network and try again.",
                )
            }
            .to_owned()
        }
        Provider::OpenRouter => {
            if e.is_timeout() {
                tr(
                    "O OpenRouter demorou para responder. Confira a conexão antes de repetir.",
                    "OpenRouter took too long to respond. Check your connection before trying again.",
                )
            } else {
                tr(
                    "Não foi possível completar a conexão com o OpenRouter. Verifique sua rede e tente novamente.",
                    "Could not complete the connection to OpenRouter. Check your network and try again.",
                )
            }
            .to_owned()
        }
    }
}

pub(crate) async fn read_json(provider: Provider, mut response: Response) -> ApiResult<Value> {
    let status = response.status();
    if !status.is_success() {
        // O corpo de um erro pode repetir dados fornecidos pelo usuário.
        let message = status_error_message(provider, status.as_u16(), current());
        return Err(format!("HTTP {} · {message}", status.as_u16()));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|error| network_error(provider, error))?
    {
        if bytes.len() + chunk.len() > MAX_BYTES {
            return Err(tr(
                "A resposta excedeu o limite local de 16 MiB.",
                "The response exceeded the local 16 MiB limit.",
            )
            .into());
        }
        bytes.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&bytes).map_err(|_| {
        match provider {
            Provider::Go => tr(
                "O Go retornou uma resposta que não é JSON.",
                "Go returned a response that is not JSON.",
            ),
            Provider::OpenRouter => tr(
                "O OpenRouter retornou uma resposta inesperada.",
                "OpenRouter returned an unexpected response.",
            ),
        }
        .to_owned()
    })
}

impl Service {
    pub(crate) fn new(http: Client, auth: ProviderAuth) -> Self {
        Self {
            http,
            auth: Mutex::new(auth),
            running: Mutex::new(None),
            chat_catalog: Mutex::new(None),
            decision_catalog: Mutex::new(None),
            embedding_catalog: Mutex::new(None),
        }
    }

    async fn header(&self, provider: Provider) -> ApiResult<HeaderValue> {
        let header = self
            .auth
            .lock()
            .await
            .get(provider)
            .map(|key| key.header.clone());
        header.ok_or_else(|| missing_key_error(provider))
    }

    #[allow(dead_code)]
    pub(crate) async fn post_json(
        &self,
        url: &str,
        body: &impl Serialize,
        session: Option<&str>,
    ) -> ApiResult<Execution> {
        self.post_json_for(Provider::Go, url, body, session, false)
            .await
    }

    pub(crate) async fn post_json_ext(
        &self,
        url: &str,
        body: &impl Serialize,
        session: Option<&str>,
        anthropic: bool,
    ) -> ApiResult<Execution> {
        self.post_json_for(Provider::Go, url, body, session, anthropic)
            .await
    }

    pub(crate) async fn post_json_for(
        &self,
        provider: Provider,
        url: &str,
        body: &impl Serialize,
        session: Option<&str>,
        anthropic: bool,
    ) -> ApiResult<Execution> {
        let header = self.header(provider).await?;
        let mut request = self.http.post(url).header(AUTHORIZATION, header);
        if anthropic {
            request = request.header("anthropic-version", "2023-06-01");
        }
        if let Some(session) = session {
            request = request.header("x-opencode-session", session);
        }
        let request = request.json(body).build().map_err(|_| {
            tr(
                "Não foi possível montar a requisição.",
                "Could not build the request.",
            )
        })?;
        let size = request
            .body()
            .and_then(reqwest::Body::as_bytes)
            .map_or(0, <[u8]>::len);
        if size > MAX_BYTES {
            return Err(tr(
                "A requisição excedeu 16 MiB. Reduza a entrada ou remova anexos.",
                "The request exceeded 16 MiB. Reduce the input or remove attachments.",
            )
            .into());
        }
        let start = Instant::now();
        let response = read_json(
            provider,
            self.http
                .execute(request)
                .await
                .map_err(|error| network_error(provider, error))?,
        )
        .await?;
        let duration_ms = start.elapsed().as_millis() as u64;
        Ok(Execution {
            response,
            duration_ms,
        })
    }

    async fn post_decision(
        &self,
        url: &str,
        spec: &'static DecisionSpec,
        body: DecisionBody,
    ) -> ApiResult<Execution> {
        let provider = spec.provider;
        let output = self
            .post_json_for(provider, url, &body, None, false)
            .await?;
        let response = &output.response;
        if provider == Provider::Go
            && response
                .pointer("/prompt_feedback/block_reason")
                .is_some_and(|v| !v.is_null())
        {
            return Err(tr(
                "O provedor bloqueou a entrada. Revise o conteúdo antes de repetir.",
                "The provider blocked the input. Review the content before trying again.",
            )
            .into());
        }
        if !valid_response(&body, response, spec) {
            return Err(match provider {
                Provider::Go => tr(
                    "O Go não retornou uma decisão válida para cada pergunta.",
                    "Go did not return a valid decision for every question.",
                ),
                Provider::OpenRouter => tr(
                    "O OpenRouter não retornou uma decisão válida para cada pergunta.",
                    "OpenRouter did not return a valid decision for every question.",
                ),
            }
            .to_owned());
        }
        Ok(output)
    }

    pub(crate) async fn execute_decision(
        &self,
        id: String,
        spec: &'static DecisionSpec,
        body: DecisionBody,
    ) -> ApiResult<Execution> {
        let url = spec.provider.decision_endpoint();
        self.with_slot(id, self.post_decision(url, spec, body))
            .await
    }

    #[cfg(test)]
    pub(crate) async fn execute_at(
        &self,
        id: String,
        spec: &'static DecisionSpec,
        body: DecisionBody,
        url: &str,
    ) -> ApiResult<Execution> {
        self.with_slot(id, self.post_decision(url, spec, body))
            .await
    }

    pub(crate) async fn with_slot<T>(
        &self,
        id: String,
        work: impl Future<Output = ApiResult<T>>,
    ) -> ApiResult<T> {
        let (stop, cancel) = oneshot::channel();
        {
            let mut slot = self.running.lock().await;
            if slot.is_some() {
                return Err(tr(
                    "Já há uma execução em andamento.",
                    "A run is already in progress.",
                )
                .into());
            }
            *slot = Some((id, stop));
        }
        let result = tokio::select! {
            biased;
            _ = cancel => Err(tr("Execução interrompida.", "Run interrupted.").to_owned()),
            output = work => output,
        };
        self.running.lock().await.take();
        result
    }

    pub(crate) async fn fetch_public_json(
        &self,
        provider: Provider,
        url: &str,
    ) -> ApiResult<Value> {
        // Endpoints públicos: nunca enviam credenciais nem gastam cota.
        let response = self
            .http
            .get(url)
            .timeout(Duration::from_secs(10))
            .send()
            .await
            .map_err(|error| network_error(provider, error))?;
        read_json(provider, response).await
    }

    pub(crate) async fn fetch_chat_catalog(
        &self,
        url: &str,
    ) -> ApiResult<Vec<crate::chat::ChatModelInfo>> {
        // Endpoint público do OpenCode Go: nunca envia credenciais nem gasta cota.
        let response = self
            .http
            .get(url)
            .timeout(Duration::from_secs(10))
            .send()
            .await
            .map_err(|error| network_error(Provider::Go, error))?;
        crate::chat::parse_chat_catalog(&read_json(Provider::Go, response).await?)
    }

    pub(crate) async fn load_chat_catalog(&self) -> crate::chat::ChatCatalogResponse {
        if let Some((fetched_at, models)) = self.chat_catalog.lock().await.as_ref()
            && fetched_at.elapsed() < CHAT_CATALOG_TTL
        {
            return crate::chat::ChatCatalogResponse {
                models: models.clone(),
                source: "cache",
            };
        }
        match self.fetch_chat_catalog(crate::chat::MODELS_ENDPOINT).await {
            Ok(models) => {
                *self.chat_catalog.lock().await = Some((Instant::now(), models.clone()));
                crate::chat::ChatCatalogResponse {
                    models,
                    source: "live",
                }
            }
            Err(_) => crate::chat::ChatCatalogResponse {
                models: crate::chat::fallback_chat_catalog(),
                source: "fallback",
            },
        }
    }

    pub(crate) async fn resolve_chat_model(
        &self,
        model_id: &str,
    ) -> ApiResult<crate::chat::ChatModelInfo> {
        let catalog = self.load_chat_catalog().await;
        catalog
            .models
            .into_iter()
            .find(|item| item.id == model_id)
            .ok_or_else(|| {
                tr(
                    "O modelo de conversa selecionado não está disponível no catálogo do OpenCode Go.",
                    "The selected chat model is not available in the OpenCode Go catalog.",
                )
                .into()
            })
    }

    pub(crate) async fn fetch_usage(&self, url: &str) -> ApiResult<GoUsage> {
        let response = self
            .http
            .get(url)
            .header(AUTHORIZATION, self.header(Provider::Go).await?)
            .timeout(Duration::from_secs(12))
            .send()
            .await
            .map_err(|error| network_error(Provider::Go, error))?;
        parse_go_usage(&read_json(Provider::Go, response).await?)
    }

    pub(crate) async fn fetch_openrouter_usage(&self) -> ApiResult<OpenRouterUsage> {
        self.fetch_openrouter_usage_at(Provider::OpenRouter.key_status_endpoint())
            .await
    }

    pub(crate) async fn fetch_openrouter_usage_at(&self, url: &str) -> ApiResult<OpenRouterUsage> {
        let response = self
            .http
            .get(url)
            .header(AUTHORIZATION, self.header(Provider::OpenRouter).await?)
            .timeout(Duration::from_secs(12))
            .send()
            .await
            .map_err(|error| network_error(Provider::OpenRouter, error))?;
        parse_openrouter_usage(&read_json(Provider::OpenRouter, response).await?)
    }

    pub(crate) async fn cancel(&self, id: &str) {
        let mut slot = self.running.lock().await;
        if let Some((active, sender)) = slot.as_mut()
            && active == id
        {
            // Mantém o lugar ocupado até a chamada anterior terminar.
            let (placeholder, _) = oneshot::channel();
            let _ = std::mem::replace(sender, placeholder).send(());
        }
    }
}

fn missing_key_error(provider: Provider) -> String {
    match provider {
        Provider::Go => tr(
            "Configure a chave do OpenCode Go para continuar.",
            "Configure your OpenCode Go key to continue.",
        ),
        Provider::OpenRouter => tr(
            "Configure a chave do OpenRouter para continuar.",
            "Configure your OpenRouter key to continue.",
        ),
    }
    .to_owned()
}

fn missing_local_key_error(provider: Provider) -> String {
    match provider {
        Provider::Go => tr(
            "A chave OPENCODE_GO_KEY não foi encontrada. Confira a configuração local.",
            "The OPENCODE_GO_KEY key was not found. Check the local configuration.",
        ),
        Provider::OpenRouter => tr(
            "A chave OPENROUTER_API_KEY não foi encontrada. Confira a configuração local.",
            "The OPENROUTER_API_KEY key was not found. Check the local configuration.",
        ),
    }
    .to_owned()
}

#[tauri::command]
async fn credential_status(service: State<'_, Service>) -> Result<ProviderOrigins, ()> {
    Ok(service.auth.lock().await.origins())
}

#[tauri::command]
async fn set_key(
    provider: Provider,
    key: Option<String>,
    service: State<'_, Service>,
) -> ApiResult<()> {
    let value = key
        .as_deref()
        .map(|s| Credential::new(s, "session"))
        .transpose()?;
    let mut auth = service.auth.lock().await;
    match provider {
        Provider::Go => auth.go = value,
        Provider::OpenRouter => auth.openrouter = value,
    }
    Ok(())
}

#[tauri::command]
async fn reload_key(provider: Provider, service: State<'_, Service>) -> ApiResult<()> {
    let auth = Credential::local(provider).ok_or_else(|| missing_local_key_error(provider))?;
    let mut current = service.auth.lock().await;
    match provider {
        Provider::Go => current.go = Some(auth),
        Provider::OpenRouter => current.openrouter = Some(auth),
    }
    Ok(())
}

#[tauri::command]
async fn check_key(provider: Provider, service: State<'_, Service>) -> ApiResult<KeyStatus> {
    match provider {
        Provider::Go => Ok(KeyStatus::Go {
            meters: service.fetch_usage(provider.key_status_endpoint()).await?,
        }),
        Provider::OpenRouter => Ok(KeyStatus::OpenRouter {
            usage: service.fetch_openrouter_usage().await?,
        }),
    }
}

#[tauri::command]
fn set_locale(locale: String) -> Result<(), String> {
    let next = crate::i18n::Locale::parse(&locale)
        .ok_or_else(|| tr("Idioma não suportado.", "Unsupported language.").to_owned())?;
    crate::i18n::set(next);
    Ok(())
}

#[tauri::command]
pub(crate) fn preview_decision(payload: Decision) -> ApiResult<DecisionPreview> {
    let spec = payload.spec().map_err(str::to_owned)?;
    let body = payload.for_model(spec).map_err(str::to_owned)?;
    Ok(DecisionPreview {
        provider: spec.provider,
        endpoint: spec.provider.decision_endpoint(),
        body,
    })
}

#[tauri::command]
async fn decide(
    request_id: String,
    payload: Decision,
    service: State<'_, Service>,
) -> Result<Execution, String> {
    let spec = payload.spec().map_err(str::to_owned)?;
    let body = payload.for_model(spec).map_err(str::to_owned)?;
    service.execute_decision(request_id, spec, body).await
}

#[tauri::command]
async fn cancel_decision(request_id: String, service: State<'_, Service>) -> Result<(), ()> {
    service.cancel(&request_id).await;
    Ok(())
}

pub(crate) fn go_client() -> Client {
    Client::builder()
        .https_only(true)
        .redirect(Policy::none())
        .connect_timeout(Duration::from_secs(12))
        .timeout(Duration::from_secs(75))
        .user_agent(concat!("Limiar/", env!("CARGO_PKG_VERSION")))
        .build()
        .unwrap_or_else(|_| {
            panic!(
                "{}",
                tr(
                    "Falha ao iniciar o cliente HTTPS",
                    "Failed to start the HTTPS client",
                )
            )
        })
}

pub fn run() {
    let auth = ProviderAuth {
        go: Credential::local(Provider::Go),
        openrouter: Credential::local(Provider::OpenRouter),
    };
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Service::new(go_client(), auth))
        .invoke_handler(tauri::generate_handler![
            credential_status,
            set_key,
            reload_key,
            check_key,
            set_locale,
            preview_decision,
            decide,
            cancel_decision,
            crate::catalog::model_catalog,
            crate::chat::chat_models,
            crate::chat::generate_text,
            crate::embeddings::generate_embeddings,
            crate::workspace::open_workspace,
            crate::workspace::save_workspace,
            crate::workspace::load_autosave,
            crate::workspace::write_autosave,
            crate::workspace::disable_autosave
        ])
        .setup(|app| {
            if let Some(win) = app.get_webview_window("main") {
                if let Ok(Some(monitor)) = win.current_monitor() {
                    let size = monitor
                        .work_area()
                        .size
                        .to_logical::<f64>(monitor.scale_factor());
                    let width = (size.width - 44.0).clamp(720.0, 1360.0);
                    let height = (size.height - 80.0).clamp(540.0, 860.0);
                    win.set_size(tauri::LogicalSize::new(width, height))?;
                    win.center()?;
                }
                win.show()?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .unwrap_or_else(|_| {
            panic!(
                "{}",
                tr("Falha ao iniciar o Limiar", "Failed to start Limiar")
            )
        });
}
