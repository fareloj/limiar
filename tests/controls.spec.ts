import { expect, test } from '@playwright/test'
import { button, openDesktop } from './desktop'

test('não há selects nativos e o controle customizado funciona por teclado', async ({ page }) => {
  await openDesktop(page)
  await expect(page.locator('select')).toHaveCount(0)

  const kind = page.getByRole('combobox', { name: 'Tipo de pergunta 1' })
  await expect(kind).toContainText('Escolha')
  await kind.click()
  const list = page.getByRole('listbox', { name: 'Tipo de pergunta 1' })
  await expect(list).toBeVisible()
  await page.getByRole('option', { name: 'Escala', exact: true }).click()
  await expect(kind).toContainText('Escala')
  await expect(page.getByText('Descreva todos os níveis')).toHaveCount(0)

  await button(page, 'Bancada').click()
  const model = page.getByRole('combobox', { name: 'Modelo da Bancada' })
  await expect(model).toContainText('Gemini Decision 2')
  await model.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('listbox', { name: 'Modelo da Bancada' })).toBeVisible()
  await expect(
    page.getByRole('option', { name: 'Gemini Decision 2 · OpenCode Go', exact: true }),
  ).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(model).toContainText('Gemini Decision 1 · OpenCode Go')
  await expect(model).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('listbox', { name: 'Modelo da Bancada' })).toBeHidden()
  await expect(model).toBeFocused()
  await expect(page.locator('select')).toHaveCount(0)
})
