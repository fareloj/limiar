import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { openDesktop, button } from './desktop'

async function checkOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const items = [
      document.documentElement,
      ...document.querySelectorAll<HTMLElement>(
        '.pane,.toolbar,.workspace,nav,.question,.single-pane,.compose,.compare-row,.dialog-actions,.result-title,.levels,.thread,.text-compare-thread,.llm-scroll,.model-picker,.app-header,.app-header .shell',
      ),
    ]
    return items
      .filter((el) => el.scrollWidth > el.clientWidth + 2)
      .map((el) => [el.className || 'html', el.scrollWidth - el.clientWidth])
  })
  expect.soft(overflow, 'Largura ' + page.viewportSize()?.width).toEqual([])
}

test('painéis iniciais em janelas grandes e pequenas', async ({ page }) => {
  await openDesktop(page)
  for (const [width, height] of [
    [1440, 900],
    [1360, 860],
    [1280, 800],
    [1280, 720],
    [1366, 768],
    [1100, 650],
    [1024, 768],
    [930, 695],
    [802, 640],
    [720, 540],
    [390, 844],
    [360, 800],
    [320, 680],
  ]) {
    await page.setViewportSize({ width, height })
    const sizes = await page
      .locator('.pane')
      .evaluateAll((els) => els.map((el) => el.scrollHeight - el.clientHeight))
    const text = await page
      .getByLabel('Entrada compartilhada')
      .evaluate((el) => el.scrollHeight - el.clientHeight)
    console.log(width + '×' + height + ' → editor/resultado/entrada', [...sizes, text].join('/'))
    await checkOverflow(page)
    if (width >= 1000 && height >= 650)
      expect
        .soft(Math.max(...sizes, text), 'Cenário inicial completo em ' + width + '×' + height)
        .toBeLessThanOrEqual(2)
  }
})

test('ao abrir em janela estreita, prioriza perguntas e mostra o resultado da execução', async ({
  page,
}) => {
  await page.setViewportSize({ width: 720, height: 540 })
  await openDesktop(page)
  const alternatives = button(page, '3 alternativas')
  await expect(alternatives).toHaveAttribute('aria-expanded', 'false')
  await alternatives.click()
  await expect(page.getByLabel('Alternativa 1', { exact: true })).toBeVisible()
  await button(page, 'Executar').click()
  await expect(page.locator('.run-meta')).toBeInViewport()
  await checkOverflow(page)
})

test('contraste, rótulos e navegação acessível', async ({ page }) => {
  await openDesktop(page)
  for (const action of [
    null,
    /Chave da API/,
    'Comparar',
    'Executar 2 vezes',
    'Conversa',
    /exige atenção imediata/,
    'Enviar pergunta',
  ]) {
    if (action) await button(page, action).click()
    if (action === 'Executar 2 vezes')
      await expect(page.getByRole('combobox', { name: 'Execução A' })).toBeVisible()
    if (action === 'Enviar pergunta') await expect(page.locator('.chat-result')).toBeVisible()
    if (
      process.env.LIMIAR_REVIEW === '1' &&
      (action === 'Executar 2 vezes' || action === 'Enviar pergunta')
    ) {
      const screen = action === 'Executar 2 vezes' ? 'compare' : 'chat'
      await page.mouse.move(0, 0)
      await page.screenshot({ path: '.impeccable/review/' + screen + '-demo.png', animations: 'disabled' })
    }
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    const issues = result.violations.map((v) => ({
      id: v.id,
      count: v.nodes.length,
      first: v.nodes[0]?.target,
      message: v.nodes[0]?.failureSummary,
    }))
    expect.soft(issues, String(action)).toEqual([])
    if (action instanceof RegExp) await page.keyboard.press('Escape')
  }
})
test('nomes compridos, resultados, conversa e histórico em largura reduzida', async ({ page }) => {
  await openDesktop(page)
  await button(page, /Cenários ·/).click()
  await button(page, 'Renomear').click()
  await page.getByLabel('Nome do cenário').fill('Nome longo '.repeat(9))
  await button(page, 'Salvar').click()
  await page.getByLabel('Alternativa 1', { exact: true }).fill('A'.repeat(110))
  await page.getByLabel('ID da pergunta 1').fill('p'.repeat(64))
  await button(page, 'Executar').click()
  await expect(page.getByText('Execução 1', { exact: true })).toBeVisible()
  for (const width of [1280, 850, 720, 390, 320]) {
    await page.setViewportSize({ width, height: 720 })
    await checkOverflow(page)
  }
  await button(page, 'Comparar').click()
  await button(page, 'Executar novamente').click()
  await expect(page.getByRole('combobox', { name: 'Execução A' })).toBeVisible()
  for (const width of [390, 720, 850, 1280]) {
    await page.setViewportSize({ width, height: 720 })
    await checkOverflow(page)
  }
  await button(page, 'Conversa').click()
  await button(page, /Qual equipe/).click()
  await button(page, 'Enviar pergunta').click()
  await expect(page.locator('.sent')).toHaveCount(1)
  for (const width of [850, 720, 390, 320]) {
    await page.setViewportSize({ width, height: 720 })
    await checkOverflow(page)
  }
})

test('cabeçalho em pt-BR e inglês não estoura entre 851 e 1360px', async ({ page }) => {
  await openDesktop(page)
  const widths = [851, 901, 941, 981, 1100, 1181, 1201, 1321, 1360]
  for (const locale of ['pt-BR', 'en-US']) {
    if (locale === 'en-US') {
      await button(page, /^Idioma/).click()
      await page.getByRole('button', { name: 'English' }).click()
      await expect(button(page, 'Lab')).toBeVisible()
    }
    for (const height of [860, 720]) {
      for (const width of widths) {
        await page.setViewportSize({ width, height })
        await page.waitForTimeout(20)
        const state = await page.evaluate(() => {
          const shell = document.querySelector<HTMLElement>('.app-header .shell')!
          const shellRect = shell.getBoundingClientRect()
          const children = ['.brand', 'nav', '.header-actions'].map((selector) => {
            const rect = shell.querySelector(selector)!.getBoundingClientRect()
            return {
              selector,
              left: rect.left - shellRect.left,
              right: shellRect.right - rect.right,
            }
          })
          return {
            document: document.documentElement.scrollWidth - innerWidth,
            shell: shell.scrollWidth - shell.clientWidth,
            outside: children
              .filter((child) => child.left < -0.5 || child.right < -0.5)
              .map((child) => child.selector),
          }
        })
        expect(state.document, `${locale} ${width}x${height} documento`).toBeLessThanOrEqual(0)
        expect(state.shell, `${locale} ${width}x${height} shell`).toBeLessThanOrEqual(0)
        expect(state.outside, `${locale} ${width}x${height} filhos`).toEqual([])
      }
    }
  }
})
