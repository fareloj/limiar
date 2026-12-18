# Limiar

Laboratório desktop em português para testar **Gemini Decision 2**, **Gemini Embedding 2** e LLMs pelo **OpenCode Go**. O Tauri 2 abre uma janela própria do Windows. O Rust valida a requisição e faz a chamada HTTPS. A interface em Svelte 5 e TypeScript usa a WebView2 do sistema.

## Primeiro teste

1. Abra `Limiar-assistente.exe` na raiz do projeto. Mantenha `limiar.local.json` ao lado do executável para carregar a chave local.
2. O ponto verde em **Chave da API** informa que a chave foi carregada. Para confirmar o acesso sem avaliar o cenário, use **Verificar acesso**.
3. Abra **Triagem de chamados**. O selo **Demo · dados simulados** identifica um exemplo estático, inclusive o tempo e os tokens. Abrir o app não consome a cota do Go.
4. Clique em **Executar** ou pressione **Ctrl+Enter**. A execução substitui a demonstração pelas respostas, probabilidades, tempo de rede e tokens informados pelo provedor. Cada execução envia a entrada, os anexos e todas as perguntas do cenário em uma chamada.
5. Abra **JSON** em Resultados para alternar entre a resposta da API, o formato do Google e o corpo enviado ao Go. Os cabeçalhos de autenticação ficam fora do inspetor.

## Fluxos de trabalho

| Modo | Como usar |
| --- | --- |
| Laboratório | Edite o texto, os IDs, as instruções e os critérios. Clique no nome do cenário para criar, renomear, duplicar, excluir ou abrir outro cenário. No menu de cada pergunta, mude sua posição, duplique-a ou remova-a. Em **Jogos**, enfrente o Gemini Decision 2. |
| Comparar | Na seta ao lado de **Executar**, escolha 2, 3 ou 5 chamadas sequenciais. Também é possível selecionar duas execuções anteriores do mesmo cenário. O comparador indica mudanças de entrada, pergunta ou critérios. Cada chamada conta separadamente no Go. |
| Conversa | Em **Decisões**, reutilize uma pergunta do cenário ou escreva outra. Em **LLM**, abra **Modelos de conversa** para ver os cards. O Go atende GLM 5.3 Flash, MiMo V2.6 Flash, Kimi K3, Kimi K3.1 Pro, DeepSeek V4.1 Flash e Qwen 3.8 Flash. **Enter** envia e **Shift+Enter** quebra a linha. |
| Embeddings | Compare uma consulta com até oito textos usando Gemini Embedding 2. Selecione as dimensões, ordene pelo cosseno e inspecione o vetor completo de qualquer entrada. |
| Bancada | Monte uma suíte de texto, defina o gabarito e compare a execução com um baseline do mesmo conjunto. |

