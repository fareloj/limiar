import { expect, test } from '@playwright/test'
import { button, openDesktop } from './desktop'

test('a Bancada mantém gabarito para os mesmos IDs aceitos pelo editor', async ({ page }) => {
  await openDesktop(page)
  await button(page, 'Bancada').click()
  const suite = {
    format: 'limiar.bench/1',
    name: 'IDs',
    questions: { ['__proto__']: { type: 'noul', instructions: 'O pedido é urgente?' } },
    cases: [{ id: 'teste', input: 'Preciso de ajuda agora', expected: {} }],
  }
  await page.locator('.bench-cases input[type="file"]').setInputFiles({
    name: 'suite.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(suite)),
  })
  const answer = page.getByRole('combobox', { name: 'Resposta esperada · __proto__' })
  await answer.click()
  await page.getByRole('option', { name: 'Sim', exact: true }).click()
  await expect(answer).toContainText('Sim')
  await button(page, 'Executar Bancada').click()
  await expect(page.getByRole('dialog')).toContainText('OpenCode Go')
  await button(page, 'Confirmar execução').click()
  await expect(button(page, 'Salvar como baseline')).toBeEnabled()
  await button(page, 'Salvar como baseline').click()
  await button(page, 'Arquivo').click()
  await button(page, 'Ativar autosave').click()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('test-autosave'))).toContain('"__proto__":true')
})

test('os cards selecionam modelos de texto e de decisão', async ({ page }) => {
  await openDesktop(page)
  await button(page, /Gemini Decision 2 via OpenCode Go · Modelos de decisão/).click()
  const dialog = page.getByRole('dialog')
  const goCards = dialog.locator('.provider-group[data-provider="go"] .model-card')
  await expect(goCards).toHaveCount(5)
  await expect(dialog.locator('.provider-group[data-provider="openrouter"] .model-card')).toHaveCount(8)
  for (const name of ['Gemini Decision 1', 'Jev 1.14', 'Jev 1.16', 'GPT-6 Luna Decision'])
    await expect(goCards.filter({ hasText: name }).first()).toBeVisible()
  await dialog.locator('[data-model="jev-1.16"]').click()
  await button(page, 'Executar').click()
  await expect(page.getByText(/Execução 1 concluída/)).toBeAttached()
  await button(page, /Jev 1.16 via OpenCode Go · Modelos de decisão/).click()
  await page.getByRole('dialog').locator('[data-model="gpt-6-luna-decision"]').click()
  await expect(button(page, /GPT-6 Luna Decision via OpenCode Go/)).toBeVisible()
  await button(page, 'Conversa').click()
  await button(page, 'LLM').click()
  await button(page, 'Modelos de conversa').click()
  for (const name of ['DeepSeek V4.1 Flash 1214', 'Kimi K3.1 Pro', 'GLM-5.4', 'Claude Haiku 5.5'])
    await expect(page.getByRole('dialog').getByRole('button', { name: new RegExp(name) })).toBeVisible()
  if (process.env.LIMIAR_REVIEW === '1') {
    await page.screenshot({ path: '.impeccable/review/model-cards-test.png' })
  }
  await page.getByLabel('Pesquisar modelos de conversa').fill('qwen3.8-flash')
  await page.getByRole('dialog').locator('[data-model="qwen3.8-flash"]').click()
  await expect(button(page, /Qwen3\.8 Flash via OpenCode Go · Modelos de conversa/)).toBeVisible()
})

test('salva, abre e recupera um workspace com o autosave opcional', async ({ page }) => {
  await openDesktop(page)
  const input = page.getByLabel('Entrada compartilhada')
  await input.fill('Cenário salvo manualmente')
  await button(page, 'Arquivo').click()
  await button(page, 'Salvar workspace').click()
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('test-workspace')))
    .toContain('Cenário salvo manualmente')
  await input.fill('Alteração fora do arquivo')
  await button(page, 'Arquivo').click()
  await button(page, 'Abrir workspace').click()
  await button(page, 'Cancelar').click()
  await expect(input).toHaveValue('Alteração fora do arquivo')
  await button(page, 'Arquivo').click()
  await button(page, 'Abrir workspace').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Abrir workspace' }).click()
  await expect(input).toHaveValue('Cenário salvo manualmente')
  await button(page, 'Arquivo').click()
  await button(page, 'Ativar autosave').click()
  await input.fill('Sessão vai voltar')
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('test-autosave')))
    .toContain('Sessão vai voltar')
  await page.reload()
  await expect(input).toHaveValue('Sessão vai voltar')
  await button(page, 'Arquivo').click()
  await button(page, 'Desativar autosave').click()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('test-autosave'))).toBeNull()
})

test('compara dois modelos na Bancada e restaura o baseline do workspace', async ({ page }) => {
  await openDesktop(page)
  await button(page, 'Bancada').click()
  await expect(page.getByRole('combobox', { name: 'Resposta esperada · equipe' })).toContainText('Financeiro')
  await button(page, 'Executar Bancada').click()
  await expect(page.getByRole('dialog')).toContainText('3 chamadas')
  await button(page, 'Confirmar execução').click()
  await expect(button(page, 'Salvar como baseline')).toBeEnabled()
  await button(page, 'Salvar como baseline').click()
  await page.getByRole('combobox', { name: 'Modelo da Bancada' }).click()
  await page.getByRole('option', { name: 'Jev 1.16 · OpenCode Go', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Modelo da Bancada' })).toContainText('Jev 1.16')
  await button(page, 'Executar Bancada').click()
  await button(page, 'Confirmar execução').click()
  await expect(page.locator('.bench-totals.paired')).toContainText('Jev 1.16')
  await expect(page.locator('.bench-totals.paired')).toContainText('Gemini Decision 2')
  if (process.env.LIMIAR_REVIEW === '1') {
    await page.screenshot({ path: '.impeccable/review/bench-test.png' })
    await page.setViewportSize({ width: 720, height: 540 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(720)
  }
  await button(page, 'Arquivo').click()
  await button(page, 'Ativar autosave').click()
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('test-autosave')))
    .toContain('"baseline"')
  await page.reload()
  await button(page, 'Bancada').click()
  await expect(page.locator('.bench-totals.paired')).toContainText('Gemini Decision 2')
})
