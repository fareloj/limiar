# Limiar

**Idiomas:** [English](README.md) · **Português (Brasil)**

O Limiar é um laboratório desktop para Windows para testar **modelos de decisão**, **embeddings** e **LLMs** pelo **OpenCode Go**. A interface vem em **inglês** e **português do Brasil**: na primeira abertura acompanha o idioma do sistema e pode ser trocada a qualquer momento pelo menu de idioma (`EN` / `PT`) no cabeçalho. O Tauri 2 abre uma janela própria, o Rust valida as requisições e chama a API por HTTPS, e o Svelte 5 + TypeScript roda na WebView2 do sistema.

![Laboratório do Limiar: editor de cenário e respostas do modelo](docs/screenshots/lab.png)

**[Baixar para Windows x64](https://github.com/fareloj/limiar/releases/latest)** · **[Guia completo](docs/REFERENCE.pt-BR.md)**

## O que tem

- **Laboratório** — monte cenários com perguntas de escolha, sim/não e escala; escolha um dos 5 modelos de decisão; inspecione probabilidades, confiança, latência, tokens e o JSON bruto. Inclui os testes **Multimodal** e os **Jogos**, que enfrentam o modelo de decisão selecionado.
- **Comparar** — rode o mesmo cenário 2, 3 ou 5 vezes em sequência, ou execute **Comparar A vs B** com dois modelos de decisão diferentes lado a lado (a compatibilidade de mídia é validada antes, e A é preservado se B falhar ou for interrompido).
- **Conversa** — faça perguntas de decisão ou converse com todos os LLMs `chat` do OpenCode Go pelo catálogo dinâmico pesquisável e ordenável, com respostas em Markdown seguro. Alterne para **Comparar modelos** para enviar um prompt sequencialmente a dois LLMs (protocolos distintos incluídos; A é preservado se B falhar ou for interrompido) e ler as respostas lado a lado.
- **Embeddings** — compare uma consulta com até 8 textos usando 3 modelos de embedding, escolha as dimensões suportadas e ordene por similaridade de cosseno.
- **Bancada** — rode uma suíte de texto com gabarito, salve um baseline, troque o modelo de decisão e compare acertos, erros/recusas e latência mediana.
- **Docs** — cards e rankings dos 5 modelos de decisão, 3 modelos de embedding e 30 LLMs de conversa embutidos (notas do AA Intelligence Index v5.1 quando disponíveis).
- **Chave da API e uso** — carregue uma chave local ou de sessão, consulte os limites de 5 horas, semanal e mensal do OpenCode Go com horário de reinício e veja franquia/preço de tabela ou custo de saldo/BYOK informados pelo provedor nos resultados.

_As capturas mostram a interface em inglês; o menu de idioma no cabeçalho alterna para português (Brasil)._

| Comparar A vs B | Bancada e baseline |
| --- | --- |
| ![Comparando os modelos de decisão A e B](docs/screenshots/compare.png) | ![Suíte da Bancada e baseline](docs/screenshots/bench.png) |
| **Embeddings** | **Docs** |
| ![Comparação de embeddings](docs/screenshots/embeddings.png) | ![Docs e rankings dos modelos](docs/screenshots/docs.png) |

## Novidades da 0.3.0

- **Medidores de uso e cobrança do OpenCode Go** — acompanhe os limites de 5 horas, semanal e mensal com horário de reinício em **Chave da API**, além de franquia Go, preço de tabela e custo direto de saldo/BYOK informados pelo provedor no Laboratório, Comparar, Conversa, Embeddings e Bancada.
- **Catálogo dinâmico de LLMs** — carrega todos os modelos `type: "chat"` do OpenCode Go (30 no snapshot offline embutido), com busca, ordenação (**Padrões**, **Inteligência (AA v5.1)**, **Velocidade (tok/s)** e **Preço (saída)**), quatro padrões em destaque (mais o modelo ativo quando diferente), preços, etiquetas de protocolo e limite de 5 resultados. O roteador suporta Chat Completions, Messages, Responses, Interactions e Generate Content; modelos que expõem Interactions e Generate Content usam Generate Content (`gemini-4-argon` é roteado para `generate-content`).
- **Comparar A vs B (Decisões e LLMs)** — execute dois modelos de decisão diferentes (validando a mídia de ambos antes da chamada) ou dois LLMs (inclusive de protocolos distintos) sequencialmente, preservando **A** se **B** falhar ou for interrompido.
- **Respostas em Markdown seguro e conversa reorganizada** — as respostas da LLM no modo individual e em Comparar modelos renderizam Markdown (negrito/itálico, títulos, listas, citações, código inline e blocos de código com rolagem horizontal) sem dependência de Markdown nem HTML cru; os links usam uma allowlist http/https/mailto/fragmento e não navegam a janela do app. A barra A/B e os cards de resposta são linhas planas da folha, os cards rolam por dentro no desktop com cabeçalhos alinhados, no empilhado a página rola, o seletor de modelos de conversa usa uma única área de rolagem com rodapé visível em 720×540 e títulos equilibrados, e **Nova conversa de texto** também limpa o resultado da comparação.
- **Roteamento reforçado e confiabilidade** — validação estrita de URL/ID de modelo, TTL no cache do catálogo, cancelamento dentro do slot único, proteção contra chaves de protótipo e correções de validação em billing/workspace.
- **Cabeçalho bilíngue ajustado** — o cabeçalho em português não estoura mais horizontalmente entre 851 e 1360 px de largura no desktop.

## Modelos

| Família | Modelos |
| --- | --- |
| Decisão (5) | Gemini Decision 2, Gemini Decision 1, GPT-6 Luna Decision, Jev 1.16, Jev 1.14 |
| Embeddings (3) | Gemini Embedding 2, Qwen3 Embedding 8B, text-embedding-3-small |
| LLMs de conversa (dinâmico) | Todos os modelos `chat` do OpenCode Go (30 no snapshot offline), com busca e ordenação por **Padrões**, **Inteligência (AA v5.1)**, **Velocidade (tok/s)** e **Preço (saída)**; protocolos: Chat Completions, Messages, Responses, Interactions e Generate Content |

Os IDs, as mídias aceitas e os limites seguem o [catálogo do OpenCode Go](https://opencode.ai/inference/go/v1/models) e estão detalhados no [guia completo](docs/REFERENCE.pt-BR.md#modelos-e-mídias). A página **Docs** combina os modelos embutidos com notas do AA v5.1 e os rankings qualitativos do Limiar; a latência de decisões mostrada ali é uma amostra local datada, não um SLA oficial.

## Baixar e executar

1. Baixe o `Limiar.exe` na página de [Releases](https://github.com/fareloj/limiar/releases/latest). É um executável portátil para Windows x64 que usa a WebView2 do sistema.
2. Informe uma chave do OpenCode Go: digite uma chave de sessão em **Chave da API** no app, defina `OPENCODE_GO_KEY` no ambiente ou mantenha `limiar.local.json` ao lado do executável com `{"key_file": "C:\\caminho\\para\\.env"}` apontando para o arquivo `.env` que contém `OPENCODE_GO_KEY`.
3. Escolha ou edite um cenário e pressione **Executar** (ou `Ctrl+Enter`). O resultado de demonstração embutido é estático e não gasta cota; cada execução real envia entrada, anexos e perguntas ao OpenCode Go em uma chamada.

O executável não traz credenciais. Veja [Chave e dados locais](docs/REFERENCE.pt-BR.md#chave-e-dados-locais) para saber como a chave é lida, guardada e mantida fora do frontend. O comportamento de idioma está descrito em [Idioma e localização](docs/REFERENCE.pt-BR.md#idioma-e-localização).

## Desenvolvimento

Requer Node.js, Rust estável com alvo MSVC x64, ferramentas de C++ do Visual Studio, Windows SDK e WebView2. Um conjunto local em `.local` é ativado pelo script de ambiente quando disponível.

```powershell
. .\scripts\windows-env.ps1
npm.cmd ci
npm.cmd run desktop
```

Recompile o executável portátil com `.\scripts\build-windows.ps1`. Rode as verificações com `npm.cmd test`, `npm.cmd run check`, `npm.cmd run test:e2e` e os comandos Cargo do [guia completo](docs/REFERENCE.pt-BR.md#verificação). Os testes de integração reais são opcionais e **consomem a cota do OpenCode Go**. Regenere as cinco capturas em inglês do README a partir de `tests/readme-shots.spec.ts` com `$env:README_SHOTS = '1'; npx.cmd playwright test tests/readme-shots.spec.ts --workers=1`.

## Licença

O Limiar é distribuído sob a [licença MIT](LICENSE). Os avisos de terceiros estão em [public/licenses/](public/licenses/).
