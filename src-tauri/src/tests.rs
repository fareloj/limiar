use crate::catalog;
use crate::chat;
use crate::credentials::{Credential, ProviderAuth, extract_key};
use crate::decisions::{self, Service, go_client};
use crate::embeddings;
use crate::i18n::{Locale, current, tr};
use crate::protocol::{Decision, DecisionBody, GO_ENDPOINT, GO_USAGE, MODEL, valid_response};
use crate::providers::{self, ModelKind, Provider};
use reqwest::{Client, redirect::Policy};
use serde_json::{Value, json};
use std::{
    collections::HashSet,
    io::{BufRead, BufReader, Read, Write},
    net::TcpListener,
    sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

fn sample() -> Value {
    json!({
        "model":MODEL,
        "input":"A cobrança apareceu duas vezes.",
        "questions":{
            "urgente":{"type":"noul","instructions":"É urgente?"},
            "equipe":{"type":"choice","instructions":"Qual equipe atende?","criteria":{"Cobranças":"","Técnica":""}},
            "impacto":{"type":"score","instructions":"Qual o impacto?","criteria":["Baixo","Médio","Alto"]}
        }
    })
}

#[test]
fn registry_loads_curated_providers_and_keys() {
    let catalog = providers::catalog();
    assert_eq!(catalog.decisions.len(), 13);
    assert_eq!(catalog.embeddings.len(), 7);
    assert_eq!(
        catalog
            .decisions
            .iter()
            .filter(|spec| spec.provider == Provider::Go)
            .count(),
        5
    );
    assert_eq!(
        catalog
            .decisions
            .iter()
            .filter(|spec| spec.provider == Provider::OpenRouter)
            .count(),
        8
    );
    assert_eq!(
        catalog
            .embeddings
            .iter()
            .filter(|spec| spec.provider == Provider::Go)
            .count(),
        3
    );
    assert_eq!(
        catalog
            .embeddings
            .iter()
            .filter(|spec| spec.provider == Provider::OpenRouter)
            .count(),
        4
    );

    let mut decision_keys = HashSet::new();
    for spec in &catalog.decisions {
        assert!(
            decision_keys.insert(spec.key.as_str()),
            "duplicate decision key {}",
            spec.key
        );
        let found = providers::decision(&spec.key).expect("decision lookup");
        assert!(std::ptr::eq(found, spec));
        assert_eq!(
            spec.questions,
            ["noul", "choice", "score"].map(String::from)
        );
        if spec.provider == Provider::OpenRouter {
            assert!(spec.key.starts_with("openrouter:"));
            assert_eq!(
                spec.key.strip_prefix("openrouter:").unwrap(),
                spec.remote_id
            );
        } else {
            assert_eq!(spec.key, spec.remote_id);
        }
    }
    let mut embedding_keys = HashSet::new();
    for spec in &catalog.embeddings {
        assert!(
            embedding_keys.insert(spec.key.as_str()),
            "duplicate embedding key {}",
            spec.key
        );
        let found = providers::embedding(&spec.key).expect("embedding lookup");
        assert!(std::ptr::eq(found, spec));
        if spec.provider == Provider::OpenRouter {
            assert!(spec.key.starts_with("openrouter:"));
            assert_eq!(
                spec.key.strip_prefix("openrouter:").unwrap(),
                spec.remote_id
            );
        } else {
            assert_eq!(spec.key, spec.remote_id);
        }
    }
    assert!(providers::decision("missing").is_none());
    assert!(providers::embedding("missing").is_none());

    for (key, remote_id, context, price, decision_index) in [
        (
            "openrouter:google/gemini-decision-2",
            "google/gemini-decision-2",
            262144,
            0.1,
            Some(79.0),
        ),
        (
            "openrouter:google/gemini-decision-1",
            "google/gemini-decision-1",
            262144,
            0.1,
            Some(66.0),
        ),
        (
            "openrouter:openai/gpt-6-luna-decisions",
            "openai/gpt-6-luna-decisions",
            1050000,
            0.1,
            Some(60.0),
        ),
        (
            "openrouter:typesafe/jev-1.16",
            "typesafe/jev-1.16",
            262144,
            0.021,
            None,
        ),
        (
            "openrouter:typesafe/jev-1.14",
            "typesafe/jev-1.14",
            262144,
            0.042,
            Some(66.0),
        ),
        (
            "openrouter:liquid/d1.3",
            "liquid/d1.3",
            65536,
            0.02,
            Some(75.0),
        ),
        (
            "openrouter:microsoft/microsoft-decision-1.1",
            "microsoft/microsoft-decision-1.1",
            32768,
            0.042,
            Some(68.0),
        ),
        (
            "openrouter:subquadratic/subq-snap-1.3",
            "subquadratic/subq-snap-1.3",
            393216,
            0.02,
            Some(77.0),
        ),
    ] {
        let spec = providers::decision(key).expect(key);
        assert_eq!(spec.provider, Provider::OpenRouter);
        assert_eq!(spec.remote_id, remote_id);
        assert_eq!(spec.context, context);
        assert!((spec.price_per_million - price).abs() < 1e-9);
        assert_eq!(spec.decision_index, decision_index);
    }
    for (key, remote_id, dimensions, default, max, context, price) in [
        (
            "openrouter:google/gemini-embedding-2",
            "google/gemini-embedding-2",
            vec![768usize, 1536, 3072],
            Some(768usize),
            3072usize,
            8192u64,
            0.2,
        ),
        (
            "openrouter:qwen/qwen3-embedding-8b",
            "qwen/qwen3-embedding-8b",
            Vec::new(),
            None,
            4096usize,
            40960u64,
            0.01,
        ),
        (
            "openrouter:openai/text-embedding-3-small",
            "openai/text-embedding-3-small",
            vec![512usize, 1536],
            Some(1536usize),
            1536usize,
            8192u64,
            0.02,
        ),
        (
            "openrouter:openai/text-embedding-3-large",
            "openai/text-embedding-3-large",
            vec![1024usize, 3072],
            Some(3072usize),
            3072usize,
            8192u64,
            0.13,
        ),
    ] {
        let spec = providers::embedding(key).expect(key);
        assert_eq!(spec.provider, Provider::OpenRouter);
        assert_eq!(spec.remote_id, remote_id);
        assert_eq!(spec.dimensions, dimensions);
        assert_eq!(spec.default_dimensions, default);
        assert_eq!(spec.max_dimensions, max);
        assert_eq!(spec.context, context);
        assert!((spec.price_per_million - price).abs() < 1e-9);
    }

    // Existing Go context values remain unchanged.
    assert_eq!(
        providers::decision("gemini-decision-2").unwrap().context,
        262144
    );
    assert_eq!(
        providers::decision("gpt-6-luna-decision").unwrap().context,
        1050000
    );
    assert_eq!(providers::decision("jev-1.16").unwrap().context, 64000);
    assert_eq!(providers::decision("jev-1.14").unwrap().context, 64000);
    assert_eq!(
        providers::embedding("qwen3-embedding-8b").unwrap().context,
        32768
    );

    let go = Provider::Go;
    assert_eq!(go.env_key(), "OPENCODE_GO_KEY");
    assert_eq!(
        go.decision_endpoint(),
        "https://opencode.ai/inference/go/systemone/v1/systemone"
    );
    assert_eq!(
        go.embedding_endpoint(),
        "https://opencode.ai/inference/go/openai/v1/embeddings"
    );
    assert_eq!(
        go.key_status_endpoint(),
        "https://opencode.ai/inference/go/v1/usage"
    );
    assert_eq!(go.catalog_endpoint(ModelKind::Decision), None);
    assert_eq!(go.catalog_endpoint(ModelKind::Embedding), None);

    let openrouter = Provider::OpenRouter;
    assert_eq!(openrouter.env_key(), "OPENROUTER_API_KEY");
    assert_eq!(
        openrouter.decision_endpoint(),
        "https://openrouter.ai/api/v1/decisions"
    );
    assert_eq!(
        openrouter.embedding_endpoint(),
        "https://openrouter.ai/api/v1/embeddings"
    );
    assert_eq!(
        openrouter.key_status_endpoint(),
        "https://openrouter.ai/api/v1/key"
    );
    assert_eq!(
        openrouter.catalog_endpoint(ModelKind::Decision),
        Some("https://openrouter.ai/api/v1/models?output_modalities=decisions")
    );
    assert_eq!(
        openrouter.catalog_endpoint(ModelKind::Embedding),
        Some("https://openrouter.ai/api/v1/embeddings/models")
    );

    assert_eq!(serde_json::to_value(Provider::Go).unwrap(), json!("go"));
    assert_eq!(
        serde_json::to_value(Provider::OpenRouter).unwrap(),
        json!("openrouter")
    );
    assert_eq!(
        serde_json::from_value::<Provider>(json!("openrouter")).unwrap(),
        Provider::OpenRouter
    );
}

#[test]
fn registry_media_rules_differ_by_provider() {
    let go_gpt = providers::decision("gpt-6-luna-decision").unwrap();
    let or_gpt = providers::decision("openrouter:openai/gpt-6-luna-decisions").unwrap();
    assert!(go_gpt.accepts_media("image", "image/gif"));
    assert!(!or_gpt.accepts_media("image", "image/gif"));
    assert!(or_gpt.accepts_media("image", "image/png"));
    assert!(or_gpt.accepts_media("image", "image/jpeg"));
    assert!(or_gpt.accepts_media("image", "image/webp"));
    assert!(!or_gpt.accepts_media("document", "application/pdf"));
    assert!(!or_gpt.accepts_media("audio", "audio/wav"));

    let go_gemini = providers::decision("gemini-decision-2").unwrap();
    let or_gemini = providers::decision("openrouter:google/gemini-decision-2").unwrap();
    for mime in ["audio/l16", "audio/alaw", "audio/mulaw"] {
        assert!(go_gemini.accepts_media("audio", mime));
        assert!(!or_gemini.accepts_media("audio", mime));
    }
    for mime in ["audio/wav", "audio/mpeg", "audio/opus", "audio/webm"] {
        assert!(or_gemini.accepts_media("audio", mime));
    }
    for mime in ["image/heic", "video/mp4", "application/pdf"] {
        let kind = if mime.starts_with("image/") {
            "image"
        } else if mime.starts_with("video/") {
            "video"
        } else {
            "document"
        };
        assert!(or_gemini.accepts_media(kind, mime));
    }

    let or_jev = providers::decision("openrouter:typesafe/jev-1.16").unwrap();
    assert!(or_jev.accepts_media("image", "image/png"));
    assert!(or_jev.accepts_media("image", "image/jpeg"));
    assert!(!or_jev.accepts_media("image", "image/webp"));
    assert!(!or_jev.accepts_media("image", "image/gif"));

    let or_jev_114 = providers::decision("openrouter:typesafe/jev-1.14").unwrap();
    assert!(or_jev_114.accepts_media("image", "image/jpeg"));
    assert!(!or_jev_114.accepts_media("image", "image/webp"));

    for key in [
        "openrouter:liquid/d1.3",
        "openrouter:subquadratic/subq-snap-1.3",
    ] {
        let spec = providers::decision(key).unwrap();
        assert!(spec.accepts_media("image", "image/webp"));
        assert!(!spec.accepts_media("image", "image/gif"));
    }
    let or_microsoft = providers::decision("openrouter:microsoft/microsoft-decision-1.1").unwrap();
    assert!(or_microsoft.accepts_media("image", "image/jpeg"));
    assert!(!or_microsoft.accepts_media("image", "image/webp"));
    assert!(!go_gpt.accepts_media("image", "image/heic"));
    assert!(!go_gpt.accepts_media("document", "application/pdf"));
}

#[test]
fn registry_matches_canonical_response_models() {
    let gemini = providers::decision("openrouter:google/gemini-decision-2").unwrap();
    assert!(gemini.matches_response_model("google/gemini-decision-2"));
    assert!(gemini.matches_response_model("google/gemini-decision-2-20261215"));
    let canonical = gemini
        .canonical_slugs
        .first()
        .expect("registry canonical slug");
    assert!(gemini.matches_response_model(canonical));
    assert!(!gemini.matches_response_model("google/gemini-decision-1-20261215"));
    assert!(!gemini.matches_response_model("google/gemini-decision-2-2026121"));
    assert!(!gemini.matches_response_model("google/gemini-decision-2-202612150"));
    assert!(!gemini.matches_response_model("google/gemini-decision-2-2026121a"));
    assert!(!gemini.matches_response_model("openai/google/gemini-decision-2"));
    assert!(!gemini.matches_response_model("gemini-decision-2"));

    let jev = providers::decision("openrouter:typesafe/jev-1.14").unwrap();
    assert!(jev.matches_response_model("typesafe/jev-1.14-20261014"));
    assert!(!jev.matches_response_model("typesafe/jev-1.16-20261216"));

    let go = providers::decision("gemini-decision-1").unwrap();
    assert!(go.matches_response_model("gemini-decision-1"));
    assert!(!go.matches_response_model("gemini-decision-1-20261111"));
    assert!(!go.matches_response_model("gemini-decision-2"));

    let or_embedding = providers::embedding("openrouter:google/gemini-embedding-2").unwrap();
    assert!(or_embedding.matches_response_model("google/gemini-embedding-2"));
    assert!(or_embedding.matches_response_model("gemini-embedding-2"));
    assert!(!or_embedding.matches_response_model("google/gemini-embedding-1"));
    assert!(!or_embedding.matches_response_model("gemini-embedding-1"));
    assert!(!or_embedding.matches_response_model("openrouter:google/gemini-embedding-2"));

    for (key, canonical) in [
        ("openrouter:google/gemini-embedding-2", "gemini-embedding-2"),
        (
            "openrouter:qwen/qwen3-embedding-8b",
            "Qwen/Qwen3-Embedding-8B",
        ),
        (
            "openrouter:openai/text-embedding-3-small",
            "text-embedding-3-small",
        ),
        (
            "openrouter:openai/text-embedding-3-large",
            "text-embedding-3-large",
        ),
    ] {
        let spec = providers::embedding(key).unwrap();
        assert!(spec.matches_response_model(canonical), "{key}");
        assert!(spec.matches_response_model(&spec.remote_id), "{key}");
        assert!(!spec.matches_response_model("wrong/model"), "{key}");
    }

    let go_embedding = providers::embedding("gemini-embedding-2").unwrap();
    assert!(go_embedding.matches_response_model("gemini-embedding-2"));
    assert!(!go_embedding.matches_response_model("other/gemini-embedding-2"));
}

#[test]
fn registry_validates_embedding_dimensions() {
    let or_gemini = providers::embedding("openrouter:google/gemini-embedding-2").unwrap();
    for size in [768, 1536, 3072] {
        assert_eq!(
            or_gemini.requested_dimensions(Some(size)).unwrap(),
            Some(size)
        );
    }
    for bad in [None, Some(1024), Some(4096)] {
        let error = or_gemini.requested_dimensions(bad).unwrap_err();
        assert!(error.contains("OpenRouter Gemini Embedding 2"), "{error}");
    }

    let or_qwen = providers::embedding("openrouter:qwen/qwen3-embedding-8b").unwrap();
    assert_eq!(or_qwen.requested_dimensions(None).unwrap(), None);
    for bad in [Some(1024), Some(4096)] {
        let error = or_qwen.requested_dimensions(bad).unwrap_err();
        assert!(error.contains("OpenRouter Qwen3 Embedding 8B"), "{error}");
        assert!(error.contains("dimensions"), "{error}");
    }

    let or_small = providers::embedding("openrouter:openai/text-embedding-3-small").unwrap();
    for size in [512, 1536] {
        assert_eq!(
            or_small.requested_dimensions(Some(size)).unwrap(),
            Some(size)
        );
    }
    for bad in [None, Some(1), Some(1024)] {
        let error = or_small.requested_dimensions(bad).unwrap_err();
        assert!(
            error.contains("OpenRouter text-embedding-3-small"),
            "{error}"
        );
    }

    let or_large = providers::embedding("openrouter:openai/text-embedding-3-large").unwrap();
    for size in [1024, 3072] {
        assert_eq!(
            or_large.requested_dimensions(Some(size)).unwrap(),
            Some(size)
        );
    }
    for bad in [None, Some(512), Some(1536), Some(2048)] {
        let error = or_large.requested_dimensions(bad).unwrap_err();
        assert!(
            error.contains("OpenRouter text-embedding-3-large"),
            "{error}"
        );
    }

    // Go keeps its existing rules and error messages.
    let go_gemini = providers::embedding("gemini-embedding-2").unwrap();
    assert_eq!(
        go_gemini.requested_dimensions(Some(768)).unwrap(),
        Some(768)
    );
    assert_eq!(
        go_gemini.requested_dimensions(None).unwrap_err(),
        "Escolha 768, 1.536 ou 3.072 dimensões para Gemini Embedding 2."
    );
    assert!(go_gemini.requested_dimensions(Some(2048)).is_err());

    let go_qwen = providers::embedding("qwen3-embedding-8b").unwrap();
    assert_eq!(go_qwen.requested_dimensions(None).unwrap(), None);
    let error = go_qwen.requested_dimensions(Some(1024)).unwrap_err();
    assert!(error.starts_with("Qwen3 Embedding 8B"), "{error}");
    assert!(!error.contains("OpenRouter"), "{error}");

    let go_small = providers::embedding("text-embedding-3-small").unwrap();
    assert_eq!(go_small.requested_dimensions(Some(1)).unwrap(), Some(1));
    assert_eq!(go_small.requested_dimensions(Some(512)).unwrap(), Some(512));
    assert_eq!(
        go_small.requested_dimensions(Some(1536)).unwrap(),
        Some(1536)
    );
    assert_eq!(
        go_small.requested_dimensions(Some(1537)).unwrap_err(),
        "Use de 1 a 1.536 dimensões para text-embedding-3-small."
    );
    assert!(go_small.requested_dimensions(None).is_err());
}

#[test]
fn reads_only_the_explicit_go_key() {
    let key = "OPENCODE_GO_KEY";
    assert_eq!(extract_key("ENDPOINT_OPENCODE=https://invalid", key), None);
    assert_eq!(extract_key("OPENCODE_API_KEY=other", key), None);
    assert_eq!(extract_key("# OPENCODE_GO_KEY=ignored", key), None);
    assert_eq!(
        extract_key("export OPENCODE_GO_KEY='abc=123' # local", key),
        Some("abc=123")
    );
    assert_eq!(
        extract_key("\u{feff}OPENCODE_GO_KEY = abc # local", key),
        Some("abc")
    );
}

#[test]
fn extracts_each_provider_key_from_env_lines() {
    let go = Provider::Go.env_key();
    let openrouter = Provider::OpenRouter.env_key();
    assert_eq!(go, "OPENCODE_GO_KEY");
    assert_eq!(openrouter, "OPENROUTER_API_KEY");

    assert_eq!(
        extract_key("OPENCODE_GO_KEY=go-local-token", openrouter),
        None
    );
    assert_eq!(extract_key("OPENROUTER_API_KEY=or-local-token", go), None);
    assert_eq!(extract_key("OTHER_VARIABLE=ignored", go), None);
    assert_eq!(extract_key("OTHER_VARIABLE=ignored", openrouter), None);
    assert_eq!(
        extract_key("OPENCODE_GO_KEY=go-local-token # local", go),
        Some("go-local-token")
    );
    assert_eq!(
        extract_key(
            "export OPENROUTER_API_KEY=\"or-local-token\" # local",
            openrouter
        ),
        Some("or-local-token")
    );
    assert_eq!(
        extract_key("export OPENROUTER_API_KEY='or=token' # local", openrouter),
        Some("or=token")
    );
    assert_eq!(
        extract_key("OPENCODE_GO_KEY = 'go=token'", go),
        Some("go=token")
    );
    assert_eq!(
        extract_key(
            "\u{feff}OPENROUTER_API_KEY = or-local-token # local",
            openrouter
        ),
        Some("or-local-token")
    );
    assert_eq!(
        extract_key("  # OPENROUTER_API_KEY=ignored", openrouter),
        None
    );
    assert_eq!(extract_key("OPENROUTER_API_KEY=", openrouter), None);
}

#[test]
fn serializes_provider_origins_and_reads_auth_by_provider() {
    let auth = ProviderAuth {
        go: Some(Credential::new("go-local-token", "session").unwrap()),
        openrouter: Some(Credential::new("or-local-token", "OPENROUTER_API_KEY").unwrap()),
    };
    assert_eq!(
        auth.get(Provider::Go).map(|key| key.origin),
        Some("session")
    );
    assert_eq!(
        auth.get(Provider::OpenRouter).map(|key| key.origin),
        Some("OPENROUTER_API_KEY")
    );
    assert_eq!(
        serde_json::to_value(auth.origins()).unwrap(),
        json!({ "go": "session", "openrouter": "OPENROUTER_API_KEY" })
    );
    assert_eq!(
        serde_json::to_value(ProviderAuth::from_go(None).origins()).unwrap(),
        json!({ "go": null, "openrouter": null })
    );
}

#[test]
fn parses_openrouter_key_usage_and_window_limits() {
    let body = json!({
        "data": {
            "label": "local-test-label",
            "usage": 420.5,
            "limit": 500,
            "limit_remaining": 79.5,
            "limit_reset": "weekly",
            "usage_daily": 4.25,
            "usage_weekly": 93.46,
            "usage_monthly": 200,
            "is_free_tier": true,
            "byok_usage": 3,
            "effective_budget": {
                "resets_at": " 2027-01-04T00:00:00.000Z ",
                "other": true
            }
        }
    });
    let usage = decisions::parse_openrouter_usage(&body).unwrap();
    assert_eq!(usage.usage, 420.5);
    assert_eq!(usage.limit, Some(500.0));
    assert_eq!(usage.limit_remaining, Some(79.5));
    assert_eq!(usage.limit_reset, Some(decisions::LimitReset::Weekly));
    assert_eq!(usage.usage_daily, Some(4.25));
    assert_eq!(usage.usage_weekly, Some(93.46));
    assert_eq!(usage.usage_monthly, Some(200.0));
    assert!(usage.is_free_tier);
    assert_eq!(
        usage.budget_resets_at.as_deref(),
        Some("2027-01-04T00:00:00.000Z")
    );
    assert_eq!(
        serde_json::to_value(&usage).unwrap(),
        json!({
            "usage": 420.5,
            "limit": 500.0,
            "limitRemaining": 79.5,
            "limitReset": "weekly",
            "usageDaily": 4.25,
            "usageWeekly": 93.46,
            "usageMonthly": 200.0,
            "isFreeTier": true,
            "budgetResetsAt": "2027-01-04T00:00:00.000Z"
        })
    );

    for (raw, expected) in [
        ("daily", decisions::LimitReset::Daily),
        ("weekly", decisions::LimitReset::Weekly),
        ("monthly", decisions::LimitReset::Monthly),
    ] {
        let parsed =
            decisions::parse_openrouter_usage(&json!({"data": {"usage": 1, "limit_reset": raw}}))
                .unwrap();
        assert_eq!(parsed.limit_reset, Some(expected));
        assert_eq!(
            serde_json::to_value(&parsed).unwrap()["limitReset"],
            json!(raw)
        );
    }

    let minimal = decisions::parse_openrouter_usage(&json!({
        "data": {
            "usage": 0,
            "limit": null,
            "limit_remaining": null,
            "limit_reset": null,
            "usage_daily": null,
            "usage_weekly": null,
            "usage_monthly": null,
            "is_free_tier": null,
            "effective_budget": null
        }
    }))
    .unwrap();
    assert_eq!(minimal.usage, 0.0);
    assert_eq!(minimal.limit, None);
    assert_eq!(minimal.limit_remaining, None);
    assert_eq!(minimal.limit_reset, None);
    assert_eq!(minimal.usage_daily, None);
    assert_eq!(minimal.usage_weekly, None);
    assert_eq!(minimal.usage_monthly, None);
    assert!(!minimal.is_free_tier);
    assert_eq!(minimal.budget_resets_at, None);
    assert_eq!(
        serde_json::to_value(&minimal).unwrap(),
        json!({
            "usage": 0.0,
            "limit": null,
            "limitRemaining": null,
            "limitReset": null,
            "usageDaily": null,
            "usageWeekly": null,
            "usageMonthly": null,
            "isFreeTier": false,
            "budgetResetsAt": null
        })
    );

    let blank_reset = decisions::parse_openrouter_usage(&json!({
        "data": {"usage": 2, "effective_budget": {"resets_at": "   "}}
    }))
    .unwrap();
    assert_eq!(blank_reset.budget_resets_at, None);
}

#[test]
fn rejects_malformed_openrouter_key_usage() {
    let cases = [
        json!({}),
        json!({"data": null}),
        json!({"data": []}),
        json!({"data": "unexpected"}),
        json!({"data": {}}),
        json!({"data": {"usage": null}}),
        json!({"data": {"usage": "1"}}),
        json!({"data": {"usage": true}}),
        json!({"data": {"usage": -0.01}}),
        json!({"data": {"usage": "NaN"}}),
        json!({"data": {"usage": "Infinity"}}),
        json!({"data": {"usage": 1, "limit": -1}}),
        json!({"data": {"usage": 1, "limit": "10"}}),
        json!({"data": {"usage": 1, "limit_remaining": -0.1}}),
        json!({"data": {"usage": 1, "limit_remaining": "NaN"}}),
        json!({"data": {"usage": 1, "usage_daily": -1}}),
        json!({"data": {"usage": 1, "usage_weekly": "1"}}),
        json!({"data": {"usage": 1, "usage_monthly": false}}),
        json!({"data": {"usage": 1, "limit_reset": "yearly"}}),
        json!({"data": {"usage": 1, "limit_reset": "Weekly"}}),
        json!({"data": {"usage": 1, "limit_reset": 5}}),
        json!({"data": {"usage": 1, "is_free_tier": "true"}}),
        json!({"data": {"usage": 1, "is_free_tier": 1}}),
        json!({"data": {"usage": 1, "effective_budget": "soon"}}),
        json!({"data": {"usage": 1, "effective_budget": {"resets_at": 42}}}),
        json!({"data": {"usage": 1, "effective_budget": {"resets_at": ["soon"]}}}),
    ];
    let expected = tr(
        "O OpenRouter retornou um formato de uso inesperado.",
        "OpenRouter returned an unexpected usage format.",
    );
    for body in cases {
        let error = decisions::parse_openrouter_usage(&body).unwrap_err();
        assert_eq!(error, expected, "payload: {body}");
    }
}

#[test]
fn key_status_serializes_tagged_provider_shapes() {
    let go = decisions::KeyStatus::Go {
        meters: decisions::parse_go_usage(&usage_sample()).unwrap(),
    };
    let go_value = serde_json::to_value(&go).unwrap();
    assert_eq!(go_value["provider"], json!("go"));
    assert_eq!(go_value["rolling"]["status"], json!("ok"));
    assert_eq!(go_value["rolling"]["percent"], json!(30.0));
    assert_eq!(go_value["weekly"]["status"], json!("rate-limited"));
    assert_eq!(go_value["monthly"]["percent"], json!(50.5));
    assert!(go_value.get("usage").is_none());

    let openrouter = decisions::KeyStatus::OpenRouter {
        usage: decisions::parse_openrouter_usage(&json!({
            "data": {"usage": 1.5, "limit": 10, "limit_reset": "daily"}
        }))
        .unwrap(),
    };
    let or_value = serde_json::to_value(&openrouter).unwrap();
    assert_eq!(or_value["provider"], json!("openrouter"));
    assert_eq!(or_value["usage"], json!(1.5));
    assert_eq!(or_value["limit"], json!(10.0));
    assert_eq!(or_value["limitRemaining"], Value::Null);
    assert_eq!(or_value["limitReset"], json!("daily"));
    assert_eq!(or_value["usageDaily"], Value::Null);
    assert_eq!(or_value["usageWeekly"], Value::Null);
    assert_eq!(or_value["usageMonthly"], Value::Null);
    assert_eq!(or_value["isFreeTier"], json!(false));
    assert_eq!(or_value["budgetResetsAt"], Value::Null);
    assert!(or_value.get("rolling").is_none());
}

fn embedding_input() -> Vec<String> {
    vec!["consulta".into(), "texto".into()]
}

fn embedding_spec(key: &str) -> &'static providers::EmbeddingSpec {
    providers::embedding(key).expect("embedding spec")
}

