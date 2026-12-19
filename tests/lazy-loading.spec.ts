import { expect, test, type Page } from '@playwright/test'
import { button, openDesktop } from './desktop'

const resources = (page: Page) =>
  page.evaluate(() =>
    performance.getEntriesByType('resource').map((entry) => entry.name),
  )

const moduleLoaded = (urls: string[], name: string) =>
  urls.some((url) => {
    const path = new URL(url).pathname
    return path.endsWith('/' + name + '.svelte') || new RegExp('/' + name + '-[^/]+\\.js$').test(path)
  })

test('baixa cada tela secundária só ao abrir e anuncia o carregamento', async ({ page }) => {
  await openDesktop(page)
  const initial = await resources(page)
  for (const name of ['Compare', 'Bench', 'Docs', 'Settings', 'AssistantPopup'])
    expect(moduleLoaded(initial, name), name).toBe(false)

  let delayed = false
  await page.route(/\/(?:src\/components\/Docs\.svelte|assets\/Docs-[^/]+\.js)/, async (route) => {
    delayed = true
    await new Promise((resolve) => setTimeout(resolve, 400))
    await route.continue()
  })
  await button(page, 'Docs').click()
  const loading = page.locator('main').getByRole('status')
  await expect(loading).toContainText('Aguarde…')
  await expect(loading).toHaveAttribute('aria-live', 'polite')
  await expect(page.getByRole('heading', { name: 'Modelos do Limiar' })).toBeVisible()
  expect(delayed).toBe(true)
  await expect(loading).toHaveCount(0)

  const afterDocs = await resources(page)
  expect(moduleLoaded(afterDocs, 'Docs')).toBe(true)
  expect(moduleLoaded(afterDocs, 'Compare')).toBe(false)

  await button(page, 'Comparar').click()
  await expect(page.getByRole('heading', { name: 'Comparar execuções' })).toBeVisible()
  expect(moduleLoaded(await resources(page), 'Compare')).toBe(true)

  await button(page, 'Laboratório').click()
  await expect(page.getByLabel('Entrada compartilhada')).toBeVisible()
  await button(page, 'Docs').click()
  await expect(page.getByRole('heading', { name: 'Modelos do Limiar' })).toBeVisible()
  await expect(page.locator('main').getByRole('status')).toHaveCount(0)
})

test('diálogos e ajuda carregam sob demanda e preservam o foco', async ({ page }) => {
  await openDesktop(page)
  const initial = await resources(page)
  expect(moduleLoaded(initial, 'Settings')).toBe(false)
  expect(moduleLoaded(initial, 'AssistantPopup')).toBe(false)

  await button(page, /Chave da API/).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  expect(moduleLoaded(await resources(page), 'Settings')).toBe(true)
  await button(page, 'Concluir').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  expect(moduleLoaded(await resources(page), 'AssistantPopup')).toBe(false)
  await button(page, 'Ajuda com IA').click()
  const help = page.getByRole('complementary', { name: 'Ajuda com IA' })
  await expect(help).toBeVisible()
  await expect(help.getByRole('textbox', { name: 'Mensagem para a ajuda com IA' })).toBeFocused()
  expect(moduleLoaded(await resources(page), 'AssistantPopup')).toBe(true)
  await page.keyboard.press('Escape')
  await expect(help).toHaveCount(0)
  await expect(button(page, 'Ajuda com IA')).toBeFocused()
})
