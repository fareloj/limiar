import { expect, test, type Page } from '@playwright/test'
import { button, openDesktop, type AssistantBridge } from './desktop'

const question = { type: 'noul', instructions: 'A pessoa pediu atendimento para hoje?' }
const assistant = (page: Page) => page.getByRole('complementary', { name: 'Ajuda com IA' })
const message = (page: Page) =>
  assistant(page).getByRole('textbox', { name: 'Mensagem para a ajuda com IA' })
const requests = (page: Page) =>
  page.evaluate(() => (window as typeof window & { testAssistant: AssistantBridge }).testAssistant)

async function ask(page: Page, action?: unknown, prompt = 'Pode me ajudar com este teste?') {
  await page.evaluate(
    (reply) => {
      ;(window as typeof window & { testAssistant: AssistantBridge }).testAssistant.reply = reply
    },
    JSON.stringify({ message: 'Confira os detalhes na proposta ou na seção indicada.', action }),
  )
  await message(page).fill(prompt)
  await message(page).press('Enter')
  await expect(
    assistant(page).getByText('Confira os detalhes na proposta ou na seção indicada.').last(),
  ).toBeVisible()
}

test('o popup só envia contexto marcado e o atalho no campo só consulta a ajuda', async ({ page }) => {
  await openDesktop(page)
  await page.getByLabel('Entrada compartilhada').fill('Pedido fictício SENHA-TESTE-221 do cenário local')
  await button(page, 'Ajuda com IA').click()
  await ask(page, undefined, 'Onde encontro o baseline?')
  expect((await requests(page)).prompts[0][0].content).not.toContain('SENHA-TESTE-221')
  expect((await requests(page)).decisions).toHaveLength(0)

  const panel = assistant(page)
  await panel.getByText('Dados enviados à ajuda', { exact: true }).click()
  await panel.getByRole('checkbox', { name: 'Texto e perguntas do cenário atual' }).check()
  await expect(panel.getByRole('region', { name: 'Prévia do contexto' })).toContainText('SENHA-TESTE-221')
  await message(page).fill('Pode revisar a entrada?')
  await message(page).press('Control+Enter')
  await expect.poll(async () => (await requests(page)).prompts.length).toBe(2)
  expect((await requests(page)).prompts[1][0].content).toContain('SENHA-TESTE-221')
  expect((await requests(page)).prompts[1][0].content).not.toContain('Onde encontro o baseline?')
  expect((await requests(page)).decisions).toHaveLength(0)
  await message(page).press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(button(page, 'Ajuda com IA')).toBeFocused()
})

test('aplica o cenário sem chamadas e exige uma prévia atualizada para executá-lo', async ({ page }) => {
  await openDesktop(page)
  await button(page, 'Ajuda com IA').click()
  await ask(page, {
    kind: 'draft_scenario',
    name: 'Triagem da ajuda',
    model: 'gemini-decision-2',
    input: 'Peço atendimento hoje.',
    questions: { urgente: question },
  })
  const panel = assistant(page)
  const proposal = panel.getByRole('region', { name: 'Proposta para aprovação' })
  await expect(proposal).toContainText('Gemini Decision 2 · 1 chamada')
  await expect(button(page, /Cenários · Triagem da ajuda/)).toHaveCount(0)
  expect((await requests(page)).decisions).toHaveLength(0)
  await panel.getByRole('button', { name: 'Só aplicar' }).click()
  await expect(button(page, /Cenários · Triagem da ajuda/)).toBeVisible()
  expect((await requests(page)).decisions).toHaveLength(0)

  await ask(page, { kind: 'run_scenario', model: 'jev-1.16' }, 'Execute o cenário com Jev')
  await expect(proposal).toContainText('Jev 1.16 · 1 chamada')
  await page.getByLabel('Entrada compartilhada').fill('Deixe para amanhã.')
  await expect(proposal).toContainText('Os dados do Limiar mudaram')
  await expect(panel.getByRole('button', { name: 'Executar teste' })).toHaveCount(0)
  await panel.getByRole('button', { name: 'Atualizar prévia' }).click()
  await panel.getByText('Prévia dos dados', { exact: true }).click()
  await expect(proposal.getByRole('region', { name: 'Entrada e perguntas' })).toContainText(
    'Deixe para amanhã.',
  )
  if (process.env.LIMIAR_REVIEW === '1') {
    await page.screenshot({ path: '.impeccable/review/assistant-test.png' })
  }
  expect((await requests(page)).decisions).toHaveLength(0)
  await panel.getByRole('button', { name: 'Executar teste' }).click()
  await expect(panel.getByRole('region', { name: 'Resultado do teste' })).toContainText('urgente · Sim')
  expect((await requests(page)).decisions).toEqual([
    {
      model: 'jev-1.16',
      input: 'Deixe para amanhã.',
      questions: { urgente: question },
    },
  ])
  await panel.getByRole('button', { name: 'Abrir resultado' }).click()
  await expect(panel).toHaveCount(0)
  await expect(page.getByText('Execução 1 concluída. Resultados disponíveis.')).toBeAttached()
})