O botão com o modelo de decisão no Laboratório abre os cards de **Gemini Decision 2**, **Jev 1.16** e **GPT 6 Luna Decision**. O modelo selecionado vai no JSON e acompanha o histórico. Os jogos e os casos multimodais usam Gemini Decision 2. [Catálogo do OpenCode Go](https://opencode.ai/inference/go/v1/models).

### Ajuda com IA

Abra **Ajuda com IA**, ao lado de **Arquivo**. O GLM 5.3 Flash orienta sobre o Limiar e propõe cenários de texto, suítes da Bancada com gabarito e comparações por embeddings. Cada mensagem enviada ao assistente usa uma chamada do OpenCode Go.

Em uma proposta, abra **Prévia dos dados** para conferir o conteúdo. O cartão mostra o modelo e a quantidade de chamadas. **Só aplicar** altera o rascunho local. **Aplicar e executar** ou **Executar teste** confirma as chamadas do teste. **Parar** interrompe a espera e preserva os casos da Bancada já registrados. **Abrir resultado** leva à tela com os detalhes da execução.

Em **Dados enviados à ajuda**, você pode incluir o texto e as perguntas do cenário, o resumo do resultado ou até três interações recentes do popup. As opções vêm desmarcadas e exibem uma prévia antes de enviar. A conversa da ajuda fica na sessão atual.

### Workspace local

Em **Arquivo → Salvar workspace**, escolha onde guardar o JSON versionado. O arquivo contém os cenários, anexos, rascunhos, históricos de decisões e conversas, a suíte e o baseline da Bancada. **Arquivo → Abrir workspace** carrega uma cópia e pede confirmação antes de substituir a sessão atual. O limite por arquivo é 64 MiB. A configuração da API e a credencial ficam fora do workspace.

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

Em **LLM**, o app usa a mesma chave no endpoint Chat Completions do Go. Cada cenário tem um histórico de texto próprio e um identificador de sessão válido até você iniciar uma nova conversa de texto. O app pode incluir o texto do cenário quando a opção estiver marcada. A resposta aparece inteira quando a chamada termina. [Requisitos do OpenCode Go](https://opencode.ai/docs/console/go/#where-can-i-use-it).

### Jogos do laboratório

- **Fuga do Gemini**. Clique em **Iniciar fuga**. Use **WASD**, as setas ou os botões abaixo do tabuleiro para pegar três sinais e abrir a saída. O perseguidor executa a rota escolhida pelo Gemini. A partida termina ao escapar, ao ser alcançado ou após 12 decisões. **Pausar** suspende os movimentos e as chamadas do jogo.
- **Três em linha**. Você joga com X. O Gemini analisa o tabuleiro e escolhe uma casa livre para O. Ganhe com três marcas em sequência na horizontal, vertical ou diagonal.

Em ambos, **Inspecionar jogada** mostra o estado enviado e a resposta original da última escolha. Cada jogada do Gemini usa uma chamada ao Go. Quando uma decisão falha, você pode tentar novamente.

### Embeddings

Em **Embeddings**, edite uma consulta e os textos. Selecione 768, 1.536 ou 3.072 dimensões e clique em **Gerar embeddings**. O app envia um lote de strings ao endpoint `POST https://opencode.ai/inference/go/openai/v1/embeddings` com a chave já configurada. O primeiro vetor corresponde à consulta. O Rust ordena os vetores pelo índice devolvido pelo provedor e a interface calcula o cosseno de cada trecho com a consulta. [Endpoint de embeddings do Go](https://opencode.ai/docs/console/go/#embedding-models).

O cosseno varia de −1 a 1. Ele descreve proximidade entre vetores e deve ser interpretado junto com o conteúdo e o objetivo da busca. Em **JSON**, confira a requisição e selecione um vetor para copiar seus valores. O painel atual recebe textos. Mídias podem ser testadas no laboratório do Gemini Decision 2.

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

As perguntas e valores esperados estão em `fixtures/decisions.json`. O script `node scripts/create-media-fixtures.mjs` recria os arquivos de teste com Chrome e a voz sintetizada do Windows. Os arquivos já estão no projeto e o app não precisa do script em tempo de uso.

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

**Verificar acesso** consulta `GET https://opencode.ai/inference/go/v1/usage`. Gemini Decision 2 é o modelo inicial. O Limiar envia o ID escolhido no card do cenário ou no seletor da Bancada. [Catálogo do Go](https://opencode.ai/inference/go/v1/models).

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

## Limites deste MVP

O editor aceita de 1 a 1.000 perguntas. Os IDs têm de 1 a 64 caracteres e podem conter letras ASCII, números, hífen e sublinhado. Escolhas e escalas aceitam de 2 a 255 opções ou níveis. Um cenário pode incluir texto e até 8 MiB de imagens, PDFs, áudios ou vídeos locais. No modo JSON, use no máximo um bloco de texto inicial e depois os blocos de mídia. O Rust limita o corpo da requisição e da resposta a 16 MiB cada. A chamada de decisão tem tempo limite de 75 segundos.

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

O script chama `npm.cmd run release` e copia `src-tauri\target\release\limiar.exe` para a raiz. A prévia web, iniciada por `npm.cmd run dev`, é limitada à interface. O backend só atende aos comandos da janela Tauri.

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

O Playwright usa Chrome local por padrão. Defina `$env:PW_CHANNEL = 'msedge'` para usar Edge. Os testes de interface substituem a ponte nativa por respostas de teste e bloqueiam tráfego externo. Os testes de Rust verificam o transporte com um servidor HTTP temporário em loopback.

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
| `src/lib/decision.ts` | Formato de autoria, validação e leitura de resultados |
| `src/lib/studio.svelte.ts` | Cenários, histórico, conversa, cancelamento e repetição |
| `src/lib/api.ts` | Comandos enviados ao Tauri |
| `src-tauri/src/protocol.rs` | Adaptação do formato do Google para o Go e validação das respostas |
| `src-tauri/src/decisions.rs` | Credencial, cliente HTTPS e comandos nativos |
| `src-tauri/src/chat.rs` | Conversa de texto com LLM pelo OpenCode Go |
| `src-tauri/src/embeddings.rs` | Geração e validação de vetores no endpoint de embeddings |
| `src/lib/games.ts` | Regras dos tabuleiros e contratos para as jogadas do Gemini |

Para preservar o contexto visual do Impeccable, mantenha `PRODUCT.md`, `DESIGN.md`, `.impeccable/surfaces/` e `.impeccable/design.json` junto com o código e os arquivos de lock. O ícone parte de `app-icon.svg` e foi convertido com o Tauri CLI.

## Licença

O Limiar é distribuído sob a [licença MIT](LICENSE). As licenças das fontes e bibliotecas distribuídas com a interface estão em [public/licenses/](public/licenses/).
