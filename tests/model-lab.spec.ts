import { expect, test } from '@playwright/test'
import { button, openDesktop } from './desktop'

test('embeddings comparam trechos e permitem inspecionar o vetor selecionado', async ({ page }) => {
  await openDesktop(page)
  await button(page, 'Embeddings').click()
  await expect(page.getByRole('heading', { name: 'Embeddings' })).toBeVisible()
  await page.getByRole('combobox', { name: 'Dimensões', exact: true }).selectOption('1536')
  await button(page, 'Gerar embeddings').click()
  const result = page.getByRole('region', { name: 'Resultados de embeddings' })
  await expect(result).toContainText('1.536 dimensões')
  await expect(result.locator('ol li strong:first-child')).toHaveText(['Texto 1', 'Texto 3', 'Texto 2'])
  await button(page, 'Inspecionar vetor do texto 3').click()
  await expect(page.getByRole('combobox', { name: 'Vetor', exact: true })).toHaveValue('3')
  const vector = JSON.parse(
    (await page.getByRole('region', { name: 'Vetor completo' }).textContent()) || 'null',
  )
  expect(vector).toHaveLength(1536)
  expect(vector.slice(0, 2)).toEqual([1, 0.5])
  await page.getByLabel('Consulta', { exact: true }).fill('Outra pergunta')
  await expect(result).toContainText('Os textos ou as dimensões mudaram.')
  if (process.env.LIMIAR_REVIEW === '1') {
    await button(page, 'Ranking').click()
    await page.screenshot({ path: '.impeccable/review/embeddings-test.png' })
  }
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
