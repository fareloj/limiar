# OpenRouter for Decisions and Embeddings — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add OpenRouter as a second, independent provider for Limiar's curated decision models and embeddings while keeping OpenCode Go as the default and leaving chat LLMs Go-only.

**Architecture:** A shared JSON registry (`src-tauri/data/provider_models.json`) drives both Rust validation/adapters and TypeScript catalog/UI metadata. Model keys are unchanged Go IDs and `openrouter:<remote-id>` keys. Rust adds provider-scoped credentials, OpenRouter request/response adapters, `/api/v1/key` usage parsing, and a cached public catalog overlay. Svelte adds provider-aware key dialogs/usage panels, grouped model pickers with official provider marks, and provider labels across all decision/embedding surfaces.

**Tech Stack:** Rust (Tauri 2, reqwest, serde, tokio, LazyLock/Lazy), Svelte 5 runes + TypeScript, Vitest, Playwright, Vite JSON imports.

**Spec:** `docs/superpowers/specs/2026-12-22-openrouter-compatibility-design.md`

## Global Constraints

- Commit messages are English Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`); never push without explicit authorization.
- All UI/error copy and docs must exist in both `en` and `pt-BR` with matching `{placeholder}` sets. Model names and IDs are not translated.
- Never paste, print, log, or commit API keys. Live checks read `OPENROUTER_API_KEY` from the environment or ignored `.env` only. The user authorized minimal live spend.
- OpenCode Go keys and defaults stay unchanged: `gemini-decision-2` (decision), `gemini-embedding-2` (embedding). Chat LLMs and AI-help chat remain Go-only.
- Security invariants: HTTPS only, redirects disabled, 16 MiB request/response limit, 75 s request timeout, 12 s connect timeout, no raw provider error bodies, keys only in Rust memory or configured `.env`.
- Workspace format stays `limiar.workspace` version 1; Bench stays `limiar.bench/1`. Existing Go-only files must load without migration.
- Model IDs and media/dimension rules must match the spec tables exactly; any live verification failure removes the affected model/dimension before release.
- Provider marks are official, unmodified SVG assets rendered as decorative images (`alt=""`, `aria-hidden="true"`), no CSS filter/opacity/transform, with OpenCode ≥16×20 px and ≥8 px clear space.

## Review Focus

- **Dated canonical model slugs:** OpenRouter returns models like `google/gemini-decision-2-20261215` for requested `google/gemini-decision-2`, even with no catalog loaded. Validation must pass offline via registry canonical slugs/date pattern, and reject a different model.
- **Windowed key limits:** an OpenRouter key can have `limit_reset: "weekly"` while all-time `usage` exceeds `limit`; cap progress must use active-window spend (`limit_remaining` or `usage_weekly`), never all-time `usage / limit`.
- **Missing keys in mixed-provider flows:** Compare A=Go/B=OpenRouter with only a Go key must open the OpenRouter key tab before spending any call; an OpenRouter-only user must not be blocked on Go for decision/embedding runs, while LLM chat still requires Go.
- **Unavailable selected models:** a saved/selected OpenRouter model hidden by the live catalog must still be runnable via provider error; only new picker selections are blocked. Navigate/save/reload must not drop it.
- **Malformed OpenRouter answers and legacy Go payloads:** answers missing probabilities, partial score maps, refusals without `message`, or media outside the OR MIME rules must fail closed without mutating previous history; old Go JSON payloads and workspaces must behave identically.

---

### Task 1: Shared registry and Rust model identity

**Files:**
- Create: `src-tauri/data/provider_models.json`
- Create: `src-tauri/src/providers.rs`
- Modify: `src-tauri/src/main.rs` (add `mod providers;`)
- Test: `src-tauri/src/tests.rs`

**Interfaces:**
- Produces:
  - `Provider::{Go, OpenRouter}` (`Serialize`/`Deserialize` as `"go"`/`"openrouter"`), `Provider::decision_endpoint()`, `embedding_endpoint()`, `key_status_endpoint()`, `catalog_endpoint(kind: ModelKind) -> Option<&'static str>`, `env_key(&self) -> &'static str`.
  - `ModelKind::{Decision, Embedding}`.
  - `DecisionSpec { key, provider, remote_id, name, input_key, description_key, canonical_slugs, media: Vec<MediaRule>, questions: Vec<String>, context, decision_index: Option<f64>, price_per_million }`
  - `EmbeddingSpec { key, provider, remote_id, name, description_key, canonical_slugs, dimensions, default_dimensions, max_dimensions, context, price_per_million }`
  - `providers::catalog()`, `providers::decision(key: &str) -> Option<&'static DecisionSpec>`, `providers::embedding(key: &str) -> Option<&'static EmbeddingSpec>`
  - `DecisionSpec::accepts_media(&self, kind: &str, mime: &str) -> bool`, `DecisionSpec::matches_response_model(&self, returned: &str) -> bool`, `EmbeddingSpec::matches_response_model(&self, returned: &str) -> bool`, `EmbeddingSpec::requested_dimensions(&self, value: Option<usize>) -> ApiResult<Option<usize>>` (uses `crate::decisions::ApiResult` and `crate::i18n::tr`).
- Consumes: nothing new.

- [ ] **Step 1: Create the shared registry JSON**

Include:
- `providers.go`: `envKey: "OPENCODE_GO_KEY"`, `decisionEndpoint: "https://opencode.ai/inference/go/systemone/v1/systemone"`, `embeddingEndpoint: "https://opencode.ai/inference/go/openai/v1/embeddings"`, `keyStatusEndpoint: "https://opencode.ai/inference/go/v1/usage"`, no catalog endpoints.
- `providers.openrouter`: `envKey: "OPENROUTER_API_KEY"`, `decisionEndpoint: "https://openrouter.ai/api/v1/decisions"`, `embeddingEndpoint: "https://openrouter.ai/api/v1/embeddings"`, `keyStatusEndpoint: "https://openrouter.ai/api/v1/key"`, `decisionCatalogEndpoint: "https://openrouter.ai/api/v1/models?output_modalities=decisions"`, `embeddingCatalogEndpoint: "https://openrouter.ai/api/v1/embeddings/models"`.
- `decisions`: the 5 existing Go entries (same keys, media, context; `questions` all three) plus the 8 OpenRouter entries from spec §5.2 with exact keys/remote IDs/fallback context/prices/Decision Index and media rules:
  - Go Gemini 2/1 image `[png,jpeg,webp,gif,heic,heif,bmp,tiff]`, audio `[wav,mp3,mpeg,aiff,aac,ogg,flac,m4a,opus,webm,l16,alaw,mulaw]`, video `[mp4,mpeg,mov,avi,webm,wmv,x-flv,3gpp]`, document `[application/pdf]`;
  - Go GPT-6 image `[png,jpeg,webp,gif]`; Go Jev 1.16/1.14 image `[png,jpeg]`;
  - OR Gemini 2/1 same image/video/document, audio without `l16/alaw/mulaw`; OR GPT-6 image `[png,jpeg,webp]`; OR Jev image `[png,jpeg]`; OR Liquid d1.3 and SubQ Snap 1.3 image `[png,jpeg,webp]`; OR Microsoft Decision 1.1 image `[png,jpeg]`;
  - Every media rule is `{ "type": "image|audio|video|document", "mimes": ["..."] }`.
- `embeddings`: 3 existing Go entries plus 4 OpenRouter entries from spec §5.2 with exact dimensions/default/max/context/price.
- `name`, `inputKey`, `descriptionKey` for decisions; `name`, `descriptionKey` for embeddings. Use existing Go translation keys and new keys documented in Task 2.

- [ ] **Step 2: Write failing Rust registry tests in `src-tauri/src/tests.rs`**

Add tests asserting:
```rust
#[test] fn registry_loads_curated_providers_and_keys() { /* 13 decisions, 7 embeddings, unique keys, OR keys start with openrouter: */ }
#[test] fn registry_media_rules_differ_by_provider() { /* OR GPT-6 rejects image/gif, Go accepts; OR Gemini rejects audio/l16, Go accepts; OR Jev rejects image/webp */ }
#[test] fn registry_matches_canonical_response_models() { /* exact, google/gemini-decision-2-20261215, registry canonical slug, rejects google/gemini-decision-1-20261215 and wrong prefixes */ }
#[test] fn registry_validates_embedding_dimensions() { /* OR Gemini 768/1536/3072, Qwen rejects Some(_) and accepts None, OR 3-small 512/1536, OR 3-large 1024/3072 */ }
```
Run: `. .\scripts\windows-env.ps1; cargo test --manifest-path src-tauri/Cargo.toml --locked registry_` — expect compile failure because `providers` is missing.

- [ ] **Step 3: Implement `providers.rs`**

Parse the JSON once with `std::sync::LazyLock` (or `OnceLock`) using `include_str!("../data/provider_models.json")`; derive serde structs, validate duplicate keys/known providers at load, expose static references. Date-version check is exactly `returned.strip_prefix(&(remote_id + "-"))` followed by 8 ASCII digits. Use localized errors in `requested_dimensions`: Gemini Embedding 2 choose 768/1536/3072; Qwen native dimension, do not send dimensions; text-embedding-3-small 512/1536; text-embedding-3-large 1024/3072; messages name the OpenRouter model when provider is OpenRouter and keep existing Go messages where tests rely on them.

- [ ] **Step 4: Run registry tests and cargo check**

Run: `. .\scripts\windows-env.ps1; cargo test --manifest-path src-tauri/Cargo.toml --locked registry_; cargo check --manifest-path src-tauri/Cargo.toml --locked`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src-tauri/data/provider_models.json src-tauri/src/providers.rs src-tauri/src/main.rs src-tauri/src/tests.rs
git commit -m "feat: add shared provider model registry"
```

