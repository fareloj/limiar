# Referência do Limiar

**Idiomas:** [English](REFERENCE.md) · [Português (Brasil)](REFERENCE.pt-BR.md) · [Voltar ao README](../README.pt-BR.md)

Este guia cobre os fluxos, o suporte a modelos, os formatos de API, os dados locais, os limites e o ambiente de desenvolvimento do Limiar. Para uma visão geral com capturas de tela, veja o [README](../README.pt-BR.md).

Modelos de decisão e embeddings podem rodar pelo **OpenCode Go** ou pelo **OpenRouter**, cada um com sua própria chave, painel de uso e cobrança. LLMs de conversa, **Ajuda com IA** e testes **Multimodal** usam somente o OpenCode Go. O provedor aparece nos seletores de modelo, barras de ferramentas, comparações, Bancada, resultados e Inspetor.

A interface suporta **inglês** (`en`) e **português do Brasil** (`pt-BR`). Os rótulos neste guia seguem a interface em português; a interface em inglês usa os termos equivalentes. Veja [Idioma e localização](#idioma-e-localização) para detecção, troca e formatação.

## Modelos e mídias

| Provedor | Família | Modelos |
| --- | --- | --- |
| OpenCode Go | Decisão (5) | Gemini Decision 2, Gemini Decision 1, GPT-6 Luna Decision, Jev 1.16, Jev 1.14 |
| OpenCode Go | Embeddings (3) | Gemini Embedding 2, Qwen3 Embedding 8B, text-embedding-3-small |
| OpenRouter | Decisão (8) | Gemini Decision 2, Gemini Decision 1, GPT-6 Luna Decision, Jev 1.16, Jev 1.14, Liquid d1.3, Microsoft Decision 1.1, SubQ Snap 1.3 |
| OpenRouter | Embeddings (4) | Gemini Embedding 2, Qwen3 Embedding 8B, text-embedding-3-small, text-embedding-3-large |
| OpenCode Go | LLMs de conversa (dinâmico, 30 no snapshot) | Carregados de `GET https://opencode.ai/inference/go/v1/models` (`type: "chat"`) pelo Rust com fallback offline embutido. A visão inicial exibe **DeepSeek V4.1 Flash 1214**, **Kimi K3.1 Pro**, **GLM-5.4** e **Claude Haiku 5.5** (além do modelo ativo, se diferente). Busca e ordenação (**Padrões**, **Inteligência (AA v5.1)**, **Velocidade (tok/s)** e **Preço (saída)**) exibem até 5 resultados. |

Os IDs do OpenCode Go continuam sem prefixo (por exemplo `gemini-decision-2` ou `gemini-embedding-2`). As chaves de modelo do OpenRouter usam o prefixo `openrouter:` (por exemplo `openrouter:google/gemini-decision-2`); o app envia ao OpenRouter o ID remoto depois do prefixo. Os padrões continuam no OpenCode Go (`gemini-decision-2` e `gemini-embedding-2`), então workspaces e exemplos existentes continuam funcionando. IDs e capacidades do OpenCode Go seguem o [catálogo do OpenCode Go](https://opencode.ai/inference/go/v1/models); disponibilidade e metadados dos modelos curados do OpenRouter usam os [endpoints públicos de catálogo do OpenRouter](#atualização-do-catálogo-e-fallback) com snapshot de fallback embutido.

Os seletores de decisão e embeddings agrupam os cards em **OpenCode Go** e **OpenRouter**. Cada card mostra o nome do modelo, o ID remoto, o resumo de entradas ou dimensões e metadados compactos (preço de entrada por 1M de tokens, contexto e Decision Index quando presente). O modelo de decisão selecionado vai no payload JSON e acompanha o histórico. Os **Jogos** usam o modelo de decisão selecionado no cenário; os casos fixos de **Multimodal** continuam no Gemini Decision 2 do OpenCode Go.

Cada modelo de decisão aceita um subconjunto de mídias. As regras variam por provedor:

| Provedor | Modelo | Entrada aceita |
| --- | --- | --- |
| OpenCode Go | Gemini Decision 2 / Gemini Decision 1 | Texto, imagem, áudio, vídeo e PDF |
| OpenCode Go | GPT-6 Luna Decision | Texto e imagens PNG, JPEG, WebP ou GIF |
| OpenCode Go | Jev 1.16 / Jev 1.14 | Texto e imagens PNG ou JPEG |
| OpenRouter | Gemini Decision 2 / Gemini Decision 1 | Texto, imagem, áudio, vídeo e PDF |
| OpenRouter | GPT-6 Luna Decision | Texto e imagens PNG, JPEG ou WebP (sem GIF) |
| OpenRouter | Jev 1.16 / Jev 1.14 | Texto e imagens PNG ou JPEG |
| OpenRouter | Liquid d1.3 / SubQ Snap 1.3 | Texto e imagens PNG, JPEG ou WebP |
| OpenRouter | Microsoft Decision 1.1 | Texto e imagens PNG ou JPEG |

Para imagens, o OpenRouter mantém o conjunto de MIME de imagem do app, e vídeos mantêm o conjunto existente. PDF usa `application/pdf`. O Gemini no OpenRouter aceita os formatos de áudio suportados pelo OpenRouter (`wav`, `mp3`/`mpeg`, `m4a`, `aac`, `aiff`, `flac`, `ogg`, `opus`, `webm`) e não aceita os formatos exclusivos do Go `audio/l16`, `audio/alaw` e `audio/mulaw`. A validação de mídia é determinística pelo registro embutido e roda antes de qualquer chamada; limites do provedor, como pixels mínimos de imagem, tamanhos de arquivo ou quantidade de anexos, são aplicados do lado do provedor e retornam erros localizados 400/413/422. O OpenRouter também pode exigir saldo mínimo de créditos da conta para áudio, arquivos e vídeo: durante a verificação em 2026-12-22, uma conta de plano gratuito recebeu HTTP 402 informando mínimo de US$ 0,50 de saldo para arquivos/áudio e US$ 1,00 para vídeo, enquanto pedidos de imagem foram aceitos. Trate essas respostas 402 como limites da conta, não como falhas do modelo. Alguns modelos do OpenRouter também aplicam validação mais estrita de campos da requisição (por exemplo, Microsoft Decision 1.1 rejeita descrições vazias em alternativas com HTTP 422).

Os cards de provedor exibem marcas oficiais embutidas no canto superior direito: o logo OpenCode em fundo claro sem modificações de `https://opencode.ai/brand` (proporção 4:5, mínimo 16×20 px, sem recolorir ou esticar, espaço livre de dois traços) e o glifo OpenRouter em fundo claro sem modificações de `https://openrouter.ai/brand`. As marcas são decorativas (`alt=""`, `aria-hidden="true"`) e nunca são a única pista do provedor: os nomes dos provedores sempre aparecem em texto nos títulos de grupo, barras de ferramentas e rótulos. Fontes e notas de uso estão em [`public/licenses/provider-assets.txt`](../public/licenses/provider-assets.txt).

## Fluxos de trabalho

| Modo | Como usar |
| --- | --- |
| **Laboratório** | Edite a entrada, os IDs, as instruções e os critérios. Clique no nome do cenário para criar, renomear, duplicar, excluir ou abrir outro cenário. No menu de cada pergunta, mude sua posição, duplique-a ou remova-a. Escolha o modelo de decisão no seletor agrupado por provedor (**OpenCode Go** ou **OpenRouter**); a barra de ferramentas mostra **via OpenCode Go** ou **via OpenRouter**, e a chave composta é gravada no payload e no histórico. Em **Jogos**, enfrente o modelo de decisão selecionado no cenário; **Multimodal** usa os casos fixos do OpenCode Go. |
| **Comparar** | Na seta ao lado de **Executar**, escolha 2, 3 ou 5 chamadas sequenciais, ou escolha **Modelo A** e **Modelo B** e execute **Comparar A vs B**. Seletores, confirmação, cabeçalhos e cards de resultado incluem os rótulos de provedor; comparações mistas OpenCode Go/OpenRouter são permitidas e rodam em sequência. A compatibilidade de mídia dos dois modelos é validada com as regras de cada provedor antes da chamada, e a chave de cada provedor envolvido é exigida antes; se faltar, o diálogo de chave abre na aba desse provedor. A é preservado se B for interrompido ou falhar. Cada chamada é cobrada pelo provedor do respectivo modelo. |
| **Conversa** | Em **Decisões**, reutilize uma pergunta do cenário ou escreva outra; cada turno usa o modelo de decisão selecionado no cenário e seu provedor (OpenCode Go ou OpenRouter). Em **LLM**, abra **Modelos de conversa** para pesquisar e ordenar o catálogo dinâmico do OpenCode Go com preços, índice AA v5.1, velocidade (`tok/s`) e protocolo (`chat-completions`, `messages`, `responses`, `interactions` e `generate-content`). Alterne para **Comparar modelos** para enviar o mesmo prompt sequencialmente para **Modelo A** e **Modelo B** e ler as respostas lado a lado (protocolos distintos incluídos; A é preservado se B falhar ou for interrompido). **Nova conversa de texto** também limpa o resultado da comparação. **Enter** envia e **Shift+Enter** quebra a linha. LLMs de conversa e comparações de LLM continuam exclusivos do OpenCode Go. |
| **Embeddings** | Compare uma consulta com até oito textos usando um modelo de embedding do OpenCode Go ou do OpenRouter (3 do Go e 4 do OpenRouter). Escolha o modelo no botão agrupado por provedor, selecione as dimensões suportadas, ordene pelo cosseno e inspecione o vetor completo de qualquer entrada. O rodapé do resultado mostra o provedor, o ID remoto do modelo e o endpoint; as métricas mostram dimensões reais, tokens e custo informado pelo provedor quando disponível. |
| **Bancada** | Monte uma suíte de texto, defina o gabarito, escolha um modelo de decisão (com provedor no seletor, nos cabeçalhos e nas execuções) e compare a execução com um baseline do mesmo conjunto. Suítes e gabaritos independem do provedor, então a mesma suíte pode ser comparada entre provedores. |
| **Docs** | Veja cards e rankings de **referência do OpenCode Go**: LLMs pelo Artificial Analysis Intelligence Index v5.1, 3 embeddings do Go do melhor ao pior e 5 modelos de decisão do Go por qualidade e por latência (amostra via OpenCode Go). Uma nota explica que os modelos curados do OpenRouter estão disponíveis no seletor com metadados ao vivo do catálogo e não fazem parte dos rankings nem das amostras de latência do Go. |

### Ajuda com IA

Abra **Ajuda com IA**, ao lado de **Arquivo**. O GLM 5.3 Flash orienta sobre o Limiar e propõe cenários de texto, suítes da Bancada com gabarito e comparações por embeddings. Cada mensagem enviada ao assistente usa uma chamada do OpenCode Go. As propostas usam todo o registro de modelos, então podem apontar para chaves de decisão e embedding do OpenCode Go ou `openrouter:`. Os cards e prévias mostram o provedor do modelo; aplicar ou executar uma proposta exige a chave do provedor do modelo escolhido.

Em uma proposta, abra **Prévia dos dados** para conferir o conteúdo. O cartão mostra o modelo e a quantidade de chamadas. **Só aplicar** altera o rascunho local. **Aplicar e executar** ou **Executar teste** confirma as chamadas do teste. **Parar** interrompe a espera e preserva os casos da Bancada já registrados. **Abrir resultado** leva à tela com os detalhes da execução.

Em **Dados enviados à ajuda**, você pode incluir o texto e as perguntas do cenário, o resumo do resultado ou até três interações recentes do popup. As opções vêm desmarcadas e exibem uma prévia antes de enviar. A conversa da ajuda fica na sessão atual.

### Workspace local

Em **Arquivo → Salvar workspace**, escolha onde guardar o JSON versionado. O arquivo contém os cenários, anexos, rascunhos, históricos de decisões e conversas, a suíte e o baseline da Bancada e o rascunho de embeddings (modelo, consulta, textos e dimensões). As chaves de modelo podem ser do OpenCode Go ou `openrouter:`; arquivos salvos com chaves do Go continuam válidos. **Arquivo → Abrir workspace** carrega uma cópia e pede confirmação antes de substituir a sessão atual. O limite por arquivo é 64 MiB. A configuração da API e a credencial ficam fora do workspace; ao selecionar um modelo cujo provedor está sem chave, o app pede a chave normalmente.

**Ativar autosave** guarda uma cópia da sessão no diretório de dados do aplicativo no Windows e a restaura ao abrir o Limiar. O arquivo de autosave é JSON em disco. A opção **Desativar autosave** remove essa cópia automática. Arquivos salvos manualmente podem ser reabertos pelo menu Arquivo.

### Bancada

Altere a suíte de exemplo, adicione casos ou importe um JSON com `format: "limiar.bench/1"`, `name`, `questions` no formato de decisão e `cases`. Cada caso tem `id`, `input` de texto e `expected` com as respostas esperadas por ID da pergunta. **Usar perguntas do cenário** copia as perguntas do cenário atual. Gabaritos compatíveis são preservados.

```json
{
  "format": "limiar.bench/1",
  "name": "Triagem",
  "questions": {
    "urgente": { "type": "noul", "instructions": "O pedido exige atendimento hoje?" }
  },
  "cases": [
    { "id": "pedido-hoje", "input": "Preciso do estorno hoje.", "expected": { "urgente": true } }
  ]
}
```

Antes de rodar, o Limiar informa o modelo (com provedor) e a quantidade de chamadas. **Parar Bancada** preserva os resultados já concluídos. **Salvar como baseline** registra a execução completa. Para medir outro modelo, troque o seletor agrupado por provedor e rode a mesma suíte. O comparador exige casos, perguntas e gabaritos idênticos. Os indicadores mostram acertos, recusas de perguntas com gabarito, casos com erro e percentil 50 da latência das respostas recebidas. Resumos de custo agregam cobrança mista do OpenCode Go e do OpenRouter quando presente.

**Parar** cancela a espera e interrompe as próximas chamadas do lote. Uma requisição já recebida pelo provedor selecionado pode ser contabilizada.

Em **Decisões**, cada turno envia uma pergunta com o contexto atual usando o modelo de decisão e o provedor selecionados no cenário. Quando o histórico está habilitado, as perguntas e decisões anteriores seguem como texto. Os anexos do contexto acompanham cada turno. Para trocar de contexto, inicie uma nova conversa de decisões.

Em **LLM**, o app usa a chave do OpenCode Go pelo Go e roteia cada modelo para o protocolo do catálogo (`chat-completions`, `messages`, `responses`, `interactions` ou `generate-content`). O Rust busca o catálogo público sem credenciais, mantém cache em memória na sessão e usa o snapshot embutido quando offline. Os dados do Artificial Analysis Intelligence Index v5.1 e `tok/s` vêm de um snapshot público datado (`2026-12-19`, `https://artificialanalysis.ai/leaderboards/models`); modelos sem dado verificado exibem `—` e vão para o fim da ordenação. Modelos que oferecem `generate-content` e `interactions` (como `gemini-4-argon`) priorizam `generate-content`. As respostas da LLM renderizam Markdown com segurança (títulos, listas, citações, código inline e blocos de código com rolagem horizontal); HTML cru permanece literal, e links permitidos (http/https/mailto/fragmento) não navegam a janela do desktop. Cada cenário mantém histórico próprio e identificador de sessão na conversa individual, enquanto **Comparar modelos** executa Modelo A e Modelo B sequencialmente com sessões dedicadas e preserva A se B falhar ou for interrompido. A **Ajuda com IA** permanece travada no modelo configurado do OpenCode Go. A conversa com LLM continua exclusiva do OpenCode Go. [Requisitos do OpenCode Go](https://opencode.ai/docs/console/go/#where-can-i-use-it).

### Jogos do laboratório

- **Fuga do modelo**. Abra **Jogos** e clique em **Iniciar fuga**. Use **WASD**, as setas ou os botões abaixo do tabuleiro para pegar três sinais e abrir a saída. O perseguidor executa a rota escolhida pelo modelo de decisão selecionado no cenário. A partida termina ao escapar, ao ser alcançado ou após 12 decisões. **Pausar** suspende os movimentos e as chamadas do jogo; **Continuar fuga** continua.
- **Três em linha**. Você joga com X. O modelo de decisão selecionado analisa o tabuleiro e escolhe uma casa livre para O. Ganhe com três marcas em sequência na horizontal, vertical ou diagonal.

Em ambos, **Inspecionar jogada** mostra o estado enviado e a resposta original da última escolha. Cada jogada faz uma chamada ao provedor do modelo de decisão selecionado usando a chave desse provedor (OpenCode Go ou OpenRouter); se a chave faltar, o diálogo de chave abre na aba do provedor. Quando uma decisão falha, você pode tentar novamente.

### Embeddings

Em **Embeddings**, edite uma consulta e os textos e escolha o modelo no botão agrupado por provedor. O app envia um lote de strings ao endpoint do provedor selecionado usando a chave dele:

- OpenCode Go: `POST https://opencode.ai/inference/go/openai/v1/embeddings` ([endpoint de embeddings do Go](https://opencode.ai/docs/console/go/#embedding-models)).
- OpenRouter: `POST https://openrouter.ai/api/v1/embeddings`.

O primeiro vetor corresponde à consulta. O Rust ordena os vetores pelo índice do provedor, valida o modelo retornado e as dimensões, e a interface calcula o cosseno de cada trecho com a consulta. O rodapé do resultado mostra o rótulo do provedor, o ID remoto do modelo e o endpoint; as métricas mostram dimensões reais, tokens e custo informado pelo provedor quando disponível. O painel atual recebe textos.

| Provedor | Modelo | Dimensões no app | Observação |
| --- | --- | --- | --- |
| OpenCode Go | `gemini-embedding-2` | 768, 1.536 ou 3.072 | padrão inicial do laboratório (768); envia `dimensions` |
| OpenCode Go | `qwen3-embedding-8b` | 4.096 nativas | não envia `dimensions`; o tamanho real devolvido é exibido |
| OpenCode Go | `text-embedding-3-small` | 512 ou 1.536 | envia `dimensions`; padrão 1.536 |
| OpenRouter | `openrouter:google/gemini-embedding-2` | 768, 1.536 ou 3.072 | envia `dimensions`; padrão 768 |
| OpenRouter | `openrouter:qwen/qwen3-embedding-8b` | 4.096 nativas | apenas nativo; nunca envia `dimensions` |
| OpenRouter | `openrouter:openai/text-embedding-3-small` | 512 ou 1.536 | envia `dimensions`; padrão 1.536 |
| OpenRouter | `openrouter:openai/text-embedding-3-large` | 1.024 ou 3.072 | envia `dimensions`; padrão 3.072 |

O cosseno varia de −1 a 1. Ele descreve proximidade entre vetores e deve ser interpretado junto com o conteúdo e o objetivo da busca. Em **JSON**, confira a requisição (ID remoto do modelo, textos e dimensões solicitadas) e selecione um vetor para copiar seus valores. Se o provedor devolver um tamanho diferente do solicitado, o resultado usa o tamanho real e a tela avisa. Vetores de modelos diferentes não devem ser comparados; trocar o modelo marca o resultado como desatualizado. Veja [APIs dos provedores, uso e catálogos](#apis-dos-provedores-uso-e-catálogos) para as regras de dimensões e validação de respostas do OpenRouter.

### Docs e rankings

A aba **Docs** é a **referência do OpenCode Go**. Ela mostra cards de modelos disponíveis pelo OpenCode Go: 30 LLMs de conversa (grupos com e sem nota no snapshot atual), 3 modelos de embedding do OpenCode Go e 5 modelos de decisão do OpenCode Go. Os LLMs são ordenados pelo **Artificial Analysis Intelligence Index v5.1**; modelos sem nota no leaderboard consultado aparecem separados. Os embeddings aparecem do melhor ao pior em ordem qualitativa recomendada pelo Limiar. Os modelos de decisão podem ser ordenados por qualidade (ordem qualitativa do Limiar) ou por latência (mais rápido → mais lento). A latência é uma amostra local de aquecimento + mediana de 3 chamadas via OpenCode Go em 18/12/2026; não é um SLA oficial. O OpenCode Go não publica benchmark de qualidade para embeddings ou decisões. Modelos curados do OpenRouter não são ranqueados aqui e não têm amostra local de latência; a página informa que eles estão disponíveis no seletor de modelos com preço, disponibilidade e Decision Index do catálogo ao vivo quando presentes. Datas, números e preços nessa página seguem o idioma ativo.

### Testes multimodais

Abra **Laboratório → Multimodal**. Os cinco casos usam arquivos sintéticos incluídos no executável. Rode um caso ou os cinco em sequência. Cada caso faz uma chamada ao OpenCode Go com o modelo fixo Gemini Decision 2; esta tela permanece exclusiva do OpenCode Go.

| Caso | Entrada | Verificação |
| --- | --- | --- |
| Forma e cor | PNG | Reconhecimento de forma e cor |
| Código no áudio | WAV | Dígitos falados e presença de música |
| Direção no vídeo | MP4 | Deslocamento e cor do objeto |
| Laudo em PDF | PDF | Lote e resultado de inspeção |
| Imagem e laudo | PNG + PDF | Decisão que depende dos dois anexos |

O painel mostra a resposta esperada, a resposta do modelo e o tempo. Em Sim ou não, um empate conta como divergência. Na escala, a conferência usa o nível de maior probabilidade e sinaliza o empate. **Inspecionar execução** abre os JSONs, e **Abrir no editor** cria um cenário com os arquivos e as perguntas para você mudar os critérios.

As perguntas e valores esperados estão em `fixtures/decisions.json` (português do Brasil) e `fixtures/decisions.en.json` (inglês), com os mesmos IDs de caso, arquivos de mídia e lógica de respostas esperadas. O script `node scripts/create-media-fixtures.mjs` recria os arquivos de mídia de teste com Chrome e a voz sintetizada do Windows. Os arquivos já estão no projeto e o app não precisa do script em tempo de uso.

## Como interpretar as respostas

- **Escolha** (`choice`) exibe a alternativa selecionada e a distribuição de probabilidades. Aponte para uma linha ou dê foco com o teclado para ver sua parcela na matriz de cem pontos.
- **Sim ou não** (`noul`) traz a probabilidade de **Sim**. A faixa mostra essa probabilidade em verde. O número em destaque acompanha o lado mais provável. Em 50% a interface indica empate.
- **Escala** (`score`) numera os níveis a partir de zero. O título mostra o nível mais provável. O valor numérico mostra a média ponderada devolvida pelo modelo.

Cada ponto representa aproximadamente um ponto percentual. O painel arredonda percentuais para até duas casas e médias para até três. O JSON preserva os valores do provedor. A confiança só aparece quando a API a fornece.

## Reutilizar um cenário

O aplicativo mantém as últimas 30 execuções por cenário e as últimas 30 interações por conversa. Salve o workspace ou ative o autosave para recuperá-las. Para compartilhar um cenário isolado, copie **Entrada → JSON**. No outro workspace, crie um cenário, cole o JSON e clique em **Aplicar no editor**. Anexos integram o JSON em base64.

O editor segue a [API de decisões do Google](https://aistudio.google.com/docs/decisions-api). Este exemplo reúne as três perguntas em uma entrada.

```json
{
  "model": "gemini-decision-2",
  "input": "O pagamento aparece duas vezes. Preciso de estorno hoje.",
  "questions": {
    "urgente": {
      "type": "noul",
      "instructions": "O cliente pede atendimento para hoje?"
    },
    "equipe": {
      "type": "choice",
      "instructions": "Qual equipe deve atender?",
      "criteria": {
        "Financeiro": "Cobranças, pagamentos e estornos",
        "Suporte": "Acesso e problemas técnicos"
      }
    },
    "impacto": {
      "type": "score",
      "instructions": "Qual é o impacto para o cliente?",
      "criteria": ["Baixo", "Médio", "Alto"]
    }
  }
}
```

O adaptador em `src-tauri/src/protocol.rs` converte `input` para `state` e as partes de mídia para partes nativas de cada provedor (System One para o OpenCode Go, partes de `state` do OpenRouter para o OpenRouter). Preserva `model` e `questions`; para o OpenRouter, critérios `noul` são traduzidos de `true_description`/`false_description` para as chaves canônicas `true`/`false` (veja abaixo). O [endpoint de decisões do OpenCode Go](https://opencode.ai/docs/console/go/#decision-models) está fixado no Rust; o OpenRouter usa o próprio endpoint. Para apontar para o OpenRouter em JSON, use a chave com prefixo, por exemplo `"model": "openrouter:google/gemini-decision-2"`; o app envia `google/gemini-decision-2` ao OpenRouter.

**Verificar acesso** consulta a aba do provedor ativo: o OpenCode Go chama `GET https://opencode.ai/inference/go/v1/usage` e o OpenRouter chama `GET https://openrouter.ai/api/v1/key`. A exibição de uso e os custos por chamada estão em [APIs dos provedores, uso e catálogos](#apis-dos-provedores-uso-e-catálogos). Gemini Decision 2 (`gemini-decision-2`) continua sendo o modelo inicial. O Limiar envia o ID remoto da chave de registro selecionada ao provedor. [Catálogo do Go](https://opencode.ai/inference/go/v1/models).

## APIs dos provedores, uso e catálogos

O Rust monta JSON nativo de cada provedor, envia por HTTPS com redirecionamentos desativados, aplica limites de 16 MiB na requisição e na resposta, usa timeout de conexão de 12 segundos e tempo total de 75 segundos e envia `User-Agent: Limiar/<versão>`. O corpo de erros do provedor nunca é exibido na interface.

### Decisões

- **OpenCode Go:** `POST https://opencode.ai/inference/go/systemone/v1/systemone` recebe `{ "model": "<ID Go>", "state": ..., "questions": ... }`. A entrada vira `state`; partes de mídia usam data URLs nos formatos do System One. As verificações de resposta do Go mantêm a igualdade exata do ID remoto e o comportamento de validação existente.
- **OpenRouter:** `POST https://openrouter.ai/api/v1/decisions` recebe `{ "model": "<ID remoto>", "state": ..., "questions": ... }`. Entrada só de texto vira uma string em `state`; texto com anexos vira um array de strings de texto e partes de conteúdo na ordem original. Partes de imagem e vídeo usam URLs `data:<mime>;base64,...`; áudio usa `input_audio` com dados base64 brutos e subtipo de formato; PDF usa `file` com `file_data` em data URL. Perguntas `noul` traduzem os critérios de `true_description`/`false_description` para o formato canônico `{ "true": ..., "false": ... }`; `choice` e `score` passam sem alteração. Nenhum campo de roteamento de provedor, ID de sessão ou `assets` é adicionado.
- **Validação de resposta do OpenRouter:** Exige um objeto `answers` com exatamente os IDs de pergunta solicitados. Cada resposta é uma recusa (`{ "type": "refusal" }`, com `message` string opcional) ou o tipo correspondente: `noul` número em `[0, 1]` com `confidence` opcional; `choice` com opção válida e mapa `probabilities` completo com todas as alternativas, valores em `[0, 1]`; `score` em `[0, níveis - 1]` com mapa `probabilities` completo com todos os índices de nível `"0"` até `"n-1"`, valores em `[0, 1]`. Mapas de probabilidade ausentes ou parciais são inválidos. O `model` retornado deve ser igual ao ID remoto solicitado, a um slug canônico registrado no registro ou seguir `<ID remoto>-<8 dígitos>`; qualquer outro modelo é rejeitado. O objeto de resposta bruto é preservado sem alterações nos resultados e no Inspetor, incluindo `id`, `provider`, `annotations`, `usage.cost`, `cost_details`, `is_byok` e `input_tokens_details`. A validação depende apenas do registro embutido e nunca busca o catálogo ao vivo durante uma execução.
- **Inspetor e prévias:** O Inspetor mostra a resposta bruta quando disponível, o payload no formato do Google e uma aba de requisição nativa do provedor rotulada **OpenCode Go** ou **OpenRouter**, com o endpoint e o corpo de prévia gerados pelo mesmo adaptador.

### API e validação de embeddings

O Rust valida uma consulta e de 1 a 8 textos de até 8 KiB cada, depois monta `{ "model": remoteId, "input": [consulta, ...textos], "encoding_format": "float" }` e adiciona `dimensions` quando o modelo selecionado aceita:

- **OpenCode Go:** `POST https://opencode.ai/inference/go/openai/v1/embeddings`.
- **OpenRouter:** `POST https://openrouter.ai/api/v1/embeddings`.

Regras de dimensões do OpenRouter: `google/gemini-embedding-2` envia 768, 1.536 ou 3.072; `qwen/qwen3-embedding-8b` nunca envia `dimensions` e retorna 4.096 nativas; `openai/text-embedding-3-small` envia 512 ou 1.536; `openai/text-embedding-3-large` envia 1.024 ou 3.072. As regras do OpenCode Go estão em [Embeddings](#embeddings) acima.

A decodificação da resposta ordena linhas por `index`, confere o modelo retornado com o mesmo comparador canônico/datado do OpenRouter e exige vetores de ponto flutuante não vazios, finitos, não nulos, com dimensões consistentes dentro do máximo do registro (3.072 para Gemini Embedding 2 e text-embedding-3-large, 1.536 para text-embedding-3-small, 4.096 para Qwen3 Embedding 8B). Respostas verificadas de embeddings do OpenRouter retornam nomes de modelo upstream em vez dos IDs roteados (`gemini-embedding-2`, `Qwen/Qwen3-Embedding-8B`, `text-embedding-3-small`, `text-embedding-3-large`), registrados no registro como slugs canônicos; o ID remoto roteado e a forma datada também são aceitos. Embeddings em string/base64, índices duplicados ou ausentes, contagens erradas e larguras inconsistentes são rejeitados. O `usage` do OpenRouter é mantido bruto, incluindo `prompt_tokens`, `total_tokens` e `cost`; a interface exibe dimensões reais, tokens e custo. A prévia JSON usa o ID remoto do modelo e o endpoint do provedor.

### Verificação de chave e uso

O diálogo **Chave da API** tem abas de provedor (**OpenCode Go** e **OpenRouter**) com indicador de chave carregada, rótulo de origem (**Somente nesta sessão**, `.env · <VARIÁVEL>` ou `<VARIÁVEL>`), **Verificar acesso**, **Desconectar**, o painel de uso do provedor e campo de chave em estilo senha. O uso carrega sob demanda ao abrir a aba e em **Atualizar uso** ou **Verificar acesso**; trocar de aba descarta resultados antigos.

- **OpenCode Go:** `GET https://opencode.ai/inference/go/v1/usage` retorna os três medidores compartilhados do plano (**Limite de 5 horas**, **Limite semanal**, **Limite mensal**) com status, percentual e horário de reinício. Os resultados também exibem franquia Go, preço de tabela ou custo de saldo/BYOK informados pelo provedor quando presentes.
- **OpenRouter:** `GET https://openrouter.ai/api/v1/key` usa a chave do OpenRouter e lê `data` de forma tolerante. Obrigatório: `usage` não negativo (gasto total da chave). Opcionais e anuláveis: `limit`, `limit_remaining`, `limit_reset` (`daily`, `weekly`, `monthly` ou null), `usage_daily`, `usage_weekly`, `usage_monthly`, `is_free_tier` e `effective_budget.resets_at`. O painel mostra **Uso total da chave**. Quando `limit` é um número finito, mostra um painel de limite cuja janela segue `limit_reset` (**Limite total**, **Limite diário**, **Limite semanal** ou **Limite mensal**): o restante/gasto usa `limit_remaining` quando presente (`spent = max(0, limit - limit_remaining)`); caso contrário, deriva o gasto da janela pelo `usage_daily`/`usage_weekly`/`usage_monthly` correspondente, ou pelo `usage` total quando `limit_reset` é null. O progresso da janela nunca é calculado a partir do uso total quando há janela de reinício definida. O horário de reinício vem de `effective_budget.resets_at` quando presente; caso contrário, mostra o rótulo da janela. Com `limit: null`, o painel mostra **Sem limite de gasto por chave** e uma dica de que o uso consome os créditos da conta OpenRouter; nenhum saldo da conta inteira nem rótulo da chave é exibido. Linhas diária/semanal/mensal aparecem quando retornadas, e o selo **Plano gratuito** aparece quando `is_free_tier` é verdadeiro. Valores negativos, não finitos ou malformados produzem um erro localizado de uso inesperado.
- **Custo por chamada:** Resultados de decisão e embeddings preservam o uso bruto do provedor. O `usage.cost` do OpenRouter é o valor exato em créditos e é exibido como `custo $…`; contagens de tokens usam `input_tokens`/`output_tokens` ou `prompt_tokens`/`total_tokens`. Respostas com custo zero continuam omitidas pela regra existente de cobrança Go. Comparar e Bancada agregam custos mistos de OpenCode Go e OpenRouter pelo resumo existente.

### Atualização do catálogo e fallback

`model_catalog` busca os catálogos públicos do OpenRouter sem credenciais e sem gasto de inferência:

```text
GET https://openrouter.ai/api/v1/models?output_modalities=decisions
GET https://openrouter.ai/api/v1/embeddings/models
```

Cada requisição tem timeout de 10 segundos e cache em memória de 10 minutos. Cada seção retorna `{ "source": "live" | "cache" | "fallback", "entries": { ... } }` apenas para as chaves curadas do OpenRouter. As entradas incluem disponibilidade, slug canônico opcional, tamanho de contexto, modalidades de entrada, preço de entrada por milhão de tokens (derivado do preço de prompt do catálogo; valores negativos ou inválidos são omitidos) e Decision Index para decisões quando numérico. Modelos do OpenCode Go usam diretamente os dados do registro embutido.

O seletor carrega esse catálogo de forma preguiçosa ao abrir e tenta de novo depois se a última origem foi `fallback`. Seções `live`/`cache` mostram **Catálogo ao vivo do OpenRouter**; o fallback mostra **Snapshot offline** e usa `src-tauri/data/provider_models.json` (snapshot conferido com o catálogo público em 2026-12-22). Em modo `live`/`cache`, modelos curados do OpenRouter ausentes do catálogo ficam ocultos, a menos que estejam selecionados/salvos no momento; um modelo selecionado indisponível permanece visível com o selo **Indisponível** e não pode ser escolhido para uma nova seleção. A disponibilidade afeta apenas novas escolhas no seletor, nunca a execução de um modelo já selecionado/salvo; o provedor continua sendo a fonte da verdade e a validação de resposta nunca depende do catálogo. Com fallback, todos os modelos curados continuam selecionáveis usando os metadados do snapshot.

### Erros e tempos limite

Erros localizados por status são específicos do provedor e nunca incluem o corpo bruto da resposta: 400/422 requisição rejeitada (confira entrada, modelo e anexos), 401 chave inválida/expirada, 402 créditos insuficientes ou limite da chave atingido, 403 acesso negado, 404 endpoint/modelo indisponível, 408 tempo esgotado, 413 entrada muito grande, 429 limite de taxa atingido e 5xx indisponibilidade temporária. Payload não JSON ou malformado e falhas de conexão têm mensagens localizadas próprias. Os dois provedores usam requisições somente HTTPS, sem redirecionamentos, com limite de 16 MiB por requisição e resposta. Veja [Limites deste MVP](#limites-deste-mvp) para os limites locais de entrada.

## Chave e dados locais

O Limiar fala com dois provedores independentes:

- **OpenCode Go** usa `OPENCODE_GO_KEY` e é obrigatório para LLMs de conversa, Ajuda com IA, testes Multimodal e qualquer modelo de decisão ou embedding do OpenCode Go.
- **OpenRouter** usa `OPENROUTER_API_KEY` e é usado apenas pelos modelos curados de decisão e embedding do OpenRouter. LLMs de conversa, Ajuda com IA e testes Multimodal não usam a chave do OpenRouter.

O arquivo opcional `limiar.local.json` informa exclusivamente o caminho absoluto do arquivo `.env`. Cada máquina pode apontar para seu próprio arquivo.

```json
{
  "key_file": "C:\\projetos\\configuracao\\.env"
}
```

- O Rust lê somente a variável do provedor solicitado nesse `.env` (`OPENCODE_GO_KEY` para o OpenCode Go, `OPENROUTER_API_KEY` para o OpenRouter). As duas variáveis podem estar no mesmo arquivo; as demais são ignoradas e o arquivo de origem permanece intacto. O leitor aceita `export`, aspas simples ou duplas e comentários no final da linha, e remove um BOM UTF-8 no início da linha. Modelos, provedores, endpoints e o catálogo curado são definidos no código e no registro compartilhado.
- Com a configuração local presente, falhas de leitura deixam o provedor desconectado. Sem `limiar.local.json`, o Rust procura a variável do provedor no ambiente do processo. Também é possível informar uma chave de sessão na janela. A validação de chave aceita um único token ASCII sem espaços nem prefixo `Bearer`, até 4.096 bytes.
- O diálogo **Chave da API** tem abas **OpenCode Go** e **OpenRouter**. Cada provedor tem sua própria chave de sessão e estado de carregamento. **Desconectar** remove a chave desse provedor da memória da sessão. **Recarregar chave local** lê a origem configurada de novo. Uma chave digitada pela interface não é gravada em disco pelo app. O frontend recebe apenas a origem de cada chave, nunca a chave em si.
- O Rust usa somente HTTPS, rejeita redirecionamentos, limita requisição e resposta a 16 MiB e não exibe o corpo de erros HTTP. Conteúdo de decisões e embeddings é transmitido ao provedor do modelo selecionado e processado por esse provedor e pelo provedor de modelo roteado; conteúdo de conversa com LLM, Ajuda com IA e Multimodal vai para o OpenCode Go. Não inclua chaves em cenários ou anexos. `.env` e `limiar.local.json` são ignorados pelo Git. Para compartilhar só o programa, distribua o executável sem sua configuração local.

## Idioma e localização

O Limiar suporta inglês (`en`) e português do Brasil (`pt-BR`). Os textos da interface ficam em `src/lib/locales/en.ts` e `src/lib/locales/pt-BR.ts`, com os auxiliares de runtime em `src/lib/i18n.ts`; as mensagens de erro do backend são localizadas em `src-tauri/src/i18n.rs`.

- **Idioma inicial:** o Limiar lê a preferência salva (`limiar.locale` no armazenamento local da WebView2). Sem preferência, usa o idioma do sistema/navegador: valores iniciados por `pt` selecionam português do Brasil; qualquer outro idioma seleciona inglês (em contextos sem navegador, como testes unitários, o padrão é `pt-BR`).
- **Troca:** o botão de idioma no cabeçalho (`EN` / `PT`) altera a interface e as mensagens de erro do Rust imediatamente, atualiza o atributo `lang` do documento e guarda a preferência localmente. A escolha não é gravada nos arquivos JSON do workspace.
- **Formatação:** números, percentuais, datas, horários, preços, dimensões e contagens de tokens seguem o idioma ativo (`en-US` ou `pt-BR`).
- **Conteúdo embutido:** cenários de exemplo, suíte padrão da Bancada, rascunho de exemplo de embeddings, casos multimodais, rótulos de provedor, textos de uso, erros e textos do catálogo/Docs são localizados. Ao trocar de idioma, amostras embutidas ainda intactas são substituídas pela versão do novo idioma; conteúdo criado pelo usuário, edições, execuções salvas e histórico são preservados como escritos.
- **Ajuda com IA:** o prompt do assistente pede resposta no idioma ativo da interface.
- **Não traduzido:** nomes e IDs de modelos, termos de protocolo/API, chaves JSON, formatos de workspace e conteúdo escrito pelo usuário.

## Limites deste MVP

O editor aceita de 1 a 1.000 perguntas. Os IDs têm de 1 a 64 caracteres e podem conter letras ASCII, números, hífen e sublinhado. Escolhas e escalas aceitam de 2 a 255 opções ou níveis. Um cenário pode incluir texto e até 8 MiB de imagens, PDFs, áudios ou vídeos locais, respeitando as regras de mídia por provedor do modelo de decisão escolhido (por exemplo, o GPT-6 do OpenRouter aceita PNG/JPEG/WebP mas não GIF, e o Gemini do OpenRouter omite os formatos exclusivos do Go `audio/l16`, `audio/alaw` e `audio/mulaw`). No modo JSON, use no máximo um bloco de texto inicial e depois os blocos de mídia. O Rust limita o corpo da requisição e da resposta a 16 MiB cada, e a chamada de decisão tem tempo limite de 75 segundos após um timeout de conexão de 12 segundos. Limites do provedor, como pixels mínimos de imagem, tamanhos de arquivo, quantidade de anexos, créditos ou taxa, são aplicados do lado do provedor e retornam erros localizados 400/401/402/403/413/422/429/5xx. O suporte curado ao OpenRouter se limita aos 8 modelos de decisão e 4 modelos de embedding listados neste guia; aliases (`~...`), sufixos `:free`, tipos de pergunta de extração ou múltipla escolha, rerank ou streaming e entradas multimodais de embedding estão fora do escopo.

Nos embeddings, cada texto tem até 8 KiB (8.192 bytes UTF-8), com uma consulta e 1 a 8 textos por chamada. O Rust aceita vetores de até 3.072 dimensões para Gemini Embedding 2 e text-embedding-3-large, 1.536 para text-embedding-3-small e 4.096 para Qwen3 Embedding 8B; o tamanho real devolvido é registrado no resultado. Disponibilidade e metadados dos modelos do OpenRouter podem mudar; quando online, o seletor aplica disponibilidade, preço, contexto e Decision Index do catálogo ao vivo e usa o snapshot embutido quando offline. A latência de decisão exibida em Docs é uma amostra local de 3 chamadas por modelo após aquecimento via OpenCode Go, sujeita à rede e ao provedor; não é um SLA. As ordens de qualidade de embeddings e decisões em Docs são recomendações qualitativas do Limiar para o OpenCode Go, não benchmarks oficiais, e não ranqueiam modelos do OpenRouter. Modelos do OpenRouter não têm ranking local nem amostra de latência em Docs.

## Desenvolvimento no Windows x64

O executável portátil usa a WebView2 instalada no Windows. Para compilar em outra máquina, prepare Node.js, Rust estável com alvo MSVC x64, ferramentas de C++ do Visual Studio, Windows SDK e WebView2. Esta pasta já inclui uma instalação local de desenvolvimento em `.local`. O script de ambiente ativa o Rust e o SDK locais somente na sessão atual do PowerShell, quando disponíveis.

```powershell
. .\scripts\windows-env.ps1
npm.cmd ci
npm.cmd run desktop
```

Em uma cópia já preparada, pule `npm.cmd ci`. Para recompilar o portátil, feche a janela do Limiar antes de executar o script.

```powershell
.\scripts\build-windows.ps1
```

O script chama `npm.cmd run release` e copia `src-tauri\target\release\limiar.exe` para `Limiar.exe` na raiz. A prévia web, iniciada por `npm.cmd run dev`, é limitada à interface. O backend só atende aos comandos da janela Tauri.

### Verificação

```powershell
. .\scripts\windows-env.ps1
npm.cmd run check
npm.cmd test
npm.cmd run test:e2e
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo test --manifest-path src-tauri/Cargo.toml --locked
cargo clippy --manifest-path src-tauri/Cargo.toml --locked --all-targets -- -D warnings
```

O Playwright usa Chrome local por padrão. Defina `$env:PW_CHANNEL = 'msedge'` para usar Edge. Os testes de interface substituem a ponte nativa por respostas de teste e bloqueiam tráfego externo. Os testes de Rust verificam o transporte com um servidor HTTP temporário em loopback. A suíte de i18n (`tests/i18n.test.ts` e `tests/i18n.spec.ts`) cobre resolução de idioma, troca, persistência, formatação, erros localizados, conteúdo embutido e acessibilidade.

As capturas do README ficam em `docs/screenshots/` e são geradas em inglês com respostas de teste determinísticas. O spec é ignorado nas execuções normais; para regerar as imagens:

```powershell
$env:README_SHOTS = '1'
npx.cmd playwright test tests/readme-shots.spec.ts --workers=1
```

Os testes de integração reais opcionais do Go **consomem a cota do Go**. Eles enviam uma cobrança fictícia, o ícone do app com uma pergunta sobre formas geométricas e uma pergunta curta de Rust para cada LLM.

```powershell
cargo test --manifest-path src-tauri/Cargo.toml --locked live_go -- --ignored --nocapture
cargo test --manifest-path src-tauri/Cargo.toml --locked live_image -- --ignored --nocapture
cargo test --manifest-path src-tauri/Cargo.toml --locked live_text_chat -- --ignored --nocapture
cargo test --manifest-path src-tauri/Cargo.toml --locked live_embeddings -- --ignored --nocapture
cargo test --manifest-path src-tauri/Cargo.toml --locked live_multimodal_cases -- --ignored --nocapture
```

Os testes reais opcionais do OpenRouter **consomem créditos do OpenRouter** e exigem `OPENROUTER_API_KEY` no ambiente ou no `.env` via `limiar.local.json`. Eles nunca rodam nos comandos padrão; execute somente o filtro do OpenRouter explicitamente:

```powershell
cargo test --manifest-path src-tauri/Cargo.toml --locked live_openrouter -- --ignored --nocapture --test-threads=1
```

O filtro cobre status da chave (`/api/v1/key`, sem gasto de inferência), pedidos de texto para os 8 modelos curados de decisão, mídias de teste (PNG/PDF/WAV/MP4 para Gemini e arquivos para modelos de imagem; opcionalmente `LIMIAR_LIVE_JPEG_PATH` e `LIMIAR_LIVE_WEBP_PATH` fornecem arquivos JPEG/WebP ≥512×512 gerados fora do repositório, enquanto o PNG dos modelos com mínimo de pixels é gerado em memória), os 4 modelos curados de embedding e suas opções de dimensão, e a comparação com o snapshot do catálogo público (sem gasto de inferência). Nunca rode `cargo test -- --ignored` sem filtro: isso também executaria os testes reais do Go e gastaria cota do Go. Respostas de conta/acesso (401/402/403/429) são falhas a resolver antes de declarar verificação, não aprovações de modelo; em especial, verificações de áudio/arquivo/vídeo do OpenRouter exigem saldo suficiente da conta e podem retornar HTTP 402.

### Organização do código

| Arquivo | Responsabilidade |
| --- | --- |
| `src/App.svelte` e `src/components/` | Janela, controles, gráficos e inspetor |
| `src/lib/i18n.ts` e `src/lib/locales/` | Resolução de idioma, tradução reativa, formatação e dicionários `en` / `pt-BR` |
| `src/components/LanguageMenu.svelte` | Seletor acessível de idioma no cabeçalho |
| `src/lib/decision.ts` | Formato de autoria, validação e leitura de resultados |
| `src-tauri/data/provider_models.json` | Registro curado compartilhado de provedores, modelos de decisão, modelos de embedding, regras de mídia, regras de dimensão, endpoints e metadados de fallback do catálogo |
| `src/lib/providers.ts` | Identidade do provedor, chaves compostas, IDs remotos, endpoints e rótulos de provedor |
| `src/lib/models.ts` | Auxiliares do registro de modelos de decisão, entradas aceitas e validação de mídia |
| `src/lib/embedding.ts` | Auxiliares do registro de modelos de embedding, dimensões e validação do rascunho |
| `src/lib/catalog.ts` | Mesclagem do catálogo ao vivo/cache/fallback e regras de visibilidade |
| `src/lib/model-docs.ts` | Dados da página Docs: notas, rankings e amostra de latência de referência do OpenCode Go |
| `src/lib/chat-catalog.ts` | Protocolos, padrões em destaque, busca, filtragem e ordenação do catálogo de conversa |
| `src/lib/markdown.ts` e `src/components/MarkdownText.svelte` | Parser e renderizador seguros de Markdown para respostas da LLM |
| `src/lib/usage.ts` | Medidores de uso do OpenCode Go, uso/limites do OpenRouter, leitura de cobrança do provedor e resumos |
| `src/lib/studio.svelte.ts` | Cenários, histórico, conversa, embeddings, chaves por provedor, cancelamento, repetição e relocalização de amostras intactas |
| `src/lib/api.ts` | Comandos enviados ao Tauri |
| `src/components/Select.svelte` | Controle de seleção acessível usado no lugar de `<select>` nativos |
| `src/components/ModelCards.svelte` e `src/components/ProviderMark.svelte` | Cards do seletor agrupados por provedor com marcas oficiais embutidas |
| `src/components/Docs.svelte` | Página de referência do OpenCode Go com cards e rankings dos modelos |
| `src-tauri/src/providers.rs` | Carregamento do registro compartilhado, busca de especificações, comparação de modelos, regras de mídia e dimensão |
| `src-tauri/src/protocol.rs` | Adaptação do formato do Google para cada provedor e validação de respostas e mídia por modelo |
| `src-tauri/src/decisions.rs` | Credenciais, cliente HTTPS, leitura de uso dos provedores e comandos nativos |
| `src-tauri/src/catalog.rs` | Busca, cache e sobreposição curada do catálogo público do OpenRouter |
| `src-tauri/src/chat.rs` | Conversa de texto com LLM pelo OpenCode Go em Chat Completions, Messages, Responses, Interactions e Generate Content |
| `src-tauri/src/embeddings.rs` | Geração e validação de vetores para modelos de embedding do OpenCode Go e do OpenRouter |
| `src-tauri/src/i18n.rs` | Estado de idioma do backend e tradução de erros com `tr(pt, en)` |
| `src/lib/games.ts` | Regras dos tabuleiros e contratos para as jogadas do modelo selecionado |
| `fixtures/decisions.json`, `fixtures/decisions.en.json` | Casos multimodais com respostas esperadas em `pt-BR` e `en` |
| `tests/i18n.test.ts`, `tests/i18n.spec.ts` | Cobertura unitária e ponta a ponta do comportamento bilíngue |
| `tests/readme-shots.spec.ts` | Gerador opcional de capturas em inglês para o README |
| `src-tauri/src/tests.rs` | Testes unitários de Rust e verificações reais opcionais (`live_go*`, `live_openrouter*`) |

Para preservar o contexto visual do Impeccable, mantenha `PRODUCT.md`, `DESIGN.md`, `.impeccable/surfaces/` e `.impeccable/design.json` junto com o código e os arquivos de lock. O ícone parte de `app-icon.svg` e foi convertido com o Tauri CLI.

## Licença

O Limiar é distribuído sob a [licença MIT](../LICENSE). As licenças das fontes, bibliotecas e marcas de provedor embutidas estão em [public/licenses/](../public/licenses/); [`provider-assets.txt`](../public/licenses/provider-assets.txt) lista as fontes dos ativos de marca do OpenCode e do OpenRouter, a data de obtenção e as notas de uso.
