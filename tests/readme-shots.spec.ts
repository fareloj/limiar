import { mkdir } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { button, openDesktop } from './desktop'

test.describe('README screenshots', () => {
  test.skip(!process.env.README_SHOTS, 'Set README_SHOTS=1 to regenerate README screenshots.')
  test.use({ locale: 'en-US' })

  test('Lab', async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 860 })
    await openDesktop(page)
    await expect(page.getByText('Demo · sample data')).toBeVisible()
    await mkdir('docs/screenshots', { recursive: true })
    await page.screenshot({ path: 'docs/screenshots/lab.png' })
  })

  test('Compare', async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 1020 })
    await openDesktop(page)
    await button(page, 'Compare').click()
    await button(page, /A Jev 1\.16/).click()
    await page.getByRole('dialog').locator('[data-model="gemini-decision-2"]').click()
    await button(page, 'Compare A vs B').click()
    const confirm = page.getByRole('dialog')
    await expect(confirm).toContainText('Gemini Decision 2')
    await expect(confirm).toContainText('GPT-6 Luna Decision')
    await button(page, 'Run A vs B').click()
    await expect(page.locator('.compare-head')).toContainText('Gemini Decision 2')
    await expect(page.locator('.compare-head')).toContainText('GPT-6 Luna Decision')
    await expect(page.locator('.compare-grid').first()).toBeVisible()
    await page.screenshot({ path: 'docs/screenshots/compare.png' })
  })

  test('Bench', async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 900 })
    await openDesktop(page)
    await button(page, 'Bench').click()
    await button(page, 'Run Bench').click()
    await button(page, 'Confirm run').click()
    await expect(button(page, 'Save as baseline')).toBeEnabled()
    await button(page, 'Save as baseline').click()
    await page.getByRole('combobox', { name: 'Bench model' }).click()
    await page.getByRole('option', { name: 'Jev 1.16', exact: true }).click()
    await button(page, 'Run Bench').click()
    await button(page, 'Confirm run').click()
    await expect(page.locator('.bench-totals.paired')).toBeVisible()
    await expect(page.locator('.toast')).toBeHidden({ timeout: 6000 })
    await page.screenshot({ path: 'docs/screenshots/bench.png' })
  })

  test('Embeddings', async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 860 })
    await openDesktop(page)
    await button(page, 'Embeddings').click()
    await page.getByRole('combobox', { name: 'Dimensions', exact: true }).click()
    await page.getByRole('option', { name: '1,536', exact: true }).click()
    await button(page, 'Generate embeddings').click()
    const result = page.getByRole('region', { name: 'Embedding results' })
    await expect(result).toContainText('1,536 dimensions')
    await expect(result.locator('.embedding-rank li')).toHaveCount(3)
    await page.screenshot({ path: 'docs/screenshots/embeddings.png' })
  })

  test('Docs', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1100 })
    await openDesktop(page)
    await button(page, 'Docs').click()
    const docs = page.getByRole('region', { name: 'Model documentation' })
    await expect(docs.getByRole('heading', { name: 'Limiar models' })).toBeVisible()
    await page.screenshot({ path: 'docs/screenshots/docs.png' })
  })
})