---

### Task 2: TypeScript catalog, provider helpers, and media/dimension validation

**Files:**
- Create: `src/lib/providers.ts`
- Modify: `src/lib/models.ts`, `src/lib/embedding.ts`, `src/lib/decision.ts`, `src/lib/model-docs.ts`
- Modify: `src/lib/locales/en.ts`, `src/lib/locales/pt-BR.ts`
- Modify: `src/components/Inspector.svelte`, `src/components/Embeddings.svelte` (endpoint constant references only)
- Test: create `tests/providers.test.ts`; modify `tests/models.test.ts`, `tests/decision.test.ts`

**Interfaces:**
- Produces (from `src/lib/providers.ts`):
  - `type Provider = 'go' | 'openrouter'`
  - `providerEndpoints(provider: Provider) -> { decision: string; embedding: string; keyStatus: string; decisionCatalog?: string; embeddingCatalog?: string }`, `envKey(provider)`, `providerLabel(provider): string`, `decisionEndpoint(provider)`, `embeddingEndpoint(provider)`, `isOpenRouterKey(key)`, `remoteModelId(key)`, `providerOfModelKey(key): Provider | undefined`
  - `ProviderOrigins = Record<Provider, string | null>`
- Produces (from `models.ts`): `DecisionModel` union = existing 5 + 8 OR keys; `DecisionModelInfo` adds `provider`, `remoteId`, `mediaRules: readonly { type: DecisionMedia; mimes: readonly string[] }[]`, `pricePerMillion`, `decisionIndex: number | null`; keeps `name`, `input`, `description`, `media`, `context`.
- Produces (from `embedding.ts`): `EmbeddingModel` union = existing 3 + 4 OR keys; `EmbeddingModelInfo` adds `provider`, `remoteId`, `pricePerMillion`; removes `EMBEDDING_ENDPOINT`.
- Produces (from `decision.ts`): removes `ENDPOINT`; call sites use `decisionEndpoint(provider)`.
- Produces Go-only doc types: `GoDecisionModel`/`GoEmbeddingModel` for `model-docs.ts`; no OpenRouter cards/ranks/latency.

- [ ] **Step 1: Write failing TS tests**

In `tests/providers.test.ts` cover:
```ts
it('exposes both providers and preserves legacy Go keys', ...)
it('parses composite keys and formats provider endpoints', ...)
it('builds OR catalog entries from the shared registry', ...) // provider, remoteId, context, price, media rules
it('validates OR media differences and embedding dimensions', ...) // OR GPT-6 rejects image/gif; OR Gemini rejects audio/l16; OR 3-large allows 1024/3072; Go unchanged
```
Update `tests/models.test.ts`: existing key-list expectations become full 13/7 key sets; keep assertions proving the 5 Go decisions/3 Go embeddings behave as before. Add `tests/providers.test.ts` check that `DEFAULT_DECISION === 'gemini-decision-2'` and `DEFAULT_EMBEDDING_MODEL === 'gemini-embedding-2'`. Run `npm.cmd test -- tests/providers.test.ts tests/models.test.ts` — expect failures.

- [ ] **Step 2: Add locale keys**

Add to both locales: `provider.go = "OpenCode Go"`, `provider.openrouter = "OpenRouter"`; OR decision/input/description keys from registry for all 8 OR decisions and 4 OR embeddings (English + Brazilian Portuguese, provider-accurate: OR GPT-6 "PNG, JPEG, and WebP"; OR Gemini text/image/audio/video/PDF; OR Jev PNG/JPEG; description mentions OpenRouter where useful but not required); `models.error.fileFormat` for non-image MIME restriction errors. Keep placeholder sets identical.

- [ ] **Step 3: Implement `providers.ts`, registry-backed `models.ts` / `embedding.ts`**