#[test]
fn embeddings_validate_specs_inputs_and_vectors() {
    let go_gemini = embedding_spec("gemini-embedding-2");
    assert_eq!(go_gemini.remote_id, "gemini-embedding-2");
    assert_eq!(
        embedding_spec("qwen3-embedding-8b").remote_id,
        "qwen3-embedding-8b"
    );
    assert_eq!(
        embedding_spec("text-embedding-3-small").remote_id,
        "text-embedding-3-small"
    );
    assert!(providers::embedding("outro").is_none());

    let gemini = embeddings::embedding_body(go_gemini, embedding_input(), Some(768)).unwrap();
    assert_eq!(gemini["model"], "gemini-embedding-2");
    assert_eq!(gemini["dimensions"], 768);
    assert_eq!(gemini["encoding_format"], "float");
    assert_eq!(gemini["input"][0], "consulta");
    assert!(embeddings::embedding_body(go_gemini, embedding_input(), Some(2048)).is_err());
    assert!(embeddings::embedding_body(go_gemini, embedding_input(), None).is_err());

    let go_small = embedding_spec("text-embedding-3-small");
    let openai = embeddings::embedding_body(go_small, embedding_input(), Some(512)).unwrap();
    assert_eq!(openai["model"], "text-embedding-3-small");
    assert_eq!(openai["dimensions"], 512);
    let openai1536 = embeddings::embedding_body(go_small, embedding_input(), Some(1536)).unwrap();
    assert_eq!(openai1536["dimensions"], 1536);
    assert!(embeddings::embedding_body(go_small, embedding_input(), Some(1537)).is_err());

    let go_qwen = embedding_spec("qwen3-embedding-8b");
    let qwen = embeddings::embedding_body(go_qwen, embedding_input(), None).unwrap();
    assert_eq!(qwen["model"], "qwen3-embedding-8b");
    assert!(qwen.get("dimensions").is_none());
    assert!(embeddings::embedding_body(go_qwen, embedding_input(), Some(1024)).is_err());

    let invalid_inputs: [Vec<String>; 5] = [
        vec!["consulta".to_owned()],
        (0..10).map(|index| format!("texto {index}")).collect(),
        vec!["consulta".to_owned(), " ".to_owned()],
        vec!["consulta".to_owned(), "a".repeat(8193)],
        Vec::new(),
    ];
    for input in invalid_inputs {
        assert!(embeddings::embedding_body(go_gemini, input, Some(768)).is_err());
    }

    let spec = embedding_spec("gemini-embedding-2");
    let response = json!({"data":[
        {"index":1,"embedding":[0.0,1.0]},
        {"index":0,"embedding":[1.0,0.0]}
    ]});
    assert_eq!(
        embeddings::decode_vectors(&response, 2, spec).unwrap(),
        (vec![vec![1.0, 0.0], vec![0.0, 1.0]], 2)
    );
    let mut duplicate = response.clone();
    duplicate["data"][1]["index"] = json!(1);
    let duplicate_error = embeddings::decode_vectors(&duplicate, 2, spec).unwrap_err();
    assert_eq!(
        duplicate_error,
        tr(
            "O Go devolveu vetores com formato ou dimensões inesperados.",
            "Go returned vectors with unexpected format or dimensions."
        )
    );
    let mut zero = response.clone();
    zero["data"][1] = json!({"index":0,"embedding":[0,0]});
    let zero_error = embeddings::decode_vectors(&zero, 2, spec).unwrap_err();
    assert_eq!(
        zero_error,
        tr(
            "O Go devolveu um vetor nulo. Não foi possível comparar por cosseno.",
            "Go returned a zero vector. Could not compare by cosine."
        )
    );
    let mut mixed = response.clone();
    mixed["data"][1]["embedding"] = json!([1.0]);
    assert!(embeddings::decode_vectors(&mixed, 2, spec).is_err());
    assert!(embeddings::decode_vectors(&response, 3, spec).is_err());
    let mut string_embedding = response.clone();
    string_embedding["data"][0]["embedding"] = json!("AQID");
    assert!(embeddings::decode_vectors(&string_embedding, 2, spec).is_err());
    let mut wide_a = vec![0.0_f64; 3073];
    wide_a[0] = 1.0;
    let mut wide_b = vec![0.0_f64; 3073];
    wide_b[1] = 1.0;
    let too_wide = json!({"data": [
        {"index":0,"embedding":wide_a},
        {"index":1,"embedding":wide_b}
    ]});
    assert!(embeddings::decode_vectors(&too_wide, 2, spec).is_err());
    let mut missing = response.clone();
    missing["data"] = json!([{"index":1,"embedding":[0.0,1.0]}]);
    assert!(embeddings::decode_vectors(&missing, 2, spec).is_err());

    let or_spec = embedding_spec("openrouter:google/gemini-embedding-2");
    assert_eq!(
        embeddings::decode_vectors(&duplicate, 2, or_spec).unwrap_err(),
        tr(
            "O OpenRouter devolveu vetores com formato ou dimensões inesperados.",
            "OpenRouter returned vectors with unexpected format or dimensions."
        )
    );
    assert_eq!(
        embeddings::decode_vectors(&zero, 2, or_spec).unwrap_err(),
        tr(
            "O OpenRouter devolveu um vetor nulo. Não foi possível comparar por cosseno.",
            "OpenRouter returned a zero vector. Could not compare by cosine."
        )
    );
}

#[test]
fn openrouter_embedding_bodies_use_remote_ids_and_dimensions() {
    let gemini = embedding_spec("openrouter:google/gemini-embedding-2");
    for size in [768, 1536, 3072] {
        let body = embeddings::embedding_body(gemini, embedding_input(), Some(size)).unwrap();
        assert_eq!(body["model"], "google/gemini-embedding-2");
        assert_eq!(body["dimensions"], size);
        assert_eq!(body["encoding_format"], "float");
        assert_eq!(body["input"], json!(["consulta", "texto"]));
    }
    for bad in [None, Some(512), Some(2048)] {
        assert!(embeddings::embedding_body(gemini, embedding_input(), bad).is_err());
    }

    let qwen = embedding_spec("openrouter:qwen/qwen3-embedding-8b");
    let body = embeddings::embedding_body(qwen, embedding_input(), None).unwrap();
    assert_eq!(body["model"], "qwen/qwen3-embedding-8b");
    assert!(body.get("dimensions").is_none());
    assert!(embeddings::embedding_body(qwen, embedding_input(), Some(1024)).is_err());

    let small = embedding_spec("openrouter:openai/text-embedding-3-small");
    let body = embeddings::embedding_body(small, embedding_input(), Some(512)).unwrap();
    assert_eq!(body["model"], "openai/text-embedding-3-small");
    assert_eq!(body["dimensions"], 512);
    let body = embeddings::embedding_body(small, embedding_input(), Some(1536)).unwrap();
    assert_eq!(body["dimensions"], 1536);
    for bad in [None, Some(1), Some(1024)] {
        assert!(embeddings::embedding_body(small, embedding_input(), bad).is_err());
    }

    let large = embedding_spec("openrouter:openai/text-embedding-3-large");
    for size in [1024, 3072] {
        let body = embeddings::embedding_body(large, embedding_input(), Some(size)).unwrap();
        assert_eq!(body["model"], "openai/text-embedding-3-large");
        assert_eq!(body["dimensions"], size);
    }
    for bad in [None, Some(512), Some(1536), Some(2048)] {
        assert!(embeddings::embedding_body(large, embedding_input(), bad).is_err());
    }

    for input in [
        vec!["consulta".to_owned()],
        (0..10).map(|index| format!("texto {index}")).collect(),
        vec!["consulta".to_owned(), " ".to_owned()],
        vec!["consulta".to_owned(), "a".repeat(8193)],
    ] {
        assert!(embeddings::embedding_body(gemini, input, Some(768)).is_err());
    }
}