test('cancela a Bancada com os resultados concluídos e preserva o gabarito local', async ({ page }) => {
  await openDesktop(page)
  await button(page, 'Ajuda com IA').click()
  const suite = {
    format: 'limiar.bench/1',
    name: 'Pedidos do dia',
    questions: { urgente: question },
    cases: [
      { id: 'hoje', input: 'Deve ser hoje.', expected: { urgente: true } },
      { id: 'outro-dia', input: 'Pode ser amanhã.', expected: { urgente: false } },
      { id: 'sem-data', input: 'Quando der.', expected: { urgente: false } },
    ],
  }
  await ask(page, { kind: 'draft_bench', model: 'gemini-decision-2', suite })
  const panel = assistant(page)
  await expect(panel.getByRole('region', { name: 'Proposta para aprovação' })).toContainText('3 chamadas')
  expect((await requests(page)).decisions).toHaveLength(0)
  await page.evaluate(() => {
    ;(window as typeof window & { testAssistant: AssistantBridge }).testAssistant.pauseAfter = 1
  })
  await panel.getByRole('button', { name: 'Aplicar e executar' }).click()
  await expect.poll(async () => (await requests(page)).decisions.length).toBe(2)
  await panel.getByRole('button', { name: 'Parar', exact: true }).click()
  const result = panel.getByRole('region', { name: 'Resultado do teste' })
  await expect(result).toContainText('1/3 casos registrados · parcial')
  await expect(result).toContainText('1/1 verificações corretas')
  expect((await requests(page)).decisions).toEqual(
    suite.cases.slice(0, 2).map(({ input }) => ({
      model: 'gemini-decision-2',
      input,
      questions: suite.questions,
    })),
  )
  await panel.getByRole('button', { name: 'Abrir resultado' }).click()
  await expect(page.getByRole('heading', { name: 'Bancada', exact: true })).toBeVisible()
})

test('confirma um único lote de embeddings e exibe o resultado no popup estreito', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 540 })
  await openDesktop(page)
  await button(page, 'Ajuda com IA').click()
  await ask(page, {
    kind: 'draft_embeddings',
    model: 'gemini-embedding-2',
    dimensions: 768,
    query: 'estorno',
    items: ['reembolso', 'senha'],
  })
  const panel = assistant(page)
  await expect(panel.getByRole('region', { name: 'Proposta para aprovação' })).toContainText('1 chamada')
  expect((await requests(page)).embeddings).toHaveLength(0)
  await panel.getByRole('button', { name: 'Aplicar e executar' }).click()
  const result = panel.getByRole('region', { name: 'Resultado do teste' })
  await expect(result).toContainText('Gemini Embedding 2')
  await expect(result).toContainText('3 vetores · 768 dimensões')
  expect((await requests(page)).embeddings).toEqual([['estorno', 'reembolso', 'senha']])
  expect((await requests(page)).embeddingCalls).toEqual([
    {
      model: 'gemini-embedding-2',
      input: ['estorno', 'reembolso', 'senha'],
      dimensions: 768,
      returned: 768,
    },
  ])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(720)
  await panel.getByRole('button', { name: 'Abrir resultado' }).click()
  await expect(panel).toHaveCount(0)
})
