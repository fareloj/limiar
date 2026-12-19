# Limiar

**Idiomas:** [English](README.md) · **Português (Brasil)**

O Limiar é um laboratório desktop para Windows para testar **modelos de decisão**, **embeddings** e **LLMs** pelo **OpenCode Go**. A interface vem em **inglês** e **português do Brasil**: na primeira abertura acompanha o idioma do sistema e pode ser trocada a qualquer momento pelo menu de idioma (`EN` / `PT`) no cabeçalho. O Tauri 2 abre uma janela própria, o Rust valida as requisições e chama a API por HTTPS, e o Svelte 5 + TypeScript roda na WebView2 do sistema.

![Laboratório do Limiar: editor de cenário e respostas do modelo](docs/screenshots/lab.png)

**[Baixar para Windows x64](https://github.com/fareloj/limiar/releases/latest)** · **[Guia completo](docs/REFERENCE.pt-BR.md)**

## O que tem

- **Laboratório** — monte cenários com perguntas de escolha, sim/não e escala; escolha um dos 5 modelos de decisão; inspecione probabilidades, confiança, latência, tokens e o JSON bruto. Inclui os testes **Multimodal** e os **Jogos**, que enfrentam o modelo de decisão selecionado.
- **Comparar** — rode o mesmo cenário 2, 3 ou 5 vezes em sequência, ou execute **Comparar A vs B** com dois modelos de decisão diferentes lado a lado.
- **Conversa** — faça perguntas de decisão, converse com todos os LLMs `chat` do OpenCode Go (catálogo dinâmico cobrindo Chat Completions, Messages, Responses e Interactions/Generate Content) ou alterne para **Comparar modelos** para testar dois LLMs lado a lado.
- **Embeddings** — compare uma consulta com até 8 textos usando 3 modelos de embedding, escolha as dimensões suportadas e ordene por similaridade de cosseno.
- **Bancada** — rode uma suíte de texto com gabarito, salve um baseline, troque o modelo de decisão e compare acertos e latência.
- **Docs** — cards e rankings de todos os modelos suportados.

_As capturas mostram a interface em inglês; o menu de idioma no cabeçalho alterna para português (Brasil)._

| Comparar execuções | Bancada e baseline |
| --- | --- |
| ![Comparando execuções](docs/screenshots/compare.png) | ![Suíte da Bancada e baseline](docs/screenshots/bench.png) |
| **Embeddings** | **Docs** |
| ![Comparação de embeddings](docs/screenshots/embeddings.png) | ![Docs e rankings dos modelos](docs/screenshots/docs.png) |

## Novidades da 0.3.0

- **Medidores de uso e cobrança do OpenCode Go** — acompanhe os limites de 5 horas, semanal e mensal com horário de reinício em **Chave da API**, além de franquia Go, preço de tabela e custo direto informados pelo provedor no Laboratório, Comparar, Conversa, Embeddings e Bancada.
- **Catálogo dinâmico de LLMs** — carrega todos os modelos `type: "chat"` do OpenCode Go (30 no snapshot offline embutido) cobrindo Chat Completions, Messages, Responses e Generate Content (`gemini-4-argon` roteado para `generate-content`, validado ao vivo). Inclui busca, ordenação (**Padrões**, **Inteligência (AA v5.1)**, **Velocidade (tok/s)** e **Preço (saída)**), 4 padrões em destaque e limite de 5 resultados ao filtrar.
- **Comparar A vs B (Decisões e LLMs)** — execute dois modelos de decisão diferentes (validando mídia de ambos antes da chamada) ou dois LLMs (inclusive de protocolos distintos) sequencialmente, preservando **A** se **B** falhar ou for interrompido.
- **Roteamento reforçado e confiabilidade** — validação estrita de URL/ID de modelo, TTL no cache do catálogo, cancelamento dentro do slot único, proteção contra chaves de protótipo e correções de validação em billing/workspace.

## Modelos

| Família | Modelos |
| --- | --- |
| Decisão (5) | Gemini Decision 2, Gemini Decision 1, GPT-6 Luna Decision, Jev 1.16, Jev 1.14 |
| Embeddings (3) | Gemini Embedding 2, Qwen3 Embedding 8B, text-embedding-3-small |
| LLMs de conversa (dinâmico) | Todos os modelos `chat` do OpenCode Go (30 no snapshot offline), com busca e ordenação por **Padrões**, **Inteligência (AA v5.1)**, **Velocidade (tok/s)** e **Preço (saída)** |

Os IDs, as mídias aceitas e os limites seguem o [catálogo do OpenCode Go](https://opencode.ai/inference/go/v1/models) e estão detalhados no [guia completo](docs/REFERENCE.pt-BR.md#modelos-e-mídias).

## Baixar e executar

1. Baixe o `Limiar.exe` na página de [Releases](https://github.com/fareloj/limiar/releases/latest). É um executável portátil para Windows x64 que usa a WebView2 do sistema.
2. Informe uma chave do OpenCode Go: mantenha `limiar.local.json` ao lado do executável apontando para seu `.env`, ou digite uma chave de sessão em **Chave da API** no app.
3. Abra um cenário e pressione **Executar** (ou `Ctrl+Enter`). Os dados de demonstração são estáticos e não gastam cota; cada execução envia entrada, anexos e perguntas em uma chamada.

O executável não traz credenciais. Veja [Chave e dados locais](docs/REFERENCE.pt-BR.md#chave-e-dados-locais) para saber como a chave é lida, guardada e mantida fora do frontend. O comportamento de idioma está descrito em [Idioma e localização](docs/REFERENCE.pt-BR.md#idioma-e-localização).

## Desenvolvimento

Requer Node.js, Rust estável com alvo MSVC x64, ferramentas de C++ do Visual Studio, Windows SDK e WebView2. Um conjunto local em `.local` é ativado pelo script de ambiente quando disponível.

```powershell
. .\scripts\windows-env.ps1
npm.cmd ci
npm.cmd run desktop
```

Recompile o executável portátil com `.\scripts\build-windows.ps1`. Rode as verificações com `npm.cmd test`, `npm.cmd run check`, `npm.cmd run test:e2e` e os comandos Cargo do [guia completo](docs/REFERENCE.pt-BR.md#verificação). Os testes de integração reais são opcionais e **consomem a cota do OpenCode Go**.

## Licença

O Limiar é distribuído sob a [licença MIT](LICENSE). Os avisos de terceiros estão em [public/licenses/](public/licenses/).
