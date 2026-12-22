# Limiar reference

**Languages:** [English](REFERENCE.md) · [Português (Brasil)](REFERENCE.pt-BR.md) · [Back to README](../README.md)

This guide covers Limiar's workflows, model support, API formats, local data, limits, and development setup. For an overview and screenshots, see the [README](../README.md).

The interface supports **English** (`en`) and **Brazilian Portuguese** (`pt-BR`). Labels in this guide use the English interface; the Portuguese interface uses equivalent Brazilian Portuguese wording. See [Language and localization](#language-and-localization) for detection, switching, and formatting details.

## Models and media

| Family | Models |
| --- | --- |
| Decision (5) | Gemini Decision 2, Gemini Decision 1, GPT-6 Luna Decision, Jev 1.16, Jev 1.14 |
| Embeddings (3) | Gemini Embedding 2, Qwen3 Embedding 8B, text-embedding-3-small |
| Chat LLMs (dynamic, 30 fallback) | Loaded from `GET https://opencode.ai/inference/go/v1/models` (`type: "chat"`) through Rust with an offline snapshot fallback. Default view shows **DeepSeek V4.1 Flash 1214**, **Kimi K3.1 Pro**, **GLM-5.4**, and **Claude Haiku 5.5** (plus the active model if different). Search and sort (**Defaults**, **Intelligence (AA v5.1)**, **Speed (tok/s)**, **Price (output)**) show up to 5 results. |

Model IDs and capabilities follow the [OpenCode Go catalog](https://opencode.ai/inference/go/v1/models). The decision-model button in **Lab** opens cards for **Gemini Decision 2**, **Gemini Decision 1**, **GPT-6 Luna Decision**, **Jev 1.16**, and **Jev 1.14**. The selected model is written into the JSON payload and travels with the history. **Games** use the decision model selected for the current scenario; the fixed multimodal cases remain on Gemini Decision 2.

Each decision model accepts a subset of media:

| Model | Accepted input |
| --- | --- |
| Gemini Decision 2 / Gemini Decision 1 | Text, image, audio, video, and PDF |
| GPT-6 Luna Decision | Text and PNG, JPEG, WebP, or GIF images |
| Jev 1.16 / Jev 1.14 | Text and PNG or JPEG images |

## Workflows

| Mode | How to use |
| --- | --- |
| **Lab** | Edit the input, question IDs, instructions, and criteria. Click the scenario name to create, rename, duplicate, delete, or switch scenarios. In each question's menu, move, duplicate, or remove it. Under **Games**, play against the decision model selected for the scenario. |
| **Compare** | Use the arrow next to **Run** to run 2, 3, or 5 sequential calls, or pick **Model A** and **Model B** and run **Compare A vs B** (validates media compatibility for both models before calling Go, saves A even if B is stopped or fails). Each call is billed separately by Go. |
| **Chat** | In **Decisions**, reuse a scenario question or write a new one. In **LLM**, open **Chat models** to browse the dynamic OpenCode Go chat catalog with search, sort, prices, AA v5.1 index, output speed, and protocol (`chat-completions`, `messages`, `responses`, `interactions`, and `generate-content`). Switch to **Compare models** to send the same prompt sequentially to **Model A** and **Model B** and read the replies side by side (mixed protocols supported; A is preserved if B fails or is stopped). **New text chat** also clears comparison results. **Enter** sends and **Shift+Enter** inserts a line break. |
| **Embeddings** | Compare one query with up to eight texts using Gemini Embedding 2, Qwen3 Embedding 8B, or text-embedding-3-small. Pick the model from the top model button, choose supported dimensions, rank by cosine similarity, and inspect the full vector of any input. |
| **Bench** | Build a text suite, define expected answers, choose the decision model, and compare a run against a baseline of the same suite. |
| **Docs** | Browse model cards with rankings: LLMs by the Artificial Analysis Intelligence Index v5.1, embeddings from best to worst, and decision models by quality and latency (sampled through OpenCode Go). |

### AI assistance

Open **AI help**, next to **File**. GLM 5.3 Flash explains how to use Limiar and proposes text scenarios, Bench suites with expected answers, and embedding comparisons. Every assistant message uses one OpenCode Go call.

In a proposal, expand **Data preview** to inspect the content. The card shows the model and the number of calls. **Apply only** changes only the local draft. **Apply and run** or **Run test** confirms the test calls. **Stop** stops waiting and keeps Bench cases already recorded. **Open result** opens the screen with the run details.

Under **Data sent to AI help**, you can optionally include the scenario text and questions, a result summary, or up to three recent popup turns. Options start unchecked and show a preview before sending. The assistant conversation belongs to the current session.

### Local workspace

Use **File → Save workspace** and choose where to store the versioned JSON file. It contains scenarios, attachments, drafts, decision and chat history, the Bench suite and baseline, and the embedding draft (model, query, texts, and dimensions). **File → Open workspace** loads a copy and asks for confirmation before replacing the current session. The per-file limit is 64 MiB. API configuration and credentials stay outside the workspace.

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

Before running, Limiar shows the model and the number of calls. **Stop Bench** keeps results already completed. **Save as baseline** records the complete run. To compare models, switch the model selector and run the same suite; comparison requires identical cases, questions, and expected answers. Summary metrics show matches, refusals on graded questions, case errors, and the 50th percentile latency of received responses.

**Stop** cancels waiting and stops further calls in the batch. A request already received by Go may still be billed.

In **Decisions**, each turn sends one question with the current context. When history is enabled, previous questions and decisions are included as text. Context attachments go with every turn. To change the context, start a new decision conversation.

In **LLM**, the app uses the same key through Go and routes each model to its catalog protocol (`chat-completions`, `messages`, `responses`, `interactions`, or `generate-content`). Rust fetches the public catalog without credentials, caches it in memory for the session, and falls back to the embedded snapshot when offline. Artificial Analysis Intelligence Index v5.1 and `tok/s` metrics come from a dated public snapshot (`2026-12-19`, `https://artificialanalysis.ai/leaderboards/models`); models without a verified value show `—` and sort last. Models offering both `generate-content` and `interactions` (such as `gemini-4-argon`) prefer `generate-content`. LLM replies render Markdown safely (headings, lists, quotes, inline code, and fenced code blocks with horizontal scroll); raw HTML stays literal, and allowlisted http/https/mailto/fragment links do not navigate the desktop window. Each scenario keeps its own text history and session ID in single chat, while **Compare models** runs Model A and Model B sequentially with dedicated session IDs and preserves A if B fails or is stopped. **AI help** remains locked to its configured model. [OpenCode Go requirements](https://opencode.ai/docs/console/go/#where-can-i-use-it).

### Lab games

- **Model escape**. Open **Games** and click **Start escape**. Use **WASD**, the arrow keys, or the on-screen buttons to collect three beacons and open the exit. The pursuer follows the route chosen by the decision model selected for the scenario. The match ends when you escape, are caught, or reach 12 decisions. **Pause** suspends movement and game calls; **Resume escape** continues.
- **Three in a row**. You play as X. The selected decision model looks at the board and picks a free cell for O. Win with three marks in a row horizontally, vertically, or diagonally.

In both games, **Inspect move** shows the submitted state and the raw response for the latest move. Each move makes one Go call with the selected decision model. When a decision fails, you can try again.

### Embeddings

In **Embeddings**, edit a query and texts, then choose the model from the top model button. The app sends a batch of strings to `POST https://opencode.ai/inference/go/openai/v1/embeddings` using the configured key. The first vector corresponds to the query. Rust reorders vectors using the provider's index, checks the actual size, and the UI computes cosine similarity for each text against the query. [Go embeddings endpoint](https://opencode.ai/docs/console/go/#embedding-models).

| Model | Dimensions in the app | Notes |
| --- | --- | --- |
| `gemini-embedding-2` | 768, 1,536, or 3,072 | initial lab default |
| `qwen3-embedding-8b` | native 4,096 | does not send `dimensions`; the returned actual size is displayed |
| `text-embedding-3-small` | 512 or 1,536 | the `dimensions` field shortens the vector |

Cosine similarity ranges from −1 to 1. It describes how close vectors are and should be interpreted alongside the content and the goal of the search. In **JSON**, inspect the request (model, texts, and requested dimensions) and select a vector to copy its values. If the provider returns a different size than requested, the result uses the actual size and the UI warns. Vectors from different models should not be compared; changing the model marks the result as stale. The panel currently accepts text inputs.

### Docs and rankings

The **Docs** tab shows cards for every model in the embedded catalog: 30 chat LLMs (scored and unscored groups in the current snapshot), 3 embedding models, and 5 decision models. LLMs are sorted by the **Artificial Analysis Intelligence Index v5.1**; models without a score on the consulted leaderboard are grouped separately. Embeddings are listed from best to worst in a qualitative order recommended by Limiar. Decision models can be sorted by quality (Limiar's qualitative order) or by latency (fastest to slowest). Latency is a local sample: one warm-up plus the median of 3 calls through OpenCode Go on 2026-12-18; it is not an official SLA. OpenCode Go does not publish quality benchmarks for embeddings or decision models. Dates, numbers, and prices on this page use the active locale.

### Multimodal tests

Open **Lab → Multimodal**. The five cases use synthetic files bundled with the executable. Run one case or all five in sequence. Each case makes one Go call.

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

The adapter in `src-tauri/src/protocol.rs` converts `input` to `state` and media parts to the System One format. It preserves `model` and `questions`. The [OpenCode Go decisions endpoint](https://opencode.ai/docs/console/go/#decision-models) is hardcoded in Rust.

```text
POST https://opencode.ai/inference/go/systemone/v1/systemone
```

**Verify access** calls `GET https://opencode.ai/inference/go/v1/usage`. When a key is loaded, the **API key** dialog displays the three OpenCode Go usage meters (**5-hour limit**, **Weekly limit**, and **Monthly limit**) with status, percentage, and reset time, updated on demand via **Refresh usage** or **Verify access**. Results also show provider-reported billing fields (Go allowance, list cost, or balance/BYOK cost) whenever the provider returns them. Gemini Decision 2 is the starting model. Limiar sends the ID selected in the scenario card, in the Bench selector, or as the model chosen for Games. [Go catalog](https://opencode.ai/inference/go/v1/models).

## Key and local data

The optional `limiar.local.json` file specifies only the absolute path to your `.env` file. Each machine can point to its own file.

```json
{
  "key_file": "C:\\projects\\config\\.env"
}
```

- Rust extracts only `OPENCODE_GO_KEY`. Other variables in the source file are ignored, and the source file is left untouched. Models, provider, and URLs are defined in code.
- When local configuration is present, read failures leave the key disconnected. Without that file, Rust looks for `OPENCODE_GO_KEY` in the process environment. You can also enter a session key in the window.
- **Disconnect** removes the key from session memory. **Reload local key** reads the source again. A key typed into the UI is never written to disk by the app.
- The frontend receives only the origin of the imported key. Rust rejects redirects and does not display HTTP error bodies. When you run a test, scenario content is sent to OpenCode Go and processed by the model provider.
- Do not put keys in scenarios or attachments. `.env` and `limiar.local.json` are ignored by Git. To share only the program, distribute the executable without your local configuration.

## Language and localization

Limiar supports English (`en`) and Brazilian Portuguese (`pt-BR`). UI strings live in `src/lib/locales/en.ts` and `src/lib/locales/pt-BR.ts`, with shared runtime helpers in `src/lib/i18n.ts`; backend error messages are localized in `src-tauri/src/i18n.rs`.

- **Initial language:** Limiar reads the saved preference (`limiar.locale` in the WebView2 local storage). Without one, it uses the system/browser language: values starting with `pt` select Brazilian Portuguese; any other language selects English (non-browser test contexts fall back to `pt-BR`).
- **Switching:** the language button in the header (`EN` / `PT`) changes the interface and Rust error messages immediately, updates the document `lang` attribute, and stores the preference locally. The choice is not written into workspace JSON files.
- **Formatting:** numbers, percentages, dates, times, prices, dimensions, and token counts follow the active locale (`en-US` or `pt-BR`).
- **Built-in content:** example scenarios, the default Bench suite, the example embedding draft, multimodal test cases, and model/docs catalog text are localized. Switching language replaces pristine built-in samples with the new locale's version; user-created content, edits, saved runs, and history are preserved as written.
- **AI help:** the assistant prompt requests a reply in the active UI language.
- **Not translated:** model names and IDs, protocol/API terms, JSON keys, workspace formats, and user-authored content.

## MVP limits

The editor accepts 1 to 1,000 questions. IDs are 1 to 64 characters using ASCII letters, digits, hyphens, and underscores. Choice and score questions accept 2 to 255 options or levels. A scenario may include text and up to 8 MiB of local images, PDFs, audio, or video, respecting the media types accepted by the selected decision model. In JSON mode, use at most one leading text block followed by media blocks. Rust limits both request and response bodies to 16 MiB each, and decision calls time out at 75 seconds.

For embeddings, each text is limited to 8 KiB (8,192 UTF-8 bytes), with one query and 1 to 8 comparison texts per call. Rust accepts vectors up to 3,072 dimensions for Gemini Embedding 2, 1,536 for text-embedding-3-small, and 4,096 for Qwen3 Embedding 8B; the actual returned size is recorded in the result. Decision latency shown in Docs is a local sample of 3 calls per model after warm-up, subject to network and provider conditions; it is not an SLA. Quality orders for embeddings and decision models are Limiar's qualitative recommendations, not official OpenCode Go benchmarks.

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

Optional live integration tests **consume Go quota**. They send a fictional charge, the app icon with a geometry question, and a short Rust question for each LLM.

```powershell
cargo test --manifest-path src-tauri/Cargo.toml --locked live_go -- --ignored --nocapture
cargo test --manifest-path src-tauri/Cargo.toml --locked live_image -- --ignored --nocapture
cargo test --manifest-path src-tauri/Cargo.toml --locked live_text_chat -- --ignored --nocapture
cargo test --manifest-path src-tauri/Cargo.toml --locked live_embeddings -- --ignored --nocapture
cargo test --manifest-path src-tauri/Cargo.toml --locked live_multimodal_cases -- --ignored --nocapture
```

### Code organization

| File | Responsibility |
| --- | --- |
| `src/App.svelte` and `src/components/` | Window, controls, graphics, and inspector |
| `src/lib/i18n.ts` and `src/lib/locales/` | Locale resolution, reactive translation, formatting, and the `en` / `pt-BR` dictionaries |
| `src/components/LanguageMenu.svelte` | Accessible header language switcher |
| `src/lib/decision.ts` | Authoring format, validation, and result reading |
| `src/lib/models.ts` | Catalog of the 5 decision models, accepted inputs, and media validation |
| `src/lib/embedding.ts` | Catalog of the 3 embedding models, dimensions, and draft validation |
| `src/lib/model-docs.ts` | Docs page data: AA Index v5.1 scores, rankings, and latency sample |
| `src/lib/chat-catalog.ts` | Chat catalog protocols, featured defaults, search, filtering, and sorting |
| `src/lib/markdown.ts` and `src/components/MarkdownText.svelte` | Safe Markdown parser and renderer for LLM replies |
| `src/lib/usage.ts` | OpenCode Go usage meters, provider billing parsing, and summaries |
| `src/lib/studio.svelte.ts` | Scenarios, history, conversations, embeddings, cancellation, repeats, and pristine sample relocalization |
| `src/lib/api.ts` | Commands sent to Tauri |
| `src/components/Select.svelte` | Accessible select control used instead of native `<select>` elements |
| `src/components/Docs.svelte` | Docs page with model cards and rankings |
| `src-tauri/src/protocol.rs` | Google format adapter to Go plus per-model response and media validation |
| `src-tauri/src/decisions.rs` | Credential, HTTPS client, and native commands |
| `src-tauri/src/chat.rs` | Text chat with LLMs through OpenCode Go across Chat Completions, Messages, Responses, Interactions, and Generate Content |
| `src-tauri/src/embeddings.rs` | Vector generation and validation for the 3 embedding models |
| `src-tauri/src/i18n.rs` | Backend locale state and `tr(pt, en)` error translation |
| `src/lib/games.ts` | Board rules and contracts for moves made by the selected model |
| `fixtures/decisions.json`, `fixtures/decisions.en.json` | Multimodal test cases with expected answers in `pt-BR` and `en` |
| `tests/i18n.test.ts`, `tests/i18n.spec.ts` | Unit and end-to-end coverage for bilingual behavior |
| `tests/readme-shots.spec.ts` | Optional English screenshot generator for the README |

To preserve the Impeccable visual context, keep `PRODUCT.md`, `DESIGN.md`, `.impeccable/surfaces/`, and `.impeccable/design.json` alongside the code and lock files. The icon starts from `app-icon.svg` and is converted with the Tauri CLI.

## License

Limiar is released under the [MIT License](../LICENSE). Licenses for fonts and libraries bundled with the interface are in [public/licenses/](../public/licenses/).