fn embedding_reply_with(model: Option<&str>) -> Value {
    let mut reply = json!({
        "id": "gen-embedding-1",
        "data": [
            {"index": 1, "embedding": [0.0, 1.0]},
            {"index": 0, "embedding": [1.0, 0.0]}
        ],
        "usage": {
            "prompt_tokens": 12,
            "total_tokens": 12,
            "cost": 0.000042,
            "input_tokens_details": {"text_tokens": 12}
        }
    });
    if let Some(model) = model {
        reply["model"] = json!(model);
    }
    reply
}

#[tokio::test]
async fn openrouter_embedding_decoding_checks_model_dated_slug_and_usage() {
    let spec = embedding_spec("openrouter:google/gemini-embedding-2");
    let expected_body = json!({
        "model": "google/gemini-embedding-2",
        "input": ["consulta", "texto"],
        "encoding_format": "float",
        "dimensions": 768
    });
    let expected_usage = json!({
        "prompt_tokens": 12,
        "total_tokens": 12,
        "cost": 0.000042,
        "input_tokens_details": {"text_tokens": 12}
    });
    let service = openrouter_client("local-test-only");

    for (id, model) in [
        ("canonical", "google/gemini-embedding-2"),
        ("dated", "google/gemini-embedding-2-20261215"),
        ("upstream-short", "gemini-embedding-2"),
    ] {
        let (url, server) = endpoint_for(
            200,
            embedding_reply_with(Some(model)),
            "/embeddings",
            expected_body.clone(),
            "local-test-only",
        );
        let output = embeddings::embed_at(
            &service,
            id.to_owned(),
            embedding_input(),
            spec,
            Some(768),
            &url,
        )
        .await
        .unwrap();
        server.join().unwrap();
        assert_eq!(output.vectors, vec![vec![1.0, 0.0], vec![0.0, 1.0]]);
        assert_eq!(output.dimensions, 2);
        assert_eq!(output.usage, Some(expected_usage.clone()));
    }

    for (id, model) in [
        ("mismatch", Some("google/gemini-embedding-1")),
        ("upstream-mismatch", Some("gemini-embedding-1")),
        ("malformed-date", Some("google/gemini-embedding-2-2026121")),
        ("missing", None),
    ] {
        let (url, server) = endpoint_for(
            200,
            embedding_reply_with(model),
            "/embeddings",
            expected_body.clone(),
            "local-test-only",
        );
        let error = embeddings::embed_at(
            &service,
            id.to_owned(),
            embedding_input(),
            spec,
            Some(768),
            &url,
        )
        .await
        .unwrap_err();
        server.join().unwrap();
        assert_eq!(
            error,
            tr(
                "O OpenRouter respondeu com um modelo de embedding diferente do solicitado.",
                "OpenRouter responded with a different embedding model than requested."
            ),
            "{id}"
        );
    }

    let mut non_string = embedding_reply_with(None);
    non_string["model"] = json!(42);
    let (url, server) = endpoint_for(
        200,
        non_string,
        "/embeddings",
        expected_body.clone(),
        "local-test-only",
    );
    let error = embeddings::embed_at(
        &service,
        "non-string".into(),
        embedding_input(),
        spec,
        Some(768),
        &url,
    )
    .await
    .unwrap_err();
    server.join().unwrap();
    assert_eq!(
        error,
        tr(
            "O OpenRouter respondeu com um modelo de embedding diferente do solicitado.",
            "OpenRouter responded with a different embedding model than requested."
        )
    );

    let invalid = json!({"model": "google/gemini-embedding-2", "data": "AQID"});
    let (url, server) = endpoint_for(
        200,
        invalid,
        "/embeddings",
        expected_body.clone(),
        "local-test-only",
    );
    let error = embeddings::embed_at(
        &service,
        "invalid".into(),
        embedding_input(),
        spec,
        Some(768),
        &url,
    )
    .await
    .unwrap_err();
    server.join().unwrap();
    assert_eq!(
        error,
        tr(
            "O OpenRouter devolveu vetores com formato ou dimensões inesperados.",
            "OpenRouter returned vectors with unexpected format or dimensions."
        )
    );
}

#[tokio::test]
async fn go_embedding_keeps_optional_model_match_and_usage() {
    let spec = embedding_spec("gemini-embedding-2");
    let expected_body = json!({
        "model": "gemini-embedding-2",
        "input": ["consulta", "texto"],
        "encoding_format": "float",
        "dimensions": 768
    });
    let service = client();

    for (id, model) in [("matching", Some("gemini-embedding-2")), ("missing", None)] {
        let (url, server) = endpoint_for(
            200,
            embedding_reply_with(model),
            "/embeddings",
            expected_body.clone(),
            "local-test-only",
        );
        let output = embeddings::embed_at(
            &service,
            id.to_owned(),
            embedding_input(),
            spec,
            Some(768),
            &url,
        )
        .await
        .unwrap();
        server.join().unwrap();
        assert_eq!(output.vectors, vec![vec![1.0, 0.0], vec![0.0, 1.0]]);
        assert_eq!(output.usage.unwrap()["cost"], json!(0.000042));
    }

    let (url, server) = endpoint_for(
        200,
        embedding_reply_with(Some("gemini-embedding-1")),
        "/embeddings",
        expected_body,
        "local-test-only",
    );
    let error = embeddings::embed_at(
        &service,
        "mismatch".into(),
        embedding_input(),
        spec,
        Some(768),
        &url,
    )
    .await
    .unwrap_err();
    server.join().unwrap();
    assert_eq!(
        error,
        tr(
            "O Go respondeu com um modelo de embedding diferente do solicitado.",
            "Go responded with a different embedding model than requested."
        )
    );
}

#[tokio::test]
#[ignore = "Envia consultas e trechos sintéticos e usa a cota do Go"]
async fn live_embeddings() {
    let service = Service::new(
        go_client(),
        ProviderAuth::from_go(Credential::local(Provider::Go)),
    );
    for (model, dimensions) in [
        ("gemini-embedding-2", Some(768)),
        ("gemini-embedding-2", Some(1536)),
        ("gemini-embedding-2", Some(3072)),
        ("text-embedding-3-small", Some(512)),
        ("text-embedding-3-small", Some(1536)),
        ("qwen3-embedding-8b", None),
    ] {
        let spec = providers::embedding(model).unwrap();
        let reply = embeddings::embed(
            &service,
            format!("embed-{}", system_time_suffix()),
            vec![
                "How to get a refund for a duplicate payment?".into(),
                "A duplicate credit card payment can be reversed by billing support.".into(),
                "A blue square moves from left to right.".into(),
            ],
            spec,
            dimensions,
        )
        .await
        .unwrap();
        assert_eq!(reply.vectors.len(), 3);
        assert_eq!(reply.vectors[0].len(), reply.dimensions);
        let query = &reply.vectors[0];
        let cosine = |item: &[f64]| {
            let length = |v: &[f64]| v.iter().map(|f| f * f).sum::<f64>().sqrt();
            query.iter().zip(item).map(|(l, r)| l * r).sum::<f64>() / (length(query) * length(item))
        };
        let relevant = cosine(&reply.vectors[1]);
        let unrelated = cosine(&reply.vectors[2]);
        println!(
            "{} · {} dimensões · {} ms · cossenos {relevant:.4} / {unrelated:.4}",
            spec.key, reply.dimensions, reply.duration_ms
        );
        assert!(relevant > unrelated);
    }
}

fn system_time_suffix() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or(0)
}

#[tokio::test]
#[ignore = "Envia os arquivos sintéticos incluídos no laboratório e usa a cota do Go"]
async fn live_multimodal_cases() {
    use base64::prelude::*;
    let cases: Value = serde_json::from_str(include_str!("../../fixtures/decisions.json")).unwrap();
    let service = Service::new(
        go_client(),
        ProviderAuth::from_go(Credential::local(Provider::Go)),
    );
    let mut failures = Vec::new();
    for case in cases.as_array().unwrap() {
        let id = case["id"].as_str().unwrap();
        let mut input = vec![json!({"type":"text","text":case["text"]})];
        for name in case["files"].as_array().unwrap() {
            let (kind, mime, bytes): (&str, &str, &[u8]) = match name.as_str().unwrap() {
                "triangulo.png" => (
                    "image",
                    "image/png",
                    include_bytes!("../../fixtures/media/triangulo.png"),
                ),
                "codigo.wav" => (
                    "audio",
                    "audio/wav",
                    include_bytes!("../../fixtures/media/codigo.wav"),
                ),
                "quadrado.mp4" => (
                    "video",
                    "video/mp4",
                    include_bytes!("../../fixtures/media/quadrado.mp4"),
                ),
                "inspecao.pdf" => (
                    "document",
                    "application/pdf",
                    include_bytes!("../../fixtures/media/inspecao.pdf"),
                ),
                _ => panic!("Arquivo desconhecido"),
            };
            input.push(json!({"type":kind,"mime_type":mime,"data":BASE64_STANDARD.encode(bytes)}));
        }
        let request = body(json!({"model":MODEL,"input":input,"questions":case["questions"]}));
        let output = match service
            .execute_decision(id.to_owned(), providers::decision(MODEL).unwrap(), request)
            .await
        {
            Ok(output) => output,
            Err(err) => {
                println!("{id}: {err}");
                failures.push(id);
                continue;
            }
        };
        let expected = case["expected"].as_object().unwrap();
        let hits = expected
            .iter()
            .filter(|(key, expected)| {
                let answer = &output.response["answers"][key.as_str()];
                if let Some(desired) = expected.as_bool() {
                    return answer["noul"]
                        .as_f64()
                        .is_some_and(|p| if desired { p > 0.5 } else { p < 0.5 });
                }
                if expected.is_string() {
                    return &answer["choice"] == *expected;
                }
                let Some(values) = answer["probabilities"].as_object() else {
                    return false;
                };
                let level = expected.to_string();
                values
                    .get(&level)
                    .and_then(Value::as_f64)
                    .is_some_and(|target| {
                        target > 0.0
                            && values.iter().all(|(key, value)| {
                                key == &level || value.as_f64().is_some_and(|other| other < target)
                            })
                    })
            })
            .count();
        println!(
            "{id}: {hits}/{} resultados esperados em {} ms",
            expected.len(),
            output.duration_ms
        );
        if hits != expected.len() {
            failures.push(id);
        }
    }
    assert!(failures.is_empty(), "Casos fora do esperado: {failures:?}");
}

#[tokio::test]
#[ignore = "Envia uma pergunta de programação por modelo e usa a cota do Go"]
async fn live_text_chat() {
    use crate::chat::{Message, Role, generate};
    let key = Credential::local(Provider::Go).expect("Configure OPENCODE_GO_KEY para este teste.");
    let service = Service::new(go_client(), ProviderAuth::from_go(Some(key)));
    for model in [
        "glm-5.3-flash",
        "mimo-v2.6-flash",
        "kimi-k3",
        "kimi-k3.1-pro",
        "deepseek-v4.1-flash",
    ] {
        let reply = generate(
            &service,
            model.into(),
            "0f9a388f-533c-45fc-9b8f-d35b2536937a".into(),
            model.into(),
            vec![Message {
                role: Role::User,
                content: "Em Rust, qual método retorna o tamanho de um Vec? Responda em uma linha."
                    .into(),
            }],
        )
        .await
        .unwrap_or_else(|e| panic!("{model}: {e}"));
        assert!(!reply.text.is_empty());
        println!(
            "{model}: {} ms, {} caracteres de resposta.",
            reply.duration_ms,
            reply.text.chars().count()
        );
    }
}

#[tokio::test]
#[ignore = "Usa a cota do Go com uma pergunta sintética"]
async fn live_qwen_messages() {
    use crate::chat::{Message, Role, generate};
    let service = Service::new(
        go_client(),
        ProviderAuth::from_go(Credential::local(Provider::Go)),
    );
    let reply = generate(
        &service,
        "qwen".into(),
        "2bde3a05-194b-43aa-94c2-ac513e1a344a".into(),
        "qwen3.8-flash".into(),
        vec![Message {
            role: Role::User,
            content: "What does Vec::len() return in Rust? One sentence.".into(),
        }],
    )
    .await
    .unwrap();
    assert!(!reply.text.is_empty());
    println!(
        "Qwen 3.8 Flash · {} ms · {} caracteres",
        reply.duration_ms,
        reply.text.chars().count()
    );
}

#[tokio::test]
#[ignore = "Envia uma requisição real e usa a cota do Go"]
async fn live_go() {
    let key = Credential::local(Provider::Go).expect("Configure OPENCODE_GO_KEY para este teste.");
    let service = Service::new(go_client(), ProviderAuth::from_go(Some(key)));
    let output = service
        .execute_decision(
            "live".into(),
            providers::decision(MODEL).unwrap(),
            body(sample()),
        )
        .await
        .unwrap();
    let response = &output.response;
    println!(
        "modelo={} duração={}ms tokens={} tipos={}/{}/{} cobrança={}",
        response["model"],
        output.duration_ms,
        response["usage"]["input_tokens"],
        response["answers"]["equipe"]["type"],
        response["answers"]["urgente"]["type"],
        response["answers"]["impacto"]["type"],
        response["usage"]["opencode"]["billing_source"]
    );
    assert!(response["answers"]["equipe"]["choice"].is_string());
    assert!(response["answers"]["urgente"]["noul"].is_number());
    assert!(response["answers"]["impacto"]["score"].is_number());
    assert_eq!(response["model"], MODEL);
    assert_eq!(response["usage"]["opencode"]["billing_source"], "go");
}

#[tokio::test]
#[ignore = "Envia somente o ícone público do app como mídia e usa a cota do Go"]
async fn live_image() {
    use base64::prelude::*;
    let key = Credential::local(Provider::Go).expect("Configure OPENCODE_GO_KEY para este teste.");
    let image = BASE64_STANDARD.encode(include_bytes!("../icons/128x128.png"));
    let request = json!({
        "model": MODEL,
        "input": [
            {"type":"text","text":"Observe a imagem do ícone."},
            {"type":"image","mime_type":"image/png","data":image}
        ],
        "questions":{"icone":{"type":"noul","instructions":"A imagem contém formas geométricas?"}}
    });
    let output = Service::new(go_client(), ProviderAuth::from_go(Some(key)))
        .execute_decision(
            "image".into(),
            providers::decision(MODEL).unwrap(),
            body(request),
        )
        .await
        .unwrap();
    assert_eq!(output.response["model"], MODEL);
    assert!(output.response["answers"]["icone"]["noul"].is_number());
    assert_eq!(output.response["usage"]["opencode"]["billing_source"], "go");
    println!("PNG aceito pelo Go em {} ms.", output.duration_ms);
}

fn body(v: Value) -> DecisionBody {
    serde_json::from_value::<Decision>(v)
        .unwrap()
        .for_go()
        .unwrap()
}

fn answer() -> Value {
    json!({"answers":{
        "equipe":{"type":"choice","choice":"Cobranças","probabilities":{"Técnica":0.1,"Cobranças":0.9},"confidence":0.9},
        "impacto":{"type":"score","score":1.1,"probabilities":{"0":0.1,"1":0.7,"2":0.2},"confidence":0.64},
        "urgente":{"type":"noul","noul":0.004}
    },"usage":{"input_tokens":89,"output_tokens":0}})
}

#[test]
fn go_only_and_no_chat_envelope() {
    assert_eq!(
        GO_ENDPOINT,
        "https://opencode.ai/inference/go/systemone/v1/systemone"
    );
    assert_eq!(GO_USAGE, "https://opencode.ai/inference/go/v1/usage");
    let v = sample();
    assert_eq!(
        serde_json::to_value(body(v.clone())).unwrap(),
        json!({
            "model":"gemini-decision-2","state":v["input"],"questions":v["questions"]
        })
    );
}

#[test]
fn multimedia_matches_system_one_state() {
    let mut v = sample();
    v["input"] = json!([
        {"type":"text","text":"Mensagem"},
        {"type":"image","mime_type":"image/png","data":"eA=="},
        {"type":"document","mime_type":"application/pdf","data":"eA=="},
        {"type":"audio","mime_type":"audio/wav","data":"eA=="},
        {"type":"video","mime_type":"video/mp4","data":"eA=="}
    ]);
    assert_eq!(
        body(v).state,
        json!([
            "Mensagem",
            {"type":"image_url","image_url":{"url":"data:image/png;base64,eA=="}},
            {"type":"file","file":{"file_data":"data:application/pdf;base64,eA=="}},
            {"type":"input_audio","input_audio":{"format":"wav","data":"eA=="}},
            {"type":"video_url","video_url":{"url":"data:video/mp4;base64,eA=="}}
        ])
    );
}

#[test]
fn validation_rejects_invalid_requests_before_io() {
    for (field, value) in [
        ("model", json!("modelo-inexistente")),
        ("input", json!(" ")),
        (
            "input",
            json!([{"type":"image","mime_type":"image/png","data":"a=b="}]),
        ),
        (
            "input",
            json!([{"type":"image","uri":"https://example.org/1"}]),
        ),
        (
            "input",
            json!({"type":"image","mime_type":"video/mp4","data":"eA=="}),
        ),
        ("questions", json!({})),
        (
            "questions",
            json!({"id com espaço":{"type":"noul","instructions":"Sim?"}}),
        ),
        (
            "questions",
            json!({"a":{"type":"choice","instructions":"Qual?","criteria":{"A":""}}}),
        ),
        (
            "questions",
            json!({"a":{"type":"choice","instructions":"Qual?","criteria":{"A":""," B":""}}}),
        ),
        (
            "questions",
            json!({"a":{"type":"score","instructions":"Qual?","criteria":["Um",""]}}),
        ),
        (
            "questions",
            json!({"a":{"type":"noul","instructions":"Qual?","criteria":{"yes":""}}}),
        ),
    ] {
        let mut v = sample();
        v[field] = value;
        assert!(
            serde_json::from_value::<Decision>(v)
                .unwrap()
                .for_go()
                .is_err()
        );
    }
}

