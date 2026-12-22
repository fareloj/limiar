# OpenRouter for Decisions and Embeddings — Design

- **Date:** 2026-12-22
- **Status:** Approved (2026-12-22)
- **Approval notes:** User chose approach A (curated OpenRouter catalog + live metadata), chat LLMs out of scope, explicit provider selection with provider marks on cards. User confirmed a valid OpenRouter key will be available via environment/ignored `.env` and authorized the minimal-spend live verification calls described in section 6.
- **Scope:** Limiar desktop app (Tauri 2, Rust, Svelte 5/TypeScript)
- **Related work:** OpenCode Go stays the default provider and remains the only provider for chat LLMs.

## 1. Intent and why

Limiar currently talks only to OpenCode Go for decision models, embeddings, and chat LLMs. We want decision models and embeddings from **OpenRouter** to work as a first-class alternative, without regressing the existing OpenCode Go flow.

The user's requirements:

1. OpenRouter is a separate provider with its own models, key, usage display, and billing; OpenCode Go and OpenRouter coexist.
2. Use a curated OpenRouter catalog whose availability and metadata (price, context, Decision Index, canonical ID) refresh from OpenRouter's public catalog, with an offline fallback.
3. Chat LLMs stay out of scope for this change; they will be handled later.
4. The provider must be visually explicit everywhere a model is chosen or shown. When assets permit, each model card shows the provider's official logo discreetly in a corner.
5. The behavior must be correct against the real OpenRouter Decisions and Embeddings APIs, including response validation, model versioning, refusals, media, costs, and errors.

## 2. Goals, non-goals, and anti-goals

### Goals

- Decision models and embeddings can be selected from either OpenCode Go or OpenRouter and used across Lab, Compare, Bench, Games, Conversation → Decisions, Multimodal tests, Embeddings, and AI help proposals.
- OpenCode Go and OpenRouter credentials are independent, live only in Rust memory or the configured local `.env`, and are never returned to the frontend.
- OpenRouter requests are adapted to its canonical API (`/api/v1/decisions`, `/api/v1/embeddings`) and its responses are validated without discarding raw provider fields needed by the Inspector.
- Existing workspace files, Bench files, examples, and defaults keep working unchanged.
- Pricing/availability metadata from the OpenRouter catalog is refreshed live when possible and transparently falls back offline.
- New behavior is covered by unit, Rust, component/Playwright, and an explicit live OpenRouter smoke pass.

### Non-goals (this change)

- OpenRouter chat LLMs, chat model catalog, or OpenRouter routing for the built-in AI help model.
- Dynamic listing of every OpenRouter decision/embedding model, aliases (`~...`), `:free` suffixes, or models that only support extraction/other question types.
- Streaming, rerank, extraction questions (`extract_*`, `multi_extract_*`), `box`, `multi_choice`, or multimodal embedding inputs.
- Changing the default provider away from OpenCode Go.
- Publishing OpenRouter quality rankings or latency samples. Docs rankings remain based on Limiar's existing OpenCode Go measurements.

### Anti-goals

- Do not present OpenRouter-only models as verified if they have not been exercised with the same app contract.
- Do not invent or synthesize probabilities or costs when a provider omits them.
- Do not merge both providers into one unlabelled model list or silently route to whichever key is available.
- Do not surface raw provider error bodies, keys, or hidden chain-of-thought-like fields in UI/logs.

## 3. Constraints

- **Bilingual product:** all new UI copy, ARIA labels, errors, and docs must exist in English (`en`) and Brazilian Portuguese (`pt-BR`) with matching placeholders. Model names and IDs stay untranslated.
- **Offline-capable desktop app:** network failures must not make existing Go models or saved OpenRouter selections unusable; catalog metadata falls back to a bundled snapshot.
- **Security:** no secrets in webview, logs, workspace files, or repository. Requests are HTTPS-only, redirects disabled, request/response bodies limited to 16 MiB, and server error bodies are not echoed.
- **Existing contracts:** workspace format stays `limiar.workspace` version 1; Bench stays `limiar.bench/1`; existing payload schema (`model`, `input`, `questions`) and question shapes stay valid.
- **OpenRouter API facts verified on 2026-12-22:**
  - Decisions: `POST https://openrouter.ai/api/v1/decisions`; models listed by `GET https://openrouter.ai/api/v1/models?output_modalities=decisions`.
  - Embeddings: `POST https://openrouter.ai/api/v1/embeddings` (OpenAI-compatible); models listed by `GET https://openrouter.ai/api/v1/embeddings/models`.
  - Auth: `Authorization: Bearer <OPENROUTER_API_KEY>`; key/limits endpoint: `GET https://openrouter.ai/api/v1/key`.
  - Decisions response: `{ id, model, provider, answers, usage }` where `usage.cost` is exact credits. The returned `model` can be a dated canonical slug (for example `google/gemini-decision-2-20261215` or `typesafe/jev-1.14-20261014`) even when the request used the undated alias.
  - Embeddings response: `{ object: "list", data: [{ index, embedding }], model, usage }`; `usage` includes `prompt_tokens`, `total_tokens`, and `cost` (credits).
  - `noul` criteria on OpenRouter are canonically `{ "true": ..., "false": ... }`. Limiar sends `true_description` / `false_description`; the OpenRouter adapter must translate them.
  - Per-question refusals may be `{ "type": "refusal" }` with no `message`.
  - OpenRouter's published Decisions/Embeddings contract marks `choice`/`score` probabilities as optional. Limiar requires full probability maps for its distribution UI and Bench matching; curated models must be live-verified to return them.
- **Brand assets:**
  - OpenCode publishes official logo SVGs and guidelines at `https://opencode.ai/brand`: logo is 4:5, minimum 16×20 px, must not be recolored/stretched, and must keep clear space of two strokes (8 px at 16 px width).
  - OpenRouter publishes official marks at `https://openrouter.ai/brand`: use an unmodified glyph; do not stretch, recolor, or remix. The app is light-theme only, so use the light-background variants.
  - Provider SVG marks are bundled unmodified. The provider name is always present in text, so marks are decorative (`alt=""`, `aria-hidden="true"`) and never the sole provider cue.

