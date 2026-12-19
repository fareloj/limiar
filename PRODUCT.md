# Laboratório de decisões

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Aplicativo desktop com janela própria em Tauri e backend Rust. A interface usa a WebView do sistema. O alvo inicial de desenvolvimento é Windows x64.

## Users

Quem desenvolve e testa modelos, fluxos de agentes e, futuramente, mecanismos de memória. O primeiro uso é individual e local. A interface inicial acompanha o idioma do pedido, português do Brasil.

## Product Purpose

Experimentar modelos de decisão, embeddings e LLMs pelo OpenCode Go. O usuário quer editar um cenário, executar perguntas e inspecionar as decisões, o JSON e a duração. Também quer comparar execuções, fazer perguntas em uma conversa, escolher entre os modelos do catálogo e consultar cards e rankings na página Docs. O catálogo atual inclui Gemini Decision 2 e 1, GPT-6 Luna Decision, Jev 1.16 e 1.14; Gemini Embedding 2, Qwen3 Embedding 8B e text-embedding-3-small; e seis LLMs.

## Operating Context

O usuário escolhe um modelo de decisão para o cenário. Cada entrada compartilhada pode responder a várias perguntas independentes. A conversa precisa exibir os resultados reais desse modelo. Respostas em texto livre dependem de um modelo generativo. Comparações de similaridade usam um modelo de embedding escolhido e nunca misturam vetores de modelos diferentes.

## Capabilities and Constraints

- Prioridade para o frontend e um backend enxuto e rápido em Rust.
- Modelo inicial `gemini-decision-2`. O provedor é OpenCode Go. OpenCode Zen fica fora do produto.
- Catálogo atual: cinco modelos de decisão, três de embedding e seis LLMs, com cards e rankings na página Docs.
- Entrada e saída de decisões seguem o formato do Google; o transporte adapta o contrato ao endpoint System One do Go.
- Integração via Docker e sistemas de memória persistente pertencem a uma etapa posterior.

## Evidence on Hand

Pasta inicialmente vazia. [Guia da API de decisões do Google](https://aistudio.google.com/docs/decisions-api), [documentação do Go](https://opencode.ai/docs/console/go/#decision-models), [catálogo de modelos](https://opencode.ai/inference/go/v1/models) e [Artificial Analysis Intelligence Index v5.1](https://artificialanalysis.ai/leaderboards/models). Não foram fornecidos marca ou histórico de execuções; a latência de decisões exibida em Docs é uma amostra local via OpenCode Go.

## Product Principles

- Deixar o modelo, o provedor e a origem dos resultados claros.
- Aproveitar a mesma entrada nos três fluxos de teste.
- Tornar a pergunta, os critérios, as probabilidades e a duração inspecionáveis.
- Preservar a leveza do app e manter credenciais fora dos dados de teste.
