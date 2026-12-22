# Limiar reference

**Languages:** [English](REFERENCE.md) · [Português (Brasil)](REFERENCE.pt-BR.md) · [Back to README](../README.md)

This guide covers Limiar's workflows, model support, API formats, local data, limits, and development setup. For an overview and screenshots, see the [README](../README.md).

Decision models and embeddings can run through **OpenCode Go** or **OpenRouter**, each with its own key, usage panel, and billing. Text chat LLMs, **AI help**, and **Multimodal** tests use OpenCode Go only. The provider is shown in model pickers, toolbars, comparisons, Bench, results, and the Inspector.

The interface supports **English** (`en`) and **Brazilian Portuguese** (`pt-BR`). Labels in this guide use the English interface; the Portuguese interface uses equivalent Brazilian Portuguese wording. See [Language and localization](#language-and-localization) for detection, switching, and formatting details.

## Models and media

| Provider | Family | Models |
| --- | --- | --- |
| OpenCode Go | Decision (5) | Gemini Decision 2, Gemini Decision 1, GPT-6 Luna Decision, Jev 1.16, Jev 1.14 |
| OpenCode Go | Embeddings (3) | Gemini Embedding 2, Qwen3 Embedding 8B, text-embedding-3-small |
| OpenRouter | Decision (8) | Gemini Decision 2, Gemini Decision 1, GPT-6 Luna Decision, Jev 1.16, Jev 1.14, Liquid d1.3, Microsoft Decision 1.1, SubQ Snap 1.3 |
| OpenRouter | Embeddings (4) | Gemini Embedding 2, Qwen3 Embedding 8B, text-embedding-3-small, text-embedding-3-large |
| OpenCode Go | Chat LLMs (dynamic, 30 fallback) | Loaded from `GET https://opencode.ai/inference/go/v1/models` (`type: "chat"`) through Rust with an offline snapshot fallback. Default view shows **DeepSeek V4.1 Flash 1214**, **Kimi K3.1 Pro**, **GLM-5.4**, and **Claude Haiku 5.5** (plus the active model if different). Search and sort (**Defaults**, **Intelligence (AA v5.1)**, **Speed (tok/s)**, **Price (output)**) show up to 5 results. |

OpenCode Go model IDs stay unprefixed (for example `gemini-decision-2` or `gemini-embedding-2`). OpenRouter model keys use an `openrouter:` prefix (for example `openrouter:google/gemini-decision-2`); the app sends the remote ID after the prefix to OpenRouter. Defaults remain on OpenCode Go (`gemini-decision-2` and `gemini-embedding-2`), so existing workspaces and examples keep working. OpenCode Go IDs and capabilities follow the [OpenCode Go catalog](https://opencode.ai/inference/go/v1/models); curated OpenRouter availability and metadata use the live [OpenRouter catalog endpoints](#catalog-refresh-and-fallback) with a bundled fallback snapshot.

Decision and embedding pickers group cards under **OpenCode Go** and **OpenRouter**. Each card shows the model name, remote ID, input or dimension summary, and compact metadata (input price per 1M tokens, context, and Decision Index when present). The selected decision model is written into the JSON payload and travels with history. **Games** use the decision model selected for the current scenario; the fixed **Multimodal** cases remain on OpenCode Go Gemini Decision 2.

Each decision model accepts a subset of media. Rules are provider-specific:

| Provider | Model | Accepted input |
| --- | --- | --- |
| OpenCode Go | Gemini Decision 2 / Gemini Decision 1 | Text, image, audio, video, and PDF |
| OpenCode Go | GPT-6 Luna Decision | Text and PNG, JPEG, WebP, or GIF images |
| OpenCode Go | Jev 1.16 / Jev 1.14 | Text and PNG or JPEG images |
| OpenRouter | Gemini Decision 2 / Gemini Decision 1 | Text, image, audio, video, and PDF |
| OpenRouter | GPT-6 Luna Decision | Text and PNG, JPEG, or WebP images (no GIF) |
| OpenRouter | Jev 1.16 / Jev 1.14 | Text and PNG or JPEG images |
| OpenRouter | Liquid d1.3 / SubQ Snap 1.3 | Text and PNG, JPEG, or WebP images |
| OpenRouter | Microsoft Decision 1.1 | Text and PNG or JPEG images |

For images, OpenRouter keeps the app's image MIME set, and video keeps the existing video set. PDF uses `application/pdf`. OpenRouter Gemini accepts the OpenRouter-supported audio formats (`wav`, `mp3`/`mpeg`, `m4a`, `aac`, `aiff`, `flac`, `ogg`, `opus`, `webm`) and does not accept Limiar's Go-only `audio/l16`, `audio/alaw`, or `audio/mulaw`. Media validation is deterministic from the bundled registry and runs before any call; provider-side limits such as image pixel minimums, file sizes, or attachment counts are enforced upstream and surface as localized 400/413/422 errors. OpenRouter may also require a minimum account credit balance for audio, files, and video: during verification on 2026-12-22, a free-tier account received HTTP 402 reporting a minimum of US$0.50 in balance for files/audio and US$1.00 for video, while image requests were accepted. Treat such 402 responses as account-level limits, not model failures. Some OpenRouter models also enforce stricter request-field validation (for example, Microsoft Decision 1.1 rejects empty choice descriptions with HTTP 422).

Provider cards show bundled official marks in the top-right corner: the unmodified OpenCode light-background logo from `https://opencode.ai/brand` (4:5 ratio, minimum 16×20 px, no recolor or stretching, two-stroke clear space) and the unmodified OpenRouter light-background glyph from `https://openrouter.ai/brand`. Marks are decorative (`alt=""`, `aria-hidden="true"`) and never the only provider cue: provider names always appear in text on group headings, toolbars, and labels. Sources and usage notes are listed in [`public/licenses/provider-assets.txt`](../public/licenses/provider-assets.txt).

## Workflows

| Mode | How to use |
| --- | --- |
| **Lab** | Edit the input, question IDs, instructions, and criteria. Click the scenario name to create, rename, duplicate, delete, or switch scenarios. In each question's menu, move, duplicate, or remove it. Choose the decision model from the provider-grouped picker (**OpenCode Go** or **OpenRouter**); the toolbar shows **via OpenCode Go** or **via OpenRouter**, and the composite key is stored in the payload and history. Under **Games**, play against the decision model selected for the scenario; **Multimodal** runs the fixed OpenCode Go cases. |
| **Compare** | Use the arrow next to **Run** to run 2, 3, or 5 sequential calls, or pick **Model A** and **Model B** and run **Compare A vs B**. Selectors, confirmation, headers, and result cards include provider labels; mixed OpenCode Go/OpenRouter comparisons are allowed and run sequentially. Media compatibility is validated for both models with each provider's rules before calling, and every involved provider's key is required upfront (the missing key dialog opens on that provider's tab). A is saved even if B is stopped or fails. Each call is billed by its model's provider. |
| **Chat** | In **Decisions**, reuse a scenario question or write a new one; each turn uses the scenario's selected decision model and its provider (OpenCode Go or OpenRouter). In **LLM**, open **Chat models** to browse the dynamic OpenCode Go chat catalog with search, sort, prices, AA v5.1 index, output speed, and protocol (`chat-completions`, `messages`, `responses`, `interactions`, and `generate-content`). Switch to **Compare models** to send the same prompt sequentially to **Model A** and **Model B** and read the replies side by side (mixed protocols supported; A is preserved if B fails or is stopped). **New text chat** also clears comparison results. **Enter** sends and **Shift+Enter** inserts a line break. Chat LLMs and LLM comparisons remain OpenCode Go only. |
| **Embeddings** | Compare one query with up to eight texts using an OpenCode Go or OpenRouter embedding model (3 Go and 4 OpenRouter models). Pick the model from the provider-grouped button, choose supported dimensions, rank by cosine similarity, and inspect the full vector of any input. The result footer shows the provider, remote model ID, and endpoint; metrics show actual dimensions, tokens, and provider cost when returned. |
| **Bench** | Build a text suite, define expected answers, choose a decision model (provider-qualified in the selector, headers, and runs), and compare a run against a baseline of the same suite. Suites and expected answers are provider-independent, so the same suite can be compared across providers. |
| **Docs** | Browse **OpenCode Go reference** cards and rankings: LLMs by the Artificial Analysis Intelligence Index v5.1, 3 Go embeddings from best to worst, and 5 Go decision models by quality and latency (sampled through OpenCode Go). A note explains that curated OpenRouter models are available in the model picker with live catalog metadata and are not part of the Go rankings or latency samples. |

### AI assistance

Open **AI help**, next to **File**. GLM 5.3 Flash explains how to use Limiar and proposes text scenarios, Bench suites with expected answers, and embedding comparisons. Every assistant message uses one OpenCode Go call. Proposals use the full model registry, so they can target OpenCode Go or `openrouter:` decision and embedding keys. Proposal cards and previews show the model's provider; applying or running a proposal requires the target model's provider key.

In a proposal, expand **Data preview** to inspect the content. The card shows the model and the number of calls. **Apply only** changes only the local draft. **Apply and run** or **Run test** confirms the test calls. **Stop** stops waiting and keeps Bench cases already recorded. **Open result** opens the screen with the run details.

Under **Data sent to AI help**, you can optionally include the scenario text and questions, a result summary, or up to three recent popup turns. Options start unchecked and show a preview before sending. The assistant conversation belongs to the current session.

### Local workspace

Use **File → Save workspace** and choose where to store the versioned JSON file. It contains scenarios, attachments, drafts, decision and chat history, the Bench suite and baseline, and the embedding draft (model, query, texts, and dimensions). Model keys may be OpenCode Go keys or `openrouter:` keys; files saved with Go keys remain valid. **File → Open workspace** loads a copy and asks for confirmation before replacing the current session. The per-file limit is 64 MiB. API configuration and credentials stay outside the workspace; selecting a model whose provider key is missing asks for that key as usual.

**Enable autosave** stores a copy of the session in the Windows app data directory and restores it when Limiar starts. The autosave file is JSON on disk. **Disable autosave** removes that automatic copy. Manually saved files can be reopened from the File menu.

### Bench

Edit the example suite, add cases, or import JSON with `format: "limiar.bench/1"`, `name`, `questions` in decision format, and `cases`. Each case has an `id`, a text `input`, and `expected` answers keyed by question ID. **Use scenario questions** copies the current scenario's questions. Compatible answer keys are preserved.

```json
{
  "format": "limiar.bench/1",
  "name": "Triage",
  "questions": {
    "urgent": { "type": "noul", "instructions": "Does the request require same-day support?" }
  },
  "cases": [
    { "id": "today", "input": "I need the refund today.", "expected": { "urgent": true } }
  ]
}
```

Before running, Limiar shows the model (with provider) and the number of calls. **Stop Bench** keeps results already completed. **Save as baseline** records the complete run. To compare models, switch the provider-grouped model selector and run the same suite; comparison requires identical cases, questions, and expected answers. Summary metrics show matches, refusals on graded questions, case errors, and the 50th percentile latency of received responses. Cost summaries aggregate mixed OpenCode Go and OpenRouter billing when present.

**Stop** cancels waiting and stops further calls in the batch. A request already received by the selected provider may still be billed.

In **Decisions**, each turn sends one question with the current context using the scenario's selected decision model and provider. When history is enabled, previous questions and decisions are included as text. Context attachments go with every turn. To change the context, start a new decision conversation.

In **LLM**, the app uses the OpenCode Go key through Go and routes each model to its catalog protocol (`chat-completions`, `messages`, `responses`, `interactions`, or `generate-content`). Rust fetches the public catalog without credentials, caches it in memory for the session, and falls back to the embedded snapshot when offline. Artificial Analysis Intelligence Index v5.1 and `tok/s` metrics come from a dated public snapshot (`2026-12-19`, `https://artificialanalysis.ai/leaderboards/models`); models without a verified value show `—` and sort last. Models offering both `generate-content` and `interactions` (such as `gemini-4-argon`) prefer `generate-content`. LLM replies render Markdown safely (headings, lists, quotes, inline code, and fenced code blocks with horizontal scroll); raw HTML stays literal, and allowlisted http/https/mailto/fragment links do not navigate the desktop window. Each scenario keeps its own text history and session ID in single chat, while **Compare models** runs Model A and Model B sequentially with dedicated session IDs and preserves A if B fails or is stopped. **AI help** remains locked to its configured OpenCode Go model. LLM chat stays OpenCode Go only. [OpenCode Go requirements](https://opencode.ai/docs/console/go/#where-can-i-use-it).

### Lab games

- **Model escape**. Open **Games** and click **Start escape**. Use **WASD**, the arrow keys, or the on-screen buttons to collect three beacons and open the exit. The pursuer follows the route chosen by the decision model selected for the scenario. The match ends when you escape, are caught, or reach 12 decisions. **Pause** suspends movement and game calls; **Resume escape** continues.
- **Three in a row**. You play as X. The selected decision model looks at the board and picks a free cell for O. Win with three marks in a row horizontally, vertically, or diagonally.

In both games, **Inspect move** shows the submitted state and the raw response for the latest move. Each move makes one call to the selected decision model's provider using that provider's key (OpenCode Go or OpenRouter); if that key is missing, the API key dialog opens on its provider tab. When a decision fails, you can try again.

### Embeddings

In **Embeddings**, edit a query and texts, then choose the model from the provider-grouped top button. The app sends a batch of strings to the selected provider's endpoint using its key:

- OpenCode Go: `POST https://opencode.ai/inference/go/openai/v1/embeddings` ([Go embeddings endpoint](https://opencode.ai/docs/console/go/#embedding-models)).
- OpenRouter: `POST https://openrouter.ai/api/v1/embeddings`.

The first vector corresponds to the query. Rust reorders vectors using the provider's index, validates the returned model and dimensions, and the UI computes cosine similarity for each text against the query. The result footer shows the provider label, remote model ID, and endpoint; metrics show actual dimensions, tokens, and provider-reported cost when returned. The panel currently accepts text inputs.

| Provider | Model | Dimensions in the app | Notes |
| --- | --- | --- | --- |
| OpenCode Go | `gemini-embedding-2` | 768, 1,536, or 3,072 | initial lab default (768); sends `dimensions` |
| OpenCode Go | `qwen3-embedding-8b` | native 4,096 | does not send `dimensions`; actual returned size displayed |
| OpenCode Go | `text-embedding-3-small` | 512 or 1,536 | sends `dimensions`; default 1,536 |
| OpenRouter | `openrouter:google/gemini-embedding-2` | 768, 1,536, or 3,072 | sends `dimensions`; default 768 |
| OpenRouter | `openrouter:qwen/qwen3-embedding-8b` | native 4,096 | native only; never sends `dimensions` |
| OpenRouter | `openrouter:openai/text-embedding-3-small` | 512 or 1,536 | sends `dimensions`; default 1,536 |
| OpenRouter | `openrouter:openai/text-embedding-3-large` | 1,024 or 3,072 | sends `dimensions`; default 3,072 |

Cosine similarity ranges from −1 to 1. It describes how close vectors are and should be interpreted alongside the content and the goal of the search. In **JSON**, inspect the request (remote model ID, texts, and requested dimensions) and select a vector to copy its values. If the provider returns a different size than requested, the result uses the actual size and the UI warns. Vectors from different models should not be compared; changing the model marks the result as stale. See [Provider APIs, usage, and catalogs](#provider-apis-usage-and-catalogs) for OpenRouter dimension and response validation.

### Docs and rankings

The **Docs** tab is the **OpenCode Go reference**. It shows cards for models available through OpenCode Go: 30 chat LLMs (scored and unscored groups in the current snapshot), 3 OpenCode Go embedding models, and 5 OpenCode Go decision models. LLMs are sorted by the **Artificial Analysis Intelligence Index v5.1**; models without a score on the consulted leaderboard are grouped separately. Embeddings are listed from best to worst in a qualitative order recommended by Limiar. Decision models can be sorted by quality (Limiar's qualitative order) or by latency (fastest to slowest). Latency is a local sample: one warm-up plus the median of 3 calls through OpenCode Go on 2026-12-18; it is not an official SLA. OpenCode Go does not publish quality benchmarks for embeddings or decision models. Curated OpenRouter decision and embedding models are not ranked here and have no local latency sample; the page notes that they are available in the model picker with live catalog pricing, availability, and Decision Index when present. Dates, numbers, and prices on this page use the active locale.

### Multimodal tests

Open **Lab → Multimodal**. The five cases use synthetic files bundled with the executable. Run one case or all five in sequence. Each case makes one OpenCode Go call with the fixed Gemini Decision 2 model; this view remains OpenCode Go only.

| Case | Input | Check |
| --- | --- | --- |
| Shape and color | PNG | Shape and color recognition |
| Code in the audio | WAV | Spoken digits and presence of music |
| Direction in the video | MP4 | Object movement and color |
| PDF report | PDF | Batch and inspection result |
| Image and report | PNG + PDF | Decision that depends on both attachments |

The panel shows the expected answer, the model's answer, and elapsed time. For yes/no, a tie counts as a mismatch. For a scale, checking uses the highest-probability level and flags ties. **Inspect run** opens the JSON payloads, and **Open in editor** creates a scenario with the files and questions so you can change the criteria.

Questions and expected values live in `fixtures/decisions.json` (Brazilian Portuguese) and `fixtures/decisions.en.json` (English), with the same case IDs, media files, and expected logic. The `node scripts/create-media-fixtures.mjs` script recreates the test media files using Chrome and the Windows synthesized voice. The files are already in the project and the app does not need the script at runtime.

## How to read the answers

- **Choice** (`choice`) shows the selected option and the probability distribution. Hover a row or focus it with the keyboard to see its share in the hundred-dot matrix.
- **Yes or no** (`noul`) shows the probability of **Yes**. The track displays that probability in green. The highlighted number matches the more likely side. At 50% the UI shows a tie.
- **Scale** (`score`) numbers levels from zero. The title shows the most likely level. The numeric value shows the weighted average returned by the model.

Each dot represents roughly one percentage point. The panel rounds percentages to at most two decimals and averages to at most three decimals. JSON preserves the provider's values. Confidence appears only when the API supplies it.

## Reusing a scenario

The app keeps the last 30 runs per scenario and the last 30 turns per conversation. Save the workspace or enable autosave to recover them. To share an isolated scenario, copy **Input → JSON**. In another workspace, create a scenario, paste the JSON, and click **Apply to editor**. Attachments are embedded as base64 in the JSON.

The editor follows the [Google Decisions API](https://aistudio.google.com/docs/decisions-api). This example puts three questions on one input.

```json
{
  "model": "gemini-decision-2",
  "input": "The payment appears twice. I need a refund today.",
  "questions": {
    "urgent": {
      "type": "noul",
      "instructions": "Is the customer asking for same-day support?"
    },
    "team": {
      "type": "choice",
      "instructions": "Which team should handle this?",
      "criteria": {
        "Finance": "Charges, payments, and refunds",
        "Support": "Access and technical issues"
      }
    },
    "impact": {
      "type": "score",
      "instructions": "What is the impact on the customer?",
      "criteria": ["Low", "Medium", "High"]
    }
  }
}
```

The adapter in `src-tauri/src/protocol.rs` converts `input` to `state` and media parts to provider-native content parts (System One for OpenCode Go, OpenRouter `state` parts for OpenRouter). It preserves `model` and `questions`; for OpenRouter, `noul` criteria are translated from `true_description`/`false_description` to canonical `true`/`false` keys (see below). The [OpenCode Go decisions endpoint](https://opencode.ai/docs/console/go/#decision-models) is hardcoded in Rust; OpenRouter uses its own endpoint. To target OpenRouter from JSON, use its prefixed key, for example `"model": "openrouter:google/gemini-decision-2"`; the app sends `google/gemini-decision-2` to OpenRouter.

**Verify access** checks the active provider tab: OpenCode Go calls `GET https://opencode.ai/inference/go/v1/usage`, while OpenRouter calls `GET https://openrouter.ai/api/v1/key`. Usage display and per-call costs are described in [Provider APIs, usage, and catalogs](#provider-apis-usage-and-catalogs). Gemini Decision 2 (`gemini-decision-2`) remains the starting model. Limiar sends the selected registry key's remote ID to its provider. [Go catalog](https://opencode.ai/inference/go/v1/models).

## Provider APIs, usage, and catalogs

Rust builds provider-native JSON, sends it over HTTPS with redirects disabled, enforces 16 MiB request and response limits, uses a 12-second connect timeout and a 75-second total timeout, and sends `User-Agent: Limiar/<version>`. Provider error bodies are never displayed in the UI.

### Decisions

- **OpenCode Go:** `POST https://opencode.ai/inference/go/systemone/v1/systemone` receives `{ "model": "<Go ID>", "state": ..., "questions": ... }`. Input becomes `state`; media parts use data URLs in System One shapes. Go response checks keep exact remote ID equality and existing validation behavior.
- **OpenRouter:** `POST https://openrouter.ai/api/v1/decisions` receives `{ "model": "<remote ID>", "state": ..., "questions": ... }`. Text-only input becomes a string `state`; text plus attachments becomes an array of plain text strings and content parts in original order. Image and video parts use `data:<mime>;base64,...` URLs; audio uses `input_audio` with raw base64 data and format subtype; PDF uses `file` with a `file_data` data URL. `noul` questions translate criteria from `true_description`/`false_description` to canonical `{ "true": ..., "false": ... }`; `choice` and `score` pass through. No provider routing, session ID, or `assets` field is added.
- **OpenRouter response validation:** Require an `answers` object with exactly the requested question IDs. Each answer is either a refusal (`{ "type": "refusal" }`, optional string `message`) or the matching type: `noul` number in `[0, 1]` with optional `confidence`; `choice` with a valid option and a full `probabilities` map keyed by every criterion, values in `[0, 1]`; `score` in `[0, levels - 1]` with a full `probabilities` map keyed by every level index `"0"` through `"n-1"`, values in `[0, 1]`. Missing or partial probability maps are invalid. The returned `model` must equal the requested remote ID, a canonical slug recorded in the registry, or match `<remote ID>-<8 digits>`; any other model is rejected. The raw response object is preserved unchanged in results and the Inspector, including `id`, `provider`, `annotations`, `usage.cost`, `cost_details`, `is_byok`, and `input_tokens_details`. Validation depends only on the bundled registry and never fetches the live catalog during a run.
- **Inspector and previews:** The Inspector shows the raw reply when available, the Google-format payload, and a provider-native request tab labeled **OpenCode Go** or **OpenRouter** with that provider's endpoint and preview body from the same adapter.

### Embedding API and validation

Rust validates one query plus 1 to 8 texts of up to 8 KiB each, then builds `{ "model": remoteId, "input": [query, ...texts], "encoding_format": "float" }` and adds `dimensions` when the selected model accepts it:

- **OpenCode Go:** `POST https://opencode.ai/inference/go/openai/v1/embeddings`.
- **OpenRouter:** `POST https://openrouter.ai/api/v1/embeddings`.

OpenRouter dimension rules: `google/gemini-embedding-2` sends 768, 1,536, or 3,072; `qwen/qwen3-embedding-8b` never sends `dimensions` and returns native 4,096; `openai/text-embedding-3-small` sends 512 or 1,536; `openai/text-embedding-3-large` sends 1,024 or 3,072. OpenCode Go rules are listed in [Embeddings](#embeddings) above.

Response decoding orders rows by `index`, checks the returned model with the same canonical/dated matcher for OpenRouter, and requires non-empty finite non-zero float vectors with consistent dimensions within the registry maximum (3,072 for Gemini Embedding 2 and text-embedding-3-large, 1,536 for text-embedding-3-small, 4,096 for Qwen3 Embedding 8B). Verified OpenRouter embedding responses return upstream model names rather than routed IDs (`gemini-embedding-2`, `Qwen/Qwen3-Embedding-8B`, `text-embedding-3-small`, `text-embedding-3-large`), recorded in the registry as canonical slugs; the routed remote ID and dated form are also accepted. String/base64 embeddings, duplicate or missing indexes, wrong counts, and inconsistent widths are rejected. OpenRouter `usage` is kept raw, including `prompt_tokens`, `total_tokens`, and `cost`; the UI displays actual dimensions, tokens, and cost. The JSON preview uses the remote model ID and provider endpoint.

### Key verification and usage

The **API key** dialog has provider tabs (**OpenCode Go** and **OpenRouter**) with a loaded indicator, origin label (**This session only**, `.env · <VARIABLE>`, or `<VARIABLE>`), **Verify access**, **Disconnect**, the provider usage panel, and password-style key input. Usage loads on demand when the tab opens and via **Refresh usage** or **Verify access**; switching provider tabs discards stale results.

- **OpenCode Go:** `GET https://opencode.ai/inference/go/v1/usage` returns the three shared-plan meters (**5-hour limit**, **Weekly limit**, **Monthly limit**) with status, percentage, and reset time. Results also show provider-reported Go allowance, list cost, or balance/BYOK cost when present.
- **OpenRouter:** `GET https://openrouter.ai/api/v1/key` uses the OpenRouter key and parses `data` tolerantly. Required: non-negative `usage` (all-time key spend). Optional and nullable: `limit`, `limit_remaining`, `limit_reset` (`daily`, `weekly`, `monthly`, or null), `usage_daily`, `usage_weekly`, `usage_monthly`, `is_free_tier`, and `effective_budget.resets_at`. The panel shows **Total key usage**. When `limit` is a finite number, it shows a cap panel whose window follows `limit_reset` (**All-time limit**, **Daily limit**, **Weekly limit**, or **Monthly limit**): remaining/spent uses `limit_remaining` when present (`spent = max(0, limit - limit_remaining)`); otherwise it derives window spend from the matching `usage_daily`/`usage_weekly`/`usage_monthly`, or all-time `usage` when `limit_reset` is null. Window progress is never computed from all-time usage when a reset window is set. Reset time comes from `effective_budget.resets_at` when present; otherwise the window label is shown. With `limit: null` the panel shows **No per-key spending limit** and a hint that usage draws on OpenRouter account credits; no account-wide credit balance or key label is displayed. Daily/weekly/monthly rows appear when returned, and a **Free tier** badge appears when `is_free_tier` is true. Negative, non-finite, or malformed values produce a localized unexpected-usage error.
- **Per-call cost:** Decision and embedding results keep raw provider usage. OpenRouter `usage.cost` is exact credits and renders as `cost $…`; token counts use `input_tokens`/`output_tokens` or `prompt_tokens`/`total_tokens`. Zero-cost responses stay suppressed by the existing Go billing rule. Compare and Bench aggregate mixed OpenCode Go and OpenRouter costs through the existing summary.

### Catalog refresh and fallback

`model_catalog` fetches the public OpenRouter catalogs with no credentials and no inference spend:

```text
GET https://openrouter.ai/api/v1/models?output_modalities=decisions
GET https://openrouter.ai/api/v1/embeddings/models
```

Each request times out after 10 seconds and is cached in memory for 10 minutes. Each section returns `{ "source": "live" | "cache" | "fallback", "entries": { ... } }` covering curated OpenRouter keys only. Entries include availability, optional canonical slug, context length, input modalities, input price per million tokens (derived from the catalog prompt price; negative or invalid values are omitted), and Decision Index for decisions when numeric. OpenCode Go models use bundled registry data directly.

The picker loads this catalog lazily when opened and retries later if the last source was `fallback`. Live/cache sections show **Live OpenRouter catalog**; fallback shows **Offline snapshot** and uses `src-tauri/data/provider_models.json` (snapshot matched to the public catalog on 2026-12-22). In live/cache mode, curated OpenRouter models absent from the catalog are hidden unless currently selected or saved; an unavailable selected model stays visible with an **Unavailable** badge and cannot be picked for a new selection. Availability affects new picker choices only, never execution of an already-selected/saved model; the provider remains the source of truth and response validation never depends on the catalog. With fallback, all curated models remain selectable using snapshot metadata.

### Errors and timeouts

Status-based localized errors are provider-specific and never include raw response bodies: 400/422 rejected request (check input, model, and attachments), 401 invalid/expired key, 402 insufficient credits or key limit reached, 403 access denied, 404 endpoint/model not available, 408 timeout, 413 input too large, 429 rate limit reached, and 5xx temporarily unavailable. Non-JSON or malformed payloads and connection failures have separate localized messages. Both providers use HTTPS-only requests with redirects disabled and 16 MiB request/response caps. See [MVP limits](#mvp-limits) for local input limits.

## Key and local data

Limiar talks to two independent providers:

- **OpenCode Go** uses `OPENCODE_GO_KEY` and is required for chat LLMs, AI help, Multimodal tests, and any OpenCode Go decision or embedding model.
- **OpenRouter** uses `OPENROUTER_API_KEY` and is used only for curated OpenRouter decision and embedding models. Chat LLMs, AI help, and Multimodal tests do not use the OpenRouter key.

The optional `limiar.local.json` file specifies only the absolute path to your `.env` file. Each machine can point to its own file.

```json
{
  "key_file": "C:\\projects\\config\\.env"
}
```

- Rust reads only the requested provider's variable from that `.env` (`OPENCODE_GO_KEY` for OpenCode Go, `OPENROUTER_API_KEY` for OpenRouter). Both variables may live in the same file; other variables are ignored and the source file is left untouched. The reader supports `export`, single or double quotes, and trailing comments, and strips a UTF-8 BOM at the start of a line. Models, providers, endpoints, and the curated catalog are defined in code and the shared registry.
- When local configuration is present, read failures leave that provider disconnected. Without `limiar.local.json`, Rust checks the process environment for the provider's variable. You can also type a session key in the window. Key validation accepts a single ASCII token without whitespace or a `Bearer` prefix, up to 4,096 bytes.
- The **API key** dialog has **OpenCode Go** and **OpenRouter** tabs. Each provider has its own session key and loaded state. **Disconnect** removes that provider's key from session memory. **Reload local key** reads the configured source again. A key typed into the UI is never written to disk by the app. The frontend receives only each key's origin, never the key itself.
- Rust uses HTTPS only, rejects redirects, caps request and response bodies at 16 MiB, and does not display HTTP error bodies. Decision and embedding content is sent to the selected model's provider and processed by that provider and its routed model provider; chat LLM, AI help, and Multimodal content goes to OpenCode Go. Do not put keys in scenarios or attachments. `.env` and `limiar.local.json` are ignored by Git. To share only the program, distribute the executable without your local configuration.

## Language and localization

Limiar supports English (`en`) and Brazilian Portuguese (`pt-BR`). UI strings live in `src/lib/locales/en.ts` and `src/lib/locales/pt-BR.ts`, with shared runtime helpers in `src/lib/i18n.ts`; backend error messages are localized in `src-tauri/src/i18n.rs`.

- **Initial language:** Limiar reads the saved preference (`limiar.locale` in the WebView2 local storage). Without one, it uses the system/browser language: values starting with `pt` select Brazilian Portuguese; any other language selects English (non-browser test contexts fall back to `pt-BR`).
- **Switching:** the language button in the header (`EN` / `PT`) changes the interface and Rust error messages immediately, updates the document `lang` attribute, and stores the preference locally. The choice is not written into workspace JSON files.
- **Formatting:** numbers, percentages, dates, times, prices, dimensions, and token counts follow the active locale (`en-US` or `pt-BR`).
- **Built-in content:** example scenarios, the default Bench suite, the example embedding draft, multimodal test cases, provider labels, usage labels, errors, and model/docs catalog text are localized. Switching language replaces pristine built-in samples with the new locale's version; user-created content, edits, saved runs, and history are preserved as written.
- **AI help:** the assistant prompt requests a reply in the active UI language.
- **Not translated:** model names and IDs, protocol/API terms, JSON keys, workspace formats, and user-authored content.

## MVP limits

The editor accepts 1 to 1,000 questions. IDs are 1 to 64 characters using ASCII letters, digits, hyphens, and underscores. Choice and score questions accept 2 to 255 options or levels. A scenario may include text and up to 8 MiB of local images, PDFs, audio, or video, respecting the selected decision model's provider-specific media rules (for example, OpenRouter GPT-6 accepts PNG/JPEG/WebP but not GIF, and OpenRouter Gemini omits the Go-only `audio/l16`, `audio/alaw`, and `audio/mulaw` formats). In JSON mode, use at most one leading text block followed by media blocks. Rust limits both request and response bodies to 16 MiB each, and decision calls time out at 75 seconds after a 12-second connect timeout. Provider-side limits such as image pixel minimums, file sizes, attachment counts, credits, or rate limits are enforced upstream and surface as localized 400/401/402/403/413/422/429/5xx errors. Curated OpenRouter support is limited to the 8 decision and 4 embedding models listed in this guide; aliases (`~...`), `:free` suffixes, extraction or multi-choice question types, rerank or streaming, and multimodal embedding inputs are out of scope.

For embeddings, each text is limited to 8 KiB (8,192 UTF-8 bytes), with one query and 1 to 8 comparison texts per call. Rust accepts vectors up to 3,072 dimensions for Gemini Embedding 2 and text-embedding-3-large, 1,536 for text-embedding-3-small, and 4,096 for Qwen3 Embedding 8B; the actual returned size is recorded in the result. OpenRouter catalog availability and metadata can change; when online, the picker overlays live availability, price, context, and Decision Index, and falls back to the bundled snapshot when offline. Decision latency shown in Docs is a local sample of 3 calls per model after warm-up through OpenCode Go, subject to network and provider conditions; it is not an SLA. Quality orders for embeddings and decision models on Docs are Limiar's qualitative recommendations for OpenCode Go, not official benchmarks, and do not rank OpenRouter models. OpenRouter models have no local ranking or latency claims on Docs.

## Windows x64 development

The portable executable uses the WebView2 runtime installed on Windows. To build on another machine, install Node.js, stable Rust with the x64 MSVC target, Visual Studio C++ build tools, the Windows SDK, and WebView2. A local development toolchain lives in `.local`; the environment script activates local Rust and SDK tools only for the current PowerShell session when available.

```powershell
. .\scripts\windows-env.ps1
npm.cmd ci
npm.cmd run desktop
```

In a prepared copy, skip `npm.cmd ci`. To rebuild the portable executable, close the Limiar window first.

```powershell
.\scripts\build-windows.ps1
```

The script runs `npm.cmd run release` and copies the built executable to `Limiar.exe` at the project root. The web preview started by `npm.cmd run dev` is limited to the interface; the backend only serves Tauri window commands.

### Verification

```powershell
. .\scripts\windows-env.ps1
npm.cmd run check
npm.cmd test
npm.cmd run test:e2e
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo test --manifest-path src-tauri/Cargo.toml --locked
cargo clippy --manifest-path src-tauri/Cargo.toml --locked --all-targets -- -D warnings
```

Playwright uses local Chrome by default. Set `$env:PW_CHANNEL = 'msedge'` to use Edge instead. UI tests replace the native bridge with deterministic test replies and block external traffic. Rust tests verify transport behavior against a temporary loopback HTTP server. The i18n suite (`tests/i18n.test.ts` and `tests/i18n.spec.ts`) covers locale resolution, switching, persistence, formatting, localized errors, built-in content, and accessibility.

README screenshots live in `docs/screenshots/` and are captured in English with deterministic test replies. The spec is skipped during normal test runs; regenerate them with:

```powershell
$env:README_SHOTS = '1'
npx.cmd playwright test tests/readme-shots.spec.ts --workers=1
```

Optional live Go integration tests **consume Go quota**. They send a fictional charge, the app icon with a geometry question, and a short Rust question for each LLM.

```powershell
cargo test --manifest-path src-tauri/Cargo.toml --locked live_go -- --ignored --nocapture
cargo test --manifest-path src-tauri/Cargo.toml --locked live_image -- --ignored --nocapture
cargo test --manifest-path src-tauri/Cargo.toml --locked live_text_chat -- --ignored --nocapture
cargo test --manifest-path src-tauri/Cargo.toml --locked live_embeddings -- --ignored --nocapture
cargo test --manifest-path src-tauri/Cargo.toml --locked live_multimodal_cases -- --ignored --nocapture
```

Optional live OpenRouter checks **consume OpenRouter credits** and require `OPENROUTER_API_KEY` from the environment or `.env` via `limiar.local.json`. They never run in default test commands; run only the OpenRouter filter explicitly:

```powershell
cargo test --manifest-path src-tauri/Cargo.toml --locked live_openrouter -- --ignored --nocapture --test-threads=1
```

The filter covers key status (`/api/v1/key`, no inference spend), text requests for all 8 curated decision models, media fixtures (Gemini PNG/PDF/WAV/MP4 and image-model fixtures; optional `LIMIAR_LIVE_JPEG_PATH` and `LIMIAR_LIVE_WEBP_PATH` supply ≥512×512 JPEG/WebP files generated outside the repository, while the PNG for pixel-minimum models is generated in memory), all 4 curated embedding models and their dimension options, and public catalog snapshot comparison (no inference spend). Never run `cargo test -- --ignored` without a filter: it would also run the Go live tests and spend Go quota. Account/access responses (401/402/403/429) are failures to resolve before claiming verification, not model passes; in particular, OpenRouter audio/file/video media checks require sufficient account balance and can return HTTP 402.

### Code organization

| File | Responsibility |
| --- | --- |
| `src/App.svelte` and `src/components/` | Window, controls, graphics, and inspector |
| `src/lib/i18n.ts` and `src/lib/locales/` | Locale resolution, reactive translation, formatting, and the `en` / `pt-BR` dictionaries |
| `src/components/LanguageMenu.svelte` | Accessible header language switcher |
| `src/lib/decision.ts` | Authoring format, validation, and result reading |
| `src-tauri/data/provider_models.json` | Shared curated registry of providers, decision models, embedding models, media rules, dimension rules, endpoints, and fallback catalog metadata |
| `src/lib/providers.ts` | Provider identity, composite keys, remote IDs, endpoints, and provider labels |
| `src/lib/models.ts` | Decision model registry helpers, accepted inputs, and media validation |
| `src/lib/embedding.ts` | Embedding model registry helpers, dimensions, and draft validation |
| `src/lib/catalog.ts` | Live/cache/fallback catalog overlay merge and visibility rules |
| `src/lib/model-docs.ts` | Docs page data: OpenCode Go reference AA Index v5.1 scores, rankings, and latency sample |
| `src/lib/chat-catalog.ts` | Chat catalog protocols, featured defaults, search, filtering, and sorting |
| `src/lib/markdown.ts` and `src/components/MarkdownText.svelte` | Safe Markdown parser and renderer for LLM replies |
| `src/lib/usage.ts` | OpenCode Go usage meters, OpenRouter key usage/limits, provider billing parsing, and summaries |
| `src/lib/studio.svelte.ts` | Scenarios, history, conversations, embeddings, provider keys, cancellation, repeats, and pristine sample relocalization |
| `src/lib/api.ts` | Commands sent to Tauri |
| `src/components/Select.svelte` | Accessible select control used instead of native `<select>` elements |
| `src/components/ModelCards.svelte` and `src/components/ProviderMark.svelte` | Provider-grouped model picker cards with bundled official provider marks |
| `src/components/Docs.svelte` | OpenCode Go reference page with model cards and rankings |
| `src-tauri/src/providers.rs` | Shared registry loading, spec lookup, model matching, media, and dimension rules |
| `src-tauri/src/protocol.rs` | Google format adapter to each provider, plus per-model response and media validation |
| `src-tauri/src/decisions.rs` | Credentials, HTTPS client, provider usage parsing, and native commands |
| `src-tauri/src/catalog.rs` | Public OpenRouter catalog fetch, cache, and curated overlay |
| `src-tauri/src/chat.rs` | Text chat with LLMs through OpenCode Go across Chat Completions, Messages, Responses, Interactions, and Generate Content |
| `src-tauri/src/embeddings.rs` | Vector generation and validation for OpenCode Go and OpenRouter embedding models |
| `src-tauri/src/i18n.rs` | Backend locale state and `tr(pt, en)` error translation |
| `src/lib/games.ts` | Board rules and contracts for moves made by the selected model |
| `fixtures/decisions.json`, `fixtures/decisions.en.json` | Multimodal test cases with expected answers in `pt-BR` and `en` |
| `tests/i18n.test.ts`, `tests/i18n.spec.ts` | Unit and end-to-end coverage for bilingual behavior |
| `tests/readme-shots.spec.ts` | Optional English screenshot generator for the README |
| `src-tauri/src/tests.rs` | Rust unit tests and opt-in live provider checks (`live_go*`, `live_openrouter*`) |

To preserve the Impeccable visual context, keep `PRODUCT.md`, `DESIGN.md`, `.impeccable/surfaces/`, and `.impeccable/design.json` alongside the code and lock files. The icon starts from `app-icon.svg` and is converted with the Tauri CLI.

## License

Limiar is released under the [MIT License](../LICENSE). Licenses for fonts, libraries, and bundled provider marks are in [public/licenses/](../public/licenses/); [`provider-assets.txt`](../public/licenses/provider-assets.txt) lists the OpenCode and OpenRouter brand asset sources, retrieval date, and usage notes.