## 4. Approaches considered

### A. Coexisting provider + curated OpenRouter catalog with live metadata overlay (chosen)

OpenCode Go stays intact. OpenRouter is added as a second provider with a curated, verified subset of decision/embedding models. Static registry data drives validation and offline fallback; public OpenRouter catalog data overlays availability, price, context, and benchmarks when online. Provider and model key travel together; keys are separate.

- **Pros:** Predictable UX, validated contracts, deterministic offline behavior, accurate live metadata, bounded scope, no regression to Go.
- **Cons:** Only the curated subset is exposed; adding models later requires a registry + verification update. Some OpenRouter-contract edge cases (optional probabilities) must be gated by verification.

### B. Dynamic full OpenRouter catalog

List every OpenRouter decision/embedding model and infer capabilities from catalog metadata.

- **Pros:** Broadest coverage with no curated maintenance.
- **Cons:** Catalog metadata does not express per-provider question compatibility, dimension constraints, media limits, or probability guarantees; exposes adapters that do not match Limiar's flow; harder to keep "works perfectly" true.

### C. Static minimum (OpenRouter equivalents only, no live catalog)

Add only the equivalents of the existing 5 decisions and 3 embeddings with hardcoded metadata.

- **Pros:** Smallest implementation.
- **Cons:** Prices, availability, context, and canonical IDs go stale; misses OpenRouter-only models that fit the contract; contradicts the requested live metadata behavior.

**Decision:** Approach A, with chat LLMs excluded and provider choices shown explicitly. OpenCode Go remains the default.

## 5. Design

### 5.1 Provider and model identity

- Add `Provider = 'go' | 'openrouter'`; UI names are "OpenCode Go" and "OpenRouter".
- A model key is a single string stored in payloads, workspace files, runs, Bench state, and Embeddings drafts:
  - **OpenCode Go keys are unchanged:** `gemini-decision-2`, `jev-1.16`, `gemini-embedding-2`, etc. No migration is needed, and old workspaces remain valid.
  - **OpenRouter keys use an `openrouter:` prefix:** `openrouter:google/gemini-decision-2`, `openrouter:openai/gpt-6-luna-decisions`, `openrouter:google/gemini-embedding-2`, etc.
  - The registry parses a key into `{ provider, remoteId }`; the remote ID is what is sent in `model` to the provider. The app never constructs OpenRouter URLs or model IDs from untrusted input.
- Defaults remain Go: `DEFAULT_DECISION = 'gemini-decision-2'`, `DEFAULT_EMBEDDING_MODEL = 'gemini-embedding-2'`. Existing examples, Bench defaults, and multimodal fixtures keep using Go Gemini Decision 2.
- A single shared registry file, `src-tauri/data/provider_models.json`, is the source of truth compiled into both Rust (`include_str!`) and TypeScript (JSON import), like `chat_models_fallback.json`. It holds:
  - provider definitions (display key, env variable name, endpoints);
  - decision entries: `key`, `provider`, `remoteId`, media capabilities with accepted MIME sets, question kinds supported (`noul`, `choice`, `score`), fallback context, fallback input price per million tokens, canonical slugs known from verification (if different from `remoteId`);
  - embedding entries: `key`, `provider`, `remoteId`, dimension options, default dimensions, max dimensions, fallback context, fallback input price.
  - Localized display names/descriptions/input labels remain in locale files keyed by model key and/or media kind; the registry holds only non-localized data.
- Domain types become registry-derived:
  - `DecisionModel = keyof typeof decisionModels`, `EmbeddingModel = keyof typeof embeddingModels`, with each info object carrying `provider` and `remoteId` in addition to existing display fields.
  - Helpers: `providerOf(modelKey)`, `remoteModelId(modelKey)`, `modelDisplayLabel(key)` (name only), `providerLabel(provider)`, `isOpenRouterKey(key)`.
  - All existing `isDecisionModel` / `isEmbeddingModel` call sites keep working for both providers.
- `decisionMediaError` and Rust validation use the registry's per-provider media rules, not a shared hardcoded list. This allows intentional provider differences (e.g. Go GPT-6 accepting GIF while OpenRouter GPT-6 accepts PNG/JPEG/WebP; OpenRouter Gemini not accepting Go-only `l16`/`alaw`/`mulaw` audio).

### 5.2 Curated model catalog

#### OpenCode Go (unchanged behavior)

- Decisions (5): `gemini-decision-2`, `gemini-decision-1`, `gpt-6-luna-decision`, `jev-1.16`, `jev-1.14`.
- Embeddings (3): `gemini-embedding-2`, `qwen3-embedding-8b`, `text-embedding-3-small`.
- Existing media rules, dimension rules, context values, endpoints, and request shapes are preserved.

#### OpenRouter decisions (8)

| App key | OpenRouter remote ID | Media accepted in Limiar | Fallback context | Fallback input price / 1M tokens | Fallback Decision Index |
| --- | --- | --- | ---: | ---: | ---: |
| `openrouter:google/gemini-decision-2` | `google/gemini-decision-2` | image, audio*, video, PDF | 262,144 | $0.10 | 79 |
| `openrouter:google/gemini-decision-1` | `google/gemini-decision-1` | image, audio*, video, PDF | 262,144 | $0.10 | 66 |
| `openrouter:openai/gpt-6-luna-decisions` | `openai/gpt-6-luna-decisions` | image (PNG/JPEG/WebP) | 1,050,000 | $0.10 | 60 |
| `openrouter:typesafe/jev-1.16` | `typesafe/jev-1.16` | image (PNG/JPEG) | 262,144 | $0.021 | — |
| `openrouter:typesafe/jev-1.14` | `typesafe/jev-1.14` | image (PNG/JPEG) | 262,144 | $0.042 | 66 |
| `openrouter:liquid/d1.3` | `liquid/d1.3` | image (PNG/JPEG/WebP) | 65,536 | $0.02 | 75 |
| `openrouter:microsoft/microsoft-decision-1.1` | `microsoft/microsoft-decision-1.1` | image (PNG/JPEG) | 32,768 | $0.042 | 68 |
| `openrouter:subquadratic/subq-snap-1.3` | `subquadratic/subq-snap-1.3` | image (PNG/JPEG/WebP) | 393,216 | $0.02 | 77 |

