import { expect, test, type Page } from '@playwright/test'
import { draftOf } from '../src/lib/decision'
import { encodeWorkspace, type Workspace } from '../src/lib/workspace'
import type { OpenRouterKeyStatus } from '../src/lib/usage'
import { button, openDesktop, type DesktopWindow } from './desktop'

const OR_GEMINI_DECISION = 'openrouter:google/gemini-decision-2'
const OR_GEMINI_EMBEDDING = 'openrouter:google/gemini-embedding-2'
const OR_EMBEDDING_LARGE = 'openrouter:openai/text-embedding-3-large'

const calls = (page: Page) =>
  page.evaluate(() => (window as unknown as DesktopWindow).testCalls)

const origins = (page: Page) =>
  page.evaluate(() => ({ ...(window as unknown as DesktopWindow).testDesktop.origins }))

const openRouterUsageCalls = (page: Page) =>
  page.evaluate(() => (window as unknown as DesktopWindow).testOpenRouterUsage.calls)

const configureOpenRouterUsage = (page: Page, patch: Partial<OpenRouterKeyStatus>) =>
  page.evaluate((value) => {
    const state = (window as unknown as DesktopWindow).testOpenRouterUsage
    state.reply = {
      provider: 'openrouter',
      usage: 0,
      limit: null,
      limitRemaining: null,
      limitReset: null,
      usageDaily: null,
      usageWeekly: null,
      usageMonthly: null,
      isFreeTier: false,
      budgetResetsAt: null,
      ...value,
    } as OpenRouterKeyStatus
    state.error = ''
  }, patch)

async function openDecisionPicker(page: Page) {
  await page
    .locator('.toolbar button.model:not(.text-model):not(.embedding-model)')
    .click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  return dialog
}

