import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { button, openDesktop } from './desktop'

test('seletor dinâmico de LLM mostra 4 padrões, busca/ordena com limite de 5 e funciona em EN/PT-BR', async ({
  page,
}) => {
  await openDesktop(page)
  await button(page, 'Conversa').click()
  await button(page, 'LLM').click()
  await button(page, 'Modelos de conversa').click()

  const dialog = page.getByRole('dialog')
  // 4 featured + active default (glm-5.3-flash) so current model never looks lost
  await expect(dialog.locator('.model-card')).toHaveCount(5)
  for (const id of ['deepseek-v4.1-flash', 'kimi-k3.1-pro', 'glm-5.4', 'claude-haiku-5-5', 'glm-5.3-flash']) {
    await expect(dialog.locator(`[data-model="${id}"]`)).toBeVisible()
  }

  // Sort by Intelligence (AA v5.1) -> capped at 5
  await dialog.getByRole('combobox', { name: 'Filtrar e ordenar modelos de conversa' }).click()
  await page.getByRole('option', { name: /Inteligência/ }).click()
  await expect(dialog.locator('.model-card')).toHaveCount(5)
  await expect(dialog).toContainText('Mostrando 5 de 30')
  await expect(dialog.locator('.model-card').first()).toHaveAttribute('data-model', 'kimi-k3.1-pro')

  // Sort by Price (output) -> free $0 first
  await dialog.getByRole('combobox', { name: 'Filtrar e ordenar modelos de conversa' }).click()
  await page.getByRole('option', { name: /Preço/ }).click()
  await expect(dialog.locator('.model-card').first()).toContainText('$0 (grátis)')

  // Search by id/family
  const search = dialog.getByLabel('Pesquisar modelos de conversa')
  await search.fill('gemini-4-argon')
  await expect(dialog.locator('.model-card')).toHaveCount(1)
  await expect(dialog.locator('.model-card').first()).toContainText('Generate Content')

  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations.map((v) => v.id)).toEqual([])

  await button(page, 'Concluir').click()
  await button(page, /^Idioma/).click()
  await page.getByRole('button', { name: 'English' }).click()
  await button(page, 'Chat models').click()
  const enDialog = page.getByRole('dialog')
  await expect(enDialog).toContainText('Showing 5 default models of 30')
  await enDialog.getByLabel('Search chat models').fill('claude-haiku')
  await expect(enDialog.locator('[data-model="claude-haiku-5-5"]')).toContainText('Messages')
})

