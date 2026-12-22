import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { button, openDesktop } from './desktop'

test('Docs mostra todos os modelos com rankings e ordenação de decisão', async ({ page }) => {
  await openDesktop(page)
  await button(page, 'Docs').click()
  await expect(page.getByRole('heading', { name: 'Docs', exact: true })).toBeVisible()
  const docs = page.getByRole('region', { name: 'Documentação de modelos' })
  await expect(docs.getByRole('heading', { name: 'Modelos do Limiar' })).toBeVisible()

  const llms = docs.locator('section').filter({ has: page.getByRole('heading', { name: 'LLMs' }) })
  await expect(llms.locator('.docs-card:not(.docs-card-muted) .docs-card-title strong').first()).toHaveText(
    'Kimi K3.1 Pro',
  )
  await expect(llms.locator('.docs-card:not(.docs-card-muted)')).toHaveCount(15)
  await expect(llms.locator('.docs-card:not(.docs-card-muted)').first()).toContainText('43,1')
  await expect(llms).toContainText('Sem nota no AA Intelligence Index v5.1')
  const unscored = llms.locator('.docs-card-muted')
  await expect(unscored).toHaveCount(15)
  await expect(unscored.first()).toContainText('Sem nota')

  const embeddings = docs
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Embeddings' }) })
  await expect(embeddings.locator('.docs-card-title strong')).toHaveText([
    'Gemini Embedding 2',
    'Qwen3 Embedding 8B',
    'text-embedding-3-small',
  ])
  await expect(embeddings.locator('.docs-rank')).toHaveText(['#1', '#2', '#3'])
  await expect(embeddings).toContainText('768, 1.536 ou 3.072 dimensões')
  await expect(embeddings).toContainText('4.096 dimensões nativas')
  await expect(embeddings).toContainText('Modelos curados de decisão e embedding do OpenRouter')

  const decisions = docs
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Decisão' }) })
  const order = () => decisions.locator('.docs-card .docs-card-title strong')
  const fastest = decisions.getByRole('button', { name: 'Mais rápido → mais lento' })
  const quality = decisions.getByRole('button', { name: 'Melhor → pior' })
  await expect(order()).toHaveText([
    'Gemini Decision 2',
    'Gemini Decision 1',
    'GPT-6 Luna Decision',
    'Jev 1.16',
    'Jev 1.14',
  ])
  await expect(decisions.locator('.docs-rank')).toHaveText(['#1', '#2', '#3', '#4', '#5'])
  await expect(fastest).toHaveAttribute('aria-pressed', 'false')
  await fastest.click()
  await expect(fastest).toHaveAttribute('aria-pressed', 'true')
  await expect(order()).toHaveText([
    'Jev 1.16',
    'Jev 1.14',
    'Gemini Decision 2',
    'GPT-6 Luna Decision',
    'Gemini Decision 1',
  ])
  await expect(decisions.locator('.docs-rank')).toHaveText(['#1', '#2', '#3', '#4', '#5'])
  await expect(decisions.locator('.docs-card').first()).toContainText('239 ms')
  await expect(decisions.locator('.docs-card').last()).toContainText('405 ms')
  await expect(decisions).toContainText('não é um SLA oficial')
  await expect(decisions).toContainText('Modelos curados de decisão e embedding do OpenRouter')
  await quality.click()
  await expect(order().first()).toHaveText('Gemini Decision 2')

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

  for (const width of [1440, 720, 600, 390, 320]) {
    await page.setViewportSize({ width, height: 800 })
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
      .toBe(0)
  }
})
