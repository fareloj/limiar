use crate::decisions::ApiResult;
use crate::i18n::tr;
use crate::providers::Provider;
use reqwest::header::HeaderValue;
use serde::{Deserialize, Serialize};
use std::{
    env, fs,
    io::{BufRead, BufReader},
    path::PathBuf,
};

pub(crate) struct Credential {
    pub(crate) header: HeaderValue,
    pub(crate) origin: &'static str,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct LocalConfig {
    key_file: PathBuf,
}

#[derive(Default)]
pub(crate) struct ProviderAuth {
    pub go: Option<Credential>,
    pub openrouter: Option<Credential>,
}

impl ProviderAuth {
    #[cfg(test)]
    pub(crate) fn from_go(go: Option<Credential>) -> Self {
        Self {
            go,
            openrouter: None,
        }
    }

    pub(crate) fn get(&self, provider: Provider) -> Option<&Credential> {
        match provider {
            Provider::Go => self.go.as_ref(),
            Provider::OpenRouter => self.openrouter.as_ref(),
        }
    }

    pub(crate) fn origins(&self) -> ProviderOrigins {
        ProviderOrigins {
            go: self.go.as_ref().map(|key| key.origin),
            openrouter: self.openrouter.as_ref().map(|key| key.origin),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ProviderOrigins {
    pub go: Option<&'static str>,
    pub openrouter: Option<&'static str>,
}

pub(crate) fn extract_key<'a>(line: &'a str, key_name: &str) -> Option<&'a str> {
    let line = line.trim_start_matches('\u{feff}').trim();
    let (name, value) = line
        .strip_prefix("export ")
        .unwrap_or(line)
        .split_once('=')?;
    if name.trim() != key_name {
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
    pub(crate) fn local(provider: Provider) -> Option<Self> {
        #[cfg(debug_assertions)]
        let config = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../limiar.local.json");
        #[cfg(not(debug_assertions))]
        let config = env::current_exe().ok()?.with_file_name("limiar.local.json");
        let env_key = provider.env_key();
        if !config.exists() {
            return Self::new(&env::var(env_key).ok()?, env_key).ok();
        }
        let local: LocalConfig = serde_json::from_slice(&fs::read(config).ok()?).ok()?;
        if !local.key_file.is_absolute() || local.key_file.file_name()? != ".env" {
            return None;
        }
        let file = BufReader::new(fs::File::open(local.key_file).ok()?);
        file.lines()
            .map_while(Result::ok)
            .find_map(|line| Self::new(extract_key(&line, env_key)?, ".env").ok())
    }
}