Load `../../src-tauri/data/provider_models.json`; validate at module init that every registry key is present in the corresponding TS union and vice-versa. Build `decisionModels`/`embeddingModels` entries with lazy `get input()/get description()` using `t(entry.inputKey as TranslationKey)`. Implement `decisionMediaError` using `mediaRules`: missing type uses existing `models.error.mediaType`; image MIME mismatch uses existing `models.error.imageFormat`; non-image MIME mismatch uses new `models.error.fileFormat` with model, mime, and accepted formats. `readEmbeddingDraft` keeps existing error keys and uses registry-driven dimensions; Qwen native error stays `embedding.error.nativeDimensions`.

- [ ] **Step 4: Update endpoint references and doc types**

Replace `ENDPOINT`/`EMBEDDING_ENDPOINT` usages in `Inspector.svelte`, `Embeddings.svelte`, `tests/decision.test.ts`, `tests/workflows.spec.ts` with the new helpers (inspector can still call the existing preview command until Task 7). Update `model-docs.ts` arrays and `samplesMs` keys to Go-only types.

- [ ] **Step 5: Run TS tests and type check**

Run: `npm.cmd test; npm.cmd run check`
Expected: PASS. Checklist: both providers exist, Go rules unchanged, new OR rules enforced, all endpoint references compile.

- [ ] **Step 6: Commit**

```powershell
git add src/lib/providers.ts src/lib/models.ts src/lib/embedding.ts src/lib/decision.ts src/lib/model-docs.ts src/lib/locales/en.ts src/lib/locales/pt-BR.ts src/components/Inspector.svelte src/components/Embeddings.svelte tests/providers.test.ts tests/models.test.ts tests/decision.test.ts tests/workflows.spec.ts
git commit -m "feat: expose provider-aware model catalog in frontend"
```

---

### Task 3: Rust provider credentials, key commands, and OpenRouter usage parsing

**Files:**
- Create: `src-tauri/src/credentials.rs`
- Modify: `src-tauri/src/decisions.rs`, `src-tauri/src/main.rs`, `src-tauri/src/chat.rs` (only if imports/signatures change), `src-tauri/src/tests.rs`

**Interfaces:**
- Produces:
  - `credentials::Credential { header: HeaderValue, origin: &'static str }`; `Credential::new(key: &str, origin: &'static str) -> ApiResult<Self>`; `Credential::local(provider: Provider) -> Option<Self>`; `extract_key(line: &str, key_name: &str) -> Option<&str>`.
  - `ProviderAuth { pub go: Option<Credential>, pub openrouter: Option<Credential> }` with `from_go(Option<Credential>)` test helper and `get(provider)`.
  - `Service::new(http: Client, auth: ProviderAuth) -> Self`.
  - `Service::post_json_for(&self, provider: Provider, url: &str, body: &impl Serialize, session: Option<&str>, anthropic: bool) -> ApiResult<Execution>`; existing `post_json`/`post_json_ext` stay as Go wrappers for chat.
  - `OpenRouterUsage`/`KeyStatus` serialized shapes from spec §5.4; `parse_openrouter_usage(body: &Value) -> ApiResult<OpenRouterUsage>`; `Service::fetch_openrouter_usage(&self) -> ApiResult<OpenRouterUsage>`.
  - Commands: `credential_status(service) -> ProviderOrigins { go, openrouter }`; `set_key(provider: Provider, key: Option<String>, service)`; `reload_key(provider: Provider, service)`; `check_key(provider: Provider, service) -> ApiResult<KeyStatus>`.
- Consumes: Task 1 `Provider`, registry endpoints/env keys.

- [ ] **Step 1: Write failing tests in `src-tauri/src/tests.rs`**

Update existing `extract_key` tests for the new signature and add:
```rust
#[test] fn extracts_each_provider_key_from_env_lines() // GO and OR vars, wrong var ignored, export/quotes/BOM/comment
#[test] fn parses_openrouter_key_usage_and_window_limits() // limit+reset+remaining+daily/weekly/monthly+free tier+effective budget reset
#[test] fn rejects_malformed_openrouter_key_usage() // missing usage, negative/NaN/non-numeric, bad limit_reset, missing data
#[tokio::test] async fn key_status_errors_name_the_provider() // local mock HTTP 401 for openrouter => "Update your OpenRouter key"; Go text unchanged
```
Run `cargo test --manifest-path src-tauri/Cargo.toml --locked key_` — expect failures.

- [ ] **Step 2: Move credentials and add provider auth**

Move `Credential`, `LocalConfig`, `extract_key` to `credentials.rs`; `Credential::local(provider)` reads `provider.env_key()` from configured `.env` (same path rules) or process env, preserving `.env` origin or env key origin. Keep key validation rules. Add `auth: Mutex<ProviderAuth>` to `Service`; update `run()` to construct both credentials locally. `header(provider)` returns provider-specific missing-key error. Parameterize `read_json` and `network_error` by provider (OpenRouter copy from spec; no response error bodies). Update `chat.rs` only for any changed `Service` constructor/signature; chat continues to use Go.

- [ ] **Step 3: Implement usage parsing and commands**

`parse_openrouter_usage` reads `data.usage` (required finite ≥ 0), optional finite non-negative `limit`, `limit_remaining`, `usage_daily`, `usage_weekly`, `usage_monthly`; optional `limit_reset` only `"daily" | "weekly" | "monthly" | null`; optional bool `is_free_tier` default false; optional trimmed `effective_budget.resets_at`. Serialize with camelCase fields (`provider`, `usage`, `limit`, `limitRemaining`, `limitReset`, `usageDaily`, `usageWeekly`, `usageMonthly`, `isFreeTier`, `budgetResetsAt`). `KeyStatus` is tagged by `provider` (`go` flattens existing `GoUsage`; `openrouter` flattens `OpenRouterUsage`). Commands call `GET keyStatusEndpoint` for chosen provider with its auth header and 12 s timeout.

- [ ] **Step 4: Run tests and register commands**

Register `credential_status`, `set_key`, `reload_key`, `check_key` in `run()` (keep `preview_go`/`decide` until Tasks 4/7). Run `cargo test --manifest-path src-tauri/Cargo.toml --locked key_; cargo check --manifest-path src-tauri/Cargo.toml --locked` — PASS.

- [ ] **Step 5: Commit**

```powershell
git add src-tauri/src/credentials.rs src-tauri/src/decisions.rs src-tauri/src/chat.rs src-tauri/src/main.rs src-tauri/src/tests.rs
git commit -m "feat: separate Go and OpenRouter credentials and usage"
```

---

### Task 4: Rust OpenRouter decisions adapter, validation, and preview

**Files:**
- Modify: `src-tauri/src/protocol.rs`, `src-tauri/src/decisions.rs`, `src-tauri/src/main.rs`, `src-tauri/src/tests.rs`

