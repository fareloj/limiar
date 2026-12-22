import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { button, openDesktop } from './desktop'

test.use({ locale: 'en-US' })

const localeCalls = (page: Page) =>
  page.evaluate(
    () =>
      (window as typeof window & { testLocaleCalls: string[] }).testLocaleCalls,
  )

async function chooseLanguage(page: Page, option: 'English' | 'Português (Brasil)') {
  await page.locator('.language-trigger').click()
  await page
    .getByRole('group', { name: /Language|Idioma/ })
    .getByRole('button', { name: option, exact: true })
    .click()
}

test('detecta inglês, troca o idioma no cabeçalho e persiste a preferência', async ({ page }) => {
  await openDesktop(page)
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByRole('button', { name: 'Lab', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Bench', exact: true })).toBeVisible()
  await expect(page.locator('.scenario-switch')).toContainText('Support ticket triage')
  await expect(page.getByText('Demo · sample data')).toBeVisible()
  await expect(page.getByRole('button', { name: /Support · 4%/ })).toBeVisible()
  await expect(page.getByText('94% confidence')).toBeVisible()
  await expect.poll(async () => (await localeCalls(page)).at(-1)).toBe('en')

  const trigger = page.getByRole('button', { name: 'Language · EN' })
  await expect(trigger).toBeVisible()
  await expect(trigger).toContainText('EN')
  await trigger.click()
  const menu = page.getByRole('group', { name: 'Language · EN' })
  await expect(menu).toBeVisible()
  const english = menu.getByRole('button', { name: 'English', exact: true })
  const portuguese = menu.getByRole('button', { name: 'Português (Brasil)', exact: true })
  await expect(english).toHaveClass(/chosen/)
  await expect(portuguese).not.toHaveClass(/chosen/)
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(
    axe.violations.map((violation) => ({
      id: violation.id,
      count: violation.nodes.length,
      first: violation.nodes[0]?.target,
    })),
  ).toEqual([])
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()

  await button(page, 'Run').click()
  await expect(page.getByText('Yes · 99.5%')).toBeVisible()
  await expect(page.locator('.run-meta')).toContainText('193 tokens')
  await expect(page.getByText('97.5% confidence')).toBeVisible()

  await trigger.click()
  await page
    .getByRole('group', { name: 'Language · EN' })
    .getByRole('button', { name: 'Português (Brasil)', exact: true })
    .click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR')
  await expect(page.getByRole('button', { name: 'Laboratório', exact: true })).toBeVisible()
  await expect(page.locator('.scenario-switch')).toContainText('Triagem de chamados')
  await expect(page.getByText('Sim · 99,5%')).toBeVisible()
  const portugueseTrigger = page.getByRole('button', { name: 'Idioma · PT' })
  await expect(portugueseTrigger).toBeVisible()
  await expect(portugueseTrigger).toContainText('PT')
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('limiar.locale')))
    .toBe('pt-BR')
  await expect.poll(async () => (await localeCalls(page)).at(-1)).toBe('pt-BR')

  await page.reload()
  await expect(
    page.getByRole('button', { name: 'Executar', exact: true }),
  ).toBeEnabled()
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR')
  await expect(page.locator('.scenario-switch')).toContainText('Triagem de chamados')
  await expect(page.getByText('Demo · dados simulados')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Idioma · PT' })).toBeVisible()

  const keyboardTrigger = page.locator('.language-trigger')
  await keyboardTrigger.focus()
  await page.keyboard.press('Enter')
  const keyboardMenu = page.getByRole('group', { name: 'Idioma · PT' })
  await expect(keyboardMenu).toBeVisible()
  await expect(keyboardMenu.getByRole('button', { name: 'English', exact: true })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(
    keyboardMenu.getByRole('button', { name: 'Português (Brasil)', exact: true }),
  ).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(keyboardTrigger).toBeFocused()
  await expect(page.getByRole('button', { name: 'Language · EN' })).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('limiar.locale')))
    .toBe('en')
})

test('carrega só o dicionário ativo e busca o outro idioma ao trocar', async ({ page }) => {
  const requested: string[] = []
  page.on('request', (request) => {
    const match = new URL(request.url()).pathname.match(/\/locales\/(en|pt-BR)\.ts$/)
    if (match) requested.push(match[1])
  })
  await openDesktop(page)
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect.poll(() => requested.includes('en')).toBe(true)
  expect(requested).not.toContain('pt-BR')
  await chooseLanguage(page, 'Português (Brasil)')
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR')
  await expect.poll(() => requested.includes('pt-BR')).toBe(true)
})

