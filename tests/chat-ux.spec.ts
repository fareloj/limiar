import { expect, test, type Page } from '@playwright/test'
import { button, openDesktop } from './desktop'

const longReply = Array.from(
  { length: 18 },
  (_, index) => `Parágrafo ${index + 1} com **destaque** e \`código\` para testar a rolagem interna do card.`,
).join('\n\n')

async function setTextReplies(page: Page, replies: Record<string, string>) {
  await page.evaluate((map) => {
    const control = (
      window as unknown as { testCompareControl: { textReplies: Record<string, string> } }
    ).testCompareControl
    Object.assign(control.textReplies, map)
  }, replies)
}

async function openCompare(page: Page) {
  await button(page, 'Conversa').click()
  await button(page, 'LLM').click()
  await button(page, 'Comparar modelos').click()
}

test('Conversa LLM tem um seletor autoritativo por modo e estado vazio estável', async ({ page }) => {
  await openDesktop(page)
  await button(page, 'Conversa').click()
  await button(page, 'LLM').click()
  await expect(page.locator('.toolbar .model')).toHaveCount(1)
  await expect(page.locator('.toolbar .text-model')).toHaveCount(1)
  await expect(button(page, 'Modelos de conversa')).toBeVisible()

  await button(page, 'Comparar modelos').click()
  await expect(page.locator('.toolbar .model')).toHaveCount(0)
  await expect(page.locator('.toolbar .text-model')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Modelos de conversa', exact: true })).toHaveCount(0)
  const buttonA = button(page, /Trocar Modelo A · DeepSeek V4\.1 Flash 1214/)
  const buttonB = button(page, /Trocar Modelo B · Kimi K3\.1 Pro/)
  await expect(buttonA).toHaveAttribute('aria-haspopup', 'dialog')
  await expect(buttonB).toHaveAttribute('aria-haspopup', 'dialog')
  await expect(buttonA).toHaveAttribute('title', 'Trocar Modelo A · DeepSeek V4.1 Flash 1214')
  await expect(buttonA).toContainText('Chat Completions')
  await expect(buttonB).toContainText('Chat Completions')
  await expect(page.locator('.text-compare-thread .blank')).toBeVisible()

  for (const [width, height] of [
    [1360, 860],
    [720, 540],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(page.locator('.text-compare-thread .blank')).toBeVisible()
    const state = await page.evaluate(() => {
      const thread = document.querySelector<HTMLElement>('.text-compare-thread')!
      return {
        overflow: getComputedStyle(thread).overflowY,
        maxHeight: getComputedStyle(thread).maxHeight,
        pageOverflow: document.documentElement.scrollWidth - innerWidth,
      }
    })
    if (width <= 820) {
      expect(state.overflow).toBe('visible')
      expect(state.maxHeight).toBe('none')
    } else {
      expect(state.overflow).toBe('hidden')
    }
    expect(state.pageOverflow).toBeLessThanOrEqual(0)
  }

  await page.setViewportSize({ width: 1360, height: 860 })
  await button(page, 'Individual').click()
  await expect(page.locator('.toolbar .model')).toHaveCount(1)
  await expect(button(page, 'Modelos de conversa')).toBeVisible()
  await button(page, 'Decisões').click()
  await expect(page.locator('.toolbar .model')).toHaveCount(1)
})

test('Comparar A/B rola por card, alinha cabeçalhos, reseta scroll e limpa a conversa', async ({
  page,
}) => {
  await openDesktop(page)
  await page.evaluate(() => {
    const state = (
      window as unknown as {
        testUsage: {
          billing: { cost?: number; allowance?: number; list_cost?: number; billing_source?: string } | null
        }
      }
    ).testUsage
    state.billing = { cost: 0, billing_source: 'go', allowance: 0.0005, list_cost: 0.0006 }
  })
  await setTextReplies(page, {
    'deepseek-v4.1-flash': 'Resposta **curta** de A.',
    'claude-haiku-5-5': longReply,
  })
  await openCompare(page)
  await button(page, /Trocar Modelo B · Kimi K3\.1 Pro/).click()
  await page.getByRole('dialog').locator('[data-model="claude-haiku-5-5"]').click()
  const input = page.getByLabel('Mensagem para a LLM')
  await input.fill('Compare as respostas')
  await button(page, 'Comparar A vs B').click()
  await button(page, 'Executar A vs B').click()
  const cardA = page.locator('[data-slot="A"]')
  const cardB = page.locator('[data-slot="B"]')
  await expect(cardA.locator('.llm-markdown strong')).toHaveText('curta')
  await expect(cardB).toContainText('Parágrafo 18')
  await expect(cardA).toContainText('Chat Completions')
  await expect(cardB).toContainText('Messages')
  await expect(cardB).toContainText('franquia Go')

  const styles = await page.evaluate(() => {
    const read = (slot: string) => {
      const card = getComputedStyle(document.querySelector(`[data-slot="${slot}"]`)!)
      return {
        marginBottom: card.marginBottom,
        borderTopWidth: card.borderTopWidth,
        borderBottomWidth: card.borderBottomWidth,
        borderLeftStyle: card.borderLeftStyle,
        borderLeftWidth: card.borderLeftWidth,
        borderRadius: card.borderRadius,
        backgroundColor: card.backgroundColor,
        paddingLeft: card.paddingLeft,
        paddingRight: card.paddingRight,
      }
    }
    return { a: read('A'), b: read('B') }
  })
  expect(styles.a).toMatchObject({
    marginBottom: '0px',
    borderTopWidth: '0px',
    borderBottomWidth: '0px',
    borderRadius: '0px',
    backgroundColor: 'rgba(0, 0, 0, 0)',
    paddingLeft: '0px',
    paddingRight: '20px',
  })
  expect(styles.b).toMatchObject({
    borderLeftStyle: 'solid',
    borderLeftWidth: '1px',
    paddingLeft: '20px',
    paddingRight: '0px',
  })

  for (const [width, height] of [
    [1360, 860],
    [1024, 768],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(50)
    const metrics = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
      const scroll = (slot: string) =>
        document.querySelector<HTMLElement>(`[data-slot="${slot}"] .llm-scroll`)!
      const a = scroll('A')
      const b = scroll('B')
      const cardA = box('[data-slot="A"]')
      const cardB = box('[data-slot="B"]')
      const thread = box('.text-compare-thread')
      const identityA = box('[data-slot="A"] .llm-identity')
      const identityB = box('[data-slot="B"] .llm-identity')
      const metaA = box('[data-slot="A"] .llm-meta')
      const metaB = box('[data-slot="B"] .llm-meta')
      return {
        threadOverflow: getComputedStyle(document.querySelector('.text-compare-thread')!).overflowY,
        aScroll: a.scrollHeight - a.clientHeight,
        bScroll: b.scrollHeight - b.clientHeight,
        cardBottom: Math.max(cardA.bottom, cardB.bottom),
        threadBottom: thread.bottom,
        topDiff: Math.abs(a.getBoundingClientRect().top - b.getBoundingClientRect().top),
        identityDiff: Math.abs(identityA.height - identityB.height),
        metaDiff: Math.abs(metaA.height - metaB.height),
        pageOverflow: document.documentElement.scrollWidth - innerWidth,
      }
    })
    expect(metrics.threadOverflow, `${width} thread`).toBe('hidden')
    expect(metrics.aScroll, `${width} A scroll`).toBeLessThanOrEqual(1)
    expect(metrics.bScroll, `${width} B scroll`).toBeGreaterThan(0)
    expect(metrics.cardBottom, `${width} card bottom`).toBeLessThanOrEqual(metrics.threadBottom + 1)
    expect(metrics.topDiff, `${width} card body top`).toBeLessThanOrEqual(1)
    expect(metrics.identityDiff, `${width} identity height`).toBeLessThanOrEqual(1)
    expect(metrics.metaDiff, `${width} meta height`).toBeLessThanOrEqual(1)
    expect(metrics.pageOverflow, `${width} page overflow`).toBeLessThanOrEqual(0)
  }
  await page.setViewportSize({ width: 1360, height: 860 })

  const scrollB = cardB.locator('.llm-scroll')
  await expect(scrollB).toHaveAttribute('role', 'region')
  await expect(scrollB).toHaveAttribute('aria-label', 'Resposta do Modelo B · Claude Haiku 5.5')
  await expect(scrollB).toHaveAttribute('tabindex', '0')
  await scrollB.focus()
  await expect(scrollB).toBeFocused()

  await scrollB.evaluate((element) => {
    element.scrollTop = element.scrollHeight
  })
  await input.fill('Segunda comparação')
  await button(page, 'Comparar A vs B').click()
  await button(page, 'Executar A vs B').click()
  await expect(cardB).toContainText('Parágrafo 18')
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('.llm-scroll')].map((el) => el.scrollTop),
      ),
    )
    .toEqual([0, 0])

  await button(page, 'Nova conversa de texto').click()
  const confirm = page.getByRole('dialog')
  await expect(confirm).toContainText('resultado da comparação')
  await confirm.getByRole('button', { name: 'Nova conversa de texto' }).click()
  await expect(page.locator('.text-compare-thread .blank')).toBeVisible()
  await expect(page.locator('.text-compare-card')).toHaveCount(0)
  await button(page, 'Individual').click()
  await expect(page.locator('.thread .blank')).toBeVisible()
  await expect(page.locator('.llm-reply')).toHaveCount(0)
  await expect(button(page, 'Nova conversa de texto')).toBeDisabled()

  await button(page, /^Idioma/).click()
  await page.getByRole('button', { name: 'English' }).click()
  await button(page, 'Compare models').click()
  await expect(button(page, /Change Model B · Claude Haiku 5\.5/)).toBeVisible()
  await expect(button(page, /Change Model A · DeepSeek V4\.1 Flash 1214/)).toBeVisible()
})