**Interfaces:**
- Produces:
  - `DecisionBody { model: String, state: Value, questions: Map<String, Value> }` (`GoBody` alias optional), `Decision::for_model(self, spec: &'static DecisionSpec) -> Result<DecisionBody, &'static str>`; `Decision::for_go(self)` delegates.
  - `valid_response(body: &DecisionBody, response: &Value, spec: &DecisionSpec) -> bool`.
  - `DecisionPreview { provider: Provider, endpoint: &'static str, body: DecisionBody }` serde camelCase; command `preview_decision(payload: Decision) -> ApiResult<DecisionPreview>`.
  - `Service::execute_decision(&self, id: String, spec: &'static DecisionSpec, body: DecisionBody) -> ApiResult<Execution>`.
- Consumes: Tasks 1/3.

- [ ] **Step 1: Write failing tests**

Add/replace tests:
```rust
#[test] fn openrouter_decision_adapts_state_media_and_noul_criteria()
// text->string, text+image/audio/pdf->array parts with data URLs/raw audio/format, noul true/false translation, choice/score pass-through, OR media rules reject gif (GPT-6) and audio/l16 (Gemini)
#[test] fn preview_decision_returns_provider_endpoint_and_body() // Go vs OR remote model
#[test] fn openrouter_validation_requires_full_probabilities_and_allows_refusal_without_message()
#[test] fn openrouter_validation_accepts_dated_canonical_models_without_catalog()
// uses google/gemini-decision-2 returned as google/gemini-decision-2-20261215; rejects wrong model
```
Run `cargo test --manifest-path src-tauri/Cargo.toml --locked openrouter_` — fail.

- [ ] **Step 2: Refactor protocol conversion**

Replace the hardcoded `DecisionModel` enum with registry `DecisionSpec` lookup. Validate model existence and `spec.questions` support; keep question/input/attachment validation. Build Go state/body exactly as before. For OpenRouter: build `state` (string for text-only, array otherwise) and parts matching current data-URL/audio/file shapes; validate media using `spec.accepts_media`; clone questions and translate `noul.criteria.{true_description,false_description}` to `{true,false}`; choice/score unchanged. Never mutate the original Google-format payload preview.

- [ ] **Step 3: Implement response validation and preview command**

Go: exact model equality plus existing answer checks. OpenRouter: spec matcher; refusal message optional string; require complete probability maps for choice (keys exactly criteria keys) and score (all `0..n-1` keys), valid score range; preserve raw response. `preview_decision` resolves spec and returns provider/endpoint/body. `Service` routes to `spec.provider.decision_endpoint()` using `post_json_for`; Go-only `prompt_feedback` check stays Go-only; provider-specific invalid-response error (`OpenRouter did not return a valid decision for every question.` pt-BR equivalent). Register `preview_decision`; remove `preview_go` from handler once Task 7 updates the frontend (keep alias command temporarily only if needed for a green tree; remove it by Task 11).

- [ ] **Step 4: Run tests and check**

Run: `cargo test --manifest-path src-tauri/Cargo.toml --locked; cargo check --manifest-path src-tauri/Cargo.toml --locked` — PASS (ignored live tests remain skipped).

- [ ] **Step 5: Commit**

```powershell
git add src-tauri/src/protocol.rs src-tauri/src/decisions.rs src-tauri/src/main.rs src-tauri/src/tests.rs
git commit -m "feat: add OpenRouter decisions adapter and validation"
```

---

### Task 5: Rust provider-aware embeddings adapter

**Files:**
- Modify: `src-tauri/src/embeddings.rs`, `src-tauri/src/tests.rs`

**Interfaces:**
- Produces: `embedding_body(spec: &EmbeddingSpec, input: Vec<String>, dimensions: Option<usize>) -> ApiResult<Value>`; `decode_vectors(response: &Value, count: usize, spec: &EmbeddingSpec) -> ApiResult<(Vec<Vec<f64>>, usize)>`; `embed(service, id, input, spec: &'static EmbeddingSpec, dimensions) -> ApiResult<EmbeddingReply>`.
- Consumes: registry `EmbeddingSpec`, `Service::post_json_for`.

- [ ] **Step 1: Write failing tests**

Replace enum tests with spec-driven tests:
```rust
#[test] fn openrouter_embedding_bodies_use_remote_ids_and_dimensions() // OR gemini 768, qwen no dimensions, 3-small 512, 3-large 1024/3072; wrong dims rejected per registry
#[test] fn openrouter_embedding_decoding_checks_model_dated_slug_and_usage() // canonical/dated model passes, mismatch fails, usage.cost/prompt_tokens preserved
```
Run `cargo test --manifest-path src-tauri/Cargo.toml --locked openrouter_embedding` — fail.

- [ ] **Step 2: Implement spec-driven embeddings**

Remove the `EmbeddingModel` enum. `generate_embeddings` resolves `providers::embedding(&model)` and returns localized "Embedding model not available in Limiar." for unknown. Body uses `spec.remote_id`, `spec.requested_dimensions`; endpoint uses `spec.provider.embedding_endpoint()`. Response: Go keeps existing optional-model-match behavior; OpenRouter requires a string model accepted by `spec.matches_response_model` (dated canonical allowed). Parameterize decode errors by provider (`OpenRouter returned vectors with unexpected format or dimensions.` etc.). Keep index ordering, max dimension, zero-vector, count, float-array checks. `usage` returned raw.

- [ ] **Step 3: Run tests/check and commit**

Run `cargo test --manifest-path src-tauri/Cargo.toml --locked; cargo check --manifest-path src-tauri/Cargo.toml --locked` — PASS.

```powershell
git add src-tauri/src/embeddings.rs src-tauri/src/tests.rs
git commit -m "feat: add OpenRouter embeddings adapter"
```

---

### Task 6: Rust live catalog overlay and `model_catalog` command

**Files:**
- Create: `src-tauri/src/catalog.rs`
- Modify: `src-tauri/src/decisions.rs` (Service cache fields/constructors), `src-tauri/src/main.rs`, `src-tauri/src/tests.rs`

**Interfaces:**
- Produces: `CatalogSource::{Live, Cache, Fallback}` serialized lowercase; `LiveModelEntry { key, available, canonical_slug, context_length, input_modalities, input_price_per_million, decision_index }`; `ModelCatalogSection { source, entries: BTreeMap<String, LiveModelEntry> }`; `ModelCatalogResponse { decisions, embeddings }`; `parse_openrouter_catalog(body: &Value, kind: ModelKind) -> ApiResult<Vec<LiveCatalogModel>>`; `merge_catalog(kind, live) -> BTreeMap<String, LiveModelEntry>`; `Service::load_model_catalog(&self) -> ModelCatalogResponse`; command `model_catalog(service) -> ModelCatalogResponse`.
- Consumes: `Provider::catalog_endpoint`, registry specs, `Service.http`.

