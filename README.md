# Limiar

**Languages:** **English** · [Português (Brasil)](README.pt-BR.md)

Limiar is a Windows desktop lab for testing **decision models**, **embeddings**, and **LLMs** through **OpenCode Go**. The interface ships in **English** and **Brazilian Portuguese**: it follows the system language on first launch and can be switched at any time from the language menu (`EN` / `PT`) in the header. Tauri 2 opens a native window, Rust validates requests and calls the API over HTTPS, and Svelte 5 + TypeScript run in the system WebView2.

![Limiar lab: scenario editor and model answers](docs/screenshots/lab.png)

**[Download for Windows x64](https://github.com/fareloj/limiar/releases/latest)** · **[Full guide](docs/REFERENCE.md)**

## What it does

- **Lab** — build scenarios with choice, yes/no, and scale questions; pick one of 5 decision models; inspect probabilities, confidence, latency, tokens, and raw JSON. Includes **Multimodal** tests and **Games**, which play against the selected decision model.
- **Compare** — run the same scenario 2, 3, or 5 times sequentially, or run **Compare A vs B** with two different decision models side by side.
- **Chat** — ask decision questions, chat with all OpenCode Go `chat` LLMs (dynamic catalog across Chat Completions, Messages, Responses, and Interactions/Generate Content), or switch to **Compare models** to run two LLMs side by side.
- **Embeddings** — compare one query against up to 8 texts with 3 embedding models, choose dimensions where supported, and rank by cosine similarity.
- **Bench** — run a labeled text suite, save a baseline, switch decision models, and compare accuracy and latency.
- **Docs** — model cards and rankings for every supported model.

_Screenshots show the English interface; the language menu switches the UI to Portuguese (Brasil)._

| Compare runs | Bench and baseline |
| --- | --- |
| ![Comparing runs](docs/screenshots/compare.png) | ![Bench suite and baseline](docs/screenshots/bench.png) |
| **Embeddings** | **Docs** |
| ![Embedding comparison](docs/screenshots/embeddings.png) | ![Model docs and rankings](docs/screenshots/docs.png) |

## What's new in 0.3.0

- **OpenCode Go usage meters & billing** — view your 5-hour, weekly, and monthly limits with reset times inside **API key**, plus provider-reported Go allowance, list cost, and direct balance/BYOK cost across Lab, Compare, Chat, Embeddings, and Bench.
- **Dynamic LLM chat catalog** — loads all OpenCode Go `type: "chat"` models (30 in the embedded offline snapshot) across Chat Completions, Messages, Responses, and Generate Content (`gemini-4-argon` routes to `generate-content`, verified live). Includes search, sorting (**Defaults**, **Intelligence (AA v5.1)**, **Speed (tok/s)**, **Price (output)**), 4 featured defaults, and a 5-result cap when filtering.
- **Compare A vs B (Decisions & LLMs)** — run two different decision models (validating media compatibility upfront) or two different LLMs (including mixed protocols) sequentially, preserving **A** if **B** fails or is stopped.
- **Hardened routing & reliability** — strict Go URL/model validation, catalog cache TTL, cancellation inside the single active slot, prototype-safe lookups, and billing/workspace validation fixes.

## Models

| Family | Models |
| --- | --- |
| Decision (5) | Gemini Decision 2, Gemini Decision 1, GPT-6 Luna Decision, Jev 1.16, Jev 1.14 |
| Embeddings (3) | Gemini Embedding 2, Qwen3 Embedding 8B, text-embedding-3-small |
| Chat LLMs (dynamic) | All OpenCode Go `chat` models (30 in the offline snapshot), searchable and sortable by **Defaults**, **Intelligence (AA v5.1)**, **Speed (tok/s)**, and **Price (output)** |

Model IDs, media support, and limits follow the [OpenCode Go catalog](https://opencode.ai/inference/go/v1/models) and are detailed in the [full guide](docs/REFERENCE.md#models-and-media).

## Download and run

1. Download `Limiar.exe` from [Releases](https://github.com/fareloj/limiar/releases/latest). It is a portable Windows x64 executable that uses the system WebView2.
2. Provide an OpenCode Go key: keep `limiar.local.json` next to the executable pointing to your `.env`, or enter a session key in **API key** inside the app.
3. Open a scenario and press **Run** (or `Ctrl+Enter`). The demo data is static and spends no quota; each run sends the input, attachments, and questions in one call.

The executable ships without credentials. See [Key and local data](docs/REFERENCE.md#key-and-local-data) for how keys are read, stored, and kept out of the frontend. Language behavior is described in [Language and localization](docs/REFERENCE.md#language-and-localization).

## Development

Requires Node.js, stable Rust with the x64 MSVC target, Visual Studio C++ build tools, the Windows SDK, and WebView2. A local toolchain in `.local` is activated by the environment script when available.

```powershell
. .\scripts\windows-env.ps1
npm.cmd ci
npm.cmd run desktop
```

Rebuild the portable executable with `.\scripts\build-windows.ps1`. Run checks with `npm.cmd test`, `npm.cmd run check`, `npm.cmd run test:e2e`, and the Cargo commands in the [full guide](docs/REFERENCE.md#verification). Optional live integration tests **consume OpenCode Go quota**.

## License

Limiar is released under the [MIT License](LICENSE). Third-party notices are in [public/licenses/](public/licenses/).