\* OpenRouter Gemini audio accepts the OpenRouter-supported formats (`wav`, `mp3`/`mpeg`, `m4a`, `aac`, `aiff`, `flac`, `ogg`, `opus`, `webm`); it excludes Limiar's Go-only `audio/l16`, `audio/alaw`, and `audio/mulaw`. Image inputs keep Limiar's existing image MIME set, and PDF uses the existing `application/pdf` document path. Video uses the existing video MIME set.

All 8 models are documented by OpenRouter adapters as accepting `noul`, `choice`, and `score`; all are included only if the live verification pass confirms full probability maps and form conversions for the three question types. Values above are offline fallback values captured from the public catalog on 2026-12-22 and are replaced by live metadata when available.

#### OpenRouter embeddings (4)

| App key | OpenRouter remote ID | Dimension options | Default | Max | Fallback context | Fallback price / 1M tokens |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| `openrouter:google/gemini-embedding-2` | `google/gemini-embedding-2` | 768, 1,536, 3,072 | 768 | 3,072 | 8,192 | $0.20 |
| `openrouter:qwen/qwen3-embedding-8b` | `qwen/qwen3-embedding-8b` | native only (none sent) | — | 4,096 | 40,960 | $0.01 |
| `openrouter:openai/text-embedding-3-small` | `openai/text-embedding-3-small` | 512, 1,536 | 1,536 | 1,536 | 8,192 | $0.02 |
| `openrouter:openai/text-embedding-3-large` | `openai/text-embedding-3-large` | 1,024, 3,072 | 3,072 | 3,072 | 8,192 | $0.13 |

The embedding UI stays text-only. Before the registry is finalized, live probes verify every model and dimension option; any rejected dimension option is removed from the registry (or the model becomes native-only if dimensions are not accepted), and any model that cannot satisfy the embedding contract is dropped. `text-embedding-3-large` is included to exercise an OpenRouter-only embedding model beyond the three Go equivalents.

#### Live metadata overlay

- Add Rust command `model_catalog()`:
  - Fetches `GET https://openrouter.ai/api/v1/models?output_modalities=decisions` and `GET https://openrouter.ai/api/v1/embeddings/models` publicly, with no credentials and no quota spend.
  - 10-second timeout, 10-minute in-memory cache, matching the chat catalog pattern.
  - Returns two sections (`decisions`, `embeddings`), each `{ source: 'live' | 'cache' | 'fallback', entries: Record<appKey, LiveModelEntry> }`.
  - `LiveModelEntry`: `available`, optional `canonicalSlug`, `contextLength`, `inputModalities`, `inputPricePerMillion` (derived from catalog prompt price, `-1`/invalid ignored), and `decisionIndex` (decisions only, from `benchmarks.artificial_analysis.decision_index` when numeric).
  - Only curated OpenRouter keys get entries; Go models use registry data directly. If a catalog request fails, that section is `fallback` and the frontend uses the bundled snapshot values.
- Frontend state in `Studio`: `modelCatalog` cache loaded lazily when a decision or embedding model picker opens (like the chat catalog); retries later if the last source was `fallback`. No blocking on app startup.
- Visibility and selection:
  - With `live`/`cache`, curated OpenRouter models absent from the live catalog are hidden from the picker unless currently selected/saved; a selected unavailable model stays visible with an "Unavailable" badge and cannot be picked for a new selection.
  - **Availability only gates new picker choices, never execution of an already-selected/saved model.** Run, Compare, Bench, Games, Assistant-driven runs, and saved workspaces may still call an unavailable selected model; the provider remains the source of truth and returns its own error (mapped as usual). This avoids stale-catalog blockers and keeps offline/saved workspaces usable. No execution path checks catalog availability.
  - With `fallback`, all curated models remain available using fallback metadata; the picker shows a localized "Offline snapshot" meta note. Live metadata is labeled as coming from the OpenRouter catalog.
  - Live overlay never expands media authorizations automatically; media validation stays deterministic from the registry. Live `inputModalities`/price/context/Decision Index are display metadata; a model whose live input modalities no longer cover its curated media should be removed from the registry after verification.
- Picker cards show the provider group, and each card includes: model name, remote ID (without the `openrouter:` app prefix), input summary, and a compact metadata line (input price per 1M tokens, context, Decision Index when present). Unavailable models show a badge instead of being silently removed while selected.

### 5.3 Backend architecture and IPC

#### Credentials and provider state

- Refactor `Service` so credentials are held per provider, e.g. `auth: Mutex<ProviderAuth>` with fixed fields for Go and OpenRouter. The single global running/cancel slot remains as today; one long-running call at a time is an existing app behavior.
- Key sources per provider:
  - Go env variable: `OPENCODE_GO_KEY` (unchanged).
  - OpenRouter env variable: `OPENROUTER_API_KEY`.
  - `limiar.local.json` stays `{ "key_file": "<absolute path to .env>" }`. The `.env` reader extracts only the requested provider's variable (supports `export`, quotes, BOM, inline comments), ignores all other variables, and never loads `.env` into the process environment.
  - Without `limiar.local.json`, the process environment is checked for the provider's variable.
  - Session keys pasted in the UI are held only in memory per provider. Key validation remains "single ASCII token, no whitespace/Bearer prefix, length ≤ 4096" without hardcoding OpenRouter prefixes.