test('comparação A vs B em Decisões roda sequencialmente, valida mídia e preserva A ao parar em B', async ({
  page,
}) => {
  await openDesktop(page)
  await page.evaluate(() => {
    const state = (
      window as unknown as {
        testUsage: { billing: { cost?: number; allowance?: number; list_cost?: number; billing_source?: string } | null }
      }
    ).testUsage
    state.billing = { cost: 0, billing_source: 'go', allowance: 0.0004, list_cost: 0.0004 }
  })

  await button(page, 'Comparar').click()
  await button(page, /A Jev 1\.16/).click()
  await page.getByRole('dialog').locator('[data-model="jev-1.14"]').click()
  await button(page, /B GPT-6 Luna Decision/).click()
  await page.getByRole('dialog').locator('[data-model="gpt-6-luna-decision"]').click()

  await button(page, 'Comparar A vs B').click()
  const confirm = page.getByRole('dialog')
  await expect(confirm).toContainText('Jev 1.14')
  await expect(confirm).toContainText('GPT-6 Luna Decision')
  await expect(confirm).toContainText('2 chamadas sequenciais')
  await button(page, 'Executar A vs B').click()

  await expect(page.locator('.compare-head')).toContainText('Jev 1.14')
  await expect(page.locator('.compare-head')).toContainText('GPT-6 Luna Decision')
  await expect(page.locator('.compare-billing').first()).toContainText('franquia Go')

  const called = await page.evaluate(
    () => (window as unknown as { testCompareControl: { decisionModelsCalled: string[] } }).testCompareControl.decisionModelsCalled,
  )
  expect(called).toEqual(['jev-1.14', 'gpt-6-luna-decision'])

  // Parar em B preserva A
  await page.evaluate(() => {
    const ctrl = (
      window as unknown as { testCompareControl: { pauseOnDecisionModel: string; decisionModelsCalled: string[] } }
    ).testCompareControl
    ctrl.decisionModelsCalled.length = 0
    ctrl.pauseOnDecisionModel = 'gpt-6-luna-decision'
  })
  await button(page, 'Comparar A vs B').click()
  await button(page, 'Executar A vs B').click()
  await expect(page.locator('.compare-ab-bar')).toContainText('Parar')
  await button(page, 'Parar').click()
  await expect(page.locator('.history-table tbody tr')).toHaveCount(3)

  // Validação de mídia incompatível (PDF) impede qualquer chamada à API
  await button(page, 'Laboratório').click()
  const fileChooserPromise = page.waitForEvent('filechooser')
  await button(page, 'Anexar arquivo').click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles({
    name: 'doc.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n%%EOF\n'),
  })
  await expect(page.getByText('doc.pdf')).toBeVisible()
  await page.evaluate(() => {
    const ctrl = (
      window as unknown as { testCompareControl: { pauseOnDecisionModel: string; decisionModelsCalled: string[] } }
    ).testCompareControl
    ctrl.pauseOnDecisionModel = ''
    ctrl.decisionModelsCalled.length = 0
  })
  await button(page, 'Comparar').click()
  await button(page, 'Comparar A vs B').click()
  await expect(page.getByRole('alert')).toContainText('PDF')
  const afterBlocked = await page.evaluate(
    () => (window as unknown as { testCompareControl: { decisionModelsCalled: string[] } }).testCompareControl.decisionModelsCalled,
  )
  expect(afterBlocked).toEqual([])
})

test('comparação A vs B em LLM suporta protocolos diferentes e preserva A quando B falha', async ({
  page,
}) => {
  await openDesktop(page)
  await page.evaluate(() => {
    const state = (
      window as unknown as {
        testUsage: { billing: { cost?: number; allowance?: number; list_cost?: number; billing_source?: string } | null }
      }
    ).testUsage
    state.billing = { cost: 0, billing_source: 'go', allowance: 0.0005, list_cost: 0.0006 }
  })

  await button(page, 'Conversa').click()
  await button(page, 'LLM').click()
  await button(page, 'Comparar modelos').click()

  // Troca B para Claude Haiku 5.5 (protocolo Messages vs Chat Completions de A)
  await button(page, /Trocar Modelo B · Kimi K3\.1 Pro/).click()
  await page.getByRole('dialog').locator('[data-model="claude-haiku-5-5"]').click()
  await expect(button(page, /Trocar Modelo B · Claude Haiku 5\.5/)).toContainText('Messages')

  const input = page.getByLabel('Mensagem para a LLM')
  await input.fill('Compare protocolos')
  await input.press('Control+Enter')
  const confirm = page.getByRole('dialog')
  await expect(confirm).toContainText('Chat Completions')
  await expect(confirm).toContainText('Messages')
  await button(page, 'Executar A vs B').click()

  const cardA = page.locator('[data-slot="A"]')
  const cardB = page.locator('[data-slot="B"]')
  await expect(cardA).toContainText('DeepSeek V4.1 Flash 1214')
  await expect(cardA).toContainText('Chat Completions')
  await expect(cardA).toContainText('franquia Go')
  await expect(cardB).toContainText('Claude Haiku 5.5')
  await expect(cardB).toContainText('Messages')

  // Em 720×540 empilha sem overflow horizontal
  await page.setViewportSize({ width: 720, height: 540 })
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
    .toBe(0)

  // Erro em B preserva resposta de A
  await page.evaluate(() => {
    const ctrl = (
      window as unknown as { testCompareControl: { failOnTextModel: string } }
    ).testCompareControl
    ctrl.failOnTextModel = 'claude-haiku-5-5'
  })
  await input.fill('Teste erro em B')
  await button(page, 'Comparar A vs B').click()
  await button(page, 'Executar A vs B').click()
  await expect(cardA).toContainText('deepseek-v4.1-flash recebeu 1 mensagens.')
  await expect(cardB.getByRole('alert')).toContainText('503')
})