async function chooseDecision(page: Page, key: string) {
  const dialog = await openDecisionPicker(page)
  await dialog.locator(`[data-model="${key}"]`).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

async function chooseEmbedding(page: Page, key: string) {
  await page.locator('.toolbar button.embedding-model').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.locator(`[data-model="${key}"]`).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

async function askAssistant(page: Page, action: unknown, prompt = 'Pode ajudar com este teste?') {
  await page.evaluate((value) => {
    const win = window as unknown as DesktopWindow
    win.testAssistant.reply = JSON.stringify({
      message: 'Proposta pronta para revisão.',
      action: value,
    })
  }, action)
  const panel = page.getByRole('complementary', { name: 'Ajuda com IA' })
  const input = panel.getByRole('textbox', { name: 'Mensagem para a ajuda com IA' })
  await input.fill(prompt)
  await input.press('Enter')
  await expect(panel.getByText('Proposta pronta para revisão.').last()).toBeVisible()
  return panel
}

test('agrupa o seletor por provedor, mostra marcas decorativas e metadados ao vivo', async ({
  page,
}) => {
  await openDesktop(page)
  const dialog = await openDecisionPicker(page)
  const goGroup = dialog.locator('.provider-group[data-provider="go"]')
  const orGroup = dialog.locator('.provider-group[data-provider="openrouter"]')
  await expect(goGroup.locator('h3')).toHaveText('OpenCode Go')
  await expect(orGroup.locator('h3')).toHaveText('OpenRouter')
  await expect(goGroup.locator('.model-card')).toHaveCount(5)
  await expect(orGroup.locator('.model-card')).toHaveCount(8)

  const marks = dialog.locator('img.provider-mark')
  await expect(marks).toHaveCount(13)
  const firstMark = marks.first()
  await expect(firstMark).toHaveAttribute('alt', '')
  await expect(firstMark).toHaveAttribute('aria-hidden', 'true')
  await expect(firstMark).toHaveAttribute('src', '/providers/opencode-logo-light.svg')

  const orCard = orGroup.locator(`[data-model="${OR_GEMINI_DECISION}"]`)
  await expect(orCard).toBeVisible()
  await expect(orCard.locator('code')).toHaveText('google/gemini-decision-2')
  await expect(orCard.locator('img.provider-mark')).toHaveAttribute(
    'src',
    '/providers/openrouter-glyph-ink.svg',
  )
  await expect(orCard.locator('img.provider-mark')).toHaveAttribute('aria-hidden', 'true')
  await expect(orCard).toContainText('0,10 / 1M tokens de entrada')
  await expect(orCard).toContainText('contexto 262 mil')
  await expect(orCard).toContainText('Índice de decisão 79')
  await expect(orGroup).toContainText('Catálogo ao vivo do OpenRouter')
  await expect(goGroup.locator('code').first()).toHaveText('gemini-decision-2')
})

test('rotula o snapshot offline quando o catálogo cai para fallback', async ({ page }) => {
  await openDesktop(page)
  await page.evaluate(() => {
    const win = window as unknown as DesktopWindow
    win.testModelCatalog.setFallback()
  })
  const dialog = await openDecisionPicker(page)
  const orGroup = dialog.locator('.provider-group[data-provider="openrouter"]')
  await expect(orGroup).toContainText('Snapshot offline')
  await expect(orGroup.locator('.model-card')).toHaveCount(8)
  const orCard = dialog.locator(`[data-model="${OR_GEMINI_DECISION}"]`)
  await expect(orCard).toBeEnabled()
  await expect(orCard).toContainText('contexto 262 mil')
  await expect(orCard).toContainText('Índice de decisão 79')
  const state = await calls(page)
  expect(state.modelCatalog).toBe(1)

  await button(page, 'Concluir').click()
  await button(page, /^Idioma/).click()
  await page.getByRole('button', { name: 'English' }).click()
  await openDecisionPicker(page)
  await expect(
    page.getByRole('dialog').locator('.provider-group[data-provider="openrouter"]'),
  ).toContainText('Offline snapshot')
})

test('seleciona OR Gemini 2, exige chave OR ao executar e mostra custo e inspeção nativa', async ({
  page,
}) => {
  await openDesktop(page)
  await button(page, 'Definir critérios').click()
  await page.getByLabel('Critério para sim').fill('Pedido urgente')
  await page.getByLabel('Critério para não').fill('Pedido normal')
  await chooseDecision(page, OR_GEMINI_DECISION)

  const toolbarModel = page.locator('.toolbar button.model')
  await expect(toolbarModel).toHaveAttribute(
    'aria-label',
    'Gemini Decision 2 via OpenRouter · Modelos de decisão',
  )
  await expect(toolbarModel).toContainText('via OpenRouter')
  const keyButton = page.locator('button.key')
  await expect(keyButton.locator('.dot')).toHaveCount(0)
  await expect(keyButton).toHaveAttribute('title', 'Configurar chave do OpenRouter')

  await button(page, 'Executar').click()
  const keyDialog = page.getByRole('dialog')
  await expect(keyDialog.getByRole('tab', { name: /OpenRouter/ })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(keyDialog.getByRole('tab', { name: /OpenCode Go/ })).toHaveAttribute(
    'aria-selected',
    'false',
  )
  await expect(keyDialog).toContainText('Adicione uma chave do OpenRouter')
  expect((await calls(page)).decide).toHaveLength(0)

  await keyDialog.locator('input[type=password]').fill('or-session-key')
  await button(page, 'Usar chave').click()
  await expect(keyDialog).toContainText('Somente nesta sessão')
  await expect(keyDialog.getByRole('tab', { name: /OpenCode Go/ }).locator('.dot')).toHaveCount(1)
  expect(await origins(page)).toEqual({ go: '.env', openrouter: 'session' })
  await button(page, 'Concluir').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await button(page, 'Executar').click()
  await expect(page.locator('.run-meta')).toContainText('Execução 1')
  await expect(page.locator('.run-meta')).toContainText('Gemini Decision 2 · OpenRouter')
  await expect(page.locator('.run-meta .billing')).toContainText(/0,000012/)
  await expect(page.getByText('Sim · 99,5%')).toBeVisible()

  const state = await calls(page)
  expect(state.decide).toHaveLength(1)
  expect(state.decide[0]).toMatchObject({
    provider: 'openrouter',
    model: OR_GEMINI_DECISION,
  })
  expect(await origins(page)).toEqual({ go: '.env', openrouter: 'session' })

  await page.getByRole('group', { name: 'Formato de resultado' }).getByText('JSON').click()
  const inspector = page.locator('.inspector')
  const reply = inspector.getByRole('region', { name: 'Resposta da API' })
  await expect(reply).toContainText('"provider": "Google"')
  await expect(reply).toContainText('"model": "google/gemini-decision-2-20261215"')
  await expect(reply).toContainText('"cost": 0.0000123')
  await expect(reply).toContainText('"is_byok": false')

  await inspector
    .getByRole('group', { name: 'JSON para inspecionar' })
    .getByRole('button', { name: 'OpenRouter' })
    .click()
  await expect(inspector.getByText('POST https://openrouter.ai/api/v1/decisions')).toBeVisible()
  const nativeBody = inspector.getByRole('region', { name: 'Corpo da requisição' })
  await expect(nativeBody).toContainText('"model": "google/gemini-decision-2"')
  await expect(nativeBody).toContainText('"state": "Fui cobrado duas vezes')
  await expect(nativeBody).toContainText('"true": "Pedido urgente"')
  await expect(nativeBody).toContainText('"false": "Pedido normal"')
  await expect(nativeBody).not.toContainText('true_description')

  await inspector
    .getByRole('group', { name: 'JSON para inspecionar' })
    .getByRole('button', { name: 'Google' })
    .click()
  const googleBody = inspector.getByRole('region', { name: 'Formato do Google' })
  await expect(googleBody).toContainText(`"model": "${OR_GEMINI_DECISION}"`)
  await expect(googleBody).toContainText('"true_description": "Pedido urgente"')
  expect((await calls(page)).previewDecision).toEqual([
    { provider: 'openrouter', model: OR_GEMINI_DECISION },
  ])
})

test('com apenas chave OR roda decisão e embeddings e exige Go para conversa LLM', async ({
  page,
}) => {
  await openDesktop(page, 'ok', {
    origins: { go: null, openrouter: 'session' },
    env: { openrouter: '.env' },
  })
  await chooseDecision(page, OR_GEMINI_DECISION)
  const keyButton = page.locator('button.key')
  await expect(keyButton.locator('.dot')).toHaveCount(1)
  await expect(keyButton).toHaveAttribute('title', /OpenRouter/)

  await button(page, 'Executar').click()
  await expect(page.locator('.run-meta')).toContainText('Gemini Decision 2 · OpenRouter')
  await expect(page.locator('.run-meta')).toContainText('193 tokens')
  let state = await calls(page)
  expect(state.decide).toHaveLength(1)
  expect(state.decide[0]).toMatchObject({ provider: 'openrouter', model: OR_GEMINI_DECISION })

  await button(page, 'Embeddings').click()
  await chooseEmbedding(page, OR_GEMINI_EMBEDDING)
  await expect(
    button(page, /Gemini Embedding 2 via OpenRouter · Modelos de embedding/),
  ).toBeVisible()
  await button(page, 'Gerar embeddings').click()
  const result = page.getByRole('region', { name: 'Resultados de embeddings' })
  await expect(result).toContainText('768 dimensões')
  await expect(result.locator('.billing')).toContainText(/0,000012/)
  await expect(page.locator('.embedding-endpoint-row')).toContainText(
    'OpenRouter · https://openrouter.ai/api/v1/embeddings',
  )
  state = await calls(page)
  expect(state.generateEmbeddings).toHaveLength(1)
  expect(state.generateEmbeddings[0]).toMatchObject({
    provider: 'openrouter',
    model: OR_GEMINI_EMBEDDING,
    dimensions: 768,
    returned: 768,
  })

  await button(page, 'Conversa').click()
  const conversation = page.getByRole('region', { name: 'Conversa de decisões' })
  await expect(conversation.locator('.blank')).toContainText('Gemini Decision 2 · OpenRouter')
  const chatQuestion = page.getByLabel('Pergunta da conversa')
  await chatQuestion.fill('O pedido é urgente?')
  await chatQuestion.press('Enter')
  await expect(page.getByRole('log', { name: 'Mensagens' })).toContainText('O pedido é urgente?')
  await expect(page.locator('.chat-result')).toBeVisible()

  await button(page, 'LLM').click()
  await page.getByLabel('Mensagem para a LLM').fill('Olá sem chave Go')
  await button(page, 'Enviar mensagem').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('tab', { name: /OpenCode Go/ })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(dialog).toContainText('Adicione uma chave do OpenCode Go')
  expect((await calls(page)).generateText).toHaveLength(0)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

  await button(page, 'Comparar modelos').click()
  await page.getByLabel('Mensagem para a LLM').fill('Comparar sem chave Go')
  await button(page, 'Comparar A vs B').click()
  const compareDialog = page.getByRole('dialog')
  await expect(compareDialog.getByRole('tab', { name: /OpenCode Go/ })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(compareDialog).toContainText('Adicione uma chave do OpenCode Go')
  expect((await calls(page)).generateText).toHaveLength(0)
})

test('painel de uso do OpenRouter usa gasto da janela, sem limite, breakdown, verificação e recarga', async ({
  page,
}) => {
  await openDesktop(page, 'ok', {
    origins: { openrouter: '.env' },
    env: { openrouter: '.env' },
  })
  await configureOpenRouterUsage(page, {
    usage: 420,
    limit: 500,
    limitRemaining: 406.54,
    limitReset: 'weekly',
    usageDaily: 12.5,
    usageWeekly: 93.46,
    usageMonthly: 150.75,
    isFreeTier: true,
    budgetResetsAt: '2027-01-01T00:00:00.000Z',
  })
  await page.locator('button.key').click()
  const dialog = page.getByRole('dialog')
  const goPanel = dialog.getByRole('region', { name: 'Uso do OpenCode Go' })
  await expect(goPanel).toBeVisible()
  await expect(goPanel.getByRole('progressbar', { name: 'Limite de 5 horas' })).toHaveAttribute(
    'aria-valuenow',
    '30',
  )
  await expect(goPanel.getByRole('progressbar', { name: 'Limite semanal' })).toHaveAttribute(
    'aria-valuenow',
    '55',
  )
  await expect(goPanel.getByRole('progressbar', { name: 'Limite mensal' })).toHaveAttribute(
    'aria-valuenow',
    '42',
  )

  await dialog.getByRole('tab', { name: /OpenRouter/ }).click()
  const orPanel = dialog.getByRole('region', { name: 'Uso do OpenRouter' })
  await expect(orPanel).toBeVisible()
  const weeklyBar = orPanel.getByRole('progressbar', { name: 'Limite semanal' })
  await expect(weeklyBar).toHaveAttribute('aria-valuenow', '19')
  await expect(weeklyBar).not.toHaveAttribute('aria-valuenow', '84')
  await expect(orPanel).toContainText(/18,7\s*%/)
  await expect(orPanel).toContainText(/93,46/)
  await expect(orPanel).toContainText(/406,54/)
  await expect(orPanel).toContainText(/500,00/)
  await expect(orPanel).toContainText(/420,00/)
  await expect(orPanel).toContainText('Plano gratuito')
  await expect(orPanel).toContainText('Reinicia em')
  await expect(orPanel.locator('.usage-row')).toHaveCount(3)
  await expect(orPanel.locator('.usage-row').nth(0)).toContainText('Uso diário')
  await expect(orPanel.locator('.usage-row').nth(0)).toContainText(/12,50/)
  await expect(orPanel.locator('.usage-row').nth(1)).toContainText('Uso semanal')
  await expect(orPanel.locator('.usage-row').nth(1)).toContainText(/93,46/)
  await expect(orPanel.locator('.usage-row').nth(2)).toContainText('Uso mensal')
  await expect(orPanel.locator('.usage-row').nth(2)).toContainText(/150,75/)

  await dialog.getByRole('tab', { name: /OpenCode Go/ }).click()
  await expect(goPanel.getByRole('progressbar', { name: 'Limite de 5 horas' })).toHaveAttribute(
    'aria-valuenow',
    '30',
  )
  await expect(goPanel).not.toContainText('Uso total da chave')
  await expect(goPanel).not.toContainText('Plano gratuito')

  await dialog.getByRole('tab', { name: /OpenRouter/ }).click()
  await expect(orPanel).toBeVisible()
  await configureOpenRouterUsage(page, { usage: 25.5 })
  await orPanel.getByRole('button', { name: 'Atualizar uso' }).click()
  await expect(orPanel).toContainText('Sem limite de gasto por chave')
  await expect(orPanel).toContainText('O uso consome os créditos da sua conta OpenRouter.')
  await expect(orPanel.getByRole('progressbar')).toHaveCount(0)
  await expect(orPanel).toContainText(/25,50/)
  await expect(orPanel.locator('.usage-row')).toHaveCount(0)

  await configureOpenRouterUsage(page, {
    usage: 60,
    limit: 100,
    limitRemaining: 40,
    limitReset: null,
    usageDaily: 5,
  })
  await orPanel.getByRole('button', { name: 'Atualizar uso' }).click()
  await expect(orPanel.getByRole('progressbar', { name: 'Limite total' })).toHaveAttribute(
    'aria-valuenow',
    '60',
  )
  await expect(orPanel.locator('.usage-row')).toHaveCount(1)

  await page.evaluate(() => {
    ;(window as unknown as DesktopWindow).testOpenRouterUsage.error = 'HTTP 403 · Acesso negado.'
  })
  await orPanel.getByRole('button', { name: 'Atualizar uso' }).click()
  await expect(orPanel.getByRole('alert')).toContainText('HTTP 403')
  await configureOpenRouterUsage(page, {
    usage: 60,
    limit: 100,
    limitRemaining: 40,
    limitReset: null,
  })
  await orPanel.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(orPanel.getByRole('alert')).toHaveCount(0)
  await expect(orPanel.getByRole('progressbar', { name: 'Limite total' })).toHaveAttribute(
    'aria-valuenow',
    '60',
  )

  const before = await openRouterUsageCalls(page)
  await button(page, 'Verificar acesso').click()
  await expect(dialog).toContainText('O OpenRouter confirmou o acesso da chave.')
  expect(await openRouterUsageCalls(page)).toBeGreaterThan(before)

  await button(page, 'Desconectar').click()
  await expect(dialog).toContainText('Chave removida desta sessão.')
  await expect(dialog).toContainText('Adicione uma chave do OpenRouter')
  await expect(dialog.getByRole('region', { name: 'Uso do OpenRouter' })).toHaveCount(0)
  await button(page, 'Recarregar chave local').click()
  await expect(dialog).toContainText('Chave local recarregada.')
  await expect(dialog).toContainText('.env · OPENROUTER_API_KEY')
  await expect(dialog.getByRole('region', { name: 'Uso do OpenRouter' })).toBeVisible()
  await expect(orPanel.getByRole('progressbar', { name: 'Limite total' })).toHaveAttribute(
    'aria-valuenow',
    '60',
  )
  expect(await origins(page)).toEqual({ go: '.env', openrouter: '.env' })
  const state = await calls(page)
  expect(state.setKey).toContainEqual({ provider: 'openrouter', hasKey: false })
  expect(state.reloadKey).toContain('openrouter')
  expect(state.checkKey).toContain('go')
  expect(state.checkKey).toContain('openrouter')
})

test('compara Go Gemini Decision 2 com OR Gemini Decision 2, pré-checa chave OR e preserva A na falha de B', async ({
  page,
}) => {
  await openDesktop(page)
  await button(page, 'Comparar').click()
  const bar = page.locator('.compare-ab-bar')
  await bar.getByRole('button').nth(0).click()
  await page.getByRole('dialog').locator('[data-model="gemini-decision-2"]').click()
  await bar.getByRole('button').nth(1).click()
  await page.getByRole('dialog').locator(`[data-model="${OR_GEMINI_DECISION}"]`).click()
  await expect(bar.getByRole('button').nth(0)).toContainText('Gemini Decision 2 · OpenCode Go')
  await expect(bar.getByRole('button').nth(1)).toContainText('Gemini Decision 2 · OpenRouter')

  await button(page, 'Comparar A vs B').click()
  let dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('tab', { name: /OpenRouter/ })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(dialog).toContainText('Adicione uma chave do OpenRouter')
  await expect(dialog).not.toContainText('Comparar modelos de decisão?')
  expect((await calls(page)).decide).toHaveLength(0)
  expect(await page.evaluate(() => (window as unknown as DesktopWindow).testCompareControl.decisionModelsCalled)).toEqual([])

  await dialog.locator('input[type=password]').fill('or-compare-key')
  await button(page, 'Usar chave').click()
  await expect(dialog).toContainText('Somente nesta sessão')
  await button(page, 'Concluir').click()

  await button(page, 'Comparar A vs B').click()
  const confirm = page.getByRole('dialog')
  await expect(confirm).toContainText('Gemini Decision 2 · OpenCode Go')
  await expect(confirm).toContainText('Gemini Decision 2 · OpenRouter')
  await expect(confirm).toContainText('OpenCode Go para A e depois OpenRouter para B')
  await button(page, 'Executar A vs B').click()
  await expect(page.locator('.compare-head')).toBeVisible()
  await expect(page.locator('.compare-head')).toContainText('Gemini Decision 2 · OpenCode Go')
  await expect(page.locator('.compare-head')).toContainText('Gemini Decision 2 · OpenRouter')
  await expect(page.locator('.compare-head .compare-billing')).toContainText(/0,000012/)
  await expect(page.locator('.history-table tbody tr')).toHaveCount(2)
  let state = await calls(page)
  expect(state.decide.map((call) => call.provider)).toEqual(['go', 'openrouter'])
  expect(state.decide.map((call) => call.model)).toEqual([
    'gemini-decision-2',
    OR_GEMINI_DECISION,
  ])

  await page.evaluate(() => {
    ;(window as unknown as DesktopWindow).testCompareControl.failOnDecisionModel =
      'openrouter:google/gemini-decision-2'
  })
  await button(page, 'Comparar A vs B').click()
  await button(page, 'Executar A vs B').click()
  await expect(page.locator('.error-banner')).toContainText('503')
  await expect(page.locator('.history-table tbody tr')).toHaveCount(3)
  await expect(page.locator('.compare-head')).toContainText('Gemini Decision 2 · OpenCode Go')
  state = await calls(page)
  expect(state.decide.slice(-2).map((call) => call.provider)).toEqual(['go', 'openrouter'])
})

test('Bancada usa modelo OR, rótulos qualificados e agrega custo misto com baseline Go', async ({
  page,
}) => {
  await openDesktop(page, 'ok', { origins: { openrouter: 'session' } })
  await page.evaluate(() => {
    ;(window as unknown as DesktopWindow).testUsage.billing = {
      cost: 0,
      billing_source: 'go',
      allowance: 0.0005,
      list_cost: 0.0006,
    }
  })
  await button(page, 'Bancada').click()
  await expect(page.getByRole('combobox', { name: 'Modelo da Bancada' })).toContainText(
    'Gemini Decision 2 · OpenCode Go',
  )
  await button(page, 'Executar Bancada').click()
  const confirmGo = page.getByRole('dialog')
  await expect(confirmGo).toContainText('OpenCode Go')
  await expect(confirmGo).toContainText('Gemini Decision 2')
  await button(page, 'Confirmar execução').click()
  await expect(button(page, 'Salvar como baseline')).toBeEnabled()
  await button(page, 'Salvar como baseline').click()

  await page.getByRole('combobox', { name: 'Modelo da Bancada' }).click()
  await page.getByRole('option', { name: 'Gemini Decision 2 · OpenRouter', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Modelo da Bancada' })).toContainText(
    'Gemini Decision 2 · OpenRouter',
  )
  await expect(page.getByText('3 chamadas ao OpenRouter.')).toBeVisible()
  await button(page, 'Executar Bancada').click()
  const confirmOr = page.getByRole('dialog')
  await expect(confirmOr).toContainText('OpenRouter')
  await expect(confirmOr).toContainText('Gemini Decision 2')
  await button(page, 'Confirmar execução').click()
  const totals = page.locator('.bench-totals.paired')
  await expect(totals).toBeVisible()
  await expect(totals).toContainText('Gemini Decision 2 · OpenRouter')
  await expect(totals).toContainText('Gemini Decision 2 · OpenCode Go')
  await expect(totals).toContainText(/0,000037/)
  await expect(totals).toContainText('franquia Go')
  const state = await calls(page)
  const orCalls = state.decide.filter((call) => call.provider === 'openrouter')
  expect(orCalls).toHaveLength(3)
  expect(orCalls.every((call) => call.model === OR_GEMINI_DECISION)).toBe(true)
})

test('Jogos com modelo OR pede a chave OR e funciona depois de adicioná-la', async ({ page }) => {
  await openDesktop(page)
  await chooseDecision(page, OR_GEMINI_DECISION)
  await button(page, 'Jogos').click()
  await expect(page.getByText(/Gemini Decision 2 · OpenRouter escolhe a rota de perseguição/)).toBeVisible()
  await expect(page.getByText('Cada decisão usa uma chamada ao OpenRouter.')).toBeVisible()

  await button(page, 'Iniciar fuga').click()
  const keyDialog = page.getByRole('dialog')
  await expect(keyDialog.getByRole('tab', { name: /OpenRouter/ })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(keyDialog).toContainText('Adicione uma chave do OpenRouter')
  expect((await calls(page)).decide).toHaveLength(0)
  await keyDialog.locator('input[type=password]').fill('or-game-key')
  await button(page, 'Usar chave').click()
  await expect(keyDialog).toContainText('Somente nesta sessão')
  await button(page, 'Concluir').click()

  await button(page, 'Iniciar fuga').click()
  const report = page.getByRole('region', { name: 'Última decisão do modelo' })
  await expect(report).toContainText('Perseguir', { timeout: 5000 })
  await page.getByText('Inspecionar jogada').click()
  const request = page.getByRole('region', { name: 'Requisição da jogada' })
  await expect(request).toContainText(`"model": "${OR_GEMINI_DECISION}"`)
  const state = await calls(page)
  expect(state.decide.length).toBeGreaterThan(0)
  expect(state.decide[0]).toMatchObject({ provider: 'openrouter', model: OR_GEMINI_DECISION })
  await button(page, 'Pausar').click()
})

test('Embeddings OR troca dimensões, mostra endpoint/preview remotos e preserva chaves compostas no workspace', async ({
  page,
}) => {
  await openDesktop(page, 'ok', { origins: { openrouter: 'session' } })
  await button(page, 'Embeddings').click()
  await page.getByRole('button', { name: /· Modelos de embedding$/ }).click()
  const picker = page.getByRole('dialog')
  await expect(picker.locator('.provider-group[data-provider="go"] .model-card')).toHaveCount(3)
  await expect(picker.locator('.provider-group[data-provider="openrouter"] .model-card')).toHaveCount(4)
  await expect(picker.locator('[data-model="gemini-embedding-2"]')).toContainText(
    '768 / 1,5 mil / 3 mil dimensões',
  )
  await expect(
    picker.locator('[data-model="openrouter:qwen/qwen3-embedding-8b"]'),
  ).toContainText('nativa 4 mil dimensões')
  await expect(picker.locator(`[data-model="${OR_EMBEDDING_LARGE}"]`)).toContainText(
    '1 mil / 3 mil dimensões',
  )
  await picker.locator(`[data-model="${OR_EMBEDDING_LARGE}"]`).click()
  await expect(
    button(page, /text-embedding-3-large via OpenRouter · Modelos de embedding/),
  ).toBeVisible()
  const endpointRow = page.locator('.embedding-endpoint-row')
  await expect(endpointRow.locator('.embedding-endpoint')).toHaveText('openai/text-embedding-3-large')
  await expect(endpointRow).toContainText('OpenRouter · https://openrouter.ai/api/v1/embeddings')

  const dimensions = page.getByRole('combobox', { name: 'Dimensões', exact: true })
  await expect(dimensions).toContainText('3.072')
  await dimensions.click()
  await page.getByRole('option', { name: '1.024', exact: true }).click()
  await expect(dimensions).toContainText('1.024')
  await button(page, 'Gerar embeddings').click()
  const result = page.getByRole('region', { name: 'Resultados de embeddings' })
  await expect(result).toContainText('1.024 dimensões')
  await expect(result).toContainText('43 tokens')
  await expect(result.locator('.billing')).toContainText(/0,000012/)
  await expect(result.locator('ol li')).toHaveCount(3)
  let state = await calls(page)
  expect(state.generateEmbeddings.at(-1)).toMatchObject({
    provider: 'openrouter',
    model: OR_EMBEDDING_LARGE,
    dimensions: 1024,
    returned: 1024,
  })

  await result.getByRole('button', { name: 'JSON' }).click()
  const request = page.getByRole('region', { name: 'Requisição de embeddings' })
  await expect(request).toContainText('"model": "openai/text-embedding-3-large"')
  await expect(request).toContainText('"dimensions": 1024')

  await button(page, 'Laboratório').click()
  await chooseDecision(page, OR_GEMINI_DECISION)
  await expect(
    page.getByRole('button', { name: /Gemini Decision 2 via OpenRouter · Modelos de decisão/ }),
  ).toBeVisible()

  await button(page, 'Arquivo').click()
  await button(page, 'Salvar workspace').click()
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('test-workspace')))
    .toContain(OR_GEMINI_DECISION)
  const saved = await page.evaluate(() => localStorage.getItem('test-workspace'))
  expect(saved).toContain(OR_EMBEDDING_LARGE)
  expect(saved).toContain('"dimensions":1024')

  await chooseDecision(page, 'gemini-decision-2')
  await button(page, 'Embeddings').click()
  await chooseEmbedding(page, 'gemini-embedding-2')
  await expect(
    button(page, /Gemini Embedding 2 via OpenCode Go · Modelos de embedding/),
  ).toBeVisible()

  await button(page, 'Arquivo').click()
  await button(page, 'Abrir workspace').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Abrir workspace' }).click()
  await expect(
    page.getByRole('button', { name: /Gemini Decision 2 via OpenRouter · Modelos de decisão/ }),
  ).toBeVisible()
  await button(page, 'Embeddings').click()
  await expect(
    button(page, /text-embedding-3-large via OpenRouter · Modelos de embedding/),
  ).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Dimensões', exact: true })).toContainText(
    '1.024',
  )
  await expect(page.locator('.embedding-endpoint-row')).toContainText(
    'openai/text-embedding-3-large',
  )
})

test('Ajuda com IA exige chave OR para executar proposta OR mesmo com chave Go presente', async ({
  page,
}) => {
  await openDesktop(page)
  await button(page, 'Ajuda com IA').click()
  const panel = await askAssistant(page, {
    kind: 'draft_scenario',
    name: 'Triagem OR',
    model: OR_GEMINI_DECISION,
    input: 'Pedido urgente',
    questions: { urgente: { type: 'noul', instructions: 'É urgente?' } },
  })
  const proposal = panel.getByRole('region', { name: 'Proposta para aprovação' })
  await expect(proposal).toContainText('Gemini Decision 2')
  await expect(proposal).toContainText('OpenRouter')
  await expect(proposal).toContainText('1 chamada ao OpenRouter')

  const prompts = await page.evaluate(
    () => (window as unknown as DesktopWindow).testAssistant.prompts,
  )
  expect(prompts[0][0].content).toContain('gemini-decision-2 (Gemini Decision 2; OpenCode Go;')
  expect(prompts[0][0].content).toContain(
    'openrouter:google/gemini-decision-2 (Gemini Decision 2; OpenRouter;',
  )
  await panel.getByText('Prévia dos dados', { exact: true }).click()
  await expect(panel.getByRole('region', { name: 'Entrada e perguntas' })).toContainText(
    OR_GEMINI_DECISION,
  )

  await panel.getByRole('button', { name: 'Aplicar e executar' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('tab', { name: /OpenRouter/ })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(dialog.getByRole('tab', { name: /OpenCode Go/ })).toHaveAttribute(
    'aria-selected',
    'false',
  )
  await expect(dialog).toContainText('Adicione uma chave do OpenRouter')
  expect((await calls(page)).decide).toHaveLength(0)

  await dialog.locator('input[type=password]').fill('or-help-key')
  await button(page, 'Usar chave').click()
  await expect(dialog).toContainText('Somente nesta sessão')
  await button(page, 'Concluir').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(proposal).toBeVisible()
  await expect(proposal).toContainText('Gemini Decision 2')
  await expect(proposal).toContainText('OpenRouter')
  expect((await calls(page)).decide).toHaveLength(0)

  await panel.getByRole('button', { name: 'Aplicar e executar' }).click()
  const result = panel.getByRole('region', { name: 'Resultado do teste' })
  await expect(result).toContainText('Execução 1 · Gemini Decision 2 · OpenRouter')
  await expect(panel.getByText('Cenário criado no Laboratório.')).toBeVisible()
  const state = await calls(page)
  expect(state.decide).toHaveLength(1)
  expect(state.decide[0]).toMatchObject({ provider: 'openrouter', model: OR_GEMINI_DECISION })
})

test('Ajuda com IA preserva proposta Go depois de adicionar chave Go ausente', async ({
  page,
}) => {
  await openDesktop(page, 'ok', { origins: { go: 'session', openrouter: 'session' } })
  await button(page, 'Ajuda com IA').click()
  const panel = await askAssistant(page, {
    kind: 'run_scenario',
    model: 'gemini-decision-2',
  })
  const proposal = panel.getByRole('region', { name: 'Proposta para aprovação' })
  await expect(proposal).toContainText('Gemini Decision 2')
  await expect(proposal).toContainText('OpenCode Go')

  await page.locator('button.key').click()
  let dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('tab', { name: /OpenCode Go/ })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await button(page, 'Desconectar').click()
  await expect(dialog).toContainText('Chave removida desta sessão.')
  await button(page, 'Concluir').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await origins(page)).toEqual({ go: null, openrouter: 'session' })

  await panel.getByRole('button', { name: 'Executar teste' }).click()
  dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('tab', { name: /OpenCode Go/ })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(dialog).toContainText('Adicione uma chave do OpenCode Go')
  expect((await calls(page)).decide).toHaveLength(0)

  await dialog.locator('input[type=password]').fill('go-session-key')
  await button(page, 'Usar chave').click()
  await expect(dialog).toContainText('Somente nesta sessão')
  await button(page, 'Concluir').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(proposal).toBeVisible()
  await expect(proposal).toContainText('Gemini Decision 2')
  await expect(proposal).toContainText('OpenCode Go')

  await panel.getByRole('button', { name: 'Executar teste' }).click()
  const result = panel.getByRole('region', { name: 'Resultado do teste' })
  await expect(result).toContainText('Execução 1 · Gemini Decision 2 · OpenCode Go')
  const state = await calls(page)
  expect(state.decide).toHaveLength(1)
  expect(state.decide[0]).toMatchObject({ provider: 'go', model: 'gemini-decision-2' })
})

test('Ajuda com IA exige Go para perguntar e executa proposta OR com apenas chave OR presente', async ({
  page,
}) => {
  await openDesktop(page, 'ok', {
    origins: { go: null, openrouter: 'session' },
    env: { openrouter: '.env' },
  })
  await button(page, 'Ajuda com IA').click()
  const panel = page.getByRole('complementary', { name: 'Ajuda com IA' })
  const input = panel.getByRole('textbox', { name: 'Mensagem para a ajuda com IA' })
  await page.evaluate(() => {
    ;(window as unknown as DesktopWindow).testAssistant.reply = JSON.stringify({
      message: 'Proposta pronta para revisão.',
      action: { kind: 'run_scenario', model: 'openrouter:google/gemini-decision-2' },
    })
  })
  await input.fill('Execute com OR')
  await input.press('Enter')
  const goDialog = page.getByRole('dialog')
  await expect(goDialog.getByRole('tab', { name: /OpenCode Go/ })).toHaveAttribute(
    'aria-selected',
    'true'
  )
  await expect(goDialog).toContainText('Adicione uma chave do OpenCode Go')
  let state = await calls(page)
  expect(state.generateText).toHaveLength(0)
  expect(state.decide).toHaveLength(0)

  await goDialog.locator('input[type=password]').fill('go-session-key')
  await button(page, 'Usar chave').click()
  await expect(goDialog).toContainText('Somente nesta sessão')
  await button(page, 'Concluir').click()
  await expect(input).toHaveValue('Execute com OR')
  await input.press('Enter')
  await expect(panel.getByText('Proposta pronta para revisão.').last()).toBeVisible()
  const proposal = panel.getByRole('region', { name: 'Proposta para aprovação' })
  await expect(proposal).toContainText('Gemini Decision 2')
  await expect(proposal).toContainText('OpenRouter')
  await expect(proposal).toContainText('1 chamada ao OpenRouter')

  await page.locator('button.key').click()
  const keyDialog = page.getByRole('dialog')
  await expect(keyDialog.getByRole('tab', { name: /OpenCode Go/ })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await button(page, 'Desconectar').click()
  await expect(keyDialog).toContainText('Chave removida desta sessão.')
  await button(page, 'Concluir').click()
  expect(await origins(page)).toEqual({ go: null, openrouter: 'session' })

  await panel.getByRole('button', { name: 'Executar teste' }).click()
  const result = panel.getByRole('region', { name: 'Resultado do teste' })
  await expect(result).toContainText('Gemini Decision 2 · OpenRouter')
  state = await calls(page)
  expect(state.decide).toHaveLength(1)
  expect(state.decide[0]).toMatchObject({ provider: 'openrouter', model: OR_GEMINI_DECISION })
})

test('modelo OR selecionado e indisponível no catálogo ao vivo fica visível, bloqueado no seletor e ainda executável', async ({
  page,
}) => {
  await openDesktop(page, 'ok', { origins: { openrouter: 'session' } })
  await chooseDecision(page, OR_GEMINI_DECISION)
  await button(page, 'Arquivo').click()
  await button(page, 'Salvar workspace').click()
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('test-workspace')))
    .toContain(OR_GEMINI_DECISION)

  await page.reload()
  await expect(button(page, 'Executar')).toBeEnabled()
  await page.evaluate(() => {
    const win = window as unknown as DesktopWindow
    win.testModelCatalog.removeEntry('decisions', 'openrouter:google/gemini-decision-2')
    win.testModelCatalog.removeEntry('decisions', 'openrouter:liquid/d1.3')
  })
  await button(page, 'Arquivo').click()
  await button(page, 'Abrir workspace').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Abrir workspace' }).click()
  await expect(
    button(page, /Gemini Decision 2 via OpenRouter · Modelos de decisão/),
  ).toBeVisible()

  const dialog = await openDecisionPicker(page)
  const selected = dialog.locator(`[data-model="${OR_GEMINI_DECISION}"]`)
  await expect(selected).toBeVisible()
  await expect(selected).toBeDisabled()
  await expect(selected).toHaveAttribute('aria-pressed', 'true')
  await expect(selected).toContainText('Indisponível')
  await expect(dialog.locator('[data-model="openrouter:liquid/d1.3"]')).toHaveCount(0)
  await expect(
    dialog.locator('.provider-group[data-provider="openrouter"] .model-card'),
  ).toHaveCount(7)
  await button(page, 'Concluir').click()

  await button(page, 'Executar').click()
  await expect(page.locator('.run-meta')).toContainText('Gemini Decision 2 · OpenRouter')
  let state = await calls(page)
  expect(state.decide).toHaveLength(1)
  expect(state.decide[0]).toMatchObject({ provider: 'openrouter', model: OR_GEMINI_DECISION })

  await page.evaluate(() => {
    ;(window as unknown as DesktopWindow).testCompareControl.failOnDecisionModel =
      'openrouter:google/gemini-decision-2'
  })
  await button(page, 'Executar').click()
  await expect(page.locator('.error-banner')).toContainText('503')
  state = await calls(page)
  expect(state.decide).toHaveLength(2)
  await expect(page.locator('.run-meta')).toContainText('Execução 1')
})

test('workspace legado só Go carrega e executa por Go', async ({ page }) => {
  const draft = {
    name: 'Legado Go',
    text: 'Entrada legada Go',
    files: [],
    prompts: [draftOf('urgente', { type: 'noul', instructions: 'É urgente?' })],
  }
  const workspace: Workspace = {
    active: 0,
    embedding: {
      model: 'gemini-embedding-2',
      query: 'Consulta legada',
      items: ['Texto legado'],
      dimensions: 768,
    },
    books: [
      {
        draft,
        decisionModel: 'gemini-decision-2',
        history: [],
        count: 0,
        conversations: [],
        textTurns: [],
        textDraft: '',
        textModel: 'glm-5.3-flash',
        includeScenario: false,
        chatQuestion: draftOf('pergunta', { type: 'noul', instructions: '' }),
        useHistory: true,
      },
    ],
  }
  await openDesktop(page)
  await page.evaluate((document) => localStorage.setItem('test-autosave', document), encodeWorkspace(workspace))
  await page.reload()
  await expect(button(page, 'Executar')).toBeEnabled()
  await expect(page.getByLabel('Entrada compartilhada')).toHaveValue('Entrada legada Go')
  await expect(
    button(page, /Gemini Decision 2 via OpenCode Go · Modelos de decisão/),
  ).toBeVisible()
  await button(page, 'Executar').click()
  await expect(page.locator('.run-meta')).toContainText('Gemini Decision 2 · OpenCode Go')
  await expect(page.locator('.run-meta')).toContainText('193 tokens')
  await expect(page.getByText('Sim · 99,5%')).toBeVisible()
  let state = await calls(page)
  expect(state.decide).toHaveLength(1)
  expect(state.decide[0]).toMatchObject({ provider: 'go', model: 'gemini-decision-2' })

  await button(page, 'Embeddings').click()
  await expect(
    button(page, /Gemini Embedding 2 via OpenCode Go · Modelos de embedding/),
  ).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Dimensões', exact: true })).toContainText('768')
  await expect(page.getByLabel('Consulta', { exact: true })).toHaveValue('Consulta legada')
  await button(page, 'Gerar embeddings').click()
  await expect(page.getByRole('region', { name: 'Resultados de embeddings' })).toContainText(
    '768 dimensões',
  )
  state = await calls(page)
  expect(state.generateEmbeddings).toHaveLength(1)
  expect(state.generateEmbeddings[0]).toMatchObject({
    provider: 'go',
    model: 'gemini-embedding-2',
    dimensions: 768,
    returned: 768,
  })
})

test('resposta OR malformada sem probabilidades falha sem sobrescrever o histórico', async ({
  page,
}) => {
  await openDesktop(page, 'ok', { origins: { openrouter: 'session' } })
  await chooseDecision(page, OR_GEMINI_DECISION)
  await button(page, 'Executar').click()
  await expect(page.locator('.run-meta')).toContainText('Execução 1')
  await expect(page.locator('.run-meta')).toContainText('Gemini Decision 2 · OpenRouter')
  await expect(page.getByText('Sim · 99,5%')).toBeVisible()
  expect((await calls(page)).decide).toHaveLength(1)

  await page.evaluate(() => {
    ;(window as unknown as DesktopWindow).testDesktop.malformedDecisionModel =
      'openrouter:google/gemini-decision-2'
  })
  await button(page, 'Executar').click()
  await expect(page.locator('.error-banner')).toContainText(
    'O OpenRouter não retornou uma decisão válida para cada pergunta.',
  )
  await expect(page.locator('.run-meta')).toContainText('Execução 1')
  await expect(page.locator('.run-meta')).toContainText('Gemini Decision 2 · OpenRouter')
  await expect(page.getByText('Sim · 99,5%')).toBeVisible()
  expect((await calls(page)).decide).toHaveLength(2)
  await button(page, 'Comparar').click()
  await expect(page.locator('.history-table tbody tr')).toHaveCount(1)
})