fn decision_request(model: &str, input: Value) -> Result<DecisionBody, &'static str> {
    let value = json!({
        "model": model,
        "input": input,
        "questions": sample()["questions"]
    });
    serde_json::from_value::<Decision>(value).unwrap().for_go()
}

fn media_input(parts: Vec<Value>) -> Value {
    let mut input = vec![json!({"type":"text","text":"Entrada"})];
    input.extend(parts);
    Value::Array(input)
}

fn media_part(kind: &str, mime: &str) -> Value {
    json!({"type":kind,"mime_type":mime,"data":"eA=="})
}

#[test]
fn decision_models_and_media_capabilities() {
    for model in ["gemini-decision-2", "gemini-decision-1"] {
        let input = media_input(vec![
            media_part("image", "image/heic"),
            media_part("audio", "audio/wav"),
            media_part("video", "video/mp4"),
            media_part("document", "application/pdf"),
        ]);
        assert_eq!(decision_request(model, input).unwrap().model, model);
    }
    for model in ["jev-1.16", "jev-1.14"] {
        for mime in ["image/png", "image/jpeg"] {
            assert!(decision_request(model, media_input(vec![media_part("image", mime)])).is_ok());
        }
        for mime in ["image/webp", "image/gif", "image/heic"] {
            assert!(decision_request(model, media_input(vec![media_part("image", mime)])).is_err());
        }
        assert!(
            decision_request(model, media_input(vec![media_part("audio", "audio/wav")])).is_err()
        );
        assert_eq!(
            decision_request(model, json!("Somente texto"))
                .unwrap()
                .state,
            "Somente texto"
        );
    }
    for mime in ["image/png", "image/jpeg", "image/webp", "image/gif"] {
        assert!(
            decision_request(
                "gpt-6-luna-decision",
                media_input(vec![media_part("image", mime)])
            )
            .is_ok()
        );
    }
    for mime in ["image/heic", "image/bmp", "image/tiff"] {
        assert!(
            decision_request(
                "gpt-6-luna-decision",
                media_input(vec![media_part("image", mime)])
            )
            .is_err()
        );
    }
    assert!(
        decision_request(
            "gpt-6-luna-decision",
            media_input(vec![media_part("document", "application/pdf")])
        )
        .is_err()
    );
    assert!(decision_request("modelo-inexistente", json!("Texto")).is_err());
    let extra = json!([
        {"type":"text","text":"Entrada"},
        {"type":"image","mime_type":"image/png","data":"eA==","uri":"https://example.org/x.png"}
    ]);
    assert!(decision_request("gemini-decision-2", extra).is_err());
}

#[test]
fn validates_response_model_and_refusal_message() {
    let body = decision_request("gemini-decision-1", json!("Entrada")).unwrap();
    let spec = providers::decision("gemini-decision-1").unwrap();
    let mut answer = answer();
    assert!(valid_response(&body, &answer, spec));
    answer["model"] = json!("gemini-decision-2");
    assert!(!valid_response(&body, &answer, spec));
    answer["model"] = json!("gemini-decision-1");
    assert!(valid_response(&body, &answer, spec));
    answer["answers"]["urgente"] = json!({"type":"refusal","message":42});
    assert!(!valid_response(&body, &answer, spec));
    answer["answers"]["urgente"] = json!({"type":"refusal"});
    assert!(valid_response(&body, &answer, spec));
}

#[test]
fn accepts_full_decision_2_probability_range_and_refusals() {
    let b = body(sample());
    let spec = providers::decision(MODEL).unwrap();
    let mut a = answer();
    for p in [0.0, 0.004, 0.5, 0.997, 1.0] {
        a["answers"]["urgente"]["noul"] = json!(p);
        assert!(valid_response(&b, &a, spec));
    }
    a["answers"]["urgente"] = json!({"type":"refusal","message":"Sem resultado."});
    assert!(valid_response(&b, &a, spec));
    a["answers"]["impacto"]["probabilities"]["9"] = json!(0.45);
    assert!(!valid_response(&b, &a, spec));
    assert!(!valid_response(&b, &json!({"answers":{}}), spec));
}

fn openrouter_scenario(model: &str, input: Value) -> Value {
    json!({
        "model": model,
        "input": input,
        "questions": {
            "urgente": {
                "type": "noul",
                "instructions": "É urgente?",
                "criteria": {
                    "true_description": "Há risco imediato.",
                    "false_description": "Não há risco."
                }
            },
            "equipe": {
                "type": "choice",
                "instructions": "Qual equipe atende?",
                "criteria": {"Cobranças":"", "Técnica":""}
            },
            "impacto": {
                "type": "score",
                "instructions": "Qual o impacto?",
                "criteria": ["Baixo", "Médio", "Alto"]
            }
        }
    })
}

fn decision_from(value: Value) -> Decision {
    serde_json::from_value::<Decision>(value).unwrap()
}

fn openrouter_answer(model: &str) -> Value {
    json!({
        "id": "gen-123",
        "provider": "Google",
        "model": model,
        "answers": {
            "urgente": {"type":"refusal"},
            "equipe": {"type":"choice","choice":"Cobranças","probabilities":{"Técnica":0.1,"Cobranças":0.9},"confidence":0.9},
            "impacto": {"type":"score","score":1.1,"probabilities":{"0":0.1,"1":0.7,"2":0.2},"confidence":0.64}
        },
        "usage": {"cost": 0.0012, "total_tokens": 42},
        "annotations": [{"type":"url_citation"}],
        "cost_details": {"upstream_inference_cost": 0.0005},
        "is_byok": false
    })
}

#[test]
fn openrouter_decision_adapts_state_media_and_noul_criteria() {
    let spec = providers::decision("openrouter:google/gemini-decision-2").unwrap();
    let model = "openrouter:google/gemini-decision-2";
    let body = decision_from(openrouter_scenario(model, json!("Texto apenas")))
        .for_model(spec)
        .unwrap();
    assert_eq!(body.model, "google/gemini-decision-2");
    assert_eq!(body.state, json!("Texto apenas"));
    assert_eq!(
        serde_json::to_value(&body.questions).unwrap(),
        json!({
            "urgente": {
                "type": "noul",
                "instructions": "É urgente?",
                "criteria": {"true": "Há risco imediato.", "false": "Não há risco."}
            },
            "equipe": {
                "type": "choice",
                "instructions": "Qual equipe atende?",
                "criteria": {"Cobranças": "", "Técnica": ""}
            },
            "impacto": {
                "type": "score",
                "instructions": "Qual o impacto?",
                "criteria": ["Baixo", "Médio", "Alto"]
            }
        })
    );

    let mut partial = openrouter_scenario(model, json!("Texto"));
    partial["questions"] = json!({
        "urgente": {
            "type": "noul",
            "instructions": "É urgente?",
            "criteria": {"true_description": "Só verdadeiro."}
        }
    });
    let body = decision_from(partial).for_model(spec).unwrap();
    assert_eq!(
        serde_json::to_value(&body.questions).unwrap(),
        json!({
            "urgente": {
                "type": "noul",
                "instructions": "É urgente?",
                "criteria": {"true": "Só verdadeiro."}
            }
        })
    );

    let media = json!([
        {"type":"text","text":"Mensagem"},
        {"type":"image","mime_type":"image/png","data":"eA=="},
        {"type":"audio","mime_type":"audio/wav","data":"eA=="},
        {"type":"document","mime_type":"application/pdf","data":"eA=="},
        {"type":"video","mime_type":"video/mp4","data":"eA=="}
    ]);
    let body = decision_from(openrouter_scenario(model, media))
        .for_model(spec)
        .unwrap();
    assert_eq!(
        body.state,
        json!([
            "Mensagem",
            {"type":"image_url","image_url":{"url":"data:image/png;base64,eA=="}},
            {"type":"input_audio","input_audio":{"data":"eA==","format":"wav"}},
            {"type":"file","file":{"file_data":"data:application/pdf;base64,eA=="}},
            {"type":"video_url","video_url":{"url":"data:video/mp4;base64,eA=="}}
        ])
    );

    let single_attachment = json!({"type":"audio","mime_type":"audio/wav","data":"eA=="});
    let body = decision_from(openrouter_scenario(model, single_attachment))
        .for_model(spec)
        .unwrap();
    assert_eq!(
        body.state,
        json!([{"type":"input_audio","input_audio":{"data":"eA==","format":"wav"}}])
    );

    let media_request = |model: &str, kind: &str, mime: &str| {
        let mut value = openrouter_scenario(model, json!("Entrada"));
        value["input"] = json!([{"type":kind,"mime_type":mime,"data":"eA=="}]);
        decision_from(value)
    };
    let gpt = providers::decision("openrouter:openai/gpt-6-luna-decisions").unwrap();
    assert!(
        media_request(
            "openrouter:openai/gpt-6-luna-decisions",
            "image",
            "image/webp"
        )
        .for_model(gpt)
        .is_ok()
    );
    assert!(
        media_request(
            "openrouter:openai/gpt-6-luna-decisions",
            "image",
            "image/gif"
        )
        .for_model(gpt)
        .is_err()
    );
    assert!(
        media_request("openrouter:google/gemini-decision-2", "audio", "audio/wav")
            .for_model(spec)
            .is_ok()
    );
    for mime in ["audio/l16", "audio/alaw", "audio/mulaw"] {
        assert!(
            media_request("openrouter:google/gemini-decision-2", "audio", mime)
                .for_model(spec)
                .is_err(),
            "{mime}"
        );
    }
    let jev = providers::decision("openrouter:typesafe/jev-1.16").unwrap();
    assert!(
        media_request("openrouter:typesafe/jev-1.16", "image", "image/png")
            .for_model(jev)
            .is_ok()
    );
    assert!(
        media_request("openrouter:typesafe/jev-1.16", "image", "image/webp")
            .for_model(jev)
            .is_err()
    );
}

#[test]
fn preview_decision_returns_provider_endpoint_and_body() {
    let go_payload = decision_from(sample());
    let go = decisions::preview_decision(go_payload).unwrap();
    assert_eq!(go.provider, Provider::Go);
    assert_eq!(go.endpoint, GO_ENDPOINT);
    assert_eq!(go.body.model, "gemini-decision-2");
    assert_eq!(go.body.state, sample()["input"]);
    let serialized = serde_json::to_value(&go).unwrap();
    assert_eq!(serialized["provider"], json!("go"));
    assert_eq!(serialized["endpoint"], json!(GO_ENDPOINT));
    assert_eq!(serialized["body"]["model"], json!("gemini-decision-2"));

    let or_model = "openrouter:google/gemini-decision-2";
    let or_payload = openrouter_scenario(or_model, json!("Entrada"));
    assert!(decision_from(or_payload.clone()).for_go().is_err());
    let or_preview = decisions::preview_decision(decision_from(or_payload)).unwrap();
    assert_eq!(or_preview.provider, Provider::OpenRouter);
    assert_eq!(
        or_preview.endpoint,
        Provider::OpenRouter.decision_endpoint()
    );
    assert_eq!(
        or_preview.endpoint,
        "https://openrouter.ai/api/v1/decisions"
    );
    assert_eq!(or_preview.body.model, "google/gemini-decision-2");
    assert_eq!(or_preview.body.state, json!("Entrada"));
    assert_eq!(
        or_preview.body.questions["urgente"]["criteria"],
        json!({"true": "Há risco imediato.", "false": "Não há risco."})
    );
    let serialized = serde_json::to_value(&or_preview).unwrap();
    assert_eq!(serialized["provider"], json!("openrouter"));
    assert_eq!(
        serialized["endpoint"],
        json!("https://openrouter.ai/api/v1/decisions")
    );
    assert_eq!(
        serialized["body"]["model"],
        json!("google/gemini-decision-2")
    );
}

#[test]
fn openrouter_validation_requires_full_probabilities_and_allows_refusal_without_message() {
    let model = "openrouter:google/gemini-decision-2";
    let spec = providers::decision(model).unwrap();
    let body = decision_from(openrouter_scenario(model, json!("Entrada")))
        .for_model(spec)
        .unwrap();
    let valid = openrouter_answer("google/gemini-decision-2");
    assert!(valid_response(&body, &valid, spec));

    let mut refusal_with_message = valid.clone();
    refusal_with_message["answers"]["urgente"] = json!({"type":"refusal","message":"Sem dados."});
    assert!(valid_response(&body, &refusal_with_message, spec));
    refusal_with_message["answers"]["urgente"] = json!({"type":"refusal","message":42});
    assert!(!valid_response(&body, &refusal_with_message, spec));

    let mut missing_model = valid.clone();
    missing_model.as_object_mut().unwrap().remove("model");
    assert!(!valid_response(&body, &missing_model, spec));

    for bad in [
        json!({"type":"choice","choice":"Cobranças"}),
        json!({"type":"choice","choice":"Cobranças","probabilities":{"Cobranças":0.9}}),
        json!({"type":"choice","choice":"Cobranças","probabilities":{"Cobranças":0.5,"Técnica":0.5,"Outra":0.0}}),
        json!({"type":"choice","choice":"Cobranças","probabilities":{"Cobranças":1.1,"Técnica":-0.1}}),
        json!({"type":"choice","choice":"Outra","probabilities":{"Cobranças":0.5,"Técnica":0.5}}),
        json!({"type":"choice","choice":"Cobranças","probabilities":{}}),
    ] {
        let mut response = valid.clone();
        response["answers"]["equipe"] = bad;
        assert!(!valid_response(&body, &response, spec));
    }

    for bad in [
        json!({"type":"score","score":1.0}),
        json!({"type":"score","score":1.0,"probabilities":{"0":0.2,"2":0.8}}),
        json!({"type":"score","score":1.0,"probabilities":{"0":0.1,"1":0.7,"2":0.2,"3":0.0}}),
        json!({"type":"score","score":1.0,"probabilities":{"0":0.1,"1":1.2,"2":-0.3}}),
        json!({"type":"score","score":3.0,"probabilities":{"0":0.1,"1":0.7,"2":0.2}}),
        json!({"type":"score","score":-0.1,"probabilities":{"0":0.1,"1":0.7,"2":0.2}}),
        json!({"type":"score","score":"1","probabilities":{"0":0.1,"1":0.7,"2":0.2}}),
    ] {
        let mut response = valid.clone();
        response["answers"]["impacto"] = bad;
        assert!(!valid_response(&body, &response, spec));
    }

    let mut bad_noul = valid.clone();
    bad_noul["answers"]["urgente"] = json!({"type":"noul","noul":1.2});
    assert!(!valid_response(&body, &bad_noul, spec));
    bad_noul["answers"]["urgente"] = json!({"type":"noul","noul":0.5,"confidence":1.1});
    assert!(!valid_response(&body, &bad_noul, spec));
    bad_noul["answers"]["urgente"] = json!({"type":"choice","choice":"Cobranças","probabilities":{"Cobranças":0.5,"Técnica":0.5}});
    assert!(!valid_response(&body, &bad_noul, spec));

    let mut missing_answer = valid.clone();
    missing_answer["answers"]
        .as_object_mut()
        .unwrap()
        .remove("impacto");
    assert!(!valid_response(&body, &missing_answer, spec));
    let mut extra_answer = valid.clone();
    extra_answer["answers"]["extra"] = json!({"type":"refusal"});
    assert!(!valid_response(&body, &extra_answer, spec));
}

#[test]
fn openrouter_validation_accepts_dated_canonical_models_without_catalog() {
    let model = "openrouter:google/gemini-decision-2";
    let spec = providers::decision(model).unwrap();
    let body = decision_from(openrouter_scenario(model, json!("Entrada")))
        .for_model(spec)
        .unwrap();
    let dated = "google/gemini-decision-2-20261215";
    assert!(valid_response(&body, &openrouter_answer(dated), spec));
    assert!(valid_response(
        &body,
        &openrouter_answer("google/gemini-decision-2"),
        spec
    ));
    for wrong in [
        "google/gemini-decision-1",
        "google/gemini-decision-2-2026121",
        "google/gemini-decision-2-202612155",
        "openai/gpt-6-luna-decisions",
    ] {
        assert!(
            !valid_response(&body, &openrouter_answer(wrong), spec),
            "{wrong}"
        );
    }
    let canonical = providers::decision("openrouter:google/gemini-decision-1").unwrap();
    let canonical_body = decision_from(openrouter_scenario(
        "openrouter:google/gemini-decision-1",
        json!("Entrada"),
    ))
    .for_model(canonical)
    .unwrap();
    assert!(valid_response(
        &canonical_body,
        &openrouter_answer("google/gemini-decision-1-20261111"),
        canonical
    ));
}

fn client() -> Service {
    Service::new(
        Client::builder()
            .no_proxy()
            .redirect(Policy::none())
            .timeout(Duration::from_secs(4))
            .build()
            .unwrap(),
        ProviderAuth::from_go(Some(Credential::new("local-test-only", "session").unwrap())),
    )
}

// Um provedor HTTP descartável, restrito ao loopback, para inspecionar o que o cliente envia.
fn endpoint(status: u16, reply: Value) -> (String, thread::JoinHandle<()>) {
    endpoint_for(
        status,
        reply,
        "/systemone",
        serde_json::to_value(body(sample())).unwrap(),
        "local-test-only",
    )
}

