import { beforeAll, describe, expect, it } from 'vitest'
import { loadLocale } from '../src/lib/i18n'
import {
  aggregateBilling,
  aggregateBillingSummary,
  billingSummary,
  formatResetTime,
  formatUsd,
  openRouterLimit,
  parseUsage,
  type OpenRouterKeyStatus,
} from '../src/lib/usage'

function openRouterStatus(
  overrides: Partial<OpenRouterKeyStatus> = {},
): OpenRouterKeyStatus {
  return {
    provider: 'openrouter',
    usage: 0,
    limit: null,
    limitRemaining: null,
    limitReset: null,
    usageDaily: null,
    usageWeekly: null,
    usageMonthly: null,
    isFreeTier: false,
    budgetResetsAt: null,
    ...overrides,
  }
}

beforeAll(async () => {
  await Promise.all([loadLocale('en'), loadLocale('pt-BR')])
})

describe('usage normalization and billing summaries', () => {
  it('normalizes System One, OpenAI, Anthropic, and embeddings usage payloads', () => {
    expect(parseUsage({ input_tokens: 89, output_tokens: 0 })).toEqual({
      inputTokens: 89,
      outputTokens: 0,
    })

    expect(
      parseUsage({
        total_input_tokens: 193,
        cost: 0,
        opencode: {
          billing_source: 'go',
          list_cost: 0.0004,
          allowance: 0.0004,
          tokens: { input: 193, output: 0, reasoning: 12, cache_read: 50 },
        },
      }),
    ).toEqual({
      inputTokens: 193,
      outputTokens: 0,
      reasoningTokens: 12,
      cacheReadTokens: 50,
      billingSource: 'go',
      cost: 0,
      listCost: 0.0004,
      allowance: 0.0004,
    })

    expect(parseUsage({ prompt_tokens: 120, completion_tokens: 45, total_tokens: 165 })).toEqual({
      inputTokens: 120,
      outputTokens: 45,
      totalTokens: 165,
    })

    expect(parseUsage({ prompt_tokens: 43 })).toEqual({ inputTokens: 43 })
    expect(parseUsage({ total_input_tokens: 10, total_output_tokens: 20 })).toEqual({
      inputTokens: 10,
      outputTokens: 20,
    })
  })

  it('handles negative zero, Go overage cost, and mixed Go + balance aggregation', () => {
    expect(formatUsd(-0, 'en')).toBe('$0.00')
    expect(
      billingSummary({ cost: 0.05, opencode: { billing_source: 'go', allowance: 0.01 } }, 'en'),
    ).toBe('Go allowance $0.01 · cost $0.05')
    expect(
      aggregateBillingSummary(
        [
          { opencode: { billing_source: 'go', allowance: 0.01 } },
          { cost: 0.5, opencode: { billing_source: 'balance' } },
        ],
        'en',
      ),
    ).toBe('Go allowance $0.01 · cost $0.50')
  })

  it('rejects negative, non-finite, and non-numeric values while preserving zero', () => {
    expect(
      parseUsage({
        input_tokens: -5,
        output_tokens: Number.NaN,
        total_tokens: Number.POSITIVE_INFINITY,
        cost: 0,
        opencode: { billing_source: '   ', list_cost: -1, allowance: '0.1' },
      }),
    ).toEqual({ cost: 0 })
    expect(parseUsage(null)).toEqual({})
    expect(parseUsage('bad')).toEqual({})
  })

  it('formats USD with precision suitable for tiny per-call amounts', () => {
    expect(formatUsd(0, 'en')).toBe('$0.00')
    expect(formatUsd(0.0004, 'en')).toBe('$0.0004')
    expect(formatUsd(0.000123, 'en')).toBe('$0.000123')
    expect(formatUsd(0.0412, 'en')).toBe('$0.0412')
    expect(formatUsd(1.5, 'en')).toBe('$1.50')
  })

  it('suppresses misleading zero cost on Go responses and shows provider-reported fields', () => {
    expect(
      billingSummary({ total_input_tokens: 193, cost: 0, opencode: { billing_source: 'go' } }, 'en'),
    ).toBeUndefined()
    expect(
      billingSummary(
        {
          cost: 0,
          opencode: { billing_source: 'go', allowance: 0.0004, list_cost: 0.0008 },
        },
        'en',
      ),
    ).toBe('Go allowance $0.0004 · list $0.0008')
    expect(
      billingSummary(
        {
          cost: 0,
          opencode: { billing_source: 'go-plus', allowance: 0.0012 },
        },
        'pt-BR',
      ),
    ).toContain('franquia Go')
  })

  it('shows balance and BYOK cost distinctly from Go allowance', () => {
    expect(
      billingSummary({ cost: 0.025, opencode: { billing_source: 'balance' } }, 'en'),
    ).toBe('cost $0.025')
    expect(
      billingSummary(
        { cost: 0.02, opencode: { billing_source: 'balance', list_cost: 0.025 } },
        'en',
      ),
    ).toBe('cost $0.02 · list $0.025')
    expect(billingSummary({ opencode: { billing_source: 'free' } }, 'en')).toBeUndefined()
  })

  it('aggregates billing across Bench results and notes partial reporting', () => {
    expect(aggregateBilling([undefined, { input_tokens: 10 }])).toBeUndefined()
    expect(
      aggregateBillingSummary(
        [
          { opencode: { billing_source: 'go', allowance: 0.0002, list_cost: 0.0004 } },
          { opencode: { billing_source: 'go', allowance: 0.0003, list_cost: 0.0006 } },
          { total_input_tokens: 50 },
        ],
        'en',
      ),
    ).toBe('Go allowance $0.0005 · list $0.0010 (2/3 reported)')
  })

  it('formats reset timestamps and falls back to raw text when unparseable', () => {
    const formatted = formatResetTime('2026-12-19T15:00:00.000Z', 'en')
    expect(formatted).toContain('2026')
    expect(formatResetTime('not-a-date', 'en')).toBe('not-a-date')
  })

  it('summarizes OpenRouter costs and mixed Go + OpenRouter aggregates', () => {
    expect(
      parseUsage({
        input_tokens: 120,
        output_tokens: 0,
        cost: 0.0000123,
        cost_details: { upstream_inference_cost: 0.0000123 },
        is_byok: false,
        input_tokens_details: { cached_tokens: 0 },
      }),
    ).toEqual({ inputTokens: 120, outputTokens: 0, cost: 0.0000123 })

    expect(
      billingSummary({ input_tokens: 120, output_tokens: 0, cost: 0.0000123 }, 'en'),
    ).toBe('cost $0.000012')
    expect(
      billingSummary({ prompt_tokens: 30, total_tokens: 30, cost: 0.0000042 }, 'en'),
    ).toBe('cost $0.000004')
    expect(
      aggregateBillingSummary(
        [
          { opencode: { billing_source: 'go', allowance: 0.01 } },
          { input_tokens: 120, output_tokens: 0, cost: 0.0000123 },
        ],
        'en',
      ),
    ).toBe('Go allowance $0.01 · cost $0.000012')
  })

  it('computes windowed OpenRouter limit progress from window spend', () => {
    expect(openRouterLimit(openRouterStatus())).toBeUndefined()
    expect(openRouterLimit(openRouterStatus({ usage: 420, limit: null }))).toBeUndefined()

    const weekly = openRouterLimit(
      openRouterStatus({
        usage: 420,
        limit: 500,
        limitRemaining: 406.54,
        limitReset: 'weekly',
        usageDaily: 4.25,
        usageWeekly: 93.46,
        usageMonthly: 210,
      }),
    )
    expect(weekly).toMatchObject({ kind: 'weekly', limit: 500 })
    expect(weekly?.spent).toBeCloseTo(93.46, 6)
    expect(weekly?.remaining).toBeCloseTo(406.54, 6)
    expect(weekly?.percent).toBeCloseTo(18.692, 6)
    expect(weekly?.percent).not.toBeCloseTo(84, 0)

    const weeklyFallback = openRouterLimit(
      openRouterStatus({
        usage: 420,
        limit: 500,
        limitReset: 'weekly',
        usageWeekly: 93.46,
      }),
    )
    expect(weeklyFallback).toMatchObject({ kind: 'weekly', limit: 500 })
    expect(weeklyFallback?.spent).toBeCloseTo(93.46, 6)
    expect(weeklyFallback?.remaining).toBeCloseTo(406.54, 6)
    expect(weeklyFallback?.percent).toBeCloseTo(18.692, 6)

    expect(
      openRouterLimit(
        openRouterStatus({ usage: 420, limit: 500, limitReset: 'daily' }),
      ),
    ).toEqual({ kind: 'daily', limit: 500 })

    const total = openRouterLimit(
      openRouterStatus({ usage: 125, limit: 500, limitRemaining: 375 }),
    )
    expect(total).toEqual({
      kind: 'total',
      limit: 500,
      spent: 125,
      remaining: 375,
      percent: 25,
    })
    expect(
      openRouterLimit(openRouterStatus({ usage: 125, limit: 500 })),
    ).toEqual({
      kind: 'total',
      limit: 500,
      spent: 125,
      remaining: 375,
      percent: 25,
    })

    expect(
      openRouterLimit(
        openRouterStatus({ usage: 0, limit: 0, limitRemaining: 0 }),
      ),
    ).toEqual({ kind: 'total', limit: 0, spent: 0, remaining: 0 })

    expect(
      openRouterLimit(
        openRouterStatus({ usage: 600, limit: 500, limitRemaining: 0 }),
      ),
    ).toEqual({ kind: 'total', limit: 500, spent: 500, remaining: 0, percent: 100 })
    expect(
      openRouterLimit(
        openRouterStatus({ usage: 0, limit: 500, limitRemaining: 600 }),
      ),
    ).toEqual({ kind: 'total', limit: 500, spent: 0, remaining: 600, percent: 0 })
  })
})
