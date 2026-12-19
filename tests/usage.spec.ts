import { expect, test } from '@playwright/test'
import { button, openDesktop } from './desktop'

test('exibe medidores de uso do OpenCode Go, trata erro/tentativa e troca de idioma', async ({
  page,
}) => {
  await openDesktop(page)
  await page.evaluate(() => {
    const state = (
      window as unknown as {
        testUsage: {
          calls: number
          reply: {
            rolling: { status: string; percent: number; resetsAt: string }
            weekly: { status: string; percent: number; resetsAt: string }
            monthly: { status: string; percent: number; resetsAt: string }
          }
          error: string
        }
      }
    ).testUsage
    state.reply = {
      rolling: { status: 'ok', percent: 30, resetsAt: '2026-12-19T15:00:00.000Z' },
      weekly: { status: 'rate-limited', percent: 100, resetsAt: '2026-12-21T00:00:00.000Z' },
      monthly: { status: 'ok', percent: 50, resetsAt: '2027-01-01T00:00:00.000Z' },
    }
  })

  await button(page, /Chave/).click()
  const dialog = page.getByRole('dialog')
  const panel = dialog.getByRole('region', { name: 'Uso do OpenCode Go' })
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('progressbar', { name: 'Limite de 5 horas' })).toHaveAttribute(
    'aria-valuenow',
    '30',
  )
  await expect(panel.getByRole('progressbar', { name: 'Limite semanal' })).toHaveAttribute(
    'aria-valuenow',
    '100',
  )
  await expect(panel.getByRole('progressbar', { name: 'Limite mensal' })).toHaveAttribute(
    'aria-valuenow',
    '50',
  )
  await expect(panel).toContainText('Limite atingido')
  await expect(panel).toContainText('Reinicia em')

  // Erro + retry
  await page.evaluate(() => {
    const state = (
      window as unknown as { testUsage: { error: string; reply: { rolling: { percent: number } } } }
    ).testUsage
    state.error = 'HTTP 403 · Acesso negado.'
  })
  await button(page, 'Atualizar uso').click()
  await expect(panel.getByRole('alert')).toContainText('HTTP 403')

  await page.evaluate(() => {
    const state = (
      window as unknown as { testUsage: { error: string; reply: { rolling: { percent: number } } } }
    ).testUsage
    state.error = ''
    state.reply.rolling.percent = 45
  })
  await button(page, 'Tentar novamente').click()
  await expect(panel.getByRole('alert')).toHaveCount(0)
  await expect(panel.getByRole('progressbar', { name: 'Limite de 5 horas' })).toHaveAttribute(
    'aria-valuenow',
    '45',
  )
  await button(page, 'Concluir').click()

  // Troca de idioma mantém medidores localizados
  await button(page, /^Idioma/).click()
  await page.getByRole('button', { name: 'English' }).click()
  await button(page, /API key/).click()
  const enPanel = page.getByRole('dialog').getByRole('region', { name: 'OpenCode Go usage' })
  await expect(enPanel.getByRole('progressbar', { name: '5-hour limit' })).toHaveAttribute(
    'aria-valuenow',
    '45',
  )
  await expect(enPanel).toContainText('Rate limited')
  await expect(enPanel).toContainText('Resets ')
})

test('exibe franquia e tabela informadas pelo provedor nos resultados sem inventar custo zero', async ({
  page,
}) => {
  await openDesktop(page)
  await page.evaluate(() => {
    const state = (
      window as unknown as {
        testUsage: { billing: { cost?: number; list_cost?: number; allowance?: number; billing_source?: string } | null }
      }
    ).testUsage
    state.billing = {
      cost: 0,
      billing_source: 'go',
      allowance: 0.0004,
      list_cost: 0.0008,
    }
  })

  await button(page, 'Executar').click()
  await expect(page.locator('.run-meta')).toContainText('franquia Go')
  await expect(page.locator('.run-meta')).toContainText('tabela')
  await expect(page.locator('.run-meta')).not.toContainText('custo')

  await button(page, 'Comparar').click()
  await button(page, 'Executar novamente').click()
  await expect(page.locator('.compare-billing').first()).toContainText('franquia Go')
})