test('Comparar A/B para em B preservando a resposta de A', async ({ page }) => {
  await openDesktop(page)
  await setTextReplies(page, { 'deepseek-v4.1-flash': 'Resposta **A** preservada.' })
  await openCompare(page)
  await page.evaluate(() => {
    const control = (
      window as unknown as { testCompareControl: { pauseOnTextModel: string } }
    ).testCompareControl
    control.pauseOnTextModel = 'kimi-k3.1-pro'
  })
  const input = page.getByLabel('Mensagem para a LLM')
  await input.fill('Pare em B')
  await button(page, 'Comparar A vs B').click()
  await button(page, 'Executar A vs B').click()
  const cardA = page.locator('[data-slot="A"]')
  const cardB = page.locator('[data-slot="B"]')
  await expect(cardA.locator('.llm-markdown strong')).toHaveText('A')
  await button(page, 'Parar').click()
  await expect(cardB.getByRole('status')).toHaveText('Interrompido antes de concluir.')
  await expect(cardA).toContainText('Resposta A preservada.')
  await expect(button(page, 'Comparar A vs B')).toBeVisible()
})

test('Comparar A/B no empilhado não tem scroller interno por card', async ({ page }) => {
  await openDesktop(page)
  await setTextReplies(page, {
    'deepseek-v4.1-flash': 'Resposta **curta** de A.',
    'kimi-k3.1-pro': longReply,
  })
  await page.setViewportSize({ width: 720, height: 540 })
  await openCompare(page)
  const input = page.getByLabel('Mensagem para a LLM')
  await input.fill('Empilhado')
  await button(page, 'Comparar A vs B').click()
  await button(page, 'Executar A vs B').click()
  await expect(page.locator('[data-slot="B"]')).toContainText('Parágrafo 18')
  for (const [width, height] of [
    [720, 540],
    [810, 700],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(50)
    const state = await page.evaluate(() => {
      const thread = document.querySelector<HTMLElement>('.text-compare-thread')!
      const cards = [...document.querySelectorAll<HTMLElement>('.text-compare-card')]
      const scrolls = [...document.querySelectorAll<HTMLElement>('.llm-scroll')]
      const cardsBox = cards.map((card) => card.getBoundingClientRect())
      return {
        pageOverflow: document.documentElement.scrollWidth - innerWidth,
        columns: getComputedStyle(document.querySelector('.text-compare-grid')!).gridTemplateColumns,
        threadOverflow: getComputedStyle(thread).overflowY,
        threadMaxHeight: getComputedStyle(thread).maxHeight,
        stackGap: cardsBox[1].top - cardsBox[0].bottom,
        internalScroll: scrolls.map((el) => el.scrollHeight - el.clientHeight),
        scrollOverflow: scrolls.map((el) => getComputedStyle(el).overflowY),
        tabindex: scrolls.map((el) => el.getAttribute('tabindex')),
      }
    })
    expect(state.pageOverflow, `${width} page`).toBeLessThanOrEqual(0)
    expect(state.columns.split(' ')).toHaveLength(1)
    expect(state.threadOverflow).toBe('visible')
    expect(state.threadMaxHeight).toBe('none')
    expect(state.stackGap).toBeGreaterThanOrEqual(0)
    expect(Math.max(...state.internalScroll)).toBeLessThanOrEqual(1)
    expect(state.scrollOverflow.every((value) => value === 'visible')).toBe(true)
    expect(state.tabindex).toEqual(['0', '0'])
  }
})

test('Comparar A/B mantém o alinhamento com nomes longos e em inglês', async ({ page }) => {
  await openDesktop(page)
  await page.evaluate(() => {
    const state = (
      window as unknown as {
        testChatCatalog: { response: { models: Array<{ id: string; name: string }> } }
      }
    ).testChatCatalog
    const names: Record<string, string> = {
      'deepseek-v4.1-flash': 'DeepSeek V4.1 Flash 1214 Extended Evaluation Preview',
      'claude-haiku-5-5': 'Claude Haiku 5.5 Extended Evaluation Preview',
    }
    for (const model of state.response.models) {
      if (names[model.id]) model.name = names[model.id]
    }
  })
  await setTextReplies(page, {
    'deepseek-v4.1-flash': 'Resposta **A**.',
    'claude-haiku-5-5': longReply,
  })
  await button(page, 'Conversa').click()
  await button(page, 'LLM').click()
  await button(page, 'Modelos de conversa').click()
  await expect(page.getByRole('dialog').locator('.model-card')).toHaveCount(5)
  await button(page, 'Concluir').click()
  await button(page, 'Comparar modelos').click()
  await button(page, /Trocar Modelo B · Kimi K3\.1 Pro/).click()
  await page.getByRole('dialog').locator('[data-model="claude-haiku-5-5"]').click()
  const input = page.getByLabel('Mensagem para a LLM')
  await input.fill('Nomes longos')
  await button(page, 'Comparar A vs B').click()
  await button(page, 'Executar A vs B').click()
  await expect(page.locator('[data-slot="B"]')).toContainText('Extended Evaluation Preview')

  const measure = () =>
    page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
      const a = box('[data-slot="A"] .llm-scroll')
      const b = box('[data-slot="B"] .llm-scroll')
      return {
        topDiff: Math.abs(a.top - b.top),
        pageOverflow: document.documentElement.scrollWidth - innerWidth,
        cardBottom: Math.max(box('[data-slot="A"]').bottom, box('[data-slot="B"]').bottom),
        threadBottom: box('.text-compare-thread').bottom,
      }
    })
  for (const [width, height] of [
    [1360, 860],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(50)
    const metrics = await measure()
    expect(metrics.topDiff, `${width} long names`).toBeLessThanOrEqual(1)
    expect(metrics.pageOverflow, `${width} long names`).toBeLessThanOrEqual(0)
    expect(metrics.cardBottom, `${width} long names`).toBeLessThanOrEqual(metrics.threadBottom + 1)
  }

  await button(page, /^Idioma/).click()
  await page.getByRole('button', { name: 'English' }).click()
  await expect(button(page, /Change Model B · Claude Haiku 5\.5 Extended Evaluation Preview/)).toBeVisible()
  await expect(page.locator('[data-slot="A"] .llm-scroll')).toHaveAttribute(
    'aria-label',
    'Model A reply · DeepSeek V4.1 Flash 1214 Extended Evaluation Preview',
  )
  for (const [width, height] of [
    [1360, 860],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(50)
    const metrics = await measure()
    expect(metrics.topDiff, `${width} EN long names`).toBeLessThanOrEqual(1)
    expect(metrics.pageOverflow, `${width} EN long names`).toBeLessThanOrEqual(0)
  }
})

test('Picker de conversa em 720×540 e 1360×860: um scroller, rodapé visível e título equilibrado', async ({
  page,
}) => {
  await page.setViewportSize({ width: 720, height: 540 })
  await openDesktop(page)
  await button(page, 'Conversa').click()
  await button(page, 'LLM').click()
  await button(page, 'Modelos de conversa').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toHaveClass(/model-picker-dialog/)
  await expect(dialog.locator('.model-picker .model-card')).toHaveCount(5)

  const metrics = await page.evaluate(() => {
    const dialog = document.querySelector<HTMLElement>('dialog[open]')!
    const grid = dialog.querySelector<HTMLElement>('.model-cards.chat-cards')!
    const dialogRect = dialog.getBoundingClientRect()
    const actions = [...dialog.querySelectorAll<HTMLElement>('.dialog-actions button')].map(
      (item) => item.getBoundingClientRect(),
    )
    const cards = [...grid.querySelectorAll<HTMLElement>('.model-card')].map((card) => ({
      scrollHeight: card.scrollHeight,
      clientHeight: card.clientHeight,
      overflow: getComputedStyle(card).overflowY,
    }))
    const scrollers = [dialog, ...dialog.querySelectorAll<HTMLElement>('*')]
      .filter((element) => element.scrollHeight > element.clientHeight + 1)
      .map((element) => element.className)
    return {
      dialogScroll: dialog.scrollHeight - dialog.clientHeight,
      gridScroll: grid.scrollHeight - grid.clientHeight,
      gridOverflow: getComputedStyle(grid).overflowY,
      alignContent: getComputedStyle(grid).alignContent,
      gridAutoRows: getComputedStyle(grid).gridAutoRows,
      gridPaddingTop: Number.parseFloat(getComputedStyle(grid).paddingTop),
      actionsInside: actions.every(
        (rect) =>
          rect.left >= dialogRect.left - 1 &&
          rect.right <= dialogRect.right + 1 &&
          rect.top >= dialogRect.top - 1 &&
          rect.bottom <= dialogRect.bottom + 1,
      ),
      actionsVisible: actions.every(
        (rect) => rect.top >= 0 && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth,
      ),
      cards,
      scrollers,
      priceHasPeak: dialog.querySelector('.chat-card-price .peak-badge') !== null,
      tagCount: grid.querySelectorAll('.chat-card-tags').length,
      peakInTags: grid.querySelectorAll('.chat-card-tags .peak-badge').length,
    }
  })
  expect(metrics.dialogScroll).toBeLessThanOrEqual(1)
  expect(metrics.gridScroll).toBeGreaterThan(0)
  expect(metrics.gridOverflow).toBe('auto')
  expect(metrics.alignContent).toBe('start')
  expect(metrics.gridAutoRows).toBe('max-content')
  expect(metrics.gridPaddingTop).toBeGreaterThanOrEqual(5)
  expect(metrics.actionsInside).toBe(true)
  expect(metrics.actionsVisible).toBe(true)
  expect(metrics.cards.every((card) => card.scrollHeight <= card.clientHeight + 1)).toBe(true)
  expect(metrics.cards.every((card) => card.overflow === 'visible')).toBe(true)
  expect(metrics.scrollers).toEqual(['model-cards chat-cards'])
  expect(metrics.priceHasPeak).toBe(false)
  expect(metrics.tagCount).toBe(5)
  expect(metrics.peakInTags).toBe(1)

  const search = dialog.getByLabel('Pesquisar modelos de conversa')
  await search.focus()
  await expect
    .poll(() => dialog.locator('.catalog-search').evaluate((el) => getComputedStyle(el).boxShadow))
    .not.toBe('none')

  const titleLines = await dialog
    .locator('[data-model="deepseek-v4.1-flash"] .row strong')
    .evaluate((element) => {
      const range = document.createRange()
      range.selectNodeContents(element)
      return [...range.getClientRects()].map((rect) => ({
        top: rect.top,
        width: rect.width,
      }))
    })
  expect(titleLines.length).toBeGreaterThanOrEqual(2)
  const widths = titleLines.map((line) => line.width)
  expect(Math.min(...widths) / Math.max(...widths)).toBeGreaterThan(0.5)
  expect(new Set(titleLines.map((line) => Math.round(line.top))).size).toBeGreaterThanOrEqual(2)

  await button(page, 'Concluir').click()
  await page.setViewportSize({ width: 1360, height: 860 })
  await button(page, 'Modelos de conversa').click()
  const wideDialog = page.getByRole('dialog')
  await expect(wideDialog.locator('.model-card')).toHaveCount(5)
  const wideMetrics = await page.evaluate(() => {
    const dialog = document.querySelector<HTMLElement>('dialog[open]')!
    const cards = [...dialog.querySelectorAll<HTMLElement>('.model-card')].map((card) =>
      card.getBoundingClientRect(),
    )
    const grid = dialog.querySelector<HTMLElement>('.model-cards.chat-cards')!
    const footer = dialog.querySelector<HTMLElement>('.dialog-actions')!
    const dialogRect = dialog.getBoundingClientRect()
    return {
      dialogScroll: dialog.scrollHeight - dialog.clientHeight,
      gridScroll: grid.scrollHeight - grid.clientHeight,
      footerInside: footer.getBoundingClientRect().bottom <= dialogRect.bottom + 1,
      firstRowSameHeight: Math.abs(cards[0].height - cards[1].height) <= 1,
      firstRowSameTop: Math.abs(cards[0].top - cards[1].top) <= 1,
    }
  })
  expect(wideMetrics.dialogScroll).toBeLessThanOrEqual(1)
  expect(wideMetrics.gridScroll).toBeLessThanOrEqual(1)
  expect(wideMetrics.footerInside).toBe(true)
  expect(wideMetrics.firstRowSameHeight).toBe(true)
  expect(wideMetrics.firstRowSameTop).toBe(true)
  await button(page, 'Concluir').click()
})