fn endpoint_for(
    status: u16,
    reply: Value,
    path: &'static str,
    expected_body: Value,
    token: &'static str,
) -> (String, thread::JoinHandle<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}{}", listener.local_addr().unwrap(), path);
    let handle = thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(4)))
            .unwrap();
        let mut reader = BufReader::new(&mut stream);
        let mut headers = String::new();
        loop {
            let mut line = String::new();
            assert!(reader.read_line(&mut line).unwrap() > 0);
            if line == "\r\n" {
                break;
            }
            headers.push_str(&line.to_lowercase());
        }
        assert!(headers.starts_with(&format!("post {path} ")), "{headers}");
        assert!(
            headers.contains(&format!("authorization: bearer {token}\r\n")),
            "{headers}"
        );
        assert!(headers.contains("content-type: application/json\r\n"));
        let len: usize = headers
            .lines()
            .find_map(|line| line.strip_prefix("content-length: "))
            .unwrap()
            .parse()
            .unwrap();
        let mut bytes = vec![0; len];
        reader.read_exact(&mut bytes).unwrap();
        let sent = serde_json::from_slice::<Value>(&bytes).unwrap();
        assert_eq!(sent, expected_body);
        let out = reply.to_string();
        write!(
            stream,
            "HTTP/1.1 {status} Test\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{out}",
            out.len()
        )
        .unwrap();
    });
    (url, handle)
}

#[tokio::test]
async fn http_sends_authenticated_request_and_preserves_response() {
    let (url, server) = endpoint(200, answer());
    let result = client()
        .execute_at(
            "test".into(),
            providers::decision(MODEL).unwrap(),
            body(sample()),
            &url,
        )
        .await
        .unwrap();
    server.join().unwrap();
    assert_eq!(result.response, answer());
}

fn openrouter_client(token: &'static str) -> Service {
    Service::new(
        Client::builder()
            .no_proxy()
            .redirect(Policy::none())
            .timeout(Duration::from_secs(4))
            .build()
            .unwrap(),
        ProviderAuth {
            go: None,
            openrouter: Some(Credential::new(token, "session").unwrap()),
        },
    )
}

#[tokio::test]
async fn openrouter_service_preserves_raw_response_and_reports_provider_errors() {
    let model = "openrouter:google/gemini-decision-2";
    let spec = providers::decision(model).unwrap();
    let request = || {
        decision_from(openrouter_scenario(model, json!("Entrada")))
            .for_model(spec)
            .unwrap()
    };
    let expected = serde_json::to_value(request()).unwrap();
    let reply = json!({
        "id": "gen-123",
        "provider": "Google",
        "model": "google/gemini-decision-2-20261215",
        "answers": answer()["answers"].clone(),
        "usage": {"cost": 0.0012, "total_tokens": 42},
        "annotations": [{"type": "url_citation"}],
        "cost_details": {"upstream_inference_cost": 0.0005},
        "is_byok": false,
        "prompt_feedback": {"block_reason": "não deve ser recusado no OpenRouter"}
    });
    let service = openrouter_client("local-test-only");
    let (url, server) = endpoint_for(
        200,
        reply.clone(),
        "/decisions",
        expected.clone(),
        "local-test-only",
    );
    let output = service
        .execute_at("test".into(), spec, request(), &url)
        .await
        .unwrap();
    server.join().unwrap();
    assert_eq!(output.response, reply);

    let invalid = json!({"model": "google/gemini-decision-2", "answers": {}});
    let (url, server) = endpoint_for(200, invalid, "/decisions", expected, "local-test-only");
    let error = service
        .execute_at("bad".into(), spec, request(), &url)
        .await
        .unwrap_err();
    server.join().unwrap();
    assert_eq!(
        error,
        tr(
            "O OpenRouter não retornou uma decisão válida para cada pergunta.",
            "OpenRouter did not return a valid decision for every question."
        )
    );
    assert!(!error.contains("não deve ser recusado"));
}

#[tokio::test]
async fn go_prompt_feedback_block_reason_still_rejects() {
    let reply = json!({
        "model": MODEL,
        "answers": answer()["answers"].clone(),
        "prompt_feedback": {"block_reason": "conteúdo bloqueado"}
    });
    let (url, server) = endpoint(200, reply);
    let error = client()
        .execute_at(
            "test".into(),
            providers::decision(MODEL).unwrap(),
            body(sample()),
            &url,
        )
        .await
        .unwrap_err();
    server.join().unwrap();
    assert_eq!(
        error,
        tr(
            "O provedor bloqueou a entrada. Revise o conteúdo antes de repetir.",
            "The provider blocked the input. Review the content before trying again."
        )
    );
}

fn get_endpoint(status: u16, reply: Value) -> (String, thread::JoinHandle<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/usage", listener.local_addr().unwrap());
    let handle = thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(4)))
            .unwrap();
        let mut reader = BufReader::new(&mut stream);
        let mut headers = String::new();
        loop {
            let mut line = String::new();
            assert!(reader.read_line(&mut line).unwrap() > 0);
            if line == "\r\n" {
                break;
            }
            headers.push_str(&line.to_lowercase());
        }
        assert!(headers.starts_with("get /usage "));
        assert!(headers.contains("authorization: bearer local-test-only\r\n"));
        let out = reply.to_string();
        write!(
            stream,
            "HTTP/1.1 {status} Test\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{out}",
            out.len()
        )
        .unwrap();
    });
    (url, handle)
}

fn usage_sample() -> Value {
    json!({
        "usage": {
            "rolling": { "status": "ok", "percent": 30, "resetsAt": "2026-11-21T15:00:00.000Z" },
            "weekly": { "status": "rate-limited", "percent": 100, "resetsAt": "2026-11-23T00:00:00.000Z" },
            "monthly": { "status": "ok", "percent": 50.5, "resetsAt": "2026-12-01T00:00:00.000Z" }
        }
    })
}

#[tokio::test]
async fn go_usage_parses_valid_meters_and_sends_auth() {
    let (url, server) = get_endpoint(200, usage_sample());
    let usage = client().fetch_usage(&url).await.unwrap();
    server.join().unwrap();
    assert_eq!(usage.rolling.status, "ok");
    assert_eq!(usage.rolling.percent, 30.0);
    assert_eq!(usage.rolling.resets_at, "2026-11-21T15:00:00.000Z");
    assert_eq!(usage.weekly.status, "rate-limited");
    assert_eq!(usage.weekly.percent, 100.0);
    assert_eq!(usage.monthly.percent, 50.5);
}

#[test]
fn go_usage_rejects_invalid_payloads() {
    assert!(decisions::parse_go_usage(&json!({})).is_err());
    assert!(decisions::parse_go_usage(&json!({"usage": {}})).is_err());

    let mut missing_meter = usage_sample();
    missing_meter["usage"]
        .as_object_mut()
        .unwrap()
        .remove("monthly");
    assert!(decisions::parse_go_usage(&missing_meter).is_err());

    let mut bad_status = usage_sample();
    bad_status["usage"]["rolling"]["status"] = json!("paused");
    assert!(decisions::parse_go_usage(&bad_status).is_err());

    let mut over_hundred = usage_sample();
    over_hundred["usage"]["weekly"]["percent"] = json!(101);
    assert!(decisions::parse_go_usage(&over_hundred).is_err());

    let mut negative = usage_sample();
    negative["usage"]["rolling"]["percent"] = json!(-1);
    assert!(decisions::parse_go_usage(&negative).is_err());

    let mut string_percent = usage_sample();
    string_percent["usage"]["rolling"]["percent"] = json!("30");
    assert!(decisions::parse_go_usage(&string_percent).is_err());

    let mut empty_reset = usage_sample();
    empty_reset["usage"]["monthly"]["resetsAt"] = json!("  ");
    assert!(decisions::parse_go_usage(&empty_reset).is_err());
}

#[tokio::test]
async fn go_usage_maps_http_errors_without_leaking_body() {
    let service = client();
    for code in [401, 403, 429] {
        let (url, server) = get_endpoint(code, json!({"error":{"message":"local-test-only"}}));
        let error = service.fetch_usage(&url).await.unwrap_err();
        server.join().unwrap();
        assert!(error.contains(&code.to_string()));
        assert!(!error.contains("local-test-only"));
    }
}

#[tokio::test]
async fn key_status_errors_name_the_provider() {
    let service = Service::new(
        Client::builder()
            .no_proxy()
            .redirect(Policy::none())
            .timeout(Duration::from_secs(4))
            .build()
            .unwrap(),
        ProviderAuth {
            go: Some(Credential::new("local-test-only", "session").unwrap()),
            openrouter: Some(Credential::new("local-test-only", "session").unwrap()),
        },
    );
    let locale = current();

    let (url, server) = get_endpoint(401, json!({"error":{"message":"local-test-only"}}));
    let error = service.fetch_openrouter_usage_at(&url).await.unwrap_err();
    server.join().unwrap();
    let expected = decisions::status_error_message(Provider::OpenRouter, 401, locale);
    assert_eq!(error, format!("HTTP 401 · {expected}"));
    assert!(error.contains("OpenRouter"), "{error}");
    assert!(!error.contains("local-test-only"));
    assert_eq!(
        decisions::status_error_message(Provider::OpenRouter, 401, Locale::En),
        "Invalid or expired key. Update your OpenRouter key."
    );
    assert_eq!(
        decisions::status_error_message(Provider::OpenRouter, 401, Locale::PtBr),
        "Chave inválida ou expirada. Atualize a chave do OpenRouter."
    );

    let (url, server) = get_endpoint(401, json!({"error":{"message":"local-test-only"}}));
    let error = service.fetch_usage(&url).await.unwrap_err();
    server.join().unwrap();
    let expected_go = decisions::status_error_message(Provider::Go, 401, locale);
    assert_eq!(error, format!("HTTP 401 · {expected_go}"));
    assert!(!error.contains("OpenRouter"), "{error}");
    assert!(!error.contains("local-test-only"));
    assert_eq!(
        decisions::status_error_message(Provider::Go, 401, Locale::En),
        "Invalid or expired key. Update your OpenCode Go key."
    );
    assert_eq!(
        decisions::status_error_message(Provider::Go, 401, Locale::PtBr),
        "Chave inválida ou expirada. Atualize a chave do OpenCode Go."
    );
}

#[tokio::test]
async fn missing_key_errors_name_the_provider() {
    let service = Service::new(go_client(), ProviderAuth::from_go(None));
    let body = json!({});
    let go_error = service
        .post_json_for(
            Provider::Go,
            "https://example.invalid/go",
            &body,
            None,
            false,
        )
        .await
        .unwrap_err();
    assert_eq!(
        go_error,
        tr(
            "Configure a chave do OpenCode Go para continuar.",
            "Configure your OpenCode Go key to continue."
        )
    );
    let openrouter_error = service
        .post_json_for(
            Provider::OpenRouter,
            "https://example.invalid/openrouter",
            &body,
            None,
            false,
        )
        .await
        .unwrap_err();
    assert_eq!(
        openrouter_error,
        tr(
            "Configure a chave do OpenRouter para continuar.",
            "Configure your OpenRouter key to continue."
        )
    );
}

#[test]
fn qwen_messages_usage_preserves_billing_fields() {
    let response = json!({
        "content": [{ "type": "text", "text": "Olá" }],
        "stop_reason": "max_tokens",
        "usage": {
            "input_tokens": 120,
            "output_tokens": 45,
            "cache_read_input_tokens": 80,
            "cost": 0.0,
            "opencode": {
                "billing_source": "go",
                "list_cost": 0.00042,
                "allowance": 0.00042,
                "tokens": { "input": 120, "output": 45, "cache_read": 80 }
            }
        }
    });
    let (text, usage, stop) = chat::decode_messages_reply(response);
    assert_eq!(text, "Olá");
    assert_eq!(stop.as_deref(), Some("length"));
    let usage = usage.unwrap();
    assert_eq!(usage["prompt_tokens"], 120);
    assert_eq!(usage["completion_tokens"], 45);
    assert_eq!(usage["input_tokens"], 120);
    assert_eq!(usage["output_tokens"], 45);
    assert_eq!(usage["cache_read_input_tokens"], 80);
    assert_eq!(usage["cost"], 0.0);
    assert_eq!(usage["opencode"]["billing_source"], "go");
    assert_eq!(usage["opencode"]["list_cost"], 0.00042);
    assert_eq!(usage["opencode"]["allowance"], 0.00042);

    let (_, missing_usage, _) =
        chat::decode_messages_reply(json!({ "content": [{ "type": "text", "text": "ok" }] }));
    assert!(missing_usage.is_none());
}

fn chat_post_endpoint(
    expected_path: &'static str,
    expect_anthropic: bool,
    status: u16,
    reply: Value,
) -> (String, thread::JoinHandle<Value>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}{expected_path}", listener.local_addr().unwrap());
    let handle = thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(4)))
            .unwrap();
        let mut reader = BufReader::new(&mut stream);
        let mut headers = String::new();
        loop {
            let mut line = String::new();
            assert!(reader.read_line(&mut line).unwrap() > 0);
            if line == "\r\n" {
                break;
            }
            headers.push_str(&line.to_lowercase());
        }
        assert!(headers.starts_with(&format!("post {expected_path} ").to_lowercase()));
        assert!(headers.contains("authorization: bearer local-test-only\r\n"));
        assert!(headers.contains("x-opencode-session: 2bde3a05-194b-43aa-94c2-ac513e1a344a\r\n"));
        if expect_anthropic {
            assert!(headers.contains("anthropic-version: 2023-06-01\r\n"));
        }
        let len: usize = headers
            .lines()
            .find_map(|line| line.strip_prefix("content-length: "))
            .unwrap()
            .parse()
            .unwrap();
        let mut bytes = vec![0; len];
        reader.read_exact(&mut bytes).unwrap();
        let sent = serde_json::from_slice::<Value>(&bytes).unwrap();
        let out = reply.to_string();
        write!(
            stream,
            "HTTP/1.1 {status} Test\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{out}",
            out.len()
        )
        .unwrap();
        sent
    });
    (url, handle)
}

#[test]
fn chat_fallback_catalog_has_all_protocols_and_valid_urls() {
    let models = chat::fallback_chat_catalog();
    assert!(models.len() >= 30);
    for m in &models {
        assert!(chat::valid_model_id(&m.id), "invalid id: {}", m.id);
        assert!(
            m.endpoint.starts_with(chat::GO_PREFIX),
            "invalid endpoint for {}: {}",
            m.id,
            m.endpoint
        );
    }
    assert!(
        models
            .iter()
            .any(|m| m.protocol == chat::ChatProtocol::ChatCompletions)
    );
    assert!(
        models
            .iter()
            .any(|m| m.protocol == chat::ChatProtocol::Messages)
    );
    assert!(
        models
            .iter()
            .any(|m| m.protocol == chat::ChatProtocol::Responses)
    );
    assert!(
        models
            .iter()
            .any(|m| m.protocol == chat::ChatProtocol::GenerateContent)
    );
}

#[tokio::test]
async fn chat_catalog_fetch_sends_no_auth_filters_chat_and_rejects_foreign_urls() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/v1/models", listener.local_addr().unwrap());
    let server = thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        let mut reader = BufReader::new(&mut stream);
        let mut headers = String::new();
        loop {
            let mut line = String::new();
            assert!(reader.read_line(&mut line).unwrap() > 0);
            if line == "\r\n" {
                break;
            }
            headers.push_str(&line.to_lowercase());
        }
        assert!(headers.starts_with("get /v1/models "));
        assert!(!headers.contains("authorization:"));
        let body = json!({
            "data": [
                {
                    "id": "demo-decision",
                    "type": "decision",
                    "recommended_api": "systemone",
                    "api": { "systemone": { "base_url": "https://opencode.ai/inference/go/systemone/v1" } }
                },
                {
                    "id": "foreign-chat",
                    "type": "chat",
                    "recommended_api": "chat-completions",
                    "api": { "chat-completions": { "base_url": "https://evil.example/v1" } }
                },
                {
                    "id": "traversal-chat",
                    "type": "chat",
                    "recommended_api": "chat-completions",
                    "api": { "chat-completions": { "base_url": "https://opencode.ai/inference/go/../admin/v1" } }
                },
                {
                    "id": "query-chat",
                    "type": "chat",
                    "recommended_api": "chat-completions",
                    "api": { "chat-completions": { "base_url": "https://opencode.ai/inference/go/openai/v1?x=1" } }
                },
                {
                    "id": "demo-chat",
                    "name": "Demo Chat",
                    "family": "demo",
                    "type": "chat",
                    "recommended_api": "responses",
                    "cost": { "text": { "input": { "price": 0.1 }, "output": { "price": 0.5 } }, "multipliers": [{ "factor": 2 }] },
                    "limit": { "context": 128000, "output": 32000 },
                    "api": { "responses": { "base_url": "https://opencode.ai/inference/go/openai/v1" } }
                },
                {
                    "id": "demo-chat",
                    "name": "Duplicate Demo Chat",
                    "type": "chat",
                    "recommended_api": "responses",
                    "api": { "responses": { "base_url": "https://opencode.ai/inference/go/openai/v1" } }
                },
                {
                    "id": "demo-gemini",
                    "name": "Demo Gemini",
                    "type": "chat",
                    "recommended_api": "interactions",
                    "api": {
                        "generate-content": { "base_url": "https://opencode.ai/inference/go/google/v1beta" },
                        "interactions": { "base_url": "https://opencode.ai/inference/go/google/v1beta" }
                    }
                }
            ]
        })
        .to_string();
        write!(
            stream,
            "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        )
        .unwrap();
    });
    let models = client().fetch_chat_catalog(&url).await.unwrap();
    server.join().unwrap();
    assert_eq!(models.len(), 2);
    assert_eq!(models[0].id, "demo-chat");
    assert_eq!(models[0].protocol, chat::ChatProtocol::Responses);
    assert_eq!(
        models[0].endpoint,
        "https://opencode.ai/inference/go/openai/v1/responses"
    );
    assert!(models[0].has_peak_multiplier);
    assert_eq!(models[0].peak_factor, Some(2.0));
    assert_eq!(models[1].id, "demo-gemini");
    assert_eq!(models[1].protocol, chat::ChatProtocol::GenerateContent);
    assert_eq!(
        models[1].endpoint,
        "https://opencode.ai/inference/go/google/v1beta/models/demo-gemini:generateContent"
    );
    assert!(!chat::valid_model_id("../bad"));
    assert!(!chat::valid_model_id("bad?x=1"));
}

