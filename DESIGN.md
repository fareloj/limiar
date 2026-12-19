---
name: "Limiar"
description: "Um caderno de dados para editar perguntas e examinar decisões, probabilidades e execuções lado a lado."
colors:
  paper: "#fff"
  wash: "#f2f5fb"
  ink: "#1d2a43"
  secondary: "#53647e"
  muted: "#5b6a82"
  line: "#dbe2ee"
  control: "#cbd5e5"
  focus: "#514ad7"
  action: "#4941c3"
  hover: "#eef0fe"
  green: "#116e5c"
  amber: "#88400b"
  danger: "#ae3444"
  choice-data: "#554bd6"
  choice-ink: "#483cbb"
  choice-bg: "#eeedff"
  noul-data: "#19947d"
  noul-ink: "#116958"
  noul-bg: "#dff6ef"
  score-data: "#e9902e"
  score-ink: "#8a440d"
  score-bg: "#ffefd9"
  dot-off: "#dee4ef"
  track: "#e9edf6"
  bar-rest: "#abb8d0"
  button-ink: "#293b59"
  primary-hover: "#4038bd"
  primary-active: "#362fa9"
  segment: "#edf1f8"
  selected-ink: "#223452"
typography:
  scenario:
    fontFamily: "Figtree Variable, Segoe UI, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 675
    lineHeight: 1.25
    letterSpacing: "-0.028em"
  section:
    fontFamily: "Figtree Variable, Segoe UI, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 675
    lineHeight: 1.23
    letterSpacing: "-0.025em"
  answer:
    fontFamily: "Figtree Variable, Segoe UI, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 675
    lineHeight: 1.23
    letterSpacing: "-0.025em"
  stat:
    fontFamily: "Figtree Variable, Segoe UI, sans-serif"
    fontSize: "1.8rem"
    fontWeight: 675
    lineHeight: 1.2
    letterSpacing: "-0.035em"
  body:
    fontFamily: "Figtree Variable, Segoe UI, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.45
  instruction:
    fontFamily: "Figtree Variable, Segoe UI, sans-serif"
    fontSize: "1.045rem"
    fontWeight: 520
    lineHeight: 1.46
  button:
    fontFamily: "Figtree Variable, Segoe UI, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 600
    lineHeight: 1.2
  primary:
    fontFamily: "Figtree Variable, Segoe UI, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 650
    lineHeight: 1.2
  kind:
    fontFamily: "Figtree Variable, Segoe UI, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 660
    lineHeight: 1.25
  hint:
    fontFamily: "Figtree Variable, Segoe UI, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.48
  mono:
    fontFamily: "JetBrains Mono, Consolas, monospace"
    fontSize: "0.8125rem"
    fontWeight: 430
    lineHeight: 1.65
rounded:
  track: "3px"
  small: "4px"
  kind: "6px"
  icon: "7px"
  radius: "9px"
  popup: "12px"
  composer: "14px"
  sheet: "16px"
spacing:
  gutter: "3.25vw"
  pad: "28px"
  panel-space: "20px"
  group-gap: "16px"
