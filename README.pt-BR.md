# Limiar

**Idiomas:** [English](README.md) · **Português (Brasil)**

O Limiar é um laboratório desktop para Windows para testar **modelos de decisão**, **embeddings** e **LLMs**. Modelos de decisão e embeddings rodam pelo **OpenCode Go** ou pelo **OpenRouter**, cada um com sua própria chave, uso e cobrança; LLMs de conversa, **Ajuda com IA** e testes **Multimodal** usam o **OpenCode Go**. A interface vem em **inglês** e **português do Brasil**: na primeira abertura acompanha o idioma do sistema e pode ser trocada a qualquer momento pelo menu de idioma (`EN` / `PT`) no cabeçalho. O Tauri 2 abre uma janela própria, o Rust valida as requisições e chama a API por HTTPS, e o Svelte 5 + TypeScript roda na WebView2 do sistema.

![Laboratório do Limiar: editor de cenário e respostas do modelo](docs/screenshots/lab.png)

**[Baixar para Windows x64](https://github.com/fareloj/limiar/releases/latest)** · **[Guia completo](docs/REFERENCE.pt-BR.md)**

## O que tem

- **Laboratório** — monte cenários com perguntas de escolha, sim/não e escala; escolha entre 13 modelos de decisão curados do **OpenCode Go** (5) e do **OpenRouter** (8), agrupados por provedor com marcas oficiais; inspecione probabilidades, confiança, latência, tokens e o JSON bruto. Inclui os testes **Multimodal** (somente OpenCode Go) e os **Jogos**, que enfrentam o modelo de decisão selecionado.
- **Comparar** — rode o mesmo cenário 2, 3 ou 5 vezes em sequência, ou execute **Comparar A vs B** com dois modelos de decisão lado a lado. Seletores, confirmação e resultados mostram os rótulos de provedor; comparações mistas OpenCode Go/OpenRouter rodam em sequência, validam a compatibilidade de mídia antes e exigem a chave de cada provedor envolvido. A é preservado se B falhar ou for interrompido.
- **Conversa** — faça perguntas de decisão com o modelo e o provedor selecionados no cenário, ou converse com todos os LLMs `chat` do OpenCode Go pelo catálogo dinâmico pesquisável e ordenável, com respostas em Markdown seguro. Alterne para **Comparar modelos** para enviar um prompt sequencialmente a dois LLMs do OpenCode Go (protocolos distintos incluídos; A é preservado se B falhar ou for interrompido) e ler as respostas lado a lado.
- **Embeddings** — compare uma consulta com até 8 textos usando 7 modelos (3 do OpenCode Go + 4 do OpenRouter, incluindo `text-embedding-3-large`), escolha as dimensões suportadas, ordene por similaridade de cosseno e veja o endpoint do provedor, o ID remoto do modelo, tokens e custo.
- **Bancada** — rode uma suíte de texto com gabarito, salve um baseline, troque o modelo de decisão (com provedor no seletor, nos cabeçalhos e nas execuções) e compare acertos, erros/recusas e latência mediana. A mesma suíte pode ser comparada entre provedores; resumos de cobrança agregam custos mistos do Go e do OpenRouter.
- **Docs** — cards e rankings de referência do OpenCode Go dos 5 modelos de decisão do Go, 3 modelos de embedding do Go e 30 LLMs de conversa embutidos (notas do AA Intelligence Index v5.1 quando disponíveis). A página informa que modelos curados do OpenRouter estão disponíveis no seletor com preço, disponibilidade e Decision Index do catálogo ao vivo, sem rankings locais nem amostra de latência.
- **Chave da API e uso** — abas separadas **OpenCode Go** e **OpenRouter** com chaves independentes de sessão ou locais. Consulte os limites de 5 horas, semanal e mensal do OpenCode Go com horário de reinício; consulte o uso total da chave no OpenRouter e limites opcionais totais/diários/semanais/mensais com restante/gasto e reinício. Os resultados mostram franquia/preço de tabela informados pelo provedor ou o custo por chamada do OpenRouter.

_As capturas mostram a interface em inglês; o menu de idioma no cabeçalho alterna para português (Brasil)._

| Comparar A vs B | Bancada e baseline |
| --- | --- |
| ![Comparando os modelos de decisão A e B](docs/screenshots/compare.png) | ![Suíte da Bancada e baseline](docs/screenshots/bench.png) |
| **Embeddings** | **Docs** |
| ![Comparação de embeddings](docs/screenshots/embeddings.png) | ![Docs e rankings dos modelos](docs/screenshots/docs.png) |

## Novidades da 0.3.0

- **Decisões e embeddings pelo OpenRouter** — rode 8 modelos curados de decisão e 4 modelos de embedding do OpenRouter ao lado do OpenCode Go, com chaves de provedor separadas e uma aba de provedor em **Chave da API**. Os seletores agrupam os cards por provedor com marcas oficiais e metadados ao vivo do catálogo (preço, contexto, Decision Index) com fallback de snapshot offline; rótulos de provedor distinguem os modelos em Comparar, Bancada, Jogos, Conversa → Decisões e Inspetor. Embeddings mostram endpoint do provedor, ID remoto e custo. LLMs de conversa, Ajuda com IA e Multimodal continuam exclusivos do OpenCode Go.
- **Medidores de uso e cobrança do OpenCode Go** — acompanhe os limites de 5 horas, semanal e mensal com horário de reinício em **Chave da API**, além de franquia Go, preço de tabela e custo direto de saldo/BYOK informados pelo provedor no Laboratório, Comparar, Conversa, Embeddings e Bancada.
- **Catálogo dinâmico de LLMs** — carrega todos os modelos `type: "chat"` do OpenCode Go (30 no snapshot offline embutido), com busca, ordenação (**Padrões**, **Inteligência (AA v5.1)**, **Velocidade (tok/s)** e **Preço (saída)**), quatro padrões em destaque (mais o modelo ativo quando diferente), preços, etiquetas de protocolo e limite de 5 resultados. O roteador suporta Chat Completions, Messages, Responses, Interactions e Generate Content; modelos que expõem Interactions e Generate Content usam Generate Content (`gemini-4-argon` é roteado para `generate-content`).
- **Comparar A vs B (Decisões e LLMs)** — execute dois modelos de decisão diferentes (validando a mídia de ambos antes da chamada) ou dois LLMs (inclusive de protocolos distintos) sequencialmente, preservando **A** se **B** falhar ou for interrompido.
- **Respostas em Markdown seguro e conversa reorganizada** — as respostas da LLM no modo individual e em Comparar modelos renderizam Markdown (negrito/itálico, títulos, listas, citações, código inline e blocos de código com rolagem horizontal) sem dependência de Markdown nem HTML cru; os links usam uma allowlist http/https/mailto/fragmento e não navegam a janela do app. A barra A/B e os cards de resposta são linhas planas da folha, os cards rolam por dentro no desktop com cabeçalhos alinhados, no empilhado a página rola, o seletor de modelos de conversa usa uma única área de rolagem com rodapé visível em 720×540 e títulos equilibrados, e **Nova conversa de texto** também limpa o resultado da comparação.
- **Roteamento reforçado e confiabilidade** — validação estrita de URL/ID de modelo, TTL no cache do catálogo, cancelamento dentro do slot único, proteção contra chaves de protótipo e correções de validação em billing/workspace.
- **Cabeçalho bilíngue ajustado** — o cabeçalho em português não estoura mais horizontalmente entre 851 e 1360 px de largura no desktop.

## Modelos

| Provedor | Família | Modelos |
| --- | --- | --- |
| OpenCode Go | Decisão (5) | Gemini Decision 2, Gemini Decision 1, GPT-6 Luna Decision, Jev 1.16, Jev 1.14 |
| OpenCode Go | Embeddings (3) | Gemini Embedding 2, Qwen3 Embedding 8B, text-embedding-3-small |
| OpenRouter | Decisão (8) | Gemini Decision 2, Gemini Decision 1, GPT-6 Luna Decision, Jev 1.16, Jev 1.14, Liquid d1.3, Microsoft Decision 1.1, SubQ Snap 1.3 |
| OpenRouter | Embeddings (4) | Gemini Embedding 2, Qwen3 Embedding 8B, text-embedding-3-small, text-embedding-3-large |
| OpenCode Go | LLMs de conversa (dinâmico) | Todos os modelos `chat` do OpenCode Go (30 no snapshot offline), com busca e ordenação por **Padrões**, **Inteligência (AA v5.1)**, **Velocidade (tok/s)** e **Preço (saída)**; protocolos: Chat Completions, Messages, Responses, Interactions e Generate Content |

IDs, suporte de mídia e limites do OpenCode Go seguem o [catálogo do OpenCode Go](https://opencode.ai/inference/go/v1/models). Chaves de modelo do OpenRouter usam o prefixo `openrouter:` (por exemplo `openrouter:google/gemini-decision-2`), e disponibilidade, preços, contexto, slugs canônicos e Decision Index curados são atualizados pelo catálogo público do OpenRouter com fallback de snapshot embutido. Veja [Modelos e mídias](docs/REFERENCE.pt-BR.md#modelos-e-mídias) para as regras de mídia por provedor e dimensões de embeddings. A página **Docs** continua sendo a referência do OpenCode Go com notas do AA v5.1, rankings qualitativos do Limiar e uma amostra local datada de latência de decisões; modelos do OpenRouter não são ranqueados ali nem têm promessa de latência local.

## Baixar e executar

1. Baixe o `Limiar.exe` na página de [Releases](https://github.com/fareloj/limiar/releases/latest). É um executável portátil para Windows x64 que usa a WebView2 do sistema.
2. Informe as chaves de provedor conforme necessário:
   - **OpenCode Go** (`OPENCODE_GO_KEY`) para LLMs de conversa, Ajuda com IA, testes Multimodal e decisões/embeddings do OpenCode Go.
   - **OpenRouter** (`OPENROUTER_API_KEY`) para os modelos curados de decisão e embedding do OpenRouter.
   Digite chaves de sessão no diálogo **Chave da API** na aba do provedor correspondente, defina as variáveis no ambiente ou mantenha `limiar.local.json` ao lado do executável com `{"key_file": "C:\\caminho\\para\\.env"}` apontando para um arquivo `.env` com uma ou ambas as variáveis.
3. Escolha ou edite um cenário e pressione **Executar** (ou `Ctrl+Enter`). O resultado de demonstração embutido é estático e não gasta cota; cada execução real envia entrada, anexos e perguntas ao provedor do modelo selecionado (OpenCode Go ou OpenRouter) em uma chamada.

O executável não traz credenciais. Veja [Chave e dados locais](docs/REFERENCE.pt-BR.md#chave-e-dados-locais) para saber como as chaves são lidas, guardadas, mantidas fora do frontend e separadas por provedor. O comportamento de idioma está descrito em [Idioma e localização](docs/REFERENCE.pt-BR.md#idioma-e-localização).

## Desenvolvimento

Requer Node.js, Rust estável com alvo MSVC x64, ferramentas de C++ do Visual Studio, Windows SDK e WebView2. Um conjunto local em `.local` é ativado pelo script de ambiente quando disponível.

```powershell
. .\scripts\windows-env.ps1
npm.cmd ci
npm.cmd run desktop
```

Recompile o executável portátil com `.\scripts\build-windows.ps1`. Rode as verificações com `npm.cmd test`, `npm.cmd run check`, `npm.cmd run test:e2e` e os comandos Cargo do [guia completo](docs/REFERENCE.pt-BR.md#verificação). Os testes de integração reais opcionais **consomem cota do provedor** e nunca rodam nas verificações padrão: os testes do Go usam cota do Go, enquanto a suíte filtrada `live_openrouter` usa créditos do OpenRouter nas chamadas de inferência (suas verificações de catálogo público e status da chave não gastam créditos de inferência). Regenere as cinco capturas em inglês do README a partir de `tests/readme-shots.spec.ts` com `$env:README_SHOTS = '1'; npx.cmd playwright test tests/readme-shots.spec.ts --workers=1`.

## Licença

O Limiar é distribuído sob a [licença MIT](LICENSE). Os avisos de terceiros estão em [public/licenses/](public/licenses/); [`provider-assets.txt`](public/licenses/provider-assets.txt) lista as fontes dos ativos de marca do OpenCode e do OpenRouter embutidos e as notas de uso.