#[test]
fn redteam_decoder_edge_cases() {
    // interactions ignores thought: true text blocks
    let (text, _, _) = chat::decode_interactions_reply(json!({
        "status": "completed",
        "steps": [{
            "step_type": "model_output",
            "content": [
                { "type": "text", "thought": true, "text": "secret reasoning" },
                { "type": "text", "text": "public answer" }
            ]
        }]
    }));
    assert_eq!(text, "public answer");

    // chat-completions accepts array of text parts
    let (text, _, _) = chat::decode_chat_reply(
        chat::ChatProtocol::ChatCompletions,
        json!({
            "choices": [{
                "message": { "content": [{ "type": "text", "text": "Part 1" }, { "type": "text", "text": "Part 2" }] },
                "finish_reason": "stop"
            }]
        }),
    );
    assert_eq!(text, "Part 1\nPart 2");

    // explicit null completion_tokens gets replaced by output_tokens
    let normalized = chat::normalize_messages_usage(Some(json!({
        "input_tokens": 11,
        "output_tokens": 22,
        "prompt_tokens": null,
        "completion_tokens": null
    })))
    .unwrap();
    assert_eq!(normalized["prompt_tokens"], 11);
    assert_eq!(normalized["completion_tokens"], 22);
}

#[tokio::test]
async fn chat_protocols_extract_text_finish_reason_usage_and_redact_errors() {
    use crate::chat::{ChatProtocol, Message, Role, generate_with_endpoint};
    let session = "2bde3a05-194b-43aa-94c2-ac513e1a344a";
    let msgs = || {
        vec![
            Message {
                role: Role::User,
                content: "Oi".into(),
            },
            Message {
                role: Role::Assistant,
                content: "Olá!".into(),
            },
            Message {
                role: Role::User,
                content: "Tudo bem?".into(),
            },
        ]
    };

    // 1. chat-completions
    let (url, srv) = chat_post_endpoint(
        "/openai/v1/chat/completions",
        false,
        200,
        json!({
            "choices": [{ "message": { "content": "Tudo ótimo!" }, "finish_reason": "stop" }],
            "usage": {
                "prompt_tokens": 10,
                "completion_tokens": 5,
                "cost": 0.0,
                "opencode": { "billing_source": "go", "allowance": 0.0001, "list_cost": 0.0001 }
            }
        }),
    );
    let reply = generate_with_endpoint(
        &client(),
        "r1".into(),
        session.into(),
        "deepseek-v4.1-flash",
        ChatProtocol::ChatCompletions,
        &url,
        msgs(),
    )
    .await
    .unwrap();
    let sent = srv.join().unwrap();
    assert_eq!(sent["messages"].as_array().unwrap().len(), 3);
    assert_eq!(reply.text, "Tudo ótimo!");
    assert_eq!(reply.finish_reason.as_deref(), Some("stop"));
    assert_eq!(reply.usage.unwrap()["opencode"]["allowance"], 0.0001);

    // 2. messages
    let (url, srv) = chat_post_endpoint(
        "/anthropic/v1/messages",
        true,
        200,
        json!({
            "content": [{ "type": "text", "text": "Certo" }, { "type": "text", "text": "Por aqui." }],
            "stop_reason": "max_tokens",
            "usage": {
                "input_tokens": 12,
                "output_tokens": 8,
                "cost": 0.0,
                "opencode": { "billing_source": "go", "allowance": 0.0002, "list_cost": 0.0002 }
            }
        }),
    );
    let reply = generate_with_endpoint(
        &client(),
        "r2".into(),
        session.into(),
        "claude-haiku-5-5",
        ChatProtocol::Messages,
        &url,
        msgs(),
    )
    .await
    .unwrap();
    let _ = srv.join().unwrap();
    assert_eq!(reply.text, "Certo\nPor aqui.");
    assert_eq!(reply.finish_reason.as_deref(), Some("length"));
    let u = reply.usage.unwrap();
    assert_eq!(u["prompt_tokens"], 12);
    assert_eq!(u["completion_tokens"], 8);
    assert_eq!(u["opencode"]["allowance"], 0.0002);

    // 3. responses
    let (url, srv) = chat_post_endpoint(
        "/openai/v1/responses",
        false,
        200,
        json!({
            "status": "incomplete",
            "incomplete_details": { "reason": "max_output_tokens" },
            "output": [
                { "type": "reasoning", "summary": [] },
                { "type": "message", "content": [{ "type": "output_text", "text": "Resposta Responses" }] }
            ],
            "usage": {
                "input_tokens": 20,
                "output_tokens": 14,
                "cost": 0.0,
                "opencode": { "billing_source": "go", "allowance": 0.0003, "list_cost": 0.0004 }
            }
        }),
    );
    let reply = generate_with_endpoint(
        &client(),
        "r3".into(),
        session.into(),
        "gpt-6-luna",
        ChatProtocol::Responses,
        &url,
        msgs(),
    )
    .await
    .unwrap();
    let sent = srv.join().unwrap();
    assert_eq!(sent["input"].as_array().unwrap().len(), 3);
    assert_eq!(sent["max_output_tokens"], 4096);
    assert_eq!(reply.text, "Resposta Responses");
    assert_eq!(reply.finish_reason.as_deref(), Some("length"));
    let u = reply.usage.unwrap();
    assert_eq!(u["prompt_tokens"], 20);
    assert_eq!(u["completion_tokens"], 14);
    assert_eq!(u["opencode"]["list_cost"], 0.0004);

    // 4. interactions
    let (url, srv) = chat_post_endpoint(
        "/google/v1beta/interactions",
        false,
        200,
        json!({
            "status": "completed",
            "steps": [
                { "step_type": "thought", "content": [{ "type": "text", "text": "internal" }] },
                { "step_type": "model_output", "content": [{ "type": "text", "text": "Resposta Interactions" }] }
            ],
            "usage": {
                "total_input_tokens": 30,
                "total_output_tokens": 18,
                "cost": 0.0,
                "opencode": { "billing_source": "go", "allowance": 0.0005, "list_cost": 0.0006 }
            }
        }),
    );
    let reply = generate_with_endpoint(
        &client(),
        "r4".into(),
        session.into(),
        "gemini-4-argon",
        ChatProtocol::Interactions,
        &url,
        msgs(),
    )
    .await
    .unwrap();
    let sent = srv.join().unwrap();
    assert_eq!(sent["store"], false);
    assert_eq!(sent["input"][1]["role"], "model");
    assert_eq!(reply.text, "Resposta Interactions");
    assert_eq!(reply.finish_reason.as_deref(), Some("stop"));
    let u = reply.usage.unwrap();
    assert_eq!(u["prompt_tokens"], 30);
    assert_eq!(u["completion_tokens"], 18);
    assert_eq!(u["opencode"]["allowance"], 0.0005);

    // 5. generate-content
    let (url, srv) = chat_post_endpoint(
        "/google/v1beta/models/gemini-4-argon:generateContent",
        false,
        200,
        json!({
            "candidates": [{
                "content": { "parts": [
                    { "text": "hidden thought", "thought": true },
                    { "text": "Resposta GenerateContent" }
                ]},
                "finishReason": "MAX_TOKENS"
            }],
            "usageMetadata": {
                "promptTokenCount": 25,
                "candidatesTokenCount": 16,
                "totalTokenCount": 41
            },
            "usage": {
                "cost": 0.0,
                "opencode": { "billing_source": "go", "allowance": 0.0007, "list_cost": 0.0008 }
            }
        }),
    );
    let reply = generate_with_endpoint(
        &client(),
        "r5".into(),
        session.into(),
        "gemini-4-argon",
        ChatProtocol::GenerateContent,
        &url,
        msgs(),
    )
    .await
    .unwrap();
    let sent = srv.join().unwrap();
    assert_eq!(sent["contents"][1]["role"], "model");
    assert_eq!(reply.text, "Resposta GenerateContent");
    assert_eq!(reply.finish_reason.as_deref(), Some("length"));
    let u = reply.usage.unwrap();
    assert_eq!(u["prompt_tokens"], 25);
    assert_eq!(u["completion_tokens"], 16);
    assert_eq!(u["total_tokens"], 41);
    assert_eq!(u["opencode"]["allowance"], 0.0007);

    // Error redaction check
    let (url, srv) = chat_post_endpoint(
        "/openai/v1/responses",
        false,
        403,
        json!({ "error": { "message": "local-test-only" } }),
    );
    let err = generate_with_endpoint(
        &client(),
        "r6".into(),
        session.into(),
        "gpt-6-luna",
        ChatProtocol::Responses,
        &url,
        msgs(),
    )
    .await
    .unwrap_err();
    let _ = srv.join().unwrap();
    assert!(err.contains("403"));
    assert!(!err.contains("local-test-only"));
}

#[tokio::test]
#[ignore = "Smoke test live de todos os novos endpoints, /usage, catálogo e 5 modelos de decisão (consome cota do Go)"]
async fn live_all_new_endpoints_and_decisions() {
    use crate::chat::{Message, Role, generate};
    let key = Credential::local(Provider::Go).expect("Configure OPENCODE_GO_KEY para este teste.");
    let service = Service::new(go_client(), ProviderAuth::from_go(Some(key)));

    // 1. Live /usage
    let usage = service
        .fetch_usage(GO_USAGE)
        .await
        .expect("GET /usage falhou");
    println!(
        "USAGE rolling={}({}%) weekly={}({}%) monthly={}({}%)",
        usage.rolling.status,
        usage.rolling.percent,
        usage.weekly.status,
        usage.weekly.percent,
        usage.monthly.status,
        usage.monthly.percent
    );

    // 2. Live /v1/models (sem auth)
    let live_catalog = service
        .fetch_chat_catalog(chat::MODELS_ENDPOINT)
        .await
        .expect("GET /v1/models falhou");
    println!("CATALOG live chat models={}", live_catalog.len());
    assert!(live_catalog.len() >= 20);

    // 3. Todos os protocolos LLM ativos (1 chamada curta cada; gemini-4-argon usa generate-content)
    let session = "2bde3a05-194b-43aa-94c2-ac513e1a344a";
    let prompt = || {
        vec![Message {
            role: Role::User,
            content: "Reply with exactly one word: ok".into(),
        }]
    };
    let mut llm_failures = Vec::new();
    for model in [
        "glm-5.4",
        "claude-haiku-5-5",
        "gpt-6-luna",
        "grok-4.7",
        "gemini-4-argon",
    ] {
        match generate(
            &service,
            format!("live-{model}"),
            session.into(),
            model.into(),
            prompt(),
        )
        .await
        {
            Ok(reply) => {
                println!(
                    "LLM OK model={model} ms={} finish={:?} text={:?} usage={}",
                    reply.duration_ms,
                    reply.finish_reason,
                    reply.text.chars().take(60).collect::<String>(),
                    reply
                        .usage
                        .as_ref()
                        .map(|u| u.to_string())
                        .unwrap_or_else(|| "none".into())
                );
            }
            Err(err) => {
                println!("LLM FAIL model={model} err={err}");
                llm_failures.push(format!("{model}: {err}"));
            }
        }
    }

    // 4. Todos os 5 modelos de decisão
    let mut decision_failures = Vec::new();
    for model in [
        "gemini-decision-2",
        "gemini-decision-1",
        "gpt-6-luna-decision",
        "jev-1.16",
        "jev-1.14",
    ] {
        let mut s = sample();
        s["model"] = json!(model);
        let parsed = serde_json::from_value::<Decision>(s)
            .unwrap()
            .for_go()
            .unwrap();
        match service
            .execute_decision(
                format!("dec-{model}"),
                providers::decision(model).unwrap(),
                parsed,
            )
            .await
        {
            Ok(out) => println!(
                "DECISION OK model={model} ms={} usage={}",
                out.duration_ms,
                out.response
                    .get("usage")
                    .map(|u| u.to_string())
                    .unwrap_or_else(|| "none".into())
            ),
            Err(err) => {
                println!("DECISION FAIL model={model} err={err}");
                decision_failures.push(format!("{model}: {err}"));
            }
        }
    }

    assert!(
        llm_failures.is_empty() && decision_failures.is_empty(),
        "Live failures:\nLLM: {llm_failures:?}\nDecisions: {decision_failures:?}"
    );
}

#[tokio::test]
async fn errors_and_invalid_keys_do_not_leak_data() {
    assert!(Credential::new("bad\nsecret", "session").is_err());
    assert!(Credential::new("Bearer xyz", "session").is_err());
    let service = client();
    for code in [401, 403, 429, 503] {
        let (url, server) = endpoint(code, json!({"error":{"message":"local-test-only"}}));
        let error = service
            .execute_at(
                "test".into(),
                providers::decision(MODEL).unwrap(),
                body(sample()),
                &url,
            )
            .await
            .unwrap_err();
        server.join().unwrap();
        assert!(error.contains(&code.to_string()));
        assert!(!error.contains("local-test-only"));
    }
}

#[tokio::test]
async fn cancel_is_scoped_and_does_not_lock_the_next_call() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let service = client();
    let spec = providers::decision(MODEL).unwrap();
    let work = service.execute_at("first".into(), spec, body(sample()), &url);
    let interrupt = async {
        service.cancel("unrelated").await;
        let second = service
            .execute_at("second".into(), spec, body(sample()), &url)
            .await;
        assert!(second.unwrap_err().contains("andamento"));
        service.cancel("first").await;
    };
    let (result, ()) = tokio::join!(biased; work, interrupt);
    assert!(result.unwrap_err().contains("interrompida"));
    let (url, server) = endpoint(200, answer());
    service
        .execute_at("new".into(), spec, body(sample()), &url)
        .await
        .unwrap();
    server.join().unwrap();
}

#[test]
fn catalog_merge_maps_curated_models_and_fallback_prices() {
    let decision_specs: Vec<_> = providers::catalog()
        .decisions
        .iter()
        .filter(|spec| spec.provider == Provider::OpenRouter)
        .collect();
    assert_eq!(decision_specs.len(), 8);
    let decision_body = json!({
        "data": [
            {
                "id": decision_specs[0].remote_id.as_str(),
                "canonical_slug": "provider/first-20261215",
                "context_length": 262144,
                "architecture": { "input_modalities": ["text", "image", "audio"] },
                "pricing": { "prompt": "0.0000001" },
                "benchmarks": { "artificial_analysis": { "decision_index": 79.5 } }
            },
            {
                "id": decision_specs[1].remote_id.as_str(),
                "context_length": 32768,
                "architecture": { "input_modalities": ["text"] },
                "pricing": { "prompt": 0.000002 },
                "benchmarks": { "artificial_analysis": { "decision_index": 66 } }
            },
            {
                "id": decision_specs[2].remote_id.as_str(),
                "pricing": { "prompt": "-1" }
            },
            {
                "id": decision_specs[3].remote_id.as_str(),
                "pricing": { "prompt": "not-a-number" }
            },
            {
                "id": "unknown/not-curated",
                "pricing": { "prompt": "0.000001" }
            }
        ]
    });
    let parsed = catalog::parse_openrouter_catalog(&decision_body, ModelKind::Decision).unwrap();
    assert_eq!(parsed.len(), 5);
    let merged = catalog::merge_catalog(ModelKind::Decision, &parsed);
    assert_eq!(merged.len(), 8);
    assert!(merged.keys().all(|key| key.starts_with("openrouter:")));
    assert!(!merged.contains_key("gemini-decision-2"));

    let first = merged.get(&decision_specs[0].key).unwrap();
    assert_eq!(first.key, decision_specs[0].key);
    assert!(first.available);
    assert_eq!(
        first.canonical_slug.as_deref(),
        Some("provider/first-20261215")
    );
    assert_eq!(first.context_length, Some(262144));
    assert_eq!(
        first.input_modalities,
        Some(vec![
            "text".to_owned(),
            "image".to_owned(),
            "audio".to_owned()
        ])
    );
    assert!((first.input_price_per_million.unwrap() - 0.1).abs() < 1e-12);
    assert_eq!(first.decision_index, Some(79.5));

    let second = merged.get(&decision_specs[1].key).unwrap();
    assert!(second.available);
    assert_eq!(second.input_price_per_million, Some(2.0));
    assert_eq!(second.decision_index, Some(66.0));
    assert_eq!(second.canonical_slug, None);

    let negative = merged.get(&decision_specs[2].key).unwrap();
    assert!(negative.available);
    assert_eq!(negative.input_price_per_million, None);

    let invalid = merged.get(&decision_specs[3].key).unwrap();
    assert!(invalid.available);
    assert_eq!(invalid.input_price_per_million, None);

    let missing = merged.get(&decision_specs[4].key).unwrap();
    assert!(!missing.available);
    assert_eq!(missing.key, decision_specs[4].key);
    assert_eq!(missing.canonical_slug, None);
    assert_eq!(missing.context_length, None);
    assert_eq!(missing.input_modalities, None);
    assert_eq!(missing.input_price_per_million, None);
    assert_eq!(missing.decision_index, None);

    let embedding_specs: Vec<_> = providers::catalog()
        .embeddings
        .iter()
        .filter(|spec| spec.provider == Provider::OpenRouter)
        .collect();
    assert_eq!(embedding_specs.len(), 4);
    let embedding_body = json!({
        "data": [
            {
                "id": embedding_specs[0].remote_id.as_str(),
                "canonical_slug": "provider/embed-20261201",
                "context_length": 8192,
                "architecture": { "input_modalities": ["text"] },
                "pricing": { "prompt": "0.0000002" },
                "benchmarks": { "artificial_analysis": { "decision_index": 99 } }
            },
            {
                "id": embedding_specs[1].remote_id.as_str(),
                "pricing": { "prompt": -1 }
            },
            {
                "id": embedding_specs[2].remote_id.as_str(),
                "pricing": { "prompt": "bad" }
            }
        ]
    });
    let parsed = catalog::parse_openrouter_catalog(&embedding_body, ModelKind::Embedding).unwrap();
    assert_eq!(parsed.len(), 3);
    let merged = catalog::merge_catalog(ModelKind::Embedding, &parsed);
    assert_eq!(merged.len(), 4);
    let first = merged.get(&embedding_specs[0].key).unwrap();
    assert!(first.available);
    assert_eq!(
        first.canonical_slug.as_deref(),
        Some("provider/embed-20261201")
    );
    assert_eq!(first.context_length, Some(8192));
    assert_eq!(first.input_modalities, Some(vec!["text".to_owned()]));
    assert!((first.input_price_per_million.unwrap() - 0.2).abs() < 1e-12);
    assert_eq!(first.decision_index, None);
    assert_eq!(
        merged
            .get(&embedding_specs[1].key)
            .unwrap()
            .input_price_per_million,
        None
    );
    assert_eq!(
        merged
            .get(&embedding_specs[2].key)
            .unwrap()
            .input_price_per_million,
        None
    );
    assert!(!merged.get(&embedding_specs[3].key).unwrap().available);

    let section = catalog::ModelCatalogSection {
        source: catalog::CatalogSource::Live,
        entries: merged,
    };
    let value = serde_json::to_value(&section).unwrap();
    assert_eq!(value["source"], "live");
    let entry = &value["entries"][embedding_specs[0].key.as_str()];
    assert_eq!(entry["key"], embedding_specs[0].key);
    assert_eq!(entry["available"], true);
    assert_eq!(entry["canonicalSlug"], "provider/embed-20261201");
    assert_eq!(entry["contextLength"], 8192);
    assert_eq!(entry["inputModalities"], json!(["text"]));
    assert_eq!(entry["inputPricePerMillion"], 0.2);
    assert!(entry.get("decisionIndex").is_none());

    assert!(catalog::parse_openrouter_catalog(&json!({}), ModelKind::Decision).is_err());
    assert!(
        catalog::parse_openrouter_catalog(&json!({"data": "bad"}), ModelKind::Decision).is_err()
    );
}

