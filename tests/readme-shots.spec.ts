import { mkdir } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { button, openDesktop } from './desktop'

test.describe('README screenshots', () => {
  test.skip(!process.env.README_SHOTS, 'Set README_SHOTS=1 to regenerate README screenshots.')

  test('Laboratório', async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 860 })
    await openDesktop(page)
    await expect(page.getByText('Demo · dados simulados')).toBeVisible()
    await mkdir('docs/screenshots', { recursive: true })
    await page.screenshot({ path: 'docs/screenshots/lab.png' })
  })

  test('Comparar', async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 1000 })
    await openDesktop(page)
    await button(page, 'Comparar').click()
    await button(page, 'Repetir e comparar').click()
    await button(page, 'Executar 3 vezes e comparar').click()
    await expect(page.locator('tbody tr')).toHaveCount(3)
    await expect(page.locator('.compare-grid').first()).toBeVisible()
    await page.screenshot({ path: 'docs/screenshots/compare.png' })
  })

  test('Bancada', async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 900 })
    await openDesktop(page)
    await button(page, 'Bancada').click()
    await button(page, 'Executar Bancada').click()
    await button(page, 'Confirmar execução').click()
    await expect(button(page, 'Salvar como baseline')).toBeEnabled()
    await button(page, 'Salvar como baseline').click()
    await page.getByRole('combobox', { name: 'Modelo da Bancada' }).click()
    await page.getByRole('option', { name: 'Jev 1.16', exact: true }).click()
    await button(page, 'Executar Bancada').click()
    await button(page, 'Confirmar execução').click()
    await expect(page.locator('.bench-totals.paired')).toBeVisible()
    await expect(page.locator('.toast')).toBeHidden({ timeout: 6000 })
    await page.screenshot({ path: 'docs/screenshots/bench.png' })
  })

  test('Embeddings', async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 860 })
    await openDesktop(page)
    await button(page, 'Embeddings').click()
    await page.getByRole('combobox', { name: 'Dimensões', exact: true }).click()
    await page.getByRole('option', { name: '1.536', exact: true }).click()
    await button(page, 'Gerar embeddings').click()
    const result = page.getByRole('region', { name: 'Resultados de embeddings' })
    await expect(result).toContainText('1.536 dimensões')
    await expect(result.locator('.embedding-rank li')).toHaveCount(3)
    await page.screenshot({ path: 'docs/screenshots/embeddings.png' })
  })

  test('Docs', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1120 })
    await openDesktop(page)
    await button(page, 'Docs').click()
    const docs = page.getByRole('region', { name: 'Documentação de modelos' })
    await expect(docs.getByRole('heading', { name: 'Modelos do Limiar' })).toBeVisible()
    await page.screenshot({ path: 'docs/screenshots/docs.png' })
  })
})
