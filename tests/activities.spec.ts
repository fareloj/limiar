import { expect, test } from '@playwright/test'
import { button, openDesktop } from './desktop'

test('LLM usa a chave existente, preserva o histórico por cenário e troca de modelo', async ({ page }) => {
  await openDesktop(page)
  await button(page, 'Conversa').click()
  await button(page, 'LLM').click()
  const log = page.getByRole('log', { name: 'Mensagens da LLM' })
  const input = page.getByLabel('Mensagem para a LLM')
  await input.fill('Olá')
  await input.press('Enter')
  await expect(log).toContainText('glm-5.3-flash recebeu 1 mensagens. Olá')
  await page.getByLabel('Modelo da conversa').selectOption('kimi-k3')
  await page.getByLabel('Incluir texto do cenário').check()
  await input.fill('Resuma')
  await button(page, 'Enviar mensagem').click()
  await expect(log).toContainText('kimi-k3 recebeu 3 mensagens.')
  await expect(log).toContainText('Contexto do cenário:')
  await button(page, 'Decisões').click()
  await expect(log).toHaveCount(0)
  await button(page, 'LLM').click()
  await expect(log.locator('.llm-reply')).toHaveCount(2)
  const sessions = () =>
    page.evaluate(() => (window as unknown as { testTextSessions: string[] }).testTextSessions)
  const [first, second] = await sessions()
  expect(first).toMatch(/^[0-9a-f-]{36}$/)
  expect(second).toBe(first)
  await button(page, 'Nova conversa de texto').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Nova conversa de texto' }).click()
  await input.fill('Novo teste')
  await button(page, 'Enviar mensagem').click()
  await expect(log.locator('.llm-reply')).toHaveCount(1)
  expect((await sessions())[2]).not.toBe(first)
  if (process.env.LIMIAR_REVIEW === '1') await page.screenshot({ path: '.impeccable/review/llm-test.png' })
})

test('Fuga usa WASD e mostra a rota escolhida pelo Gemini', async ({ page }) => {
  await openDesktop(page)
  await button(page, 'Jogos').click()
  await button(page, 'Iniciar fuga').click()
  const player = page.locator('.arena .player-piece')
  const start = await player.evaluate((el) =>
    Array.from(el.parentElement!.parentElement!.children).indexOf(el.parentElement!),
  )
  await page.keyboard.press('d')
  await expect
    .poll(() =>
      player.evaluate((el) =>
        Array.from(el.parentElement!.parentElement!.children).indexOf(el.parentElement!),
      ),
    )
    .toBe(start + 1)
  await expect(page.getByRole('region', { name: 'Última decisão do Gemini' })).toContainText('Perseguir')
  await button(page, 'Pausar').click()
  await expect(page.getByText('Fuga pausada')).toBeVisible()
  if (process.env.LIMIAR_REVIEW === '1') await page.screenshot({ path: '.impeccable/review/fuga-test.png' })
  await page.getByText('Inspecionar jogada').click()
  await expect(page.getByRole('region', { name: 'Requisição da jogada' })).toContainText(
    'gemini-decision-2',
  )
})

test('Gemini joga somente casas livres no Três em linha e o tabuleiro reconhece vitória', async ({
  page,
}) => {
  await openDesktop(page)
  await button(page, 'Jogos').click()
  await button(page, 'Três em linha').click()
  const board = page.getByRole('group', { name: 'Tabuleiro de três em linha' })
  await button(page, 'Casa 7 · livre').click()
  await expect(button(page, 'Casa 1 · O')).toBeDisabled()
  await button(page, 'Casa 8 · livre').click()
  await expect(button(page, 'Casa 2 · O')).toBeDisabled()
  await button(page, 'Casa 9 · livre').click()
  await expect(page.getByText('Você venceu!')).toBeVisible()
  await expect(board.locator('.opponent')).toHaveCount(2)
  if (process.env.LIMIAR_REVIEW === '1') {
    await page.setViewportSize({ width: 720, height: 540 })
    await page.screenshot({ path: '.impeccable/review/tres-test.png' })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(720)
  }
  await button(page, 'Novo jogo').click()
  await expect(board.getByRole('button', { name: /livre/ })).toHaveCount(9)
  await button(page, 'Voltar ao editor').click()
  await expect(page.getByLabel('Entrada compartilhada')).toBeVisible()
})