components:
  button-primary:
    backgroundColor: "{colors.focus}"
    textColor: "{colors.paper}"
    typography: "{typography.primary}"
    rounded: "{rounded.radius}"
    padding: "0 20px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-primary-active:
    backgroundColor: "{colors.primary-active}"
  button-destructive:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.paper}"
    typography: "{typography.primary}"
    rounded: "{rounded.radius}"
    padding: "0 20px"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.button-ink}"
    typography: "{typography.button}"
    rounded: "{rounded.radius}"
    padding: "0 15px"
  button-plain:
    textColor: "{colors.action}"
    typography: "{typography.button}"
    rounded: "{rounded.small}"
    padding: "5px 0"
  button-icon:
    textColor: "{colors.secondary}"
    rounded: "{rounded.icon}"
    width: "34px"
    height: "34px"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.radius}"
    padding: "11px 13px"
  navigation:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.secondary}"
    height: "66px"
  navigation-current:
    textColor: "{colors.action}"
  segmented:
    backgroundColor: "{colors.segment}"
    rounded: "{rounded.radius}"
    padding: "4px"
  segmented-current:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.selected-ink}"
    rounded: "{rounded.kind}"
    height: "28px"
    padding: "0 13px"
  kind-choice:
    backgroundColor: "{colors.choice-bg}"
    textColor: "{colors.choice-ink}"
    typography: "{typography.kind}"
    rounded: "{rounded.kind}"
    padding: "5px 9px"
  kind-noul:
    backgroundColor: "{colors.noul-bg}"
    textColor: "{colors.noul-ink}"
    typography: "{typography.kind}"
    rounded: "{rounded.kind}"
    padding: "5px 9px"
  kind-score:
    backgroundColor: "{colors.score-bg}"
    textColor: "{colors.score-ink}"
    typography: "{typography.kind}"
    rounded: "{rounded.kind}"
    padding: "5px 9px"
  distribution:
    textColor: "{colors.ink}"
  distribution-track:
    backgroundColor: "{colors.track}"
    height: "9px"
    rounded: "{rounded.track}"
  distribution-active:
    backgroundColor: "{colors.choice-data}"
  dialog:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sheet}"
    padding: "25px 27px"
  composer:
    rounded: "{rounded.composer}"
    padding: "13px 15px 12px"
---

# Design System: Limiar

## Overview

**Creative North Star: "Caderno de dados"**

O Limiar reúne a entrada e o resultado na mesma folha branca. A margem azul-clara delimita a área de trabalho. Linhas finas separam perguntas e respostas, e a repetição do tipo e do identificador ajuda a localizar o mesmo item dos dois lados.

A decisão aparece em tinta marinho. Logo ao lado, os pontos mostram a proporção e os números registram o valor. A mesma leitura acompanha cada execução em Comparar e cada resposta em Conversa.

**Key Characteristics:**

- Uma folha contínua, com divisórias de 1px.
- Uma cor e um nome para cada tipo de pergunta.
- Cem pontos para ler a distribuição, com percentuais escritos ao lado.

## Colors

A tinta marinho organiza a leitura sobre papel branco. O índigo destaca os controles, e as três famílias de cor ligam cada pergunta ao resultado.

### Primary

- **Índigo** (`#514ad7`) marca a identidade, a ação principal, o foco e o traço sob o modo atual. Ações de texto usam o índigo escuro (`#4941c3`).
- **Violeta** (`#554bd6`) preenche as barras e a matriz de Escolha. A etiqueta usa texto violeta escuro sobre lilás.

### Secondary

- **Verde** (`#19947d`) representa a parcela de Sim. O verde profundo (`#116e5c`) destaca o percentual vencedor das perguntas binárias e sinaliza confirmações.

### Tertiary

- **Âmbar** (`#e9902e`) mostra a distribuição da Escala. O texto da etiqueta usa canela sobre damasco. O âmbar escuro (`#88400b`) identifica mudanças na comparação.

### Neutral

- **Papel** (`#fff`) cobre cabeçalho, campos e área de trabalho. O azul de fundo (`#f2f5fb`) permanece visível nas margens.
- **Tinta marinho** (`#1d2a43`) dá contraste às respostas. A ardósia (`#53647e`) distingue detalhes de execução, instruções e identificadores.
- **Pauta** (`#dbe2ee`) divide o conteúdo. O contorno dos campos (`#cbd5e5`) é um pouco mais escuro.

### Estados

**Carmim** (`#ae3444`) identifica remoção e erro. O aviso de resultado anterior usa texto castanho sobre fundo âmbar claro. As duas mensagens explicam a situação por escrito.

**The “Mesma pergunta, mesma cor” Rule.** A cor acompanha o tipo desde o seletor até o gráfico, inclusive ao comparar execuções ou consultar a conversa.

## Typography