- Tauri command changes:
  - `credential_status() -> { go: Origin | null, openrouter: Origin | null }` where `Origin` is `'session' | '.env' | env variable name`.
  - `set_key(provider, key: string | null)`; `reload_key(provider)`; `check_key(provider)` returning a tagged union (`provider: 'go'` with existing meters; `provider: 'openrouter'` with key usage summary).
  - `preview_decision(payload) -> { provider, endpoint, body }`, replacing `preview_go`.
  - `decide` and `generate_embeddings` keep their names/argument shapes; they resolve provider and remote model from the registry key in the payload/model argument.
  - `model_catalog()` as described above. Chat commands remain unchanged and use only Go credentials.
- Missing credential error is provider-specific: Go keeps its current message; OpenRouter returns a localized message telling the user to configure their OpenRouter key.
- HTTP client behavior: same HTTPS-only, no redirects, connect timeout 12s, total timeout 75s, 16 MiB request/response limits, versioned `User-Agent: Limiar/<version>`. OpenRouter requests send `Authorization: Bearer ...`; no extra attribution headers are required.
- Provider-specific error mapping in Rust (status-based localized messages; never echo raw response bodies):
  - 400/422: rejected request; check input/model/attachments (for capability mismatches, keep generic and actionable rather than exposing provider text).
  - 401: invalid/expired key; update OpenRouter key.
  - 402: insufficient credits or key limit reached; check OpenRouter credits/key limit.
  - 403: access denied; check key permissions/model availability.
  - 404: endpoint/model not available on OpenRouter.
  - 408/network timeout: provider took too long; check connection.
  - 413: input too large; reduce text/attachments.
  - 429: OpenRouter rate limit reached; wait or check key limit.
  - 5xx (including 529): temporarily unavailable/provider overloaded; try later.
  - Non-JSON/invalid payload: OpenRouter returned an unexpected response.
  - Connection failure: could not connect to OpenRouter.
  - Error messages update per provider for decisions, embeddings, key verification, and catalog fetching must not blame OpenCode Go.

#### Decisions adapter

- Shared payload validation stays: question count 1..1000, IDs `[A-Za-z0-9_-]{1,64}`, `noul` criteria keys `true_description`/`false_description`, choice 2..255 valid keys with string descriptions, score 2..255 non-empty levels, input text or parts, base64 validity, ≤ 8 MiB attachments, 16 MiB serialized request.
- Resolve the registry entry by app key; reject unknown keys, wrong provider/model kind, or unsupported question types with localized errors.
- Build provider-native bodies:
  - **OpenCode Go:** existing `GoBody { model: remoteId, state, questions }` unchanged, including its state/part conversion.
  - **OpenRouter:** `{ model: remoteId, state, questions }` where:
    - text-only input becomes a string `state`;
    - text + attachments becomes an array of plain text strings and content parts, in original order;
    - a single attachment becomes a one-item `state` array (or the part directly; one consistent shape, array, is used);
    - part shapes: `image_url` with `data:<mime>;base64,...` URL, `video_url` with data URL, `input_audio` with raw base64 data + format subtype, `file` with `file_data` data URL (PDF);
    - `noul` questions clone their criteria translated to `{ true?: ..., false?: ... }`; `choice` and `score` are passed through; instructions stay unchanged;
    - no `provider` routing preferences, `session_id`, or `assets` are added in this change. Attachments stream inline in `state`, matching the supported adapters for the curated models.
  - The OpenRouter adapter reuses the same attachment validation but applies the registry's OpenRouter MIME rules (e.g. rejects GIF for OpenRouter GPT-6, rejects `l16`/`alaw`/`mulaw` audio for OpenRouter Gemini, accepts PDF only for models declaring `document`).
- Response validation:
  - Require an `answers` object with exactly the requested question IDs.
  - Each answer is either a refusal (optional string `message`; omission is valid) or the matching type:
    - `noul`: number in `[0,1]`; optional `confidence` in `[0,1]`;
    - `choice`: `choice` key must be in `criteria`; OpenRouter requires a full `probabilities` map whose keys match criteria and values are in `[0,1]`; optional confidence in `[0,1]`; Go keeps its existing subset/key checks;
    - `score`: numeric `score` in `[0, levels-1]`; OpenRouter requires a full `probabilities` map keyed by every level index (`0..n-1`) with values in `[0,1]`; Go keeps its existing key-subset checks; optional `legend` and confidence preserved; missing/partial maps are invalid for OpenRouter.
  - Go keeps exact remote ID equality and its existing validation behavior otherwise; any tightening described here as "OpenRouter requires" applies only to OpenRouter.
  - Model identity check: Go keeps exact remote ID equality. OpenRouter accepts the returned model if it equals the requested remote ID, a canonical slug recorded in the registry at verification time, or matches `remoteId + "-" + 8 digits` (date-versioned canonical form). Any other model is rejected as an invalid response. Go still rejects exact mismatches.
  - **Response validation never depends on the live catalog and never fetches it during a run.** The registry's verified canonical slugs plus the date-versioned pattern make `decide` and embedding calls deterministic even when the app is offline or the catalog was never loaded. The live catalog cache is used only for picker metadata/availability.
  - Go's `prompt_feedback/block_reason` rejection stays Go-only; OpenRouter moderation/refusal is represented by HTTP errors or per-question refusals.
  - Preserve the entire raw response object as `Execution.response` (including `id`, `provider`, `annotations`, `usage.cost`, `cost_details`, `is_byok`, `input_tokens_details`). No fields are stripped or normalized in the response.
  - Measure `durationMs` client-side around the HTTP call as today.
- Preview: `preview_decision` returns `{ provider, endpoint, body }` using the same provider-native adapter. The Inspector shows the Google payload tab plus a provider-native request tab whose title/endpoint/body follow the selected model's provider.

#### Embeddings adapter

