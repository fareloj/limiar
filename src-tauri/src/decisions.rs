use crate::i18n::tr;
use crate::protocol::{Decision, GO_ENDPOINT, GO_USAGE, GoBody, MAX_BYTES, valid_response};
use reqwest::{
    Client, Response,
    header::{AUTHORIZATION, HeaderValue},
    redirect::Policy,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    env, fs,
    io::{BufRead, BufReader},
    path::PathBuf,
    time::{Duration, Instant},
};
use tauri::{Manager, State};
use tokio::sync::{Mutex, oneshot};

pub(crate) type ApiResult<T> = Result<T, String>;

const CHAT_CATALOG_TTL: Duration = Duration::from_secs(600);

pub(crate) struct Service {
    http: Client,
    auth: Mutex<Option<Credential>>,
    running: Mutex<Option<(String, oneshot::Sender<()>)>>,
    chat_catalog: Mutex<Option<(Instant, Vec<crate::chat::ChatModelInfo>)>>,
}

pub(crate) struct Credential {
    header: HeaderValue,
    origin: &'static str,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct LocalConfig {
    key_file: PathBuf,
}

const KEY_NAME: &str = "OPENCODE_GO_KEY";

pub(crate) fn extract_key(line: &str) -> Option<&str> {
    let line = line.trim_start_matches('\u{feff}').trim();
    let (name, value) = line
        .strip_prefix("export ")
        .unwrap_or(line)
        .split_once('=')?;
    if name.trim() != KEY_NAME {
        return None;
    }
    let value = value.trim();
    if let Some(quote @ ('\'' | '"')) = value.chars().next() {
        value[1..].split_once(quote).map(|(key, _)| key)
    } else {
        value.split_whitespace().next()
    }
}

impl Credential {
    pub(crate) fn new(key: &str, origin: &'static str) -> ApiResult<Self> {
        let key = key.trim();
        if key.is_empty() || key.len() > 4096 || !key.bytes().all(|b| b.is_ascii_graphic()) {
            return Err(tr(
                "Cole somente a chave, sem espaços ou o prefixo Bearer.",
                "Paste only the key, with no spaces or the Bearer prefix.",
            )
            .into());
        }
        let mut header = HeaderValue::from_str(&format!("Bearer {key}")).map_err(|_| {
            tr(
                "A chave tem caracteres inválidos.",
                "The key contains invalid characters.",
            )
        })?;
        header.set_sensitive(true);
        Ok(Self { header, origin })
    }