**Figtree Variable** conduz a leitura, com Segoe UI e sans-serif como alternativas. Os algarismos tabulares mantêm os percentuais alinhados. **JetBrains Mono** distingue identificadores e JSON, com Consolas e monospace como alternativas.

### Hierarchy

- **Cenário** (1.75rem, peso 675, entrelinha 1.25, espaçamento −0.028em) funciona como título e seletor.
- **Seção** (1.25rem, 675) identifica Entrada, Perguntas e Resultados. **Decisão** (1.5rem, 675) ganha mais espaço. Ambas usam entrelinha 1.23 e espaçamento −0.025em.
- **Resultado numérico** (1.8rem, 675, entrelinha 1.2, espaçamento −0.035em) destaca o percentual binário ou a média da escala.
- **Corpo** (1rem, 400, entrelinha 1.45) dá a medida do texto. **Pergunta** (1.045rem, 520, entrelinha 1.46) marca a frase editável.
- **Apoio** (0.875rem, 400) acompanha o conteúdo. **Tipo** (0.8125rem, 660) e **código** (0.8125rem, 430) têm a mesma altura nominal e pesos distintos.

**The “Percentual por escrito” Rule.** A matriz arredonda a quantidade de pontos. Mantenha o percentual ao lado da alternativa, com até duas casas decimais em português do Brasil.

## Layout

A janela usa a altura disponível. Cabeçalho e barra de ações compartilham o eixo da folha central, limitada a 1500px, com margens de 3.25vw. Na configuração padrão, o cabeçalho mede 66px, a barra ocupa pelo menos 88px e cada painel tem 20px de respiro vertical e 28px nas laterais. Os grupos começam com 16px de espaço.

- **Laboratório** divide a folha em editor e resultados (1.09fr e 1fr), cada um com rolagem própria.
- **Comparar** alinha a pergunta e duas execuções (0.67fr, 1fr e 1fr), com 32px entre colunas. A primeira ocupa pelo menos 170px. Até 1050px de largura, a pergunta passa para cima do par.
- **Conversa** reserva pelo menos 270px ao contexto (0.83fr) e abre o restante para as mensagens (1.5fr). A caixa de texto permanece abaixo do histórico.

Em janelas com pelo menos 1200 × 990px, o espaço interno cresce para 29px por 33px. Até 850px de altura, o espaço vertical cai para 18px. Com largura mínima de 801px, cai para 14px até 775px de altura e 10px até 700px. Os dados permanecem visíveis conforme o espaço entre grupos diminui.

Até 1199px de largura, as laterais dos painéis passam a 22px. Até 930px, passam a 17px e o Laboratório divide as colunas igualmente. Até 800px, os painéis ficam em sequência, a rolagem passa à página e as laterais voltam a 22px. Até 660px, a navegação ocupa outra linha, a comparação empilha A e B e a folha tem 17px de espaço interno. Até 390px, restam 10px de margem e 12px nas laterais dos painéis.

## Elevation & Depth

A folha usa fundo branco e contorno fino. O botão selecionado no controle de formato recebe uma sombra curta. Menus, avisos flutuantes e diálogos usam sombras maiores conforme a área sobreposta.

### Shadow Vocabulary

- **Formato ativo** usa `0 1px 4px #182e4d20`.
- **Menu** usa `0 12px 36px #1b2e5324, 0 2px 8px #1b2e5312`.
- **Aviso flutuante** usa `0 6px 24px #22345a20`.
- **Diálogo** usa `0 18px 72px #101e4133` e escurece o entorno com `#14203c54`.
- **Campo em foco** recebe borda índigo e halo de `0 0 0 3px #514ad71a`.

**The “Uma folha” Rule.** Separe cada pergunta da próxima com uma linha. Reserve as sombras para indicar seleção, foco ou uma camada sobre o trabalho.

## Shapes

A folha e o diálogo têm cantos de 16px. Na folha, o raio passa a 13px até 660px de largura. Menus usam 12px, campos e botões usam 9px e etiquetas de tipo usam 6px. Barras de 9px de altura têm cantos de 3px. O símbolo da marca reúne dois pontos e duas barras verticais. Ícones de linha usam traço de 1.8 no SVG.