test('mantém o idioma atual quando o chunk do novo idioma falha', async ({ page }) => {
  await openDesktop(page)
  await page.route('**/src/lib/locales/pt-BR.ts*', (route) => route.abort())
  const failed = page.waitForEvent('requestfailed', (request) =>
    request.url().includes('/src/lib/locales/pt-BR.ts'),
  )
  await chooseLanguage(page, 'Português (Brasil)')
  await failed
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByRole('button', { name: 'Language · EN' })).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('limiar.locale')))
    .toBeNull()
  await page.unroute('**/src/lib/locales/pt-BR.ts*')
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)))
  await chooseLanguage(page, 'Português (Brasil)')
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR')
  await expect(page.getByRole('button', { name: 'Idioma · PT' })).toBeVisible()
})

test('troca conteúdo de exemplo intacto e formata números por idioma', async ({ page }) => {
  await openDesktop(page)
  await expect(page.getByLabel('Shared input')).toHaveValue(/charged twice/)
  await expect(page.getByLabel('Question instruction 1')).toHaveValue(
    'Which team should handle this ticket?',
  )

  await button(page, 'Bench').click()
  await expect(page.getByLabel('Suite name')).toHaveValue('Support triage')
  await expect(page.getByText('Which team handles the request?')).toBeVisible()
  await expect(
    page.getByRole('combobox', { name: 'Expected answer · team' }),
  ).toContainText('Finance')

  await button(page, 'Embeddings').click()
  await expect(page.getByLabel('Query', { exact: true })).toHaveValue(
    'How do I request a refund for a duplicate charge?',
  )
  const dimensions = page.getByRole('combobox', { name: 'Dimensions', exact: true })
  await dimensions.click()
  await expect(page.getByRole('option', { name: '1,536', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')

  await chooseLanguage(page, 'Português (Brasil)')
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR')
  await expect(page.getByLabel('Consulta', { exact: true })).toHaveValue(
    'Como pedir estorno de uma cobrança duplicada?',
  )
  const dimensoes = page.getByRole('combobox', { name: 'Dimensões', exact: true })
  await dimensoes.click()
  await expect(page.getByRole('option', { name: '1.536', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')

  await button(page, 'Bancada').click()
  await expect(page.getByLabel('Nome da suíte')).toHaveValue('Triagem de atendimento')
  await expect(page.getByText('Qual equipe resolve o pedido?')).toBeVisible()
  await expect(
    page.getByRole('combobox', { name: 'Resposta esperada · equipe' }),
  ).toContainText('Financeiro')

  await button(page, 'Laboratório').click()
  await expect(page.getByLabel('Entrada compartilhada')).toHaveValue(/Fui cobrado duas vezes/)
  await expect(page.locator('.scenario-switch')).toContainText('Triagem de chamados')
  await expect(page.getByLabel('Instrução da pergunta 1')).toHaveValue(
    'Qual equipe deve atender este chamado?',
  )
  await expect(page.getByText('Demo · dados simulados')).toBeVisible()
})

test('não sobrescreve cenário, bancada ou embeddings modificados', async ({ page }) => {
  await openDesktop(page)
  await page.getByLabel('Shared input').fill('My custom input')

  await button(page, 'Bench').click()
  await page.getByLabel('Suite name').fill('Custom suite')
  await button(page, 'Embeddings').click()
  await page.getByLabel('Query', { exact: true }).fill('Custom query')

  await chooseLanguage(page, 'Português (Brasil)')
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR')
  await expect(page.getByLabel('Consulta', { exact: true })).toHaveValue('Custom query')
  await expect(page.locator('.corpus-item textarea').first()).toHaveValue(/same payment appears twice/)

  await button(page, 'Bancada').click()
  await expect(page.getByLabel('Nome da suíte')).toHaveValue('Custom suite')
  await expect(page.getByText('Which team handles the request?')).toBeVisible()
  await expect(
    page.getByRole('combobox', { name: 'Resposta esperada · team' }),
  ).toContainText('Finance')

  await button(page, 'Laboratório').click()
  await expect(page.getByLabel('Entrada compartilhada')).toHaveValue('My custom input')
  await expect(page.locator('.scenario-switch')).toContainText('Support ticket triage')
  await expect(page.getByLabel('Instrução da pergunta 1')).toHaveValue(
    'Which team should handle this ticket?',
  )
  await page.locator('.scenario-switch').click()
  const scenarios = page.getByRole('group', { name: /Cenários|Scenarios/ })
  await expect(scenarios.getByRole('button', { name: 'Support ticket triage' })).toBeVisible()
  await expect(scenarios.getByRole('button', { name: 'Revisão de código' })).toBeVisible()
  await expect(scenarios.getByRole('button', { name: 'Memória do agente' })).toBeVisible()
  await page.keyboard.press('Escape')
})

test('cobre Multimodal, Jogos, Docs, Conversa, diálogos e ajuda em inglês', async ({ page }) => {
  await openDesktop(page)

  await button(page, 'Multimodal').click()
  await expect(page.getByRole('heading', { name: 'Multimodal tests' })).toBeVisible()
  await expect(page.getByAltText('Orange triangle at the center of the frame.')).toBeVisible()
  await expect(page.getByText('Test cases')).toBeVisible()
  await button(page, 'Run all 5 cases').click()
  await expect(page.locator('.case-status')).toHaveText(['2/2', '2/2', '2/2', '2/2', '2/2'])
  await button(page, /Image and report/).click()
  await expect(page.getByText('Matches', { exact: true })).toHaveCount(2)
  await expect(
    page.getByText('Do both attachments together meet the condition to block the batch?'),
  ).toBeVisible()
  await button(page, 'Open in editor').click()
  await expect(page.getByLabel('Shared input')).toHaveValue(/triangular sign/)
  await expect(page.locator('.scenario-switch')).toContainText('Image and report')

  await button(page, 'Games').click()
  await expect(page.getByRole('heading', { name: 'Lab games' })).toBeVisible()
  await expect(page.getByText(/chooses the pursuit route/)).toBeVisible()
  await button(page, 'Start escape').click()
  const latestDecision = page.getByRole('region', { name: 'Latest model decision' })
  await expect(latestDecision).toContainText('Pursue')
  await button(page, 'Pause').click()
  await expect(page.getByText('Escape paused')).toBeVisible()
  await button(page, 'Three in a row').click()
  await expect(page.getByRole('group', { name: 'Three in a row board' })).toBeVisible()
  await button(page, 'Square 7 · free').click()
  await expect(button(page, 'Square 1 · O')).toBeDisabled()
  await expect(page.getByText('You play X. Gemini Decision 2 · OpenCode Go plays O.')).toBeVisible()

  await button(page, 'Docs').click()
  await expect(page.getByRole('heading', { name: 'Limiar models' })).toBeVisible()
  await expect(page.getByText('Updated Dec 19, 2026').first()).toBeVisible()
  await expect(page.getByText('Not scored on AA Intelligence Index v5.1')).toBeVisible()
  const docs = page.getByRole('region', { name: 'Model documentation' })
  await expect(docs).toContainText('43.1')
  await expect(docs).toContainText('768, 1,536, or 3,072 dimensions')
  await expect(docs).toContainText('not an official SLA')
  await expect(docs.getByRole('button', { name: 'Fastest → slowest' })).toBeVisible()
  await chooseLanguage(page, 'Português (Brasil)')
  await expect(page.getByRole('heading', { name: 'Modelos do Limiar' })).toBeVisible()
  await expect(page.getByText('Atualizado em 19/12/2026').first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Documentação de modelos' })).toContainText(
    '768, 1.536 ou 3.072 dimensões',
  )
  await chooseLanguage(page, 'English')
  await expect(page.getByRole('heading', { name: 'Limiar models' })).toBeVisible()

  await button(page, 'Chat').click()
  await expect(page.getByLabel('Chat question')).toBeVisible()
  await page.getByLabel('Chat input').fill('Is this request urgent?')
  await page.getByLabel('Chat question').fill('Is it urgent?')
  await button(page, 'Send question').click()
  await expect(page.locator('.chat-result')).toBeVisible()
  await expect(page.getByText('Is it urgent?')).toBeVisible()

  await page.getByRole('button', { name: /API key/ }).click()
  const keyDialog = page.getByRole('dialog')
  await expect(keyDialog).toContainText('Key loaded')
  await expect(keyDialog).toContainText('Verify access')
  await expect(keyDialog).toContainText('Change key for this session')
  await expect(keyDialog.getByPlaceholder('Paste the key here')).toBeVisible()
  await keyDialog.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await button(page, 'AI help').click()
  const help = page.getByRole('complementary', { name: 'AI help' })
  await expect(help).toContainText('What do you want to test?')
  await expect(help.getByRole('textbox', { name: 'Message to AI help' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(help).toHaveCount(0)
})

test('mostra erro de autorização em inglês', async ({ page }) => {
  await openDesktop(page, 'unauthorized')
  await button(page, 'Run').click()
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('HTTP 401')
  await expect(alert).toContainText('Invalid or expired key')
  await button(page, 'Configure key').click()
  await expect(page.getByRole('dialog')).toContainText('API key')
  await expect(page.getByRole('dialog')).toContainText('Key loaded')
  await expect(page.getByRole('dialog')).toContainText('Change key for this session')
})

test('mostra recusas em inglês', async ({ page }) => {
  await openDesktop(page, 'refusal')
  await button(page, 'Run').click()
  await expect(page.getByText('No decision from input.')).toHaveCount(3)
})

test('telas em inglês não estouram em largura reduzida', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await openDesktop(page)
  await expect(page.getByRole('button', { name: 'Language · EN' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  for (const tab of ['Compare', 'Chat', 'Embeddings', 'Bench', 'Docs']) {
    await button(page, tab).click()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      tab,
    ).toBeLessThanOrEqual(320)
  }
})
