# Limiar

**Languages:** **English** · [Português (Brasil)](README.pt-BR.md)

Limiar is a Windows desktop lab for testing **decision models**, **embeddings**, and **LLMs**. Decision models and embeddings run through **OpenCode Go** or **OpenRouter**, each with its own key, usage, and billing; chat LLMs, **AI help**, and **Multimodal** tests use **OpenCode Go**. The interface ships in **English** and **Brazilian Portuguese**: it follows the system language on first launch and can be switched at any time from the language menu (`EN` / `PT`) in the header. Tauri 2 opens a native window, Rust validates requests and calls the API over HTTPS, and Svelte 5 + TypeScript run in the system WebView2.

![Limiar lab: scenario editor and model answers](docs/screenshots/lab.png)

**[Download for Windows x64](https://github.com/fareloj/limiar/releases/latest)** · **[Full guide](docs/REFERENCE.md)**

## What it does

- **Lab** — build scenarios with choice, yes/no, and scale questions; pick from 13 curated decision models across **OpenCode Go** (5) and **OpenRouter** (8), grouped by provider with official provider marks; inspect probabilities, confidence, latency, tokens, and raw JSON. Includes **Multimodal** tests (OpenCode Go only) and **Games**, which play against the selected decision model.
- **Compare** — run the same scenario 2, 3, or 5 times sequentially, or run **Compare A vs B** with two decision models side by side. Pickers, confirmation, and results show provider labels; mixed OpenCode Go/OpenRouter comparisons run sequentially, validate media compatibility upfront, and require each involved provider's key. A is preserved if B fails or is stopped.
- **Chat** — ask decision questions with the scenario's selected model and provider, or chat with all OpenCode Go `chat` LLMs from the searchable, sortable dynamic catalog with safe Markdown replies. Switch to **Compare models** to send one prompt sequentially to two OpenCode Go LLMs (mixed protocols supported; A is preserved if B fails or is stopped) and read the replies side by side.
- **Embeddings** — compare one query against up to 8 texts with 7 models (3 OpenCode Go + 4 OpenRouter, including `text-embedding-3-large`), choose dimensions where supported, rank by cosine similarity, and see the provider endpoint, remote model ID, tokens, and cost.
- **Bench** — run a labeled text suite, save a baseline, switch decision models (provider shown in selector, headers, and runs), and compare correct answers, errors/refusals, and median latency. The same suite can be compared across providers; mixed billing summaries aggregate Go and OpenRouter costs.
- **Docs** — OpenCode Go reference cards and rankings for the 5 Go decision models, 3 Go embedding models, and 30 embedded chat LLMs (AA Intelligence Index v5.1 scores where available). Notes that curated OpenRouter models are available in the picker with live catalog pricing, availability, and Decision Index, without local rankings or latency samples.
- **API key & usage** — separate **OpenCode Go** and **OpenRouter** tabs with independent session or local keys. Inspect OpenCode Go 5-hour, weekly, and monthly limits with reset times; inspect OpenRouter per-key all-time usage and optional all-time/daily/weekly/monthly spending limits with remaining/spent and reset information. Results show provider-reported allowances/list costs or per-call OpenRouter cost.

_Screenshots show the English interface; the language menu switches the UI to Portuguese (Brasil)._

| Compare A vs B | Bench and baseline |
| --- | --- |
| ![Comparing decision models A and B](docs/screenshots/compare.png) | ![Bench suite and baseline](docs/screenshots/bench.png) |
| **Embeddings** | **Docs** |
| ![Embedding comparison](docs/screenshots/embeddings.png) | ![Model docs and rankings](docs/screenshots/docs.png) |

## What's new in 0.3.0

- **OpenRouter decisions & embeddings** — run 8 curated OpenRouter decision models and 4 embedding models alongside OpenCode Go, with separate provider keys and a provider tab in **API key**. Pickers group cards by provider with official marks and live catalog pricing/context/Decision Index (offline snapshot fallback); provider labels distinguish models in Compare, Bench, Games, Conversation → Decisions, and the Inspector. Embeddings show provider endpoint, remote model ID, and cost. Chat LLMs, AI help, and Multimodal stay OpenCode Go only.
- **OpenCode Go usage meters & billing** — view your 5-hour, weekly, and monthly limits with reset times inside **API key**, plus provider-reported Go allowance, list cost, and direct balance/BYOK cost across Lab, Compare, Chat, Embeddings, and Bench.
- **Dynamic LLM chat catalog** — loads all OpenCode Go `type: "chat"` models (30 in the embedded offline snapshot) with search, sorting (**Defaults**, **Intelligence (AA v5.1)**, **Speed (tok/s)**, **Price (output)**), four featured defaults (plus the active model when different), prices, protocol badges, and a 5-result cap. The router supports Chat Completions, Messages, Responses, Interactions, and Generate Content; models exposing both Interactions and Generate Content use Generate Content (`gemini-4-argon` routes to `generate-content`).
- **Compare A vs B (Decisions & LLMs)** — run two different decision models (validating media compatibility upfront) or two different LLMs (including mixed protocols) sequentially, preserving **A** if **B** fails or is stopped.
- **Safe Markdown replies & rebuilt chat view** — LLM replies in individual and Compare models render Markdown (bold/italic, headings, lists, quotes, inline code, and fenced code with horizontal scroll) without a Markdown dependency or raw HTML; links use an http/https/mailto/fragment allowlist and stay inert in the desktop window. The A/B bar and reply cards are flat sheet rows, desktop cards scroll independently with aligned headers, narrow layouts stack with page scroll, the chat model picker uses one scroll area with a visible footer at 720×540 and balanced titles, and **New text chat** also clears comparison results.
- **Hardened routing & reliability** — strict Go URL/model validation, catalog cache TTL, cancellation inside the single active slot, prototype-safe lookups, and billing/workspace validation fixes.
- **Bilingual header fit** — the Portuguese header no longer overflows horizontally across 851–1360 px desktop widths.

## Models

| Provider | Family | Models |
| --- | --- | --- |
| OpenCode Go | Decision (5) | Gemini Decision 2, Gemini Decision 1, GPT-6 Luna Decision, Jev 1.16, Jev 1.14 |
| OpenCode Go | Embeddings (3) | Gemini Embedding 2, Qwen3 Embedding 8B, text-embedding-3-small |
| OpenRouter | Decision (8) | Gemini Decision 2, Gemini Decision 1, GPT-6 Luna Decision, Jev 1.16, Jev 1.14, Liquid d1.3, Microsoft Decision 1.1, SubQ Snap 1.3 |
| OpenRouter | Embeddings (4) | Gemini Embedding 2, Qwen3 Embedding 8B, text-embedding-3-small, text-embedding-3-large |
| OpenCode Go | Chat LLMs (dynamic) | All OpenCode Go `chat` models (30 in the offline snapshot), searchable and sortable by **Defaults**, **Intelligence (AA v5.1)**, **Speed (tok/s)**, and **Price (output)**; protocols: Chat Completions, Messages, Responses, Interactions, and Generate Content |

OpenCode Go IDs, media support, and limits follow the [OpenCode Go catalog](https://opencode.ai/inference/go/v1/models). OpenRouter model keys use an `openrouter:` prefix (for example `openrouter:google/gemini-decision-2`), and curated availability, prices, context, canonical slugs, and Decision Index are refreshed from OpenRouter's public catalog with a bundled snapshot fallback. See [Models and media](docs/REFERENCE.md#models-and-media) for provider-specific media rules and embedding dimensions. The **Docs** page remains the OpenCode Go reference with AA v5.1 scores, Limiar's qualitative rankings, and a dated local decision-latency sample; OpenRouter models are not ranked there and have no local latency claim.

## Download and run

1. Download `Limiar.exe` from [Releases](https://github.com/fareloj/limiar/releases/latest). It is a portable Windows x64 executable that uses the system WebView2.
2. Provide provider keys as needed:
   - **OpenCode Go** (`OPENCODE_GO_KEY`) for chat LLMs, AI help, Multimodal tests, and OpenCode Go decisions/embeddings.
   - **OpenRouter** (`OPENROUTER_API_KEY`) for curated OpenRouter decision and embedding models.
   Enter session keys in the **API key** dialog under the matching provider tab, set the variables in the environment, or keep `limiar.local.json` next to the executable containing `{"key_file": "C:\\path\\to\\.env"}` pointing to a `.env` file with either or both variables.
3. Choose or edit a scenario and press **Run** (or `Ctrl+Enter`). The built-in demo result is static and spends no quota; each actual run sends the input, attachments, and questions to the selected model's provider (OpenCode Go or OpenRouter) in one call.

The executable ships without credentials. See [Key and local data](docs/REFERENCE.md#key-and-local-data) for how keys are read, stored, kept out of the frontend, and kept separate per provider. Language behavior is described in [Language and localization](docs/REFERENCE.md#language-and-localization).

## Development

Requires Node.js, stable Rust with the x64 MSVC target, Visual Studio C++ build tools, the Windows SDK, and WebView2. A local toolchain in `.local` is activated by the environment script when available.

```powershell
. .\scripts\windows-env.ps1
npm.cmd ci
npm.cmd run desktop
```

Rebuild the portable executable with `.\scripts\build-windows.ps1`. Run checks with `npm.cmd test`, `npm.cmd run check`, `npm.cmd run test:e2e`, and the Cargo commands in the [full guide](docs/REFERENCE.md#verification). Optional live integration tests **consume provider quota** and never run in default checks: Go checks use Go quota, while the filtered `live_openrouter` suite uses OpenRouter credits for inference calls (its public catalog and key-status checks do not spend inference credits). Regenerate the five English README screenshots from `tests/readme-shots.spec.ts` with `$env:README_SHOTS = '1'; npx.cmd playwright test tests/readme-shots.spec.ts --workers=1`.

## License

Limiar is released under the [MIT License](LICENSE). Third-party notices are in [public/licenses/](public/licenses/); [`provider-assets.txt`](public/licenses/provider-assets.txt) lists the bundled OpenCode and OpenRouter brand asset sources and usage notes.