- [ ] **Step 1: Write failing tests**

Use inline JSON fixtures (decision/embedding catalog responses) to test:
```rust
#[test] fn catalog_merge_maps_curated_models_and_fallback_prices() // available true, price conversion, context, modalities, decisionIndex; missing curated entry => available false entry retained; -1/invalid price ignored
#[tokio::test] async fn catalog_cache_and_fallback_are_reported() // local mock HTTP URL helper: first live, second cache without second request (count server hits), failure => fallback entries empty and no raw error leakage
```
Run `cargo test --manifest-path src-tauri/Cargo.toml --locked catalog_` — fail.

- [ ] **Step 2: Implement parser, merge, cache, command**

Fetch both public endpoints without auth via `read_json`; 10 s timeout; no quota. Catalog item fields: `id`, `canonical_slug`, `context_length`, `architecture.input_modalities`, `pricing.prompt` (parse f64; ignore `< 0`/non-finite), `benchmarks.artificial_analysis.decision_index` (finite number, decisions only). Catalog listing membership marks curated OR entries available; embed all curated OR keys in `entries`; Go entries omitted. Cache merged entries 10 min per kind (`Mutex<Option<(Instant, BTreeMap<String, LiveModelEntry>)>>`); fresh stored cache returns `source: "cache"`; fetch error returns `source: "fallback", entries: {}` (per section). `model_catalog` returns both sections and is registered in `run()`.

- [ ] **Step 3: Run tests/check and commit**

Run `cargo test --manifest-path src-tauri/Cargo.toml --locked catalog_; cargo check --manifest-path src-tauri/Cargo.toml --locked` — PASS.

```powershell
git add src-tauri/src/catalog.rs src-tauri/src/decisions.rs src-tauri/src/main.rs src-tauri/src/tests.rs
git commit -m "feat: expose cached OpenRouter model catalog"
```

---

### Task 7: Frontend API, usage, Studio provider state, Settings keys, Inspector preview

**Files:**
- Create: `src/lib/catalog.ts`
- Modify: `src/lib/api.ts`, `src/lib/usage.ts`, `src/lib/studio.svelte.ts`, `src/lib/decision.ts`, `src/lib/workspace.ts` (only if validation types require), `src/App.svelte`
- Modify: `src/components/Settings.svelte`, `src/components/Inspector.svelte`, `src/components/Pursuit.svelte`, `src/components/ThreeInRow.svelte`, `src/components/AssistantPopup.svelte`
- Modify: `src/app.css` (usage panel styles), locales
- Test: create `tests/catalog.test.ts`; modify `tests/usage.test.ts`

**Interfaces:**
- Produces (`api.ts`): `credentialStatus(): Promise<ProviderOrigins>`; `setKey(provider, key)`, `reloadKey(provider)`; overloaded `checkKey('go'): Promise<GoKeyStatus>`, `checkKey('openrouter'): Promise<OpenRouterKeyStatus>`; `fetchModelCatalog(): Promise<ModelCatalogResponse>` (fallback sections for web); `previewDecision(payload: Payload): Promise<DecisionPreview>`; existing `decide`, `generateEmbeddings`, `cancel` unchanged. Removes `previewGo`.
- Produces (`usage.ts`): `GoKeyStatus = GoUsage & { provider: 'go' }`; `OpenRouterKeyStatus` fields from spec §5.4; `openRouterLimit(status)` returning `{ kind: 'total'|'daily'|'weekly'|'monthly'; limit; spent?; remaining?; percent? } | undefined`.
- Produces (`catalog.ts`): `CatalogSource`, `LiveModelEntry`, `ModelCatalogSection`, `ModelCatalogResponse`, `CatalogModel<T>` and `resolveDecisionCatalog(catalog?)`, `resolveEmbeddingCatalog(catalog?)` returning registry order with `id`, info, `available`, `pricePerMillion`, `context`, `decisionIndex`, `source`; fallback/undefined uses registry snapshot and marks all available; live/cache overlays entries and marks missing curated OR keys unavailable.
- Produces (`studio.svelte.ts`): `origins = $state<ProviderOrigins>`, `keyProvider = $state<Provider>`, `modelCatalog = $state.raw<ModelCatalogResponse|undefined>`, `modelCatalogLoading`; methods `hasKey(provider)`, `requireKey(provider)`, `openKeyDialog(provider?)`, `contextProvider()`, `refreshKeys()`, `ensureModelCatalog(force=false)`, `request<T>(label, send, onError?, provider: Provider = 'go')`. Remove `origin`, `refreshKey`, and direct `modal='key'` checks.
- Consumes: Tasks 2/3/6 backend commands and Task 2 helpers.

- [ ] **Step 1: Write failing TS unit tests**

In `tests/usage.test.ts` add OpenRouter usage cases:
```ts
it('summarizes OpenRouter costs and mixed Go + OpenRouter aggregates', ...)
it('computes windowed OpenRouter limit progress from window spend', ...)
// usage 420, limit 500, limitReset 'weekly', limitRemaining 406.54, usageWeekly 93.46 => percent ~18.69, not 84
// missing usageWeekly/limitRemaining falls back safely; null limit returns undefined
```
In `tests/catalog.test.ts`:
```ts
it('overlays live availability, price, context and Decision Index on curated OR models')
it('keeps Go models unchanged and hides missing OR models via available=false')
it('uses fallback metadata when catalog is absent or section is fallback')
it('resolves embedding catalog availability and prices per provider')
```
Run `npm.cmd test -- tests/usage.test.ts tests/catalog.test.ts` — fail.

- [ ] **Step 2: Implement `api.ts`, `usage.ts`, `catalog.ts`**

Wire new invoke names/args. `fetchModelCatalog` returns fallback response when not desktop. `openRouterLimit`: `undefined` if `limit == null`; `windowSpend = limitReset === 'daily' ? usageDaily : ... : usage`; `spent = limitRemaining != null ? Math.max(0, limit - limitRemaining) : windowSpend`; `remaining = limitRemaining ?? (windowSpend != null ? Math.max(0, limit - windowSpend) : undefined)`; `percent` only when `limit > 0 && spent != null` clamped 0..100. Extend `RawUsage` with optional OR fields (`cost_details`, `is_byok`, `input_tokens_details`) without changing `parseUsage`.

- [ ] **Step 3: Implement Studio provider state and gating**