## Components

### Navegação e formato

O modo atual recebe texto índigo, peso 650 e um traço inferior de 3px. Cada botão combina ícone e nome. No seletor de formato, a opção ativa fica branca dentro de uma base azul-clara com 4px de margem interna. Cada opção mede 28px de altura e recebe 13px de cada lado. O foco acompanha o botão, e `aria-current` ou `aria-pressed` identifica a seleção.

### Ações

O botão principal tem letras brancas, altura mínima de 42px e 20px nas laterais. Escurece sob o ponteiro e ao pressionar. Executar reúne a ação e uma seta separada para repetições, com altura mínima de 44px na janela padrão. A confirmação de exclusão usa carmim.

O botão secundário tem fundo branco, borda visível e 15px nas laterais. O botão de texto ganha sublinhado sob o ponteiro. O botão de ícone (34 × 34px) ganha fundo lavanda. Ao pressionar, os botões descem 1px. O foco visível padrão tem contorno índigo de 2px afastado 3px. Botões desabilitados usam opacidade 0.53, e os de navegação usam 0.8.

### Campos, perguntas e critérios

O campo comum recebe 11px por 13px de espaço interno. A borda escurece sob o ponteiro e indica o foco pelo halo. Na edição de uma pergunta, a instrução e o identificador mantêm bordas transparentes em repouso. A linha de critérios reúne nome e descrição sob um único contorno. Um erro de pergunta aparece junto ao enunciado.

A etiqueta de tipo (5px por 9px) combina o nome com a cor correspondente. No editor, a seta abre a lista suspensa acessível do Limiar (componente `Select`), não o controle nativo do Windows. O foco contorna a etiqueta inteira. Nos resultados, a mesma etiqueta serve de legenda.

### Distribuições

- **Escolha** ordena as alternativas por probabilidade. A matriz de 10 × 10 começa na resposta escolhida. Apontar, focar ou clicar em outra barra mostra sua parcela. Ao sair, a matriz volta à escolha. O destaque da barra vencedora permanece.
- **Sim ou não** mostra o percentual da resposta vencedora em destaque. A faixa de 50 × 2 pontos representa sempre a parcela de Sim. As duas extremidades trazem os respectivos nomes e percentuais.
- **Escala** apresenta o nível mais provável junto da média ponderada. Até seis níveis com nomes de até 14 caracteres usam faixas de intensidade relativa ao maior valor. Níveis mais numerosos ou nomes mais longos passam a barras com percentuais.

### Conversa e inspeção

A pergunta enviada fica à direita, em fundo lilás, até 82% da largura. A resposta usa o mesmo gráfico do Laboratório. O campo de envio tem cantos de 14px e halo de foco no conjunto. No inspetor, o seletor distingue Resposta, Google e OpenCode Go. O JSON usa fundo claro, quebra de linha e rolagem.

### Estados e movimento

O carregamento mostra o andamento e linhas de espera por pergunta. O estado vazio indica como executar o cenário. Menus aparecem em 150ms, diálogos em 180ms e avisos em 200ms. As barras destacadas e os níveis aparecem em 250ms. A preferência por movimento reduzido desativa animações, transições e rolagem suave.

## Do's and Don'ts

### Do:

- **Do** Mantenha o tipo e o identificador juntos no editor e em Resultados.
- **Do** Reproduza a inspeção das barras também pelo foco do teclado.
- **Do** Identifique dados de exemplo com “Demo · dados simulados” e mantenha o aviso quando a entrada mudar após a execução.

### Don't:

- **Don't** Não use o tom claro de uma barra ou de um ponto como cor do texto da categoria.
- **Don't** Não confunda a confiança declarada pelo modelo com a probabilidade de uma alternativa.
- **Don't** Não aplique uma sombra a cada resposta nem separe os níveis de uma escala em cartões.
