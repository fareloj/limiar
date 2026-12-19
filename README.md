# Limiar

**Languages:** **English** · [Português (Brasil)](README.pt-BR.md)

A Windows desktop lab for testing decision models, embeddings, and LLMs through **OpenCode Go**. Tauri 2 opens a native window, Rust validates requests and makes HTTPS calls, and the Svelte 5 + TypeScript interface uses the system WebView2. The interface itself is in Brazilian Portuguese; the UI labels quoted below match what you see in the app.

The catalog includes **Gemini Decision 2**, **Gemini Decision 1**, **GPT-6 Luna Decision**, **Jev 1.16**, and **Jev 1.14**; **Gemini Embedding 2**, **Qwen3 Embedding 8B**, and **text-embedding-3-small**; and the LLMs **GLM 5.3 Flash**, **MiMo V2.6 Flash**, **Kimi K3**, **Kimi K3.1 Pro**, **DeepSeek V4.1 Flash**, and **Qwen 3.8 Flash**. The **Docs** tab gathers model cards and rankings for all of them.

## Download and run

Download `Limiar-assistente.exe` from the [Releases](https://github.com/fareloj/limiar/releases/latest) page — a portable executable for Windows x64 that uses the system WebView2. To build from source, use `scripts/build-windows.ps1`.

The executable ships without an API key. Keep `limiar.local.json` next to it to load your local key, or enter a session key in the **Chave da API** dialog.

### First run

1. The green dot on **Chave da API** means the key is loaded. To confirm access without evaluating the scenario, click **Verificar acesso**.
2. Open **Triagem de chamados**. The **Demo · dados simulados** badge marks a static example, including latency and token counts. Opening the app does not consume Go quota.
3. Click **Executar** or press **Ctrl+Enter**. Running replaces the demo with the responses, probabilities, round-trip time, and token counts reported by the provider. Each run sends the input, attachments, and all scenario questions in one call.
4. Open **JSON** under **Resultados** to switch between the API response, the Google format, and the request body sent to Go. Authentication headers stay out of the inspector.

## Workflows

| Mode | How to use |
| --- | --- |
| **Laboratório** | Edit the text, IDs, instructions, and criteria. Click the scenario name to create, rename, duplicate, delete, or switch scenarios. In each question's menu, move, duplicate, or remove it. Under **Jogos**, play against the decision model selected for the scenario. |
| **Comparar** | Use the arrow next to **Executar** to run 2, 3, or 5 sequential calls. You can also select any two previous runs of the same scenario. The comparator highlights changes in input, question, criteria, and model. Each call is billed separately by Go. |
| **Conversa** | In **Decisões**, reuse a scenario question or write a new one. In **LLM**, open **Modelos de conversa** to pick a model card. Go serves GLM 5.3 Flash, MiMo V2.6 Flash, Kimi K3, Kimi K3.1 Pro, DeepSeek V4.1 Flash, and Qwen 3.8 Flash. **Enter** sends and **Shift+Enter** inserts a line break. |
| **Embeddings** | Compare one query with up to eight texts using Gemini Embedding 2, Qwen3 Embedding 8B, or text-embedding-3-small. Pick the model from the model button, choose supported dimensions, rank by cosine similarity, and inspect the full vector of any input. |
| **Bancada** | Build a text suite, define expected answers, choose the decision model, and compare a run against a baseline of the same suite. |
| **Docs** | Browse model cards with rankings: LLMs by the Artificial Analysis Intelligence Index v5.1, embeddings from best to worst, and decision models by quality and latency (sampled through OpenCode Go). |

The decision-model button in **Laboratório** opens cards for **Gemini Decision 2**, **Gemini Decision 1**, **GPT-6 Luna Decision**, **Jev 1.16**, and **Jev 1.14**. The selected model is written into the JSON payload and travels with the history. **Jogos** use the decision model selected for the current scenario; the fixed multimodal cases remain on Gemini Decision 2. Each model accepts a subset of media: Gemini Decision 2/1 accept text, image, audio, video, and PDF; GPT-6 Luna Decision accepts text and PNG, JPEG, WebP, or GIF images; Jev 1.16/1.14 accept text and PNG or JPEG images. [OpenCode Go catalog](https://opencode.ai/inference/go/v1/models).

### AI assistance

Open **Ajuda com IA**, next to **Arquivo**. GLM 5.3 Flash explains how to use Limiar and proposes text scenarios, Bancada suites with expected answers, and embedding comparisons. Every assistant message uses one OpenCode Go call.

In a proposal, expand **Prévia dos dados** to inspect the content. The card shows the model and the number of calls. **Só aplicar** changes only the local draft. **Aplicar e executar** or **Executar teste** confirms the test calls. **Parar** stops waiting and keeps Bancada cases already recorded. **Abrir resultado** opens the screen with the run details.

Under **Dados enviados à ajuda**, you can optionally include the scenario text and questions, a result summary, or up to three recent popup turns. Options start unchecked and show a preview before sending. The assistant conversation belongs to the current session.

### Local workspace

Use **Arquivo → Salvar workspace** and choose where to store the versioned JSON file. It contains scenarios, attachments, drafts, decision and chat history, the Bancada suite and baseline, and the embedding draft (model, query, texts, and dimensions). **Arquivo → Abrir workspace** loads a copy and asks for confirmation before replacing the current session. The per-file limit is 64 MiB. API configuration and credentials stay outside the workspace.

**Ativar autosave** stores a copy of the session in the Windows app data directory and restores it when Limiar starts. The autosave file is JSON on disk. **Desativar autosave** removes that automatic copy. Manually saved files can be reopened from the File menu.

### Bancada

Edit the example suite, add cases, or import JSON with `format: "limiar.bench/1"`, `name`, `questions` in decision format, and `cases`. Each case has an `id`, a text `input`, and `expected` answers keyed by question ID. **Usar perguntas do cenário** copies the current scenario's questions. Compatible answer keys are preserved.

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

Before running, Limiar shows the model and the number of calls. **Parar Bancada** keeps results already completed. **Salvar como baseline** records the complete run. To compare models, switch the model selector and run the same suite; comparison requires identical cases, questions, and expected answers. Summary metrics show matches, refusals on graded questions, case errors, and the 50th percentile latency of received responses.

**Parar** cancels waiting and stops further calls in the batch. A request already received by Go may still be billed.

In **Decisões**, each turn sends one question with the current context. When history is enabled, previous questions and decisions are included as text. Context attachments go with every turn. To change the context, start a new decision conversation.

In **LLM**, the app uses the same key through Go. GLM 5.3 Flash, MiMo V2.6 Flash, Kimi K3, Kimi K3.1 Pro, and DeepSeek V4.1 Flash use Chat Completions; Qwen 3.8 Flash uses Messages. Each scenario has its own text history and a session ID valid until you start a new text conversation. The app can include the scenario text when that option is checked. The full response appears when the call finishes. [OpenCode Go requirements](https://opencode.ai/docs/console/go/#where-can-i-use-it).

### Lab games

- **Fuga do modelo**. Click **Iniciar fuga**. Use **WASD**, the arrow keys, or the on-screen buttons to collect three beacons and open the exit. The pursuer follows the route chosen by the decision model selected for the scenario. The match ends when you escape, are caught, or reach 12 decisions. **Pausar** suspends movement and game calls.
- **Três em linha**. You play as X. The selected decision model looks at the board and picks a free cell for O. Win with three marks in a row horizontally, vertically, or diagonally.

In both games, **Inspecionar jogada** shows the submitted state and the raw response for the latest move. Each move makes one Go call with the selected decision model. When a decision fails, you can try again.

### Embeddings

In **Embeddings**, edit a query and texts, then choose the model from the top model button. The app sends a batch of strings to `POST https://opencode.ai/inference/go/openai/v1/embeddings` using the configured key. The first vector corresponds to the query. Rust reorders vectors using the provider's index, checks the actual size, and the UI computes cosine similarity for each text against the query. [Go embeddings endpoint](https://opencode.ai/docs/console/go/#embedding-models).

| Model | Dimensions in the app | Notes |
| --- | --- | --- |
| `gemini-embedding-2` | 768, 1,536, or 3,072 | initial lab default |
| `qwen3-embedding-8b` | native 4,096 | does not send `dimensions`; the returned actual size is displayed |
| `text-embedding-3-small` | 512 or 1,536 | the `dimensions` field shortens the vector |

Cosine similarity ranges from −1 to 1. It describes how close vectors are and should be interpreted alongside the content and the goal of the search. In **JSON**, inspect the request (model, texts, and requested dimensions) and select a vector to copy its values. If the provider returns a different size than requested, the result uses the actual size and the UI warns. Vectors from different models should not be compared; changing the model marks the result as stale. The panel currently accepts text inputs.

### Docs and rankings

The **Docs** tab shows cards for every supported model. LLMs are sorted by the **Artificial Analysis Intelligence Index v5.1**; models without a score on the consulted leaderboard are grouped separately. Embeddings are listed from best to worst in a qualitative order recommended by Limiar. Decision models can be sorted by quality (Limiar's qualitative order) or by latency (fastest to slowest). Latency is a local sample: one warm-up plus the median of 3 calls through OpenCode Go on 2026-12-18; it is not an official SLA. OpenCode Go does not publish quality benchmarks for embeddings or decision models.

### Multimodal tests

Open **Laboratório → Multimodal**. The five cases use synthetic files bundled with the executable. Run one case or all five in sequence. Each case makes one Go call.

| Case | Input | Check |
| --- | --- | --- |
| Shape and color | PNG | Shape and color recognition |
| Code in audio | WAV | Spoken digits and presence of music |
| Direction in video | MP4 | Object movement and color |
| Report in PDF | PDF | Batch and inspection result |
| Image and report | PNG + PDF | Decision that depends on both attachments |

The panel shows the expected answer, the model's answer, and elapsed time. For yes/no, a tie counts as a mismatch. For a scale, checking uses the highest-probability level and flags ties. **Inspecionar execução** opens the JSON payloads, and **Abrir no editor** creates a scenario with the files and questions so you can change the criteria.

Questions and expected values live in `fixtures/decisions.json`. The `node scripts/create-media-fixtures.mjs` script recreates the test files using Chrome and the Windows synthesized voice. The files are already in the project and the app does not need the script at runtime.

## How to read the answers

- **Escolha** (`choice`) shows the selected option and the probability distribution. Hover a row or focus it with the keyboard to see its share in the hundred-dot matrix.
- **Sim ou não** (`noul`) shows the probability of **Sim**. The track displays that probability in green. The highlighted number matches the more likely side. At 50% the UI shows a tie.
- **Escala** (`score`) numbers levels from zero. The title shows the most likely level. The numeric value shows the weighted average returned by the model.

Each dot represents roughly one percentage point. The panel rounds percentages to at most two decimals and averages to at most three decimals. JSON preserves the provider's values. Confidence appears only when the API supplies it.

## Reusing a scenario

The app keeps the last 30 runs per scenario and the last 30 turns per conversation. Save the workspace or enable autosave to recover them. To share an isolated scenario, copy **Entrada → JSON**. In another workspace, create a scenario, paste the JSON, and click **Aplicar no editor**. Attachments are embedded as base64 in the JSON.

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

**Verificar acesso** calls `GET https://opencode.ai/inference/go/v1/usage`. Gemini Decision 2 is the starting model. Limiar sends the ID selected in the scenario card, in the Bancada selector, or as the model chosen for Games. [Go catalog](https://opencode.ai/inference/go/v1/models).

## Key and local data

The optional `limiar.local.json` file specifies only the absolute path to your `.env` file. Each machine can point to its own file.

```json
{
  "key_file": "C:\\projects\\config\\.env"
}
```

- Rust extracts only `OPENCODE_GO_KEY`. Other variables in the source file are ignored, and the source file is left untouched. Models, provider, and URLs are defined in code.
- When local configuration is present, read failures leave the key disconnected. Without that file, Rust looks for `OPENCODE_GO_KEY` in the process environment. You can also enter a session key in the window.
- **Desconectar** removes the key from session memory. **Recarregar chave local** reads the source again. A key typed into the UI is never written to disk by the app.
- The frontend receives only the origin of the imported key. Rust rejects redirects and does not display HTTP error bodies. When you run a test, scenario content is sent to OpenCode Go and processed by the model provider.
- Do not put keys in scenarios or attachments. `.env` and `limiar.local.json` are ignored by Git. To share only the program, distribute the executable without your local configuration.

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

The script runs `npm.cmd run release` and copies the built executable to `Limiar-assistente.exe` at the project root. The web preview started by `npm.cmd run dev` is limited to the interface; the backend only serves Tauri window commands.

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

Playwright uses local Chrome by default. Set `$env:PW_CHANNEL = 'msedge'` to use Edge instead. UI tests replace the native bridge with deterministic test replies and block external traffic. Rust tests verify transport behavior against a temporary loopback HTTP server.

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
| `src/lib/decision.ts` | Authoring format, validation, and result reading |
| `src/lib/models.ts` | Catalog of the 5 decision models, accepted inputs, and media validation |
| `src/lib/embedding.ts` | Catalog of the 3 embedding models, dimensions, and draft validation |
| `src/lib/model-docs.ts` | Docs page data: AA Index v5.1 scores, rankings, and latency sample |
| `src/lib/studio.svelte.ts` | Scenarios, history, conversations, embeddings, cancellation, and repeats |
| `src/lib/api.ts` | Commands sent to Tauri |
| `src/components/Select.svelte` | Accessible select control used instead of native `<select>` elements |
| `src/components/Docs.svelte` | Docs page with model cards and rankings |
| `src-tauri/src/protocol.rs` | Google format adapter to Go plus per-model response and media validation |
| `src-tauri/src/decisions.rs` | Credential, HTTPS client, and native commands |
| `src-tauri/src/chat.rs` | Text chat with LLMs through OpenCode Go (Chat Completions and Messages) |
| `src-tauri/src/embeddings.rs` | Vector generation and validation for the 3 embedding models |
| `src/lib/games.ts` | Board rules and contracts for moves made by the selected model |

To preserve the Impeccable visual context, keep `PRODUCT.md`, `DESIGN.md`, `.impeccable/surfaces/`, and `.impeccable/design.json` alongside the code and lock files. The icon starts from `app-icon.svg` and is converted with the Tauri CLI.

## License

Limiar is released under the [MIT License](LICENSE). Licenses for fonts and libraries bundled with the interface are in [public/licenses/](public/licenses/).