fn catalog_mock(
    path: &'static str,
    status: u16,
    body: Value,
    expected_hits: usize,
) -> (String, Arc<AtomicUsize>, thread::JoinHandle<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let hits = Arc::new(AtomicUsize::new(0));
    let counted = hits.clone();
    let handle = thread::spawn(move || {
        let deadline = Instant::now() + Duration::from_secs(6);
        let mut handled = 0;
        while handled < expected_hits {
            match listener.accept() {
                Ok((mut stream, _)) => {
                    handled += 1;
                    counted.fetch_add(1, Ordering::SeqCst);
                    // No Windows, o soquete aceito herda o modo não bloqueante do listener.
                    stream.set_nonblocking(false).unwrap();
                    stream
                        .set_read_timeout(Some(Duration::from_secs(4)))
                        .unwrap();
                    let mut reader = BufReader::new(&mut stream);
                    let mut headers = String::new();
                    loop {
                        let mut line = String::new();
                        assert!(reader.read_line(&mut line).unwrap() > 0);
                        if line == "\r\n" {
                            break;
                        }
                        headers.push_str(&line.to_lowercase());
                    }
                    assert!(
                        headers.starts_with(&format!("get {} ", path.to_lowercase())),
                        "{headers}"
                    );
                    assert!(!headers.contains("authorization:"), "{headers}");
                    let out = body.to_string();
                    write!(
                        stream,
                        "HTTP/1.1 {status} Test\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{out}",
                        out.len()
                    )
                    .unwrap();
                }
                Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                    if Instant::now() >= deadline {
                        break;
                    }
                    thread::sleep(Duration::from_millis(5));
                }
                Err(error) => panic!("mock server failed: {error}"),
            }
        }
    });
    (base, hits, handle)
}

#[tokio::test]
async fn catalog_cache_and_fallback_are_reported() {
    let decision_specs: Vec<_> = providers::catalog()
        .decisions
        .iter()
        .filter(|spec| spec.provider == Provider::OpenRouter)
        .collect();
    let embedding_specs: Vec<_> = providers::catalog()
        .embeddings
        .iter()
        .filter(|spec| spec.provider == Provider::OpenRouter)
        .collect();
    let decision_body = json!({
        "data": [{
            "id": decision_specs[0].remote_id.as_str(),
            "canonical_slug": "provider/first-20261215",
            "context_length": 262144,
            "architecture": { "input_modalities": ["text", "image"] },
            "pricing": { "prompt": "0.0000001" },
            "benchmarks": { "artificial_analysis": { "decision_index": 79 } }
        }]
    });
    let embedding_body = json!({
        "data": [{
            "id": embedding_specs[0].remote_id.as_str(),
            "canonical_slug": "provider/embed-20261201",
            "context_length": 8192,
            "architecture": { "input_modalities": ["text"] },
            "pricing": { "prompt": "0.0000002" }
        }]
    });

    let (decision_base, decision_hits, decision_server) =
        catalog_mock("/models?output_modalities=decisions", 200, decision_body, 1);
    let (embedding_base, embedding_hits, embedding_server) =
        catalog_mock("/embeddings/models", 200, embedding_body, 1);
    let decision_url = format!("{decision_base}/models?output_modalities=decisions");
    let embedding_url = format!("{embedding_base}/embeddings/models");
    let service = openrouter_client("local-test-only");

    let live = service
        .load_model_catalog_at(&decision_url, &embedding_url)
        .await;
    decision_server.join().unwrap();
    embedding_server.join().unwrap();
    assert_eq!(decision_hits.load(Ordering::SeqCst), 1);
    assert_eq!(embedding_hits.load(Ordering::SeqCst), 1);
    assert_eq!(live.decisions.source, catalog::CatalogSource::Live);
    assert_eq!(live.embeddings.source, catalog::CatalogSource::Live);
    let decision_entry = live.decisions.entries.get(&decision_specs[0].key).unwrap();
    assert!(decision_entry.available);
    assert_eq!(decision_entry.input_price_per_million, Some(0.1));
    assert_eq!(decision_entry.decision_index, Some(79.0));
    let embedding_entry = live
        .embeddings
        .entries
        .get(&embedding_specs[0].key)
        .unwrap();
    assert!(embedding_entry.available);
    assert_eq!(embedding_entry.input_price_per_million, Some(0.2));

    let cached = service
        .load_model_catalog_at(&decision_url, &embedding_url)
        .await;
    assert_eq!(cached.decisions.source, catalog::CatalogSource::Cache);
    assert_eq!(cached.embeddings.source, catalog::CatalogSource::Cache);
    assert_eq!(cached.decisions.entries, live.decisions.entries);
    assert_eq!(cached.embeddings.entries, live.embeddings.entries);
    assert_eq!(decision_hits.load(Ordering::SeqCst), 1);
    assert_eq!(embedding_hits.load(Ordering::SeqCst), 1);

    let (failure_base, failure_hits, failure_server) = catalog_mock(
        "/models?output_modalities=decisions",
        500,
        json!({"error": "SECRET_RAW_ERROR_BODY"}),
        1,
    );
    let (failure_embed_base, failure_embed_hits, failure_embed_server) = catalog_mock(
        "/embeddings/models",
        500,
        json!({"error": "SECRET_RAW_ERROR_BODY"}),
        1,
    );
    let failing = openrouter_client("local-test-only");
    let fallback = failing
        .load_model_catalog_at(
            &format!("{failure_base}/models?output_modalities=decisions"),
            &format!("{failure_embed_base}/embeddings/models"),
        )
        .await;
    failure_server.join().unwrap();
    failure_embed_server.join().unwrap();
    assert_eq!(failure_hits.load(Ordering::SeqCst), 1);
    assert_eq!(failure_embed_hits.load(Ordering::SeqCst), 1);
    assert_eq!(fallback.decisions.source, catalog::CatalogSource::Fallback);
    assert!(fallback.decisions.entries.is_empty());
    assert_eq!(fallback.embeddings.source, catalog::CatalogSource::Fallback);
    assert!(fallback.embeddings.entries.is_empty());
    let serialized = serde_json::to_string(&fallback).unwrap();
    assert!(serialized.contains("\"source\":\"fallback\""));
    assert!(!serialized.contains("SECRET_RAW_ERROR_BODY"));

    // Sections fail independently, parse failures fall back, and fallback is not cached.
    let (mixed_base, mixed_hits, mixed_server) = catalog_mock(
        "/models?output_modalities=decisions",
        200,
        json!({ "data": [{ "id": decision_specs[0].remote_id.as_str() }] }),
        1,
    );
    let (bad_base, bad_hits, bad_server) =
        catalog_mock("/embeddings/models", 200, json!({ "unexpected": true }), 2);
    let mixed_url = format!("{mixed_base}/models?output_modalities=decisions");
    let bad_url = format!("{bad_base}/embeddings/models");
    let mixed = openrouter_client("local-test-only");
    let first = mixed.load_model_catalog_at(&mixed_url, &bad_url).await;
    assert_eq!(first.decisions.source, catalog::CatalogSource::Live);
    assert!(first.decisions.entries[&decision_specs[0].key].available);
    assert_eq!(first.embeddings.source, catalog::CatalogSource::Fallback);
    assert!(first.embeddings.entries.is_empty());
    let second = mixed.load_model_catalog_at(&mixed_url, &bad_url).await;
    mixed_server.join().unwrap();
    bad_server.join().unwrap();
    assert_eq!(mixed_hits.load(Ordering::SeqCst), 1);
    assert_eq!(bad_hits.load(Ordering::SeqCst), 2);
    assert_eq!(second.decisions.source, catalog::CatalogSource::Cache);
    assert_eq!(second.embeddings.source, catalog::CatalogSource::Fallback);
    assert!(second.embeddings.entries.is_empty());
}

fn live_openrouter_service() -> Service {
    let key = Credential::local(Provider::OpenRouter)
        .expect("Configure OPENROUTER_API_KEY para o teste live do OpenRouter.");
    Service::new(
        go_client(),
        ProviderAuth {
            go: None,
            openrouter: Some(key),
        },
    )
}

fn live_account_error(error: &str) -> bool {
    ["HTTP 401", "HTTP 402", "HTTP 403", "HTTP 429"]
        .iter()
        .any(|prefix| error.starts_with(prefix))
}

fn live_text_input() -> Value {
    json!("A cobrança apareceu duas vezes. Preciso do estorno hoje.")
}

fn live_text_scenario(model: &str) -> Value {
    let mut scenario = openrouter_scenario(model, live_text_input());
    scenario["questions"]["equipe"]["criteria"] = json!({
        "Cobranças": "Cobranças, pagamentos e estornos",
        "Técnica": "Acesso e problemas técnicos"
    });
    scenario
}

fn verify_live_text_decision(
    spec: &'static providers::DecisionSpec,
    body: &DecisionBody,
    output: &decisions::Execution,
) -> Result<String, String> {
    let response = &output.response;
    if !valid_response(body, response, spec) {
        return Err("production validation rejected the response".into());
    }
    let model = response["model"]
        .as_str()
        .ok_or_else(|| "missing returned model".to_owned())?;
    if !spec.matches_response_model(model) {
        return Err(format!("returned model {model} did not match"));
    }
    let cost = response
        .pointer("/usage/cost")
        .and_then(Value::as_f64)
        .filter(|cost| cost.is_finite() && *cost >= 0.0)
        .ok_or_else(|| "missing or invalid usage.cost".to_owned())?;
    let answers = response["answers"]
        .as_object()
        .ok_or_else(|| "missing answers".to_owned())?;
    if answers.len() != 3 {
        return Err(format!("expected 3 answers, got {}", answers.len()));
    }
    let noul = answers
        .get("urgente")
        .ok_or_else(|| "missing noul answer".to_owned())?;
    if noul["type"] != "noul"
        || !noul["noul"]
            .as_f64()
            .is_some_and(|p| (0.0..=1.0).contains(&p))
    {
        return Err(format!("invalid noul answer: {noul}"));
    }
    let choice = answers
        .get("equipe")
        .ok_or_else(|| "missing choice answer".to_owned())?;
    if choice["type"] != "choice"
        || !choice["choice"]
            .as_str()
            .is_some_and(|value| value == "Cobranças" || value == "Técnica")
    {
        return Err(format!("invalid choice answer: {choice}"));
    }
    let choice_probs = choice["probabilities"]
        .as_object()
        .ok_or_else(|| "missing choice probabilities".to_owned())?;
    if choice_probs.len() != 2
        || !choice_probs.contains_key("Cobranças")
        || !choice_probs.contains_key("Técnica")
        || choice_probs
            .values()
            .any(|p| !p.as_f64().is_some_and(|v| (0.0..=1.0).contains(&v)))
    {
        return Err(format!("incomplete choice probabilities: {choice_probs:?}"));
    }
    let score = answers
        .get("impacto")
        .ok_or_else(|| "missing score answer".to_owned())?;
    if score["type"] != "score"
        || !score["score"]
            .as_f64()
            .is_some_and(|value| (0.0..=2.0).contains(&value))
    {
        return Err(format!("invalid score answer: {score}"));
    }
    let score_probs = score["probabilities"]
        .as_object()
        .ok_or_else(|| "missing score probabilities".to_owned())?;
    if score_probs.len() != 3
        || !["0", "1", "2"]
            .iter()
            .all(|level| score_probs.contains_key(*level))
        || score_probs
            .values()
            .any(|p| !p.as_f64().is_some_and(|v| (0.0..=1.0).contains(&v)))
    {
        return Err(format!("incomplete score probabilities: {score_probs:?}"));
    }
    let input_tokens = response
        .pointer("/usage/input_tokens")
        .and_then(Value::as_u64);
    let output_tokens = response
        .pointer("/usage/output_tokens")
        .and_then(Value::as_u64);
    Ok(format!(
        "returned={model} cost={cost:.6} input_tokens={input_tokens:?} output_tokens={output_tokens:?} ms={}",
        output.duration_ms
    ))
}

fn verify_live_noul_decision(
    spec: &'static providers::DecisionSpec,
    body: &DecisionBody,
    output: &decisions::Execution,
    question: &str,
) -> Result<(String, f64, u64), String> {
    let response = &output.response;
    if !valid_response(body, response, spec) {
        return Err("production validation rejected the response".into());
    }
    let model = response["model"]
        .as_str()
        .ok_or_else(|| "missing returned model".to_owned())?;
    if !spec.matches_response_model(model) {
        return Err(format!("returned model {model} did not match"));
    }
    let cost = response
        .pointer("/usage/cost")
        .and_then(Value::as_f64)
        .filter(|cost| cost.is_finite() && *cost >= 0.0)
        .ok_or_else(|| "missing or invalid usage.cost".to_owned())?;
    let answer = response["answers"]
        .get(question)
        .ok_or_else(|| format!("missing answer {question}"))?;
    if answer["type"] != "noul"
        || !answer["noul"]
            .as_f64()
            .is_some_and(|p| (0.0..=1.0).contains(&p))
    {
        return Err(format!("invalid noul answer: {answer}"));
    }
    Ok((model.to_owned(), cost, output.duration_ms))
}

fn live_png(width: u32, height: u32) -> Vec<u8> {
    let row_bytes = width as usize * 3 + 1;
    let mut raw = Vec::with_capacity(row_bytes * height as usize);
    for y in 0..height {
        raw.push(0);
        for x in 0..width {
            let pixel = if (80..320).contains(&x) && (80..560).contains(&y) {
                [30, 90, 200]
            } else if (320..560).contains(&x) && (200..440).contains(&y) {
                [220, 50, 50]
            } else {
                [245, 245, 245]
            };
            raw.extend_from_slice(&pixel);
        }
    }
    let mut zlib = vec![0x78, 0x01];
    let mut position = 0;
    while position < raw.len() {
        let len = (raw.len() - position).min(65_535);
        let last = position + len == raw.len();
        zlib.push(u8::from(last));
        let len16 = len as u16;
        zlib.extend_from_slice(&len16.to_le_bytes());
        zlib.extend_from_slice(&(!len16).to_le_bytes());
        zlib.extend_from_slice(&raw[position..position + len]);
        position += len;
    }
    zlib.extend_from_slice(&live_adler32(&raw).to_be_bytes());
    let mut out = vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];
    let mut ihdr = Vec::with_capacity(13);
    ihdr.extend_from_slice(&width.to_be_bytes());
    ihdr.extend_from_slice(&height.to_be_bytes());
    ihdr.extend_from_slice(&[8, 2, 0, 0, 0]);
    live_png_chunk(&mut out, b"IHDR", &ihdr);
    live_png_chunk(&mut out, b"IDAT", &zlib);
    live_png_chunk(&mut out, b"IEND", &[]);
    out
}

fn live_png_chunk(out: &mut Vec<u8>, kind: &[u8; 4], data: &[u8]) {
    out.extend_from_slice(&(data.len() as u32).to_be_bytes());
    out.extend_from_slice(kind);
    out.extend_from_slice(data);
    let mut crc = Vec::with_capacity(4 + data.len());
    crc.extend_from_slice(kind);
    crc.extend_from_slice(data);
    out.extend_from_slice(&live_crc32(&crc).to_be_bytes());
}

fn live_crc32(bytes: &[u8]) -> u32 {
    let mut crc = 0xffff_ffffu32;
    for &byte in bytes {
        crc ^= u32::from(byte);
        for _ in 0..8 {
            crc = if crc & 1 == 1 {
                (crc >> 1) ^ 0xedb8_8320
            } else {
                crc >> 1
            };
        }
    }
    !crc
}