Replace single `origin` with `origins`; `refreshKeys()` calls `credentialStatus()` and sets `checking=false`, preserving error handling. `requireKey(provider)` sets `keyProvider` and opens key modal when missing. Update all Studio gates:
- `request` calls `requireKey(provider)` (default `'go'`), and no longer checks global origin.
- `run()` decision path requires payload model provider after building payload; `sendText`/`askAssistant` use Go.
- `runAssistantScenario`/`playDecision`/`runBenchSnapshot` pass decision model provider; `runEmbeddingSnapshot` passes embedding provider; `runMedia` passes `'go'`.
- `requestDecisionCompare`/`compareDecisionModels` preflight both A and B providers (first missing opens dialog).
- `requestTextCompare`/`compareTextModels` require Go.
- `ensureModelCatalog`: lazy fetch, set `modelCatalogFetched=true` only when both sections are non-fallback, retry when either fell back.
- `contextProvider()` mapping from spec/plan: embeddings → embedding provider; text chat / multimodal / docs → Go; bench → bench.model provider; compare → compareDecisionA provider; else scenario decision provider. `openKeyDialog(provider?)` sets `keyProvider` and opens modal.
Update `App.svelte` (`refreshKeys`, error banner button `openKeyDialog()`), `Pursuit.svelte`/`ThreeInRow.svelte` (replace `!studio.origin` with `studio.requireKey(providerOfDecisionModel(studio.book.decisionModel))`), `AssistantPopup.svelte` (Go key check for asking; execution relies on Studio request provider check so OR-only proposals are not blocked by missing Go).

- [ ] **Step 4: Build provider tabs and usage panels in `Settings.svelte`**

Key dialog gets provider segmented tabs bound to `studio.keyProvider` with loaded indicators (`origins[provider]`). All key actions pass active provider. Origin label: session → `settings.originSession`; `.env` → `.env · <envKey>`; other → `<envKey>`. Go tab keeps three meters and existing strings. OpenRouter tab shows total usage, cap progress/remaining/window label/reset via `openRouterLimit` and `budgetResetsAt` formatting, daily/weekly/monthly rows when present, free-tier badge, no-limit hint, loading/error/retry/verify. Clear/reload usage when provider/origin changes; ignore stale responses using active-provider guards. Add locale keys for all new labels/provider-specific success messages. Compare confirmation dialog names include provider labels.

- [ ] **Step 5: Update Inspector preview**

`api.ts` calls `previewDecision(payload)`; `Inspector.svelte` derives provider from `source.model`, shows `POST endpoint` and request body from the command, tab label `providerLabel(provider)` ("OpenCode Go"/"OpenRouter"), web-only hint provider-neutral. Keep Google payload tab unchanged. Remove `previewGo` references.

- [ ] **Step 6: Run unit tests + type check**

Run `npm.cmd test; npm.cmd run check` — PASS. (Playwright will fail until Task 11 updates the mock bridge; engine tests for Rust remain green.)

- [ ] **Step 7: Commit**

```powershell
git add src/lib/api.ts src/lib/usage.ts src/lib/catalog.ts src/lib/studio.svelte.ts src/lib/decision.ts src/lib/workspace.ts src/App.svelte src/components/Settings.svelte src/components/Inspector.svelte src/components/Pursuit.svelte src/components/ThreeInRow.svelte src/components/AssistantPopup.svelte src/app.css src/lib/locales/en.ts src/lib/locales/pt-BR.ts tests/catalog.test.ts tests/usage.test.ts
git commit -m "feat: add provider-aware key state, usage and request routing"
```

---

### Task 8: Provider marks, grouped picker, and toolbar provider labels

**Files:**
- Create: `src/components/ProviderMark.svelte`, `public/providers/opencode-logo-light.svg`, `public/providers/openrouter-glyph-ink.svg`, `public/licenses/provider-assets.txt`
- Modify: `src/components/ModelCards.svelte`, `src/components/Toolbar.svelte`, `src/components/ModelCards.svelte` metadata, `src/app.css`, `src/workspace.css` (card layout), locales

**Interfaces:**
- Consumes: `Studio.ensureModelCatalog`, `Studio.modelCatalog`, `resolveDecisionCatalog`, `resolveEmbeddingCatalog`, `providerLabel`, `ProviderMark`.
- Produces: grouped decision/embedding picker cards by provider; `ProviderMark` props `{ provider: Provider }`.

- [ ] **Step 1: Bundle official assets and add source/license note**

Download unmodified official SVGs during implementation:
- `https://opencode.ai/brand/files/opencode-logo-transparent-light.svg` (light-background 4:5 logo) → `public/providers/opencode-logo-light.svg`.
- OpenRouter light-background glyph from `https://openrouter.ai/brand/logos/transparent/glyph/svg/glyph-ink.svg` → `public/providers/openrouter-glyph-ink.svg`.
Record source URLs, retrieval date 2026-12-22, "unmodified, used per brand guidelines" notes and guideline links in `public/licenses/provider-assets.txt`. Verify the SVG files are standalone and display without CSS filters/rewrites.

- [ ] **Step 2: Implement `ProviderMark.svelte` and card styles**

Render `<img alt="" aria-hidden="true">` with class for provider; OpenCode 16×20 px, OpenRouter height 16 px/width auto preserving aspect ratio; no opacity/filter/transform. Cards get `position: relative` and enough right padding/top-row clearance so the mark sits discreetly top-right without overlapping the check/name; OpenCode keeps ≥8 px clear space inside the card. Marks never receive pointer events that block card selection.

- [ ] **Step 3: Rework `ModelCards.svelte` decision/embedding pickers**

On mount for `decision`/`embedding` modes call `void studio.ensureModelCatalog()`. Use `resolveDecisionCatalog(studio.modelCatalog)` / `resolveEmbeddingCatalog(...)`; group in fixed provider order (OpenCode Go, OpenRouter) with headings showing `providerLabel(provider)`. Show all Go entries and OR entries where `available || info === selected`; hide unavailable non-selected OR entries. Cards keep `data-model={id}` (composite for OR), `aria-pressed`, `onclick`; selected unavailable card gets non-picking `disabled`? Keep it visible and non-selectable (no click handler change when already selected; block picking unavailable for another target). Display remote ID (`info.remoteId`) in `code`, input/description, and compact metadata line: formatted price per 1M tokens, formatted context (K/M), `Decision Index {n}` when non-null for decisions; embeddings metadata shows dimensions summary + price. Show `Unavailable` badge. Picker meta note for OR group: `Live OpenRouter catalog` for live/cache or `Offline snapshot` for fallback/undefined. Update hint copy to explain separate provider keys. Keep chat picker branch untouched. Add all new copy keys in both locales.

- [ ] **Step 4: Update `Toolbar.svelte` provider labels**

Replace hardcoded `via OpenCode Go` with `via {providerLabel(model.provider)}` for decisions/embeddings and use parameterized ARIA label (`{model} via {provider} — ...`) in both locales. Text chat stays Go. Key button uses `studio.hasKey(studio.contextProvider())` for dot/title, opens `studio.openKeyDialog()`.

