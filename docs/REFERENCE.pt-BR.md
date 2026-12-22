# Referência do Limiar

**Idiomas:** [English](REFERENCE.md) · [Português (Brasil)](REFERENCE.pt-BR.md) · [Voltar ao README](../README.pt-BR.md)

Este guia cobre os fluxos, o suporte a modelos, os formatos de API, os dados locais, os limites e o ambiente de desenvolvimento do Limiar. Para uma visão geral com capturas de tela, veja o [README](../README.pt-BR.md).

A interface suporta **inglês** (`en`) e **português do Brasil** (`pt-BR`). Os rótulos neste guia seguem a interface em português; a interface em inglês usa os termos equivalentes. Veja [Idioma e localização](#idioma-e-localização) para detecção, troca e formatação.

## Modelos e mídias

| Família | Modelos |
| --- | --- |
| Decisão (5) | Gemini Decision 2, Gemini Decision 1, GPT-6 Luna Decision, Jev 1.16, Jev 1.14 |
| Embeddings (3) | Gemini Embedding 2, Qwen3 Embedding 8B, text-embedding-3-small |
| LLMs de conversa (dinâmico, 30 no snapshot) | Carregados de `GET https://opencode.ai/inference/go/v1/models` (`type: "chat"`) pelo Rust com fallback offline embutido. A visão inicial exibe **DeepSeek V4.1 Flash 1214**, **Kimi K3.1 Pro**, **GLM-5.4** e **Claude Haiku 5.5** (além do modelo ativo, se diferente). Busca e ordenação (**Padrões**, **Inteligência (AA v5.1)**, **Velocidade (tok/s)** e **Preço (saída)**) exibem até 5 resultados. |

Os IDs e as capacidades seguem o [catálogo do OpenCode Go](https://opencode.ai/inference/go/v1/models). O botão de modelo de decisão no **Laboratório** abre os cards de **Gemini Decision 2**, **Gemini Decision 1**, **GPT-6 Luna Decision**, **Jev 1.16** e **Jev 1.14**. O modelo selecionado vai no payload JSON e acompanha o histórico. Os **Jogos** usam o modelo de decisão selecionado no cenário; os casos multimodais fixos continuam usando Gemini Decision 2.

Cada modelo de decisão aceita um subconjunto de mídias:

| Modelo | Entrada aceita |
| --- | --- |
| Gemini Decision 2 / Gemini Decision 1 | Texto, imagem, áudio, vídeo e PDF |
| GPT-6 Luna Decision | Texto e imagens PNG, JPEG, WebP ou GIF |
| Jev 1.16 / Jev 1.14 | Texto e imagens PNG ou JPEG |

## Fluxos de trabalho

| Modo | Como usar |
| --- | --- |
| **Laboratório** | Edite a entrada, os IDs, as instruções e os critérios. Clique no nome do cenário para criar, renomear, duplicar, excluir ou abrir outro cenário. No menu de cada pergunta, mude sua posição, duplique-a ou remova-a. Em **Jogos**, enfrente o modelo de decisão selecionado no cenário. |
| **Comparar** | Na seta ao lado de **Executar**, escolha 2, 3 ou 5 chamadas sequenciais, ou escolha **Modelo A** e **Modelo B** e execute **Comparar A vs B** (valida a compatibilidade de mídia de ambos antes de chamar o Go e preserva A se B for interrompido ou falhar). Cada chamada conta separadamente no Go. |
| **Conversa** | Em **Decisões**, reutilize uma pergunta do cenário ou escreva outra. Em **LLM**, abra **Modelos de conversa** para pesquisar e ordenar o catálogo dinâmico do OpenCode Go com preços, índice AA v5.1, velocidade (`tok/s`) e protocolo (`chat-completions`, `messages`, `responses`, `interactions` e `generate-content`). Alterne para **Comparar modelos** para enviar o mesmo prompt sequencialmente para **Modelo A** e **Modelo B** e ler as respostas lado a lado (protocolos distintos incluídos; A é preservado se B falhar ou for interrompido). **Nova conversa de texto** também limpa o resultado da comparação. **Enter** envia e **Shift+Enter** quebra a linha. |
| **Embeddings** | Compare uma consulta com até oito textos usando Gemini Embedding 2, Qwen3 Embedding 8B ou text-embedding-3-small. Escolha o modelo no botão de modelo do topo, selecione as dimensões suportadas, ordene pelo cosseno e inspecione o vetor completo de qualquer entrada. |
| **Bancada** | Monte uma suíte de texto, defina o gabarito, escolha o modelo de decisão e compare a execução com um baseline do mesmo conjunto. |
| **Docs** | Veja cards de todos os modelos com rankings: LLMs pelo Artificial Analysis Intelligence Index v5.1, embeddings do melhor ao pior e decisões por qualidade e por latência (amostra via OpenCode Go). |

### Ajuda com IA

Abra **Ajuda com IA**, ao lado de **Arquivo**. O GLM 5.3 Flash orienta sobre o Limiar e propõe cenários de texto, suítes da Bancada com gabarito e comparações por embeddings. Cada mensagem enviada ao assistente usa uma chamada do OpenCode Go.

Em uma proposta, abra **Prévia dos dados** para conferir o conteúdo. O cartão mostra o modelo e a quantidade de chamadas. **Só aplicar** altera o rascunho local. **Aplicar e executar** ou **Executar teste** confirma as chamadas do teste. **Parar** interrompe a espera e preserva os casos da Bancada já registrados. **Abrir resultado** leva à tela com os detalhes da execução.

Em **Dados enviados à ajuda**, você pode incluir o texto e as perguntas do cenário, o resumo do resultado ou até três interações recentes do popup. As opções vêm desmarcadas e exibem uma prévia antes de enviar. A conversa da ajuda fica na sessão atual.

### Workspace local

Em **Arquivo → Salvar workspace**, escolha onde guardar o JSON versionado. O arquivo contém os cenários, anexos, rascunhos, históricos de decisões e conversas, a suíte e o baseline da Bancada e o rascunho de embeddings (modelo, consulta, textos e dimensões). **Arquivo → Abrir workspace** carrega uma cópia e pede confirmação antes de substituir a sessão atual. O limite por arquivo é 64 MiB. A configuração da API e a credencial ficam fora do workspace.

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

Antes de rodar, o Limiar informa o modelo e a quantidade de chamadas. **Parar Bancada** preserva os resultados já concluídos. **Salvar como baseline** registra a execução completa. Para medir outro modelo, troque o seletor e rode a mesma suíte. O comparador exige casos, perguntas e gabaritos idênticos. Os indicadores mostram acertos, recusas de perguntas com gabarito, casos com erro e percentil 50 da latência das respostas recebidas.

**Parar** cancela a espera e interrompe as próximas chamadas do lote. Uma requisição já recebida pelo Go pode ser contabilizada.

Em **Decisões**, cada turno envia uma pergunta com o contexto atual. Quando o histórico está habilitado, as perguntas e decisões anteriores seguem como texto. Os anexos do contexto acompanham cada turno. Para trocar de contexto, inicie uma nova conversa de decisões.

Em **LLM**, o app usa a mesma chave no Go e roteia cada modelo para o protocolo do catálogo (`chat-completions`, `messages`, `responses`, `interactions` ou `generate-content`). O Rust busca o catálogo público sem credenciais, mantém cache em memória na sessão e usa o snapshot embutido quando offline. Os dados do Artificial Analysis Intelligence Index v5.1 e `tok/s` vêm de um snapshot público datado (`2026-12-19`, `https://artificialanalysis.ai/leaderboards/models`); modelos sem dado verificado exibem `—` e vão para o fim da ordenação. Modelos que oferecem `generate-content` e `interactions` (como `gemini-4-argon`) priorizam `generate-content`. As respostas da LLM renderizam Markdown com segurança (títulos, listas, citações, código inline e blocos de código com rolagem horizontal); HTML cru permanece literal, e links permitidos (http/https/mailto/fragmento) não navegam a janela do desktop. Cada cenário mantém histórico próprio e identificador de sessão na conversa individual, enquanto **Comparar modelos** executa Modelo A e Modelo B sequencialmente com sessões dedicadas e preserva A se B falhar ou for interrompido. A **Ajuda com IA** permanece travada no modelo configurado. [Requisitos do OpenCode Go](https://opencode.ai/docs/console/go/#where-can-i-use-it).

### Jogos do laboratório

- **Fuga do modelo**. Abra **Jogos** e clique em **Iniciar fuga**. Use **WASD**, as setas ou os botões abaixo do tabuleiro para pegar três sinais e abrir a saída. O perseguidor executa a rota escolhida pelo modelo de decisão selecionado no cenário. A partida termina ao escapar, ao ser alcançado ou após 12 decisões. **Pausar** suspende os movimentos e as chamadas do jogo; **Continuar fuga** continua.
- **Três em linha**. Você joga com X. O modelo de decisão selecionado analisa o tabuleiro e escolhe uma casa livre para O. Ganhe com três marcas em sequência na horizontal, vertical ou diagonal.

Em ambos, **Inspecionar jogada** mostra o estado enviado e a resposta original da última escolha. Cada jogada usa uma chamada ao Go com o modelo de decisão selecionado. Quando uma decisão falha, você pode tentar novamente.

### Embeddings

Em **Embeddings**, edite uma consulta e os textos e escolha o modelo no botão de modelo do topo. O app envia um lote de strings ao endpoint `POST https://opencode.ai/inference/go/openai/v1/embeddings` com a chave já configurada. O primeiro vetor corresponde à consulta. O Rust ordena os vetores pelo índice devolvido pelo provedor, confere o tamanho real e a interface calcula o cosseno de cada trecho com a consulta. [Endpoint de embeddings do Go](https://opencode.ai/docs/console/go/#embedding-models).

| Modelo | Dimensões no app | Observação |
| --- | --- | --- |
| `gemini-embedding-2` | 768, 1.536 ou 3.072 | padrão inicial do laboratório |
| `qwen3-embedding-8b` | 4.096 nativas | não envia `dimensions`; o tamanho real devolvido é exibido |
| `text-embedding-3-small` | 512 ou 1.536 | o campo `dimensions` encurta o vetor |

O cosseno varia de −1 a 1. Ele descreve proximidade entre vetores e deve ser interpretado junto com o conteúdo e o objetivo da busca. Em **JSON**, confira a requisição (modelo, textos e dimensões solicitadas) e selecione um vetor para copiar seus valores. Se o provedor devolver um tamanho diferente do solicitado, o resultado usa o tamanho real e a tela avisa. Vetores de modelos diferentes não devem ser comparados; trocar o modelo marca o resultado como desatualizado. O painel atual recebe textos.

### Docs e rankings

A aba **Docs** mostra cards de todos os modelos do catálogo embutido: 30 LLMs de conversa (grupos com e sem nota no snapshot atual), 3 modelos de embedding e 5 modelos de decisão. Os LLMs são ordenados pelo **Artificial Analysis Intelligence Index v5.1**; modelos sem nota no leaderboard consultado aparecem separados. Os embeddings aparecem do melhor ao pior em ordem qualitativa recomendada pelo Limiar. Os modelos de decisão podem ser ordenados por qualidade (ordem qualitativa do Limiar) ou por latência (mais rápido → mais lento). A latência é uma amostra local de aquecimento + mediana de 3 chamadas via OpenCode Go em 18/12/2026; não é um SLA oficial. O OpenCode Go não publica benchmark de qualidade para embeddings ou decisões. Datas, números e preços nessa página seguem o idioma ativo.

### Testes multimodais

Abra **Laboratório → Multimodal**. Os cinco casos usam arquivos sintéticos incluídos no executável. Rode um caso ou os cinco em sequência. Cada caso faz uma chamada ao Go.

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

O adaptador em `src-tauri/src/protocol.rs` converte `input` para `state` e as partes de mídia para o formato System One. Preserva `model` e `questions`. O [endpoint de decisões do OpenCode Go](https://opencode.ai/docs/console/go/#decision-models) está fixado no Rust.

```text
POST https://opencode.ai/inference/go/systemone/v1/systemone
```

**Verificar acesso** consulta `GET https://opencode.ai/inference/go/v1/usage`. Quando há uma chave carregada, o diálogo **Chave da API** exibe os três medidores de uso do OpenCode Go (**Limite de 5 horas**, **Limite semanal** e **Limite mensal**) com status, percentual e horário de reinício, atualizados sob demanda em **Atualizar uso** ou **Verificar acesso**. Os resultados também exibem os valores de cobrança informados pelo provedor (franquia Go, preço de tabela ou custo) sempre que a resposta os inclui. Gemini Decision 2 é o modelo inicial. O Limiar envia o ID escolhido no card do cenário, no seletor da Bancada ou no modelo selecionado para os Jogos. [Catálogo do Go](https://opencode.ai/inference/go/v1/models).

## Chave e dados locais

O arquivo opcional `limiar.local.json` informa exclusivamente o caminho absoluto do arquivo `.env`. Cada máquina pode apontar para seu próprio arquivo.

```json
{
  "key_file": "C:\\projetos\\configuracao\\.env"
}
```

- O Rust extrai somente `OPENCODE_GO_KEY`. O conteúdo das outras variáveis é ignorado. O arquivo de origem permanece intacto. O modelo, o provedor e as URLs são definidos no código.
- Com a configuração local presente, falhas de leitura deixam a chave desconectada. Sem esse arquivo, o Rust procura `OPENCODE_GO_KEY` no ambiente do processo. Também é possível informar uma chave de sessão na janela.
- **Desconectar** remove a chave da memória da sessão. **Recarregar chave local** lê a origem novamente. Uma chave digitada pela interface não é gravada em disco pelo app.
- O frontend recebe apenas a origem da chave importada. O Rust rejeita redirecionamentos e não exibe o corpo de erros HTTP. Ao executar, o conteúdo do cenário é transmitido ao OpenCode Go e processado pelo provedor do modelo.
- Não inclua chaves em cenários ou anexos. `.env` e `limiar.local.json` são ignorados pelo Git. Para compartilhar só o programa, distribua o executável sem sua configuração local.

## Idioma e localização

O Limiar suporta inglês (`en`) e português do Brasil (`pt-BR`). Os textos da interface ficam em `src/lib/locales/en.ts` e `src/lib/locales/pt-BR.ts`, com os auxiliares de runtime em `src/lib/i18n.ts`; as mensagens de erro do backend são localizadas em `src-tauri/src/i18n.rs`.

- **Idioma inicial:** o Limiar lê a preferência salva (`limiar.locale` no armazenamento local da WebView2). Sem preferência, usa o idioma do sistema/navegador: valores iniciados por `pt` selecionam português do Brasil; qualquer outro idioma seleciona inglês (em contextos sem navegador, como testes unitários, o padrão é `pt-BR`).
- **Troca:** o botão de idioma no cabeçalho (`EN` / `PT`) altera a interface e as mensagens de erro do Rust imediatamente, atualiza o atributo `lang` do documento e guarda a preferência localmente. A escolha não é gravada nos arquivos JSON do workspace.
- **Formatação:** números, percentuais, datas, horários, preços, dimensões e contagens de tokens seguem o idioma ativo (`en-US` ou `pt-BR`).
- **Conteúdo embutido:** cenários de exemplo, suíte padrão da Bancada, rascunho de exemplo de embeddings, casos multimodais e textos do catálogo/Docs são localizados. Ao trocar de idioma, amostras embutidas ainda intactas são substituídas pela versão do novo idioma; conteúdo criado pelo usuário, edições, execuções salvas e histórico são preservados como escritos.
- **Ajuda com IA:** o prompt do assistente pede resposta no idioma ativo da interface.
- **Não traduzido:** nomes e IDs de modelos, termos de protocolo/API, chaves JSON, formatos de workspace e conteúdo escrito pelo usuário.

## Limites deste MVP

O editor aceita de 1 a 1.000 perguntas. Os IDs têm de 1 a 64 caracteres e podem conter letras ASCII, números, hífen e sublinhado. Escolhas e escalas aceitam de 2 a 255 opções ou níveis. Um cenário pode incluir texto e até 8 MiB de imagens, PDFs, áudios ou vídeos locais, respeitando o tipo de mídia aceito pelo modelo de decisão escolhido. No modo JSON, use no máximo um bloco de texto inicial e depois os blocos de mídia. O Rust limita o corpo da requisição e da resposta a 16 MiB cada. A chamada de decisão tem tempo limite de 75 segundos.

Nos embeddings, cada texto tem até 8 KiB (8.192 bytes UTF-8), com uma consulta e 1 a 8 textos por chamada. O Rust aceita vetores de até 3.072 dimensões para Gemini Embedding 2, 1.536 para text-embedding-3-small e 4.096 para Qwen3 Embedding 8B; o tamanho real devolvido é registrado no resultado. A latência de decisão exibida em Docs é uma amostra local de 3 chamadas por modelo após aquecimento, sujeita à rede e ao provedor; não é um SLA. As ordens de qualidade de embeddings e decisões são qualitativas do Limiar, não benchmarks oficiais do OpenCode Go.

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

Os testes de integração reais são opcionais e **consomem a cota do Go**. Eles enviam uma cobrança fictícia, o ícone do app com uma pergunta sobre formas geométricas e uma pergunta curta de Rust para cada LLM.

```powershell
cargo test --manifest-path src-tauri/Cargo.toml --locked live_go -- --ignored --nocapture
cargo test --manifest-path src-tauri/Cargo.toml --locked live_image -- --ignored --nocapture
cargo test --manifest-path src-tauri/Cargo.toml --locked live_text_chat -- --ignored --nocapture
cargo test --manifest-path src-tauri/Cargo.toml --locked live_embeddings -- --ignored --nocapture
cargo test --manifest-path src-tauri/Cargo.toml --locked live_multimodal_cases -- --ignored --nocapture
```

### Organização do código

| Arquivo | Responsabilidade |
| --- | --- |
| `src/App.svelte` e `src/components/` | Janela, controles, gráficos e inspetor |
| `src/lib/i18n.ts` e `src/lib/locales/` | Resolução de idioma, tradução reativa, formatação e dicionários `en` / `pt-BR` |
| `src/components/LanguageMenu.svelte` | Seletor acessível de idioma no cabeçalho |
| `src/lib/decision.ts` | Formato de autoria, validação e leitura de resultados |
| `src/lib/models.ts` | Catálogo dos 5 modelos de decisão, entradas aceitas e validação de mídia |
| `src/lib/embedding.ts` | Catálogo dos 3 modelos de embedding, dimensões e validação do rascunho |
| `src/lib/model-docs.ts` | Dados da página Docs: notas do AA Index v5.1, rankings e amostra de latência |
| `src/lib/chat-catalog.ts` | Protocolos, padrões em destaque, busca, filtragem e ordenação do catálogo de conversa |
| `src/lib/markdown.ts` e `src/components/MarkdownText.svelte` | Parser e renderizador seguros de Markdown para respostas da LLM |
| `src/lib/usage.ts` | Medidores de uso do OpenCode Go, leitura de cobrança do provedor e resumos |
| `src/lib/studio.svelte.ts` | Cenários, histórico, conversa, embeddings, cancelamento, repetição e relocalização de amostras intactas |
| `src/lib/api.ts` | Comandos enviados ao Tauri |
| `src/components/Select.svelte` | Controle de seleção acessível usado no lugar de `<select>` nativos |
| `src/components/Docs.svelte` | Página Docs com cards e rankings dos modelos |
| `src-tauri/src/protocol.rs` | Adaptação do formato do Google para o Go e validação de respostas e mídia por modelo |
| `src-tauri/src/decisions.rs` | Credencial, cliente HTTPS e comandos nativos |
| `src-tauri/src/chat.rs` | Conversa de texto com LLM pelo OpenCode Go em Chat Completions, Messages, Responses, Interactions e Generate Content |
| `src-tauri/src/embeddings.rs` | Geração e validação de vetores dos 3 modelos de embedding |
| `src-tauri/src/i18n.rs` | Estado de idioma do backend e tradução de erros com `tr(pt, en)` |
| `src/lib/games.ts` | Regras dos tabuleiros e contratos para as jogadas do modelo selecionado |
| `fixtures/decisions.json`, `fixtures/decisions.en.json` | Casos multimodais com respostas esperadas em `pt-BR` e `en` |
| `tests/i18n.test.ts`, `tests/i18n.spec.ts` | Cobertura unitária e ponta a ponta do comportamento bilíngue |
| `tests/readme-shots.spec.ts` | Gerador opcional de capturas em inglês para o README |

Para preservar o contexto visual do Impeccable, mantenha `PRODUCT.md`, `DESIGN.md`, `.impeccable/surfaces/` e `.impeccable/design.json` junto com o código e os arquivos de lock. O ícone parte de `app-icon.svg` e foi convertido com o Tauri CLI.

## Licença

O Limiar é distribuído sob a [licença MIT](../LICENSE). As licenças das fontes e bibliotecas distribuídas com a interface estão em [public/licenses/](../public/licenses/).