- Resolve registry key; validate model kind/provider and dimension rules. OpenRouter rules:
  - `google/gemini-embedding-2`: send `dimensions` only for 768, 1536, or 3072;
  - `qwen/qwen3-embedding-8b`: never send `dimensions`; require `dimensions = null` (native output, 4096);
  - `openai/text-embedding-3-small`: send 512 or 1536;
  - `openai/text-embedding-3-large`: send 1024 or 3072 (adjust per live verification; if 1024 is rejected, native-only or verified options).
  - Go rules remain unchanged.
- Build `{ model: remoteId, input: [query, ...texts], encoding_format: "float" }` plus `dimensions` when selected, capped to the existing 2..9 strings / 8 KiB per string / 16 MiB request and response limits.
- Endpoint per provider: Go existing URL; OpenRouter `https://openrouter.ai/api/v1/embeddings`. `embedding_body` becomes provider-aware; preview payloads use remote IDs.
- Response decoding reuses index-based ordering and vector validation from `decode_vectors`, parameterized with OpenRouter-specific error copy. Require the OpenRouter `model` field to match with the same canonical matcher; accept `usage` raw (including `cost`) and return it unchanged. Vectors must be non-empty float arrays within the registry max dimension; reject base64/string embeddings, NaN/Infinity as JSON parsing already does, zero vectors, duplicate/missing indexes, inconsistent dimensions, or wrong count.
- `EmbeddingReply` shape stays `{ vectors, dimensions, durationMs, usage? }`; frontend tracks the composite app model in `EmbeddingRun` and displays cost/tokens through existing usage helpers. Embedding JSON preview uses the remote model ID and the provider endpoint.

### 5.4 Credentials, usage, and key dialog UI

- Studio credential state becomes `origins: Record<Provider, Origin | null>` loaded once via `credential_status()` and refreshed after set/reload/remove. Replace single `studio.origin` checks with provider-aware helpers:
  - `studio.providerForModel(modelKey)`, `studio.hasKey(provider)`, `studio.requireKey(provider): boolean` (opens the key dialog on that provider when missing).
  - For comparison of two models, preflight requires keys for every distinct provider involved; the first missing provider is opened.
  - Text chat, compare text, and AI help always require Go. Decision/embedding calls require the selected model's provider. Multimodal tests remain Go Gemini Decision 2.
