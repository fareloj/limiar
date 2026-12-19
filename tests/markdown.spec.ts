import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { button, openDesktop } from './desktop'

const richReply = `Resumo em **Markdown** com *ênfase* e \`código\`.

## Diagnóstico
1. Confirme os lançamentos
2. Abra o chamado
- Item **um**
- Item *dois*

### Próximos passos
> Não prometa prazo.

\`\`\`text
${'linha-muito-longa-'.repeat(36)}
\`\`\`

[Painel de atendimento](https://example.com/chamados) e ![texto alternativo](https://example.com/img.png)`

const adversarialReply = `<script>window.__xss = 1</script>
<img src=x onerror="window.__xss = 2">
<b>html cru</b>
[x](javascript:window.__xss = 3)
[y](data:text/html,<script>window.__xss = 4</script>)

![alt seguro](https://example.com/pixel.png)`

async function setTextReplies(page: Parameters<typeof openDesktop>[0], replies: Record<string, string>) {
  await page.evaluate((map) => {
    const control = (
      window as unknown as { testCompareControl: { textReplies: Record<string, string> } }
    ).testCompareControl
    Object.assign(control.textReplies, map)
  }, replies)
}

async function expectNoAxeViolations(page: Parameters<typeof openDesktop>[0]) {
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations.map((violation) => violation.id)).toEqual([])
}

test('Markdown renderiza com segurança no Individual', async ({ page }) => {
  await openDesktop(page)
  await setTextReplies(page, { 'glm-5.3-flash': richReply })
  await button(page, 'Conversa').click()
  await button(page, 'LLM').click()
  const input = page.getByLabel('Mensagem para a LLM')
  await input.fill('Mostre um resumo em Markdown')
  await input.press('Enter')

  const markdown = page.locator('.llm-reply .llm-markdown')
  await expect(markdown).toContainText('Resumo em Markdown')
  await expect(markdown.locator('strong').first()).toHaveText('Markdown')
  await expect(markdown.locator('strong').first()).toHaveCSS('font-weight', '655')
  await expect(markdown.locator('em').first()).toHaveText('ênfase')
  await expect(markdown.locator('h3')).toHaveText('Diagnóstico')
  await expect(markdown.locator('h4')).toHaveText('Próximos passos')
  await expect(markdown.locator('h1, h2')).toHaveCount(0)
  await expect(markdown.locator('ol li')).toHaveCount(2)
  await expect(markdown.locator('ul li')).toHaveCount(2)
  await expect(markdown.locator('blockquote')).toContainText('Não prometa prazo.')
  await expect(markdown.locator('p code').first()).toHaveText('código')
  await expect(markdown).toContainText('texto alternativo')
  await expect(markdown.locator('img')).toHaveCount(0)

  const pre = markdown.locator('pre')
  await expect(pre).toHaveAttribute('tabindex', '0')
  await expect(pre).toHaveAttribute('role', 'region')
  await expect(pre).toHaveAttribute('aria-label', 'Bloco de código')
  await expect(pre.locator('code')).toContainText('linha-muito-longa-')
  await expect(pre).toHaveCSS('overflow-x', 'auto')
  await expect(pre).toHaveCSS('background-color', 'rgb(242, 245, 251)')

  const link = markdown.locator('a').first()
  await expect(link).toHaveAttribute('href', 'https://example.com/chamados')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(link).not.toHaveAttribute('target')
  await expect(link).not.toHaveAttribute('title')
  const prevented = await link.evaluate((element) => {
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    const aux = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 })
    return { click: !element.dispatchEvent(click), aux: !element.dispatchEvent(aux) }
  })
  expect(prevented).toEqual({ click: true, aux: true })
  const url = page.url()
  await link.click()
  expect(page.url()).toBe(url)

  const rendered = await markdown.innerText()
  expect(rendered).not.toContain('**')
  expect(rendered).not.toContain('`')
  expect(rendered).not.toContain('](http')
  const overflow = await page.evaluate(() => {
    const reply = document.querySelector('.llm-reply')!
    const code = document.querySelector('.llm-markdown pre')!
    return {
      document: document.documentElement.scrollWidth - innerWidth,
      reply: reply.scrollWidth - reply.clientWidth,
      preScrolls: code.scrollWidth > code.clientWidth,
    }
  })
  expect(overflow.document).toBeLessThanOrEqual(0)
  expect(overflow.reply).toBeLessThanOrEqual(2)
  expect(overflow.preScrolls).toBe(true)
  await expectNoAxeViolations(page)

  await setTextReplies(page, { 'glm-5.3-flash': adversarialReply })
  await input.fill('Teste adversarial')
  await input.press('Enter')
  const second = page.locator('.llm-reply .llm-markdown').nth(1)
  await expect(second).toContainText('html cru')
  await expect(second.locator('script, img, b')).toHaveCount(0)
  await expect(second.locator('a[href^="javascript"], a[href^="data"]')).toHaveCount(0)
  await expect(second).toContainText('<script>window.__xss = 1</script>')
  const xss = await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)
  expect(xss).toBeUndefined()
})

test('Markdown renderiza no Comparar A/B e os links continuam inertes', async ({ page }) => {
  await openDesktop(page)
  await setTextReplies(page, {
    'deepseek-v4.1-flash': 'Resposta **curta** com `código`.',
    'kimi-k3.1-pro':
      '## Encaminhamento\n\n- **Financeiro**\n- Suporte\n\n> Não prometa prazo.\n\n[Referência](https://example.com/ref)',
  })
  await button(page, 'Conversa').click()
  await button(page, 'LLM').click()
  await button(page, 'Comparar modelos').click()
  const input = page.getByLabel('Mensagem para a LLM')
  await input.fill('Compare as respostas')
  await button(page, 'Comparar A vs B').click()
  await button(page, 'Executar A vs B').click()
  const cardA = page.locator('[data-slot="A"]')
  const cardB = page.locator('[data-slot="B"]')
  await expect(cardA.locator('.llm-markdown strong')).toHaveText('curta')
  await expect(cardB.locator('.llm-markdown h3')).toHaveText('Encaminhamento')
  await expect(cardB.locator('.llm-markdown ul li')).toHaveCount(2)
  await expect(cardB.locator('.llm-markdown blockquote')).toContainText('Não prometa prazo.')
  const link = cardB.locator('.llm-markdown a')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(link).not.toHaveAttribute('target')
  const prevented = await link.evaluate((element) => {
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    const aux = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 })
    return { click: !element.dispatchEvent(click), aux: !element.dispatchEvent(aux) }
  })
  expect(prevented).toEqual({ click: true, aux: true })
  for (const card of [cardA, cardB]) {
    const text = await card.locator('.llm-markdown').innerText()
    expect(text).not.toContain('**')
    expect(text).not.toContain('](')
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
  await expectNoAxeViolations(page)
})
