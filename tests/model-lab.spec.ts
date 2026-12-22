import { expect, test } from '@playwright/test'
import { button, openDesktop } from './desktop'

test('embeddings comparam trechos e permitem inspecionar o vetor selecionado', async ({ page }) => {
  await openDesktop(page)
  await button(page, 'Embeddings').click()
  await expect(page.getByRole('heading', { name: 'Embeddings' })).toBeVisible()
  const dimensions = page.getByRole('combobox', { name: 'Dimensões', exact: true })
  await dimensions.click()
  await page.getByRole('option', { name: '1.536', exact: true }).click()
  await expect(dimensions).toContainText('1.536')
  await button(page, 'Gerar embeddings').click()
  const result = page.getByRole('region', { name: 'Resultados de embeddings' })
  await expect(result).toContainText('1.536 dimensões')
  await expect(result.locator('ol li strong:first-child')).toHaveText(['Texto 1', 'Texto 3', 'Texto 2'])
  await button(page, 'Inspecionar vetor do texto 3').click()
  await expect(page.getByRole('combobox', { name: 'Vetor', exact: true })).toContainText('Texto 3')
  const vector = JSON.parse(
    (await page.getByRole('region', { name: 'Vetor completo' }).textContent()) || 'null',
  )
  expect(vector).toHaveLength(1536)
  expect(vector.slice(0, 2)).toEqual([1, 0.5])
  await page.getByLabel('Consulta', { exact: true }).fill('Outra pergunta')
  await expect(result).toContainText('Os textos, o modelo ou as dimensões mudaram.')
  if (process.env.LIMIAR_REVIEW === '1') {
    await button(page, 'Ranking').click()
    await page.screenshot({ path: '.impeccable/review/embeddings-test.png' })
  }
})

test('escolhe entre os três modelos de embedding e respeita dimensões por modelo', async ({ page }) => {
  await openDesktop(page)
  await button(page, 'Embeddings').click()
  await button(page, /Gemini Embedding 2 via OpenCode Go · Modelos de embedding/).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Modelos de embedding')
  const goCards = dialog.locator('.provider-group[data-provider="go"] .model-card')
  await expect(goCards).toHaveCount(3)
  await expect(dialog.locator('.provider-group[data-provider="openrouter"] .model-card')).toHaveCount(4)
  for (const name of ['Gemini Embedding 2', 'Qwen3 Embedding 8B', 'text-embedding-3-small'])
    await expect(goCards.filter({ hasText: name }).first()).toBeVisible()
  await dialog.locator('[data-model="text-embedding-3-small"]').click()
  await expect(
    button(page, /text-embedding-3-small via OpenCode Go · Modelos de embedding/),
  ).toBeVisible()
  const dimensions = page.getByRole('combobox', { name: 'Dimensões', exact: true })
  await expect(dimensions).toContainText('1.536')
  await dimensions.click()
  await page.getByRole('option', { name: '512', exact: true }).click()
  await expect(dimensions).toContainText('512')
  await button(page, 'Gerar embeddings').click()
  const result = page.getByRole('region', { name: 'Resultados de embeddings' })
  await expect(result).toContainText('512 dimensões')
  const lastCall = () =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            testAssistant: { embeddingCalls: Array<Record<string, unknown>> }
          }
        ).testAssistant.embeddingCalls.at(-1),
    )
  await expect.poll(lastCall).toMatchObject({
    model: 'text-embedding-3-small',
    dimensions: 512,
    returned: 512,
  })

  await button(page, /text-embedding-3-small via OpenCode Go · Modelos de embedding/).click()
  await page.getByRole('dialog').locator('[data-model="qwen3-embedding-8b"]').click()
  await expect(button(page, /Qwen3 Embedding 8B via OpenCode Go · Modelos de embedding/)).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Dimensões', exact: true })).toHaveCount(0)
  await expect(page.getByText('Nativa do modelo')).toBeVisible()
  await expect(result).toContainText('Os textos, o modelo ou as dimensões mudaram.')
  await button(page, 'Gerar embeddings').click()
  await expect(result).toContainText('4.096 dimensões')
  await expect.poll(lastCall).toMatchObject({
    model: 'qwen3-embedding-8b',
    dimensions: null,
    returned: 4096,
  })
  await result.getByRole('button', { name: 'JSON' }).click()
  const request = page.getByRole('region', { name: 'Requisição de embeddings' })
  await expect(request).toContainText('"model": "qwen3-embedding-8b"')
  await expect(request).not.toContainText('"dimensions"')

  await button(page, 'Arquivo').click()
  await button(page, 'Ativar autosave').click()
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('test-autosave')))
    .toContain('"qwen3-embedding-8b"')
  await page.reload()
  await button(page, 'Embeddings').click()
  await expect(button(page, /Qwen3 Embedding 8B via OpenCode Go · Modelos de embedding/)).toBeVisible()
  await expect(page.getByText('Nativa do modelo')).toBeVisible()
})

test('executa a suíte multimodal e abre o caso combinado no editor', async ({ page }) => {
  await openDesktop(page)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await button(page, 'Multimodal').click()
  await expect(page.getByAltText('Triângulo laranja ao centro do quadro.')).toBeVisible()
  await button(page, 'Executar os 5 casos').click()
  await expect(page.locator('.case-status')).toHaveText(['2/2', '2/2', '2/2', '2/2', '2/2'])
  await button(page, /Imagem e laudo/).click()
  await expect(page.getByText('Confere', { exact: true })).toHaveCount(2)
  if (process.env.LIMIAR_REVIEW === '1')
    await page.screenshot({ path: '.impeccable/review/multimodal-test.png' })
  await page.getByText('Inspecionar execução').click()
  await button(page, 'Google').click()
  const payload = JSON.parse(
    (await page.getByRole('region', { name: 'Formato do Google' }).textContent()) || 'null',
  )
  expect(payload.input.map((entry: { type: string }) => entry.type)).toEqual(['text', 'image', 'document'])
  await button(page, 'Abrir no editor').click()
  await expect(page.getByLabel('Entrada compartilhada')).toHaveValue(/placa triangular/)
  await expect(page.locator('.file')).toHaveCount(2)
  expect(errors).toEqual([])
})