    // Importação restrita a uma variável. Não carrega o .env no ambiente do processo.
    pub(crate) fn local() -> Option<Self> {
        #[cfg(debug_assertions)]
        let config = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../limiar.local.json");
        #[cfg(not(debug_assertions))]
        let config = env::current_exe().ok()?.with_file_name("limiar.local.json");
        if !config.exists() {
            return Self::new(&env::var(KEY_NAME).ok()?, KEY_NAME).ok();
        }
        let local: LocalConfig = serde_json::from_slice(&fs::read(config).ok()?).ok()?;
        if !local.key_file.is_absolute() || local.key_file.file_name()? != ".env" {
            return None;
        }
        let file = BufReader::new(fs::File::open(local.key_file).ok()?);
        file.lines()
            .map_while(Result::ok)
            .find_map(|line| Self::new(extract_key(&line)?, ".env").ok())
    }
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

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Execution {
    pub response: Value,
    pub duration_ms: u64,
}

fn network_error(e: reqwest::Error) -> String {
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

pub(crate) async fn read_json(mut response: Response) -> ApiResult<Value> {
    let status = response.status();
    if !status.is_success() {
        // O corpo de um erro pode repetir dados fornecidos pelo usuário.
        let message = match status.as_u16() {
            400 | 422 => tr(
                "O Go rejeitou a requisição. Confira a entrada e tente novamente.",
                "Go rejected the request. Check the input and try again.",
            ),
            401 => tr(
                "Chave inválida ou expirada. Atualize a chave do OpenCode Go.",
                "Invalid or expired key. Update your OpenCode Go key.",
            ),
            402 => tr(
                "O Go informou saldo ou cota insuficiente. Confira seu plano.",
                "Go reported insufficient balance or quota. Check your plan.",
            ),
            403 => tr(
                "Acesso negado. Confira sua assinatura Go e as permissões da chave.",
                "Access denied. Check your Go subscription and key permissions.",
            ),
            404 => tr(
                "O endpoint ou modelo não está disponível no OpenCode Go.",
                "The endpoint or model is not available on OpenCode Go.",
            ),
            413 => tr(
                "Entrada muito grande. Reduza o texto ou os anexos.",
                "Input too large. Reduce the text or attachments.",
            ),
            429 => tr(
                "Limite do OpenCode Go atingido. Aguarde antes de executar novamente.",
                "OpenCode Go rate limit reached. Wait before running again.",
            ),
            500..=599 => tr(
                "O serviço está temporariamente indisponível. Tente novamente mais tarde.",
                "The service is temporarily unavailable. Try again later.",
            ),
            _ => tr(
                "O OpenCode Go não aceitou a requisição.",
                "OpenCode Go did not accept the request.",
            ),
        };
        return Err(format!("HTTP {} · {message}", status.as_u16()));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(network_error)? {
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
        tr(
            "O Go retornou uma resposta que não é JSON.",
            "Go returned a response that is not JSON.",
        )
        .to_owned()
    })
}

impl Service {
    pub(crate) fn new(http: Client, credential: Option<Credential>) -> Self {
        Self {
            http,
            auth: Mutex::new(credential),
            running: Mutex::new(None),
            chat_catalog: Mutex::new(None),
        }
    }

    async fn header(&self) -> ApiResult<HeaderValue> {
        self.auth
            .lock()
            .await
            .as_ref()
            .map(|key| key.header.clone())
            .ok_or_else(|| {
                tr(
                    "Configure a chave do OpenCode Go para continuar.",
                    "Configure your OpenCode Go key to continue.",
                )
                .to_owned()
            })
    }

    pub(crate) async fn post_json(
        &self,
        url: &str,
        body: &impl Serialize,
        session: Option<&str>,
    ) -> ApiResult<Execution> {
        self.post_json_ext(url, body, session, false).await
    }

    pub(crate) async fn post_json_ext(
        &self,
        url: &str,
        body: &impl Serialize,
        session: Option<&str>,
        anthropic: bool,
    ) -> ApiResult<Execution> {
        let header = self.header().await?;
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
        let response = read_json(self.http.execute(request).await.map_err(network_error)?).await?;
        let duration_ms = start.elapsed().as_millis() as u64;
        Ok(Execution {
            response,
            duration_ms,
        })
    }

    async fn post_decision(&self, url: &str, body: GoBody) -> ApiResult<Execution> {
        let output = self.post_json(url, &body, None).await?;
        let response = &output.response;
        if response
            .pointer("/prompt_feedback/block_reason")
            .is_some_and(|v| !v.is_null())
        {
            return Err(tr(
                "O provedor bloqueou a entrada. Revise o conteúdo antes de repetir.",
                "The provider blocked the input. Review the content before trying again.",
            )
            .into());
        }
        if !valid_response(&body, response) {
            return Err(tr(
                "O Go não retornou uma decisão válida para cada pergunta.",
                "Go did not return a valid decision for every question.",
            )
            .into());
        }
        Ok(output)
    }

    pub(crate) async fn execute(
        &self,
        id: String,
        body: GoBody,
        url: &str,
    ) -> ApiResult<Execution> {
        self.with_slot(id, self.post_decision(url, body)).await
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
            .map_err(network_error)?;
        crate::chat::parse_chat_catalog(&read_json(response).await?)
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
            .header(AUTHORIZATION, self.header().await?)
            .timeout(Duration::from_secs(12))
            .send()
            .await
            .map_err(network_error)?;
        parse_go_usage(&read_json(response).await?)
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

#[tauri::command]
async fn credential_status(service: State<'_, Service>) -> Result<Option<&'static str>, ()> {
    Ok(service.auth.lock().await.as_ref().map(|key| key.origin))
}

#[tauri::command]
async fn set_key(key: Option<String>, service: State<'_, Service>) -> ApiResult<()> {
    let value = key
        .as_deref()
        .map(|s| Credential::new(s, "session"))
        .transpose()?;
    *service.auth.lock().await = value;
    Ok(())
}

#[tauri::command]
async fn reload_key(service: State<'_, Service>) -> ApiResult<()> {
    let auth = Credential::local().ok_or_else(|| {
        tr(
            "A chave OPENCODE_GO_KEY não foi encontrada. Confira a configuração local.",
            "The OPENCODE_GO_KEY key was not found. Check the local configuration.",
        )
        .to_owned()
    })?;
    *service.auth.lock().await = Some(auth);
    Ok(())
}

#[tauri::command]
async fn check_key(service: State<'_, Service>) -> ApiResult<GoUsage> {
    service.fetch_usage(GO_USAGE).await
}

#[tauri::command]
fn set_locale(locale: String) -> Result<(), String> {
    let next = crate::i18n::Locale::parse(&locale)
        .ok_or_else(|| tr("Idioma não suportado.", "Unsupported language.").to_owned())?;
    crate::i18n::set(next);
    Ok(())
}

#[tauri::command]
fn preview_go(payload: Decision) -> ApiResult<GoBody> {
    payload.for_go().map_err(str::to_owned)
}

#[tauri::command]
async fn decide(
    request_id: String,
    payload: Decision,
    service: State<'_, Service>,
) -> Result<Execution, String> {
    service
        .execute(request_id, payload.for_go()?, GO_ENDPOINT)
        .await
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
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Service::new(go_client(), Credential::local()))
        .invoke_handler(tauri::generate_handler![
            credential_status,
            set_key,
            reload_key,
            check_key,
            set_locale,
            preview_go,
            decide,
            cancel_decision,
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