- Header **API key** button:
  - Dot/title reflect the key relevant to the current context (Go for text chat/AI help/multimodal; selected model's provider for decisions/embeddings); opening it selects that provider's tab.
  - Key dialog has a provider segmented control/tablist ("OpenCode Go", "OpenRouter") with a loaded indicator on each tab. Each tab shows:
    - status card: no key prompt, or loaded state with origin label (`This session only`, `.env · ENV_VAR`, or `ENV_VAR`);
    - **Verify access** and **Disconnect** actions;
    - provider-specific usage panel (below);
    - password-style key input (unchanged security attributes) with **Use key** and **Reload local key**.
  - All existing copy that hardcodes "OpenCode Go" becomes provider-parameterized. The dialog title stays **API key**; tab labels name the providers.
- Usage panels:
  - **OpenCode Go:** existing three meters (5-hour, weekly, monthly) unchanged, parsed from `GET .../v1/usage`.
  - **OpenRouter:** `check_key('openrouter')` calls `GET https://openrouter.ai/api/v1/key` and parses the `data` object tolerantly:
    - required: finite non-negative `usage` (all-time key spend);
    - optional nullable: `limit`, `limit_remaining`, `limit_reset` (`"daily" | "weekly" | "monthly" | null`); optional finite non-negative `usage_daily`, `usage_weekly`, `usage_monthly`; optional boolean `is_free_tier`; optional `effective_budget.resets_at` string.
    - malformed negative/non-finite values in present numeric fields return a localized "OpenRouter returned an unexpected usage format" error; missing optional fields are simply omitted.
  - OpenRouter panel shows total all-time key usage (`usage`). If `limit` is a finite number, show a cap panel whose window follows `limit_reset` (all-time when null, otherwise daily/weekly/monthly):
    - Remaining/spent in the active window uses `limit_remaining` when present: `spent = max(0, limit - limit_remaining)` and bar percent `= clamp(spent / limit * 100, 0, 100)`. If `limit_remaining` is absent, derive window spend from the matching `usage_daily`/`usage_weekly`/`usage_monthly` for the reset window (or all-time `usage` when null); if neither is available, show the limit without a bar.
    - Because window limits reset, never compute window progress from all-time `usage` when `limit_reset` is set. Show remaining when available; show reset time from `effective_budget.resets_at` when present, otherwise just the window label (e.g. "Weekly limit").
    - If `limit` is `null`, show "No per-key spending limit" and a hint that usage draws on OpenRouter account credits. Do not show account-wide credit balance (not fetched) or the key label.
    - Show daily/weekly/monthly rows when present and a "Free tier" badge when `is_free_tier` is true.
  - Verify access success messages are provider-specific. Usage is loaded on demand when the tab opens and via Refresh/Verify, with request sequencing/cancellation guards as today to avoid stale results when switching providers.
- Call-site key gating:
  - `Studio.request` accepts the required provider (or model key) and centralizes the "missing key → open key dialog on provider" behavior; `run`, compare, Bench, embeddings, assistant-driven runs, and games use it.
  - Game components (`Pursuit`, `ThreeInRow`) stop reading `studio.origin`; they call `requireKey`/pause logic through Studio so an OpenRouter model opens the OpenRouter tab.
  - Compare/bench preflights still validate media for each selected model before keys and calls.

### 5.5 Model picker, cards, and provider marks

- `ModelCards.svelte` for `decision` and `embedding` modes becomes provider-grouped:
  - Section per available provider in fixed order: OpenCode Go, OpenRouter. Each section heading names the provider and models are kept separate ("cada provedor e modelos pro seu lado").
  - Keep the existing single grid/cards; add a heading row per group. Cards remain `<button aria-pressed>` with `data-model="<app key>"` (composite key for OpenRouter) for tests and selection semantics.
  - Chat model picker remains unchanged (Go only).
  - Hint copy changes from "Use your OpenCode Go key" to provider-aware wording explaining that each provider uses its own key and the choice applies to the current scenario/target.
- Card layout:
  - Top row: model icon + name + selected check, with right padding reserving the corner logo slot.
  - Line 2: remote ID (monospace `code`).
  - Line 3: media/input summary (existing localized label style).
  - Line 4 (new compact muted metadata): input price per 1M tokens, context (formatted like Docs: K/M tokens), and `Decision Index <n>` for decisions when available. Missing values are omitted rather than shown as placeholders. For embeddings, dimensions summary (e.g. "768 / 1.5K / 3K dims" or "native 4K dims") plus price may replace the description? Keep the localized description and add the compact price/dimension line; avoid overloading.
  - Unavailable OpenRouter models (only shown when currently selected in live/cache mode) get an "Unavailable" badge and cannot be picked as a new choice; an already-selected/saved unavailable model can still be run as described above.
  - Picker meta line shows catalog source for the OpenRouter group: "Live OpenRouter catalog" (live/cache) or "Offline snapshot" (fallback), localized.
- Provider mark component (`ProviderMark.svelte`):
  - Renders bundled official SVGs as `<img>` with `alt=""` and `aria-hidden="true"`, fixed natural aspect ratio, no CSS filter/opacity/recolor/transform.
  - OpenRouter: official light-background glyph (`glyph-ink.svg`), rendered at ~16 px in the card's top-right corner.
  - OpenCode: official transparent-light logo SVG (4:5), rendered at 16×20 px minimum in the card's top-right corner, with ≥8 px clear space from card edges/text.
  - The mark sits in the card top-right corner (position absolute inside the card; card content gets right padding so the check/name never overlaps). Provider names are shown in group headings and toolbars in text; marks are never the only indicator.
  - Source SVGs and a short asset note (source URLs, unmodified use, brand guidelines links) are added under `public/`/`public/licenses/` and documented in the reference docs.
- Toolbar:
  - Decision/embedding model buttons show `via OpenCode Go` or `via OpenRouter` using provider labels, with ARIA labels updated accordingly. Text chat keeps `via OpenCode Go`. Fixed multimodal view remains Gemini Decision 2 via Go.
- Embeddings component:
  - Model name/description/dimensions come from registry info for the composite key.
  - Endpoint row and request preview use the provider endpoint and remote model ID; the JSON preview includes remote `model` and `dimensions` when selected.
  - Dimension selector options/defaults switch per model/provider; switching model via picker preserves existing rules (default dimensions, null for native).
  - Cost/tokens display uses existing billing helpers on raw OpenRouter usage.
- Other surfaces:
  - **Compare:** A/B selector buttons show model name + provider qualifier (or a compact provider label) so identical model names from different providers are distinguishable; comparison headers and result cards show provider labels; mixed-provider comparisons work sequentially. Confirmation dialog names models with provider labels.
  - **Bench:** model picker select labels include provider (e.g. "Gemini Decision 2 · OpenRouter"); headers/run labels show provider; questions remain provider-independent; baseline comparisons allow same suite across providers.
  - **Games:** existing selected scenario model is used; provider key check reflects that model; captions/labels keep model name (provider visible in action prompts/toolbar). No new game logic.
  - **Conversation → Decisions:** Uses the scenario's selected decision model (provider-aware). **Conversation → LLM** stays Go-only and untouched.
  - **AI help:** Its own chat remains Go-only (GLM 5.3 Flash). Its prompt and proposal parser use the full registry, so proposals may target OpenRouter decision/embedding keys; running an accepted proposal requires the target model's provider key via the same Studio gating. Proposal previews show model labels/provider where a model is displayed.
  - **Multimodal tests:** Continue fixed on Go Gemini Decision 2; copy mentions the provider.
  - **Inspector:** Tabs: raw response (when run), Google-format payload, and provider-native request. The provider request tab label is "OpenCode Go" or "OpenRouter"; endpoint and preview body come from `preview_decision`; web-only hint becomes provider-neutral.
  - **Docs:** Keeps existing OpenCode Go ranking/latency cards (LLMs, 3 Go embeddings, 5 Go decisions) and explicitly labels them as OpenCode Go reference/ranking data. Add a concise note in the Embeddings and Decisions sections that OpenRouter curated models are available in the model picker with live catalog pricing/availability and no local ranking/latency claim. Update docs intro/copy accordingly; no invented OpenRouter rankings or latency samples.

### 5.6 Workspace, billing display, and data compatibility

- Workspace format `limiar.workspace` version 1 is unchanged. Saved `decisionModel`, Bench `model`/run models, and `embedding.model` may now be `openrouter:` keys. `isDecisionModel`/`isEmbeddingModel` and Bench/Assistant validation accept any registry key; Go-only legacy files load unchanged.
- Embedding draft validation uses the registry entry for dimension rules; Go keys keep identical rules.
- `Run` responses from OpenRouter are validated by the generic TS `validExecution` (answers shape) plus existing storage rules; optional top-level fields are retained because the whole response is stored. `Reply`/`RawUsage` TypeScript types gain optional OpenRouter fields (`id`, `provider`, `annotations`, `cost_details`, `is_byok`, `input_tokens_details`) without changing normalization.
- Cost display uses existing `parseUsage` behavior:
  - Decisions: OpenRouter `usage.cost` (exact credits) renders via `billingSummary` as "cost $0.xxxxxx"; token counts from `input_tokens`/`output_tokens`; preservation of raw usage in Inspector. Zero-cost responses stay suppressed by the existing Go-oriented rule (no change).
  - Embeddings: OpenRouter `usage.prompt_tokens`/`total_tokens` and `cost`; current `billingSummary` handles positive cost; token count works via existing `prompt_tokens`/`total_tokens` fallback.
  - Mixed Go/OpenRouter aggregate billing in Bench/Compare continues using existing `aggregateBillingSummary`; add tests for mixed Go allowance + OpenRouter cost inputs.
- Examples and defaults remain OpenCode Go keys; changing language relocalizes pristine examples as today, including those containing Go model keys.

### 5.7 Documentation and localization

- Add all new strings to `src/lib/locales/en.ts` and `src/lib/locales/pt-BR.ts` (provider names, key tabs, OpenRouter usage copy, picker grouping/meta/unavailable labels, provider-aware ARIA/titles, inspector/embeddings/docs copy, new Rust error messages in `src-tauri/src/i18n.rs`). Keep placeholder sets identical.
- Update `docs/REFERENCE.md` and `docs/REFERENCE.pt-BR.md` in sync (same structure and language switcher):
  - Models and media: both providers, counts, OpenRouter media restrictions, curated list, embedding dimensions;
  - Workflows: provider-aware Compare/Bench/Games/Conversation/Embeddings/Multimodal/Inspector, Docs scope, AI help Go-only;
  - API section: OpenRouter endpoints, `openrouter:` keys, versioned model responses, `noul` criteria translation, OpenRouter `/api/v1/key` usage, catalog endpoints;
  - Key and local data: `OPENCODE_GO_KEY` and `OPENROUTER_API_KEY` in env or one `.env`, per-provider session keys, no disk writes from UI; data sent to the selected provider and its routed model provider;
  - MVP limits: OpenRouter provider-side limits and curated caps; error mapping; catalogs fallback behavior;
  - Brand assets sources and trust/usage notes.
- Update `README.md` and `README.pt-BR.md` feature lists/overview to mention OpenRouter decisions and embeddings with separate keys and provider selection (no claim of chat support). Regenerate screenshots only if the changed labels visibly affect existing screenshots; if so use the existing English screenshot test and update both README language versions consistently.
- AI help system prompt/locale copy updates to explain provider-qualified model keys and keys.

## 6. Testing and validation

### Rust tests

- Registry parse/schema tests: every provider/model key unique, remote IDs valid, question kinds and media declared, dimension rules consistent, Go entries match current behavior.
- `.env` extraction tests for both `OPENCODE_GO_KEY` and `OPENROUTER_API_KEY` (export/quotes/comments/BOM, wrong variable ignored, single key extraction, missing file/invalid path behavior).
- Request builder tests:
  - Go decisions/embeddings unchanged snapshots;
  - OpenRouter decision body: text string, text + image/video/audio/PDF parts, single attachment, noul criteria `true`/`false` translation, choice/score passthrough, unknown keys/question types rejected, media restrictions per curated model (OR GPT-6 GIF rejected, OR Gemini audio l16 rejected, OR Jev PNG/JPEG only), base64/8 MiB/16 MiB guards;
  - OpenRouter embeddings body: each model's dimension options and null dimensions, request limits, remote IDs;
  - `preview_decision` payloads for both providers and endpoints.
- Response validation tests:
  - OpenRouter model identity matching (exact, dated canonical, registry canonical slug; wrong model rejected); Go exact-match retained; test also confirms validation works with no catalog cache populated;
  - refusals with no message; probabilities required and complete for choice/score; out-of-range probabilities/scores, missing/extra answers, wrong types rejected; raw extra fields preserved in `Execution`;
  - embedding decode with OR usage, canonical model match, base64/string embedding rejected, duplicate/missing indexes, zero vector, inconsistent width, wrong count; provider-specific error text;
  - OpenRouter key usage parsing (all-time limit and daily/weekly/monthly windowed limits with `limit_reset`/`limit_remaining`, remaining, reset timestamp, daily/weekly/monthly usage, free tier, missing optional fields, malformed values) and Go usage unchanged; UI test verifies windowed progress uses window spend, not all-time spend.
- Catalog parser/overlay tests: live JSON fixtures for both catalogs, price conversion, `-1` handling, availability, missing curated IDs, decision index, fallback source on fetch failure/cache behavior using injected/local router; no credentials sent.
- Existing Go live tests continue to be gated by `OPENCODE_GO_KEY`; add OpenRouter live tests gated by `OPENROUTER_API_KEY` and not run by default test commands.

### TypeScript unit tests

- Registry helpers: composite key parsing, provider lookup, old Go keys accepted, unknown keys rejected, catalog merge/visibility/fallback behavior, metadata formatting.
- Media validation differences per provider (Go vs OpenRouter GPT-6 GIF, Gemini audio formats, Jev images, documents); dimension validation for each embedding model; `readEmbeddingDraft` accepts OR keys and rejects wrong dimensions.
- Usage: OR decision/embedding usage cost formatting, mixed aggregate billing, raw extra fields not breaking parse.
- Workspace/Bench/Assistant: encode/decode old Go workspaces unchanged; new openrouter keys round-trip in workspace, bench state, assistant proposals; compare labels include providers.

### Playwright end-to-end (mock bridge)

Extend `tests/desktop.ts` to mock per-provider credentials, `model_catalog`, `preview_decision`, provider-shaped decide/embedding responses, and OpenRouter `check_key` responses. Add/adjust specs for:

- Go flows remain green; existing key dialog/usage tests updated for provider tabs.
- Picker shows separate OpenCode Go / OpenRouter groups with provider marks accessible-hidden, live metadata, and offline fallback labeling; selecting an OR model updates toolbar provider text and `data-model`.
- Key gating opens the OpenRouter tab when an OR model is run without a key, even if a Go key exists; adding the OR key then runs and shows OpenRouter cost; Go model still works with only Go key.
- Settings OpenRouter usage panel: all-time cap (bar/remaining/reset), windowed daily/weekly/monthly cap using window spend rather than all-time usage, no limit (no bar, hint), daily/weekly/monthly breakdown, free tier, verify/error/remove/reload flows, switching tabs does not leak stale usage state.
- Compare cross-provider (Go A + OR B) runs both, labels providers, handles missing-key preflight and failures; Bench with OR model runs and aggregates mixed costs; Games with OR model works and prompts for OR key; Conversation Decisions with OR model works; Conversation LLM remains Go-only.
- Embeddings: picker grouped; dimension selector options/defaults for OR/Go models, endpoint and preview show OpenRouter remote ID/URL, run displays cost/vectors; workspace round-trip preserves OR embedding draft.
- Inspector: Google tab unchanged; provider-native tab shows endpoint/body for Go and OpenRouter; history/runs with OR models render in results, compare, games inspect, assistant previews.
- Assistant proposes an OR decision/embedding key and running it requires OR key.
- Docs page displays provider-labeled Go rankings and OpenRouter note, both locales; i18n placeholder/test coverage passes; accessibility checks on new tabs/marks pass.

### Live OpenRouter verification (required before finalizing registry)

**Resolved with the user (2026-12-22):** the user will provide a valid OpenRouter key through the process environment or ignored local `.env` (`OPENROUTER_API_KEY`) and authorized the minimal spend needed for the smoke calls below. The key must not be pasted into chat, code, logs, or committed files. If the key turns out to be unavailable, expired, or unfunded for a model during implementation, stop and report which models could not be verified; models without completed live verification must be removed from the curated list (and the registry, picker, docs, tests, and fixtures reduced accordingly) before release. Structural implementation may proceed meanwhile, but verification cannot be claimed without passing calls.

Run explicitly with `OPENROUTER_API_KEY` from the environment or configured `.env`; never print the key:

1. `GET /api/v1/key` parses and the Settings summary reflects returned usage/limit.
2. For every curated OpenRouter decision model: send a small text request containing one `noul` (with `true_description`/`false_description`), one `choice`, and one `score` question. Verify success, returned probability maps, refusal handling (if reachable), model matcher, usage.cost, and absence of unexpected fields breaking validation.
3. For media-capable curated decision models: send bundled small media fixtures appropriate to each model (PNG/JPEG/WebP where supported, PDF/audio/video for Gemini). Confirm request conversion works; record any provider size/pixel constraints discovered and either encode them or document them as provider-side errors. Skip/mark unverified rather than guessing if no valid fixture/media access.
4. For every curated OpenRouter embedding model: call with its native/default dimensions and every listed dimension option; confirm returned vector lengths, model matcher (canonical slug), usage fields, and remove/adjust any dimension option or model that fails.
5. Catalog overlay: confirm live catalog lookup marks all curated models available with matching prices/context/canonical IDs; if any curated model is missing, remove it or mark the registry gap.
6. Record verification date and results in the design/PR notes. Distinguish account-level failures (401/402/403/rate) from model-contract failures. If a key is unavailable/expired or lacks funds for a model, obtain a valid key from the user before claiming that model verified; do not commit or paste the key.

### Acceptance criteria

- Existing tests (`npm.cmd test`, `npm.cmd run check`, `npm.cmd run test:e2e`, `cargo fmt --check`, `cargo test --locked`, `cargo clippy --locked --all-targets -- -D warnings`) pass.
- The live smoke pass above passes for every curated OpenRouter model, or any unverified model is removed from the curated list before release.
- A user with only an OpenCode Go key sees no regression and no new key prompts. A user with only an OpenRouter key can run curated OpenRouter decisions and embeddings and cannot run Go-only chat/multimodal flows. A user with both keys can mix providers in Compare/Bench and sees distinct usage panels and provider labels everywhere.
- Workspace files saved before this change open with identical models/behavior.

## 7. Decisions left to the builder

- Exact Rust module split (e.g. keep provider registry/adapters in existing `protocol.rs`/`embeddings.rs` vs new `providers.rs`/`catalog.rs`) as long as shared registry and constants remain single-source and commands/contracts above hold.
- Exact `LiveModelEntry` JSON field names (camelCase) and TypeScript typing details, provided the overlay semantics and availability rules match this document.
- Precise visual spacing/pixel sizing of provider marks within brand minimums/clear-space rules; exact sparse placement of metadata on cards if the text overflows narrow dialog widths, without hiding provider or price information.
- Which of the two missing-key ordering strategies is used in mixed comparisons (first missing provider A then B) as long as both providers are preflighted and the dialog opens on the relevant tab.
- Fixture selection for live media probes and whether the OpenRouter live checks are `#[ignore]` Rust tests or a small documented script; they must be easy to run explicitly and must never run in default unit/test commands without keys.
- Any additional OpenRouter-only curated models/dimensions beyond the lists above only if the same verification gate passes and the change is reflected in the shared registry, bilingual copy, tests, and docs.

## 8. Risks and follow-ups

- **API drift:** OpenRouter catalogs, canonical slugs, and providers change. The registry is verified at a dated snapshot; live metadata reduces stale pricing/availability, and model regex matching tolerates dated canonical slugs. Periodic re-verification is a follow-up.
- **Optional probabilities:** If an OpenRouter model in the curated set stops returning full choice/score probabilities, requests will surface a clear invalid-response error rather than fabricate data; remove or replace the model at the next verification.
- **Media limits:** Provider-side image pixel/size/count limits (e.g. Jev, Liquid, Microsoft) are enforced upstream. Limiar keeps its existing 8 MiB per-scenario cap and maps 400/413/422 to actionable localized errors; more granular client-side limits can be added later if verified limits become curated metadata.
- **Free tier / credits:** OpenRouter keys with limits or free-tier restrictions may reject paid models with 402/429; the UI distinguishes those errors from model failures. Usage panel shows per-key usage/limit, not account credit balance.
- **Chat LLMs:** Deferred. The provider-aware model registry and per-provider auth are intentionally shaped so chat routing can reuse them in a later feature.