fn live_adler32(bytes: &[u8]) -> u32 {
    let mut a = 1u32;
    let mut b = 0u32;
    for &byte in bytes {
        a = (a + u32::from(byte)) % 65_521;
        b = (b + a) % 65_521;
    }
    (b << 16) | a
}

fn live_optional_media(env_var: &str) -> Option<Vec<u8>> {
    std::env::var(env_var)
        .ok()
        .filter(|path| !path.trim().is_empty())
        .map(|path| {
            std::fs::read(&path).unwrap_or_else(|error| panic!("Could not read {env_var}: {error}"))
        })
}

#[tokio::test]
#[ignore = "Consulta GET /api/v1/key do OpenRouter (sem custo de inferência)"]
async fn live_openrouter_key_usage() {
    let service = live_openrouter_service();
    let usage = service
        .fetch_openrouter_usage()
        .await
        .unwrap_or_else(|error| panic!("OpenRouter key check failed: {error}"));
    println!(
        "key usage total={} limit={:?} remaining={:?} reset={:?} daily={:?} weekly={:?} monthly={:?} free_tier={} resets_at={:?}",
        usage.usage,
        usage.limit,
        usage.limit_remaining,
        usage.limit_reset,
        usage.usage_daily,
        usage.usage_weekly,
        usage.usage_monthly,
        usage.is_free_tier,
        usage.budget_resets_at
    );
    assert!(usage.usage.is_finite() && usage.usage >= 0.0);
    if let Some(limit) = usage.limit {
        assert!(limit.is_finite() && limit >= 0.0);
    }
    if let Some(remaining) = usage.limit_remaining {
        assert!(remaining.is_finite() && remaining >= 0.0);
    }
}

#[tokio::test]
#[ignore = "Envia texto sintético a todos os modelos de decisão curados do OpenRouter e usa créditos da chave"]
async fn live_openrouter_decisions_text() {
    let service = live_openrouter_service();
    let specs: Vec<_> = providers::catalog()
        .decisions
        .iter()
        .filter(|spec| spec.provider == Provider::OpenRouter)
        .collect();
    assert_eq!(specs.len(), 8);
    let mut failures = Vec::new();
    for spec in specs {
        let body = decision_from(live_text_scenario(&spec.key))
            .for_model(spec)
            .unwrap();
        let id = format!("live-text-{}-{}", spec.key, system_time_suffix());
        match service.execute_decision(id, spec, body.clone()).await {
            Ok(output) => match verify_live_text_decision(spec, &body, &output) {
                Ok(summary) => println!("decision OK {} {summary}", spec.key),
                Err(problem) => failures.push(format!("{}: {problem}", spec.key)),
            },
            Err(error) => {
                if live_account_error(&error) {
                    panic!("account-level OpenRouter failure for {}: {error}", spec.key);
                }
                failures.push(format!("{}: {error}", spec.key));
            }
        }
    }
    assert!(
        failures.is_empty(),
        "OpenRouter decision checks failed: {failures:#?}"
    );
}

#[tokio::test]
#[ignore = "Envia imagens sintéticas aos modelos curados do OpenRouter e usa créditos da chave"]
async fn live_openrouter_decisions_media() {
    use base64::prelude::*;
    let service = live_openrouter_service();
    let mut failures = Vec::new();

    for model in [
        "openrouter:google/gemini-decision-2",
        "openrouter:google/gemini-decision-1",
    ] {
        let spec = providers::decision(model).unwrap();
        let request = json!({
            "model": model,
            "input": [
                {"type": "text", "text": "Observe o anexo."},
                {"type": "image", "mime_type": "image/png", "data": BASE64_STANDARD.encode(include_bytes!("../../fixtures/media/triangulo.png"))}
            ],
            "questions": {
                "anexos": {
                    "type": "noul",
                    "instructions": "O anexo inclui uma imagem?",
                    "criteria": {
                        "true_description": "Inclui uma imagem.",
                        "false_description": "Não inclui uma imagem."
                    }
                }
            }
        });
        let body = decision_from(request).for_model(spec).unwrap();
        let id = format!("live-media-image-{model}-{}", system_time_suffix());
        match service.execute_decision(id, spec, body.clone()).await {
            Ok(output) => match verify_live_noul_decision(spec, &body, &output, "anexos") {
                Ok((returned, cost, ms)) => {
                    println!(
                        "media OK {model} parts=image returned={returned} cost={cost:.6} ms={ms}"
                    )
                }
                Err(problem) => failures.push(format!("{model}: {problem}")),
            },
            Err(error) => {
                if live_account_error(&error) {
                    panic!("account-level OpenRouter failure for {model}: {error}");
                }
                failures.push(format!("{model}: {error}"));
            }
        }
    }

    let large_png = live_png(640, 640);
    let jpeg = live_optional_media("LIMIAR_LIVE_JPEG_PATH");
    let webp = live_optional_media("LIMIAR_LIVE_WEBP_PATH");
    if jpeg.is_none() || webp.is_none() {
        println!(
            "Optional LIMIAR_LIVE_JPEG_PATH / LIMIAR_LIVE_WEBP_PATH not supplied; verifying PNG only on image models."
        );
    }
    let png_b64 = BASE64_STANDARD.encode(&large_png);
    let image_models: Vec<_> = providers::catalog()
        .decisions
        .iter()
        .filter(|spec| {
            spec.provider == Provider::OpenRouter
                && !spec.accepts_media("audio", "audio/wav")
                && !spec.accepts_media("video", "video/mp4")
        })
        .collect();
    if image_models.len() != 6 {
        failures.push(format!(
            "expected 6 image-only OpenRouter models, found {}",
            image_models.len()
        ));
    }
    for spec in image_models {
        let mut parts = vec![json!({"type": "text", "text": "Observe as imagens."})];
        parts.push(json!({"type": "image", "mime_type": "image/png", "data": png_b64}));
        let mut formats = vec!["PNG"];
        if spec.accepts_media("image", "image/jpeg")
            && let Some(bytes) = &jpeg
        {
            parts.push(json!({
                "type": "image",
                "mime_type": "image/jpeg",
                "data": BASE64_STANDARD.encode(bytes)
            }));
            formats.push("JPEG");
        }
        if spec.accepts_media("image", "image/webp")
            && let Some(bytes) = &webp
        {
            parts.push(json!({
                "type": "image",
                "mime_type": "image/webp",
                "data": BASE64_STANDARD.encode(bytes)
            }));
            formats.push("WebP");
        }
        let request = json!({
            "model": spec.key,
            "input": parts,
            "questions": {
                "imagens": {"type": "noul", "instructions": "Há imagens nos anexos?"}
            }
        });
        let body = decision_from(request).for_model(spec).unwrap();
        let id = format!("live-image-{}-{}", spec.key, system_time_suffix());
        match service.execute_decision(id, spec, body.clone()).await {
            Ok(output) => match verify_live_noul_decision(spec, &body, &output, "imagens") {
                Ok((returned, cost, ms)) => println!(
                    "image OK {} formats={} returned={returned} cost={cost:.6} ms={ms}",
                    spec.key,
                    formats.join(",")
                ),
                Err(problem) => failures.push(format!("{}: {problem}", spec.key)),
            },
            Err(error) => {
                if live_account_error(&error) {
                    panic!("account-level OpenRouter failure for {}: {error}", spec.key);
                }
                failures.push(format!("{}: {error}", spec.key));
            }
        }
    }

    assert!(
        failures.is_empty(),
        "OpenRouter media checks failed: {failures:#?}"
    );
}

// Live verification on 2026-12-22 observed OpenRouter HTTP 402 minimum-balance
// requirements for non-image media on a free-tier account: US$0.50 for files
// (PDF) and audio, and US$1.00 for video. Image inputs were accepted.
#[tokio::test]
#[ignore = "Envia áudio, vídeo e PDF sintéticos do Gemini ao OpenRouter; exige saldo mínimo da conta e usa créditos da chave"]
async fn live_openrouter_decisions_media_audio_video_pdf() {
    use base64::prelude::*;
    let service = live_openrouter_service();
    let mut failures = Vec::new();

    for model in [
        "openrouter:google/gemini-decision-2",
        "openrouter:google/gemini-decision-1",
    ] {
        let spec = providers::decision(model).unwrap();
        let request = json!({
            "model": model,
            "input": [
                {"type": "text", "text": "Observe os anexos."},
                {"type": "document", "mime_type": "application/pdf", "data": BASE64_STANDARD.encode(include_bytes!("../../fixtures/media/inspecao.pdf"))},
                {"type": "audio", "mime_type": "audio/wav", "data": BASE64_STANDARD.encode(include_bytes!("../../fixtures/media/codigo.wav"))},
                {"type": "video", "mime_type": "video/mp4", "data": BASE64_STANDARD.encode(include_bytes!("../../fixtures/media/quadrado.mp4"))}
            ],
            "questions": {
                "anexos": {
                    "type": "noul",
                    "instructions": "Os anexos incluem mídia?",
                    "criteria": {
                        "true_description": "Incluem mídia.",
                        "false_description": "Não incluem mídia."
                    }
                }
            }
        });
        let body = decision_from(request).for_model(spec).unwrap();
        let id = format!("live-media-restricted-{model}-{}", system_time_suffix());
        match service.execute_decision(id, spec, body.clone()).await {
            Ok(output) => match verify_live_noul_decision(spec, &body, &output, "anexos") {
                Ok((returned, cost, ms)) => {
                    println!(
                        "media OK {model} parts=pdf,audio,video returned={returned} cost={cost:.6} ms={ms}"
                    )
                }
                Err(problem) => failures.push(format!("{model}: {problem}")),
            },
            Err(error) => {
                if live_account_error(&error) {
                    panic!("account-level OpenRouter failure for {model}: {error}");
                }
                failures.push(format!("{model}: {error}"));
            }
        }
    }

    assert!(
        failures.is_empty(),
        "OpenRouter restricted media checks failed: {failures:#?}"
    );
}

#[tokio::test]
#[ignore = "Envia textos sintéticos a todos os modelos de embedding curados do OpenRouter e usa créditos da chave"]
async fn live_openrouter_embeddings() {
    let service = live_openrouter_service();
    let specs: Vec<_> = providers::catalog()
        .embeddings
        .iter()
        .filter(|spec| spec.provider == Provider::OpenRouter)
        .collect();
    assert_eq!(specs.len(), 4);
    let input = || {
        vec![
            "How to get a refund for a duplicate payment?".to_owned(),
            "A duplicate payment can be reversed by billing support.".to_owned(),
        ]
    };
    let mut failures = Vec::new();
    for spec in specs {
        let dimensions: Vec<Option<usize>> = if spec.dimensions.is_empty() {
            vec![None]
        } else {
            spec.dimensions.iter().copied().map(Some).collect()
        };
        for size in dimensions {
            let expected = size.unwrap_or(spec.max_dimensions);
            let id = format!(
                "live-embed-{}-{expected}-{}",
                spec.key,
                system_time_suffix()
            );
            match embeddings::embed(&service, id, input(), spec, size).await {
                Ok(reply) => {
                    let mut problems = Vec::new();
                    if reply.dimensions != expected {
                        problems.push(format!(
                            "reported dimensions {} != {expected}",
                            reply.dimensions
                        ));
                    }
                    if reply.vectors.len() != 2 {
                        problems.push(format!("expected 2 vectors, got {}", reply.vectors.len()));
                    }
                    let lengths: Vec<usize> = reply.vectors.iter().map(Vec::len).collect();
                    if lengths.iter().any(|length| *length != expected) {
                        problems.push(format!("vector lengths {lengths:?} != {expected}"));
                    }
                    let usage = reply.usage.as_ref();
                    let cost = usage
                        .and_then(|value| value.get("cost"))
                        .and_then(Value::as_f64);
                    if !cost.is_some_and(|cost| cost.is_finite() && cost >= 0.0) {
                        problems.push(format!("missing or invalid usage.cost: {usage:?}"));
                    }
                    let prompt_tokens = usage
                        .and_then(|value| value.get("prompt_tokens"))
                        .and_then(Value::as_f64);
                    if !prompt_tokens.is_some_and(|tokens| tokens >= 0.0) {
                        problems.push(format!("missing usage.prompt_tokens: {usage:?}"));
                    }
                    let total_tokens = usage
                        .and_then(|value| value.get("total_tokens"))
                        .and_then(Value::as_f64);
                    if !total_tokens.is_some_and(|tokens| tokens >= 0.0) {
                        problems.push(format!("missing usage.total_tokens: {usage:?}"));
                    }
                    if problems.is_empty() {
                        println!(
                            "embedding OK {} requested={size:?} dimensions={} ms={} cost={cost:?} prompt_tokens={prompt_tokens:?} total_tokens={total_tokens:?}",
                            spec.key, reply.dimensions, reply.duration_ms
                        );
                    } else {
                        failures.push(format!("{} {size:?}: {}", spec.key, problems.join("; ")));
                    }
                }
                Err(error) => {
                    if live_account_error(&error) {
                        panic!(
                            "account-level OpenRouter failure for {} {size:?}: {error}",
                            spec.key
                        );
                    }
                    failures.push(format!("{} {size:?}: {error}", spec.key));
                }
            }
        }
    }
    assert!(
        failures.is_empty(),
        "OpenRouter embedding checks failed: {failures:#?}"
    );
}

#[tokio::test]
#[ignore = "Consulta os catálogos públicos do OpenRouter (sem custo de inferência)"]
async fn live_openrouter_catalog_matches_snapshot() {
    let service = Service::new(go_client(), ProviderAuth::default());
    let catalog = service.load_model_catalog().await;
    assert_eq!(
        catalog.decisions.source,
        catalog::CatalogSource::Live,
        "OpenRouter decision catalog did not load live"
    );
    assert_eq!(
        catalog.embeddings.source,
        catalog::CatalogSource::Live,
        "OpenRouter embedding catalog did not load live"
    );
    let mut failures = Vec::new();
    for spec in providers::catalog()
        .decisions
        .iter()
        .filter(|spec| spec.provider == Provider::OpenRouter)
    {
        let Some(entry) = catalog.decisions.entries.get(&spec.key) else {
            failures.push(format!("decision {} missing from overlay", spec.key));
            continue;
        };
        if !entry.available {
            failures.push(format!("decision {} unavailable in live catalog", spec.key));
        }
        let expected_slug = spec.canonical_slugs.first().map(String::as_str);
        if entry.canonical_slug.as_deref() != expected_slug {
            failures.push(format!(
                "decision {} canonical_slug {:?} != snapshot {:?}",
                spec.key, entry.canonical_slug, expected_slug
            ));
        }
        if entry.context_length != Some(spec.context) {
            failures.push(format!(
                "decision {} context {:?} != snapshot {}",
                spec.key, entry.context_length, spec.context
            ));
        }
        match entry.input_price_per_million {
            Some(price) if (price - spec.price_per_million).abs() < 1e-9 => {}
            other => failures.push(format!(
                "decision {} input price {:?} != snapshot {}",
                spec.key, other, spec.price_per_million
            )),
        }
        if entry.decision_index != spec.decision_index {
            failures.push(format!(
                "decision {} decision_index {:?} != snapshot {:?}",
                spec.key, entry.decision_index, spec.decision_index
            ));
        }
        let modalities = entry.input_modalities.as_deref().unwrap_or(&[]);
        if !modalities.iter().any(|modality| modality == "text") {
            failures.push(format!(
                "decision {} live input modalities {modalities:?} missing text",
                spec.key
            ));
        }
        for rule in &spec.media {
            let expected_kind = if rule.r#type == "document" {
                "file"
            } else {
                rule.r#type.as_str()
            };
            if !modalities.iter().any(|modality| modality == expected_kind) {
                failures.push(format!(
                    "decision {} live input modalities {modalities:?} missing {expected_kind}",
                    spec.key
                ));
            }
        }
        println!(
            "catalog decision {}: available={} canonical={:?} context={:?} price={:?} decision_index={:?} modalities={:?}",
            spec.key,
            entry.available,
            entry.canonical_slug,
            entry.context_length,
            entry.input_price_per_million,
            entry.decision_index,
            entry.input_modalities
        );
    }
    for spec in providers::catalog()
        .embeddings
        .iter()
        .filter(|spec| spec.provider == Provider::OpenRouter)
    {
        let Some(entry) = catalog.embeddings.entries.get(&spec.key) else {
            failures.push(format!("embedding {} missing from overlay", spec.key));
            continue;
        };
        if !entry.available {
            failures.push(format!(
                "embedding {} unavailable in live catalog",
                spec.key
            ));
        }
        if entry.canonical_slug.as_deref() != Some(spec.remote_id.as_str()) {
            failures.push(format!(
                "embedding {} canonical_slug {:?} != remote {}",
                spec.key, entry.canonical_slug, spec.remote_id
            ));
        }
        if entry.context_length != Some(spec.context) {
            failures.push(format!(
                "embedding {} context {:?} != snapshot {}",
                spec.key, entry.context_length, spec.context
            ));
        }
        match entry.input_price_per_million {
            Some(price) if (price - spec.price_per_million).abs() < 1e-9 => {}
            other => failures.push(format!(
                "embedding {} input price {:?} != snapshot {}",
                spec.key, other, spec.price_per_million
            )),
        }
        if entry.decision_index.is_some() {
            failures.push(format!(
                "embedding {} unexpectedly has decision_index {:?}",
                spec.key, entry.decision_index
            ));
        }
        println!(
            "catalog embedding {}: available={} canonical={:?} context={:?} price={:?} decision_index={:?}",
            spec.key,
            entry.available,
            entry.canonical_slug,
            entry.context_length,
            entry.input_price_per_million,
            entry.decision_index
        );
    }
    assert!(
        failures.is_empty(),
        "OpenRouter catalog snapshot differences: {failures:#?}"
    );
}
