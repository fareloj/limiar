# Laboratório de decisões

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Aplicativo desktop com janela própria em Tauri e backend Rust. A interface usa a WebView do sistema. O alvo inicial de desenvolvimento é Windows x64.

## Users

Quem desenvolve e testa modelos, fluxos de agentes e, futuramente, mecanismos de memória. O primeiro uso é individual e local. A interface inicial acompanha o idioma do pedido, português do Brasil.

## Product Purpose

Experimentar o Gemini Decision 2 por meio da API do OpenCode Go. O usuário quer editar um cenário, executar perguntas e inspecionar as decisões, o JSON e a duração. Também quer comparar execuções de um cenário e fazer perguntas em uma conversa.

## Operating Context

O usuário trabalha com um modelo de decisão. Cada entrada compartilhada pode responder a várias perguntas independentes. A conversa precisa exibir os resultados reais desse modelo. Respostas em texto livre dependem de um modelo generativo.

## Capabilities and Constraints

- Prioridade para o frontend e um backend enxuto e rápido em Rust.
- Primeiro modelo `gemini-decision-2`. O provedor é OpenCode Go. OpenCode Zen fica fora do produto.
- Autoria segundo o formato de decisões do Google. O transporte adapta o contrato ao endpoint do Go.
- Outras LLMs, integração via Docker e sistemas de memória pertencem a uma etapa posterior.

## Evidence on Hand

Pasta inicialmente vazia. [Guia da API de decisões do Google](https://aistudio.google.com/docs/decisions-api), [documentação do Go](https://opencode.ai/docs/console/go/#decision-models) e [catálogo de modelos](https://opencode.ai/inference/go/v1/models). Não foram fornecidos marca, histórico de execuções ou benchmarks.

## Product Principles

- Deixar o modelo, o provedor e a origem dos resultados claros.
- Aproveitar a mesma entrada nos três fluxos de teste.
- Tornar a pergunta, os critérios, as probabilidades e a duração inspecionáveis.
- Preservar a leveza do app e manter credenciais fora dos dados de teste.