- [ ] **Step 5: Verify and commit**

Run `npm.cmd run check` — PASS; inspect SVG dimensions/asset paths manually in dev build if available.

```powershell
git add src/components/ProviderMark.svelte public/providers public/licenses/provider-assets.txt src/components/ModelCards.svelte src/components/Toolbar.svelte src/app.css src/workspace.css src/lib/locales/en.ts src/lib/locales/pt-BR.ts
git commit -m "feat: group model pickers by provider with provider marks"
```

---

### Task 9: Embeddings UI and Docs reference view

**Files:**
- Modify: `src/components/Embeddings.svelte`, `src/components/Docs.svelte`, `src/lib/model-docs.ts`, locales

**Interfaces:**
- Consumes: registry info, `embeddingEndpoint`, `remoteModelId`, `resolveEmbeddingCatalog`/Studio catalog, `openRouterLimit` unaffected.
- Produces: provider-aware endpoint/preview/result display; Docs remains Go-only rankings with explanatory note.

- [ ] **Step 1: Update `Embeddings.svelte`**

Replace constant endpoint with `embeddingEndpoint(providerOfEmbeddingModel(draft.model))`; model name/description/dimensions lookups use registry info; request JSON preview uses `remoteModelId(run.model)` instead of app key; endpoint row displays provider endpoint (and optionally provider label); dimension controls already driven by helpers. Ensure changing model via picker with OpenRouter updates defaults/options correctly; stale/mismatch checks compare app keys (unchanged). Result cost/tokens still use `billingSummary`/raw usage.

- [ ] **Step 2: Update Docs copy and types**

Keep `embeddingDocs`/`decisionDocs` Go-only. In `Docs.svelte` and `model-docs.ts`, type records as Go-only and label headings/notes as OpenCode Go reference; update `docs.intro`, `modelDocs.embeddingNote`, `modelDocs.decisionNote` copy to state rankings/latency are Limiar's OpenCode Go samples, and add localized `docs.openRouterNote` (shown in Embeddings and Decisions sections) explaining OpenRouter curated models are selectable in the picker with live catalog pricing/availability and no local ranking/latency. Do not change card counts/order. Update `tests/i18n` placeholders naturally via new keys.

- [ ] **Step 3: Verify and commit**

Run `npm.cmd test; npm.cmd run check` — PASS (unit/tsc).

```powershell
git add src/components/Embeddings.svelte src/components/Docs.svelte src/lib/model-docs.ts src/lib/locales/en.ts src/lib/locales/pt-BR.ts
git commit -m "feat: show OpenRouter endpoints and provider scope in Docs and Embeddings"
```

---

### Task 10: Provider labels across Compare, Bench, Games, Conversation, and AI help

**Files:**
- Modify: `src/components/Compare.svelte`, `src/components/Bench.svelte`, `src/components/Results.svelte`, `src/components/Conversation.svelte`, `src/components/Games.svelte`, `src/components/AssistantPopup.svelte`, `src/lib/assistant.ts` (prompt text/copy), locales

**Interfaces:**
- Consumes: `providerOfDecisionModel`, `providerOfEmbeddingModel`, `providerLabel`, `decisionModels[...].provider`, Studio provider gating already in Task 7.

- [ ] **Step 1: Update labels and selectors**

- `Compare.svelte`: A/B selector buttons show model name + provider label; run header meta shows provider label for the run's payload model; mix providers works with existing sequential loop (preflight keys handled in Studio). Settings compare confirmation (Task 7) stays provider-qualified.
- `Bench.svelte`: model `Select` option labels are `${model.name} · ${providerLabel(model.provider)}`; run/baseline labels/headers include provider; existing expectations for metric names unchanged. Confirm `runBench` provider gating uses bench model (Task 7).
- `Results.svelte`: result meta shows model name plus provider label (or accessible separator) for real runs, not samples.
- `Games.svelte` / `Pursuit.svelte` / `ThreeInRow.svelte`: key checks already provider-aware; optional provider label in caption/ARIA next to model name where space allows without breaking layout; at minimum the visible model context includes provider label in the games hint/caption.
- `Conversation.svelte`: decision conversation empty/chat context shows selected model with provider; text LLM untouched (`via OpenCode Go`).
- `assistant.ts` + `AssistantPopup.svelte`: prompt lists registry models with app keys and provider explanation (OpenRouter models require `openrouter:` key format); proposal previews show provider label beside model name; parsing already uses registry validators; confirm `decisionWithModel`/embedding validation accepts OR keys. AI help chat remains Go-only; running proposals uses Studio provider gating.

- [ ] **Step 2: Verify and commit**

Run `npm.cmd test; npm.cmd run check` — PASS.

```powershell
git add src/components/Compare.svelte src/components/Bench.svelte src/components/Results.svelte src/components/Conversation.svelte src/components/Games.svelte src/components/Pursuit.svelte src/components/ThreeInRow.svelte src/components/AssistantPopup.svelte src/lib/assistant.ts src/lib/locales/en.ts src/lib/locales/pt-BR.ts
git commit -m "feat: label providers across decision workflows"
```

---

### Task 11: Extend Playwright bridge and end-to-end coverage

**Files:**
- Modify: `tests/desktop.ts`, existing specs (`tests/status.spec.ts`, `tests/controls.spec.ts`, `tests/workflows.spec.ts`, `tests/model-lab.spec.ts`, `tests/workspace-bench.spec.ts`, `tests/activity.spec.ts`, `tests/assistant.spec.ts`, `tests/chat-ux.spec.ts`, `tests/docs.spec.ts`, `tests/i18n.spec.ts`, `tests/layout.spec.ts`, `tests/usage.spec.ts`, etc.)
- Create: `tests/openrouter.spec.ts`

**Interfaces:**
- Consumes: new IPC commands and UI from Tasks 7–10; produces test-only bridge controls.

- [ ] **Step 1: Extend `tests/desktop.ts` bridge**

Maintain `origins` per provider (default: Go `.env`, OpenRouter null unless scenario overrides), mock:
- `credential_status` → `{go, openrouter}`; `set_key`/`reload_key` per provider; `check_key` per provider (Go meters fixture; OpenRouter key fixtures with limit/no-limit/windowed cases); `model_catalog` controllable live/fallback fixtures; `preview_decision` → provider endpoint/body (with noul translation for OR); `decide` returns Go-shaped or OR-shaped raw response with `provider`, `id`, `usage.cost` based on composite key; `generate_embeddings` returns provider-shaped usage/vectors for OR keys. Expose helpers/controls on window for tests (switch catalog fallback, capture calls/models/provider per decide/embed, set OR usage fixture, failOn model, missing-key transitions). Keep existing test window helpers backward compatible where feasible.

- [ ] **Step 2: Update existing Playwright specs**

Update key-dialog interactions for provider tabs (Go remains default), status dot expectations, picker card labels/data-model keys (`openrouter:`), Compare/Bench option labels, Inspector preview label/endpoint, docs notes. Keep screenshots out unless explicitly regenerating readme-shots. Run targeted tests as you go: `npx playwright test tests/status.spec.ts ...` (or `npm.cmd run test:e2e`).

- [ ] **Step 3: Add `tests/openrouter.spec.ts` scenarios**

Required flows:
1. Picker groups Go/OpenRouter, provider marks are decorative (`img[aria-hidden="true"]`), live price/context/Decision Index visible; fallback state shows "Offline snapshot".
2. Selecting OR Gemini 2 updates toolbar to `via OpenRouter`; running with only Go key opens key dialog on OpenRouter tab, does not call `decide`; adding OR key runs, displays cost from `usage.cost`, and keeps Go key intact.
3. With only OR key, OR decision/embedding run succeeds; Go LLM chat/Compare-text opens Go key tab.
4. Settings OpenRouter usage: windowed limit bar uses window spend, no-limit hint, daily/weekly/monthly rows, free tier, verify/remove/reload, Go panel unchanged.
5. Compare Go Gemini Decision 2 vs OR Gemini Decision 2: both run, provider labels visible; missing OR key preflight opens OR tab before any call; failure in B preserves A.
6. Bench OR model selector labels provider, runs batch, aggregates cost; games with OR model prompt for OR key and work after adding key.
7. Embeddings OR model: dimension options change, endpoint/preview show OpenRouter remote ID/URL, run returns cost/vectors; workspace save/reopen preserves composite keys.
8. AI help proposal with OR model asks for OR key on execute, not Go; OR-only user can execute an OR-only proposal.
9. Unavailable OR selected model: live catalog missing entry shows Unavailable in picker, still remains selected and can Run, provider error surface; non-selected missing OR model is hidden.
10. Legacy Go workspace fixture loads unchanged and runs via Go; malformed OR response missing probabilities fails without altering previous history.

- [ ] **Step 4: Run full E2E and commit**

Run `. .\scripts\windows-env.ps1; npm.cmd run test:e2e` — PASS. Fix any spec drift in implementation files.

```powershell
git add tests
git commit -m "test: cover OpenRouter provider flows end to end"
```

---

### Task 12: Documentation, live OpenRouter verification, and final checks

**Files:**
- Modify: `docs/REFERENCE.md`, `docs/REFERENCE.pt-BR.md`, `README.md`, `README.pt-BR.md`
- Modify (only if verification reveals differences): `src-tauri/data/provider_models.json`, corresponding tests/copy/docs

**Interfaces:**
- Consumes all prior tasks; live env `OPENROUTER_API_KEY`.

- [ ] **Step 1: Update English and Portuguese documentation in sync**

Update `REFERENCE.md` and `REFERENCE.pt-BR.md` with matching structure/language switchers: model/provider tables (5 Go + 8 OR decisions; 3 Go + 4 OR embeddings), OpenRouter media/audio restrictions and dimensions, provider-aware workflows (Compare/Bench/Games/Conversation/Lab/Multimodal/Inspector/Embeddings/AI help/Docs scope), OpenRouter API requests/response validation/canonical models/noul translation, key setup (`OPENCODE_GO_KEY` + `OPENROUTER_API_KEY` in env or same `.env`; per-provider session keys; no key readback), usage endpoints (`/v1/usage`, `/api/v1/key` windowed limits semantics, per-call `cost` display), catalog refresh/fallback, errors, limits, provider asset notes. Update README/README.pt-BR features and overview to mention OpenRouter decisions/embeddings with separate provider keys and selection, chat remains Go-only. Do not invent benchmarks/rankings. Regenerate screenshots only if current README shots are materially misleading; otherwise leave untouched.

- [ ] **Step 2: Live OpenRouter verification pass**

Confirm `OPENROUTER_API_KEY` is present without printing it (env or configured `.env`). The key was not yet present in env/`.env` at planning time; ask the user to set it (environment or ignored `.env`) before this step, never paste in chat. Run an explicit live check (ignored Rust test or temporary local script not committed with secrets) covering:
- `GET /api/v1/key` parse and limits;
- each of the 8 curated decision models with one `noul` (true/false descriptions), one `choice`, one `score`, text state; verify probabilities, model matcher, usage cost;
- media fixtures where applicable (Gemini image/audio/video/PDF, image models PNG/JPEG/WebP as allowed; use `fixtures/media` and a small WebP/JPEG generated if needed; do not commit generated temp files);
- each of the 4 embedding models with default/native and every dimension option;
- catalog overlay matches curated availability/prices/canonical slugs.
Handle 402/401/429 as account/access issues to report, not model passes. If any model/dimension fails the contract, adjust or remove it from registry + tests/locales/docs/README before commit; record verification results/dates in the commit message or PR notes. Do not paste/log the key.

- [ ] **Step 3: Run the full verification suite**

```powershell
. .\scripts\windows-env.ps1
npm.cmd test
npm.cmd run check
npm.cmd run test:e2e
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo test --manifest-path src-tauri/Cargo.toml --locked
cargo clippy --manifest-path src-tauri/Cargo.toml --locked --all-targets -- -D warnings
```
Expected: all pass; report the live verification results honestly, including any removed models or unverified aspects.

- [ ] **Step 4: Commit docs/verification adjustments**

```powershell
git add docs/REFERENCE.md docs/REFERENCE.pt-BR.md README.md README.pt-BR.md src-tauri/data/provider_models.json
git commit -m "docs: document OpenRouter decisions and embeddings"
```
(If verification changed code/tests, stage those files in this or a preceding fix commit with an appropriate message.)

---

## Self-Review Notes (author check)

- Spec coverage: registry/identity (Tasks 1–2), keys/usage (Tasks 3/7), decisions adapter/preview/validation (Task 4/7), embeddings (Tasks 5/9), catalog overlay (Tasks 6/7/8), provider picker + marks (Task 8), usage UI + provider gating (Task 7), workflow labels/docs scope (Tasks 9/10/12), E2E+live gate (Tasks 11/12). Chat remains Go-only throughout.
- Review Focus tests are pinned in: dated slugs (Task 4/5), windowed limits (Tasks 3/7/11), mixed-provider missing keys (Tasks 7/11), unavailable selected models (Tasks 6/8/11), malformed answers/legacy payloads (Tasks 2/4/11).
- Type consistency: `ProviderOrigins`/`keyProvider`/`request(...provider)` and `resolve*Catalog` names are used consistently across Tasks 7–10.
- Live verification prerequisite: env/.env key was not detected at planning time; Task 12 explicitly requires the user to set it before the live pass and to remove unverified entries if unavailable.
