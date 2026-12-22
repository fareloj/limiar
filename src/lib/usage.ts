import { formatDateTime, formatNumber, getLocale, tFor, type Locale } from './i18n'

export type UsageMeterStatus = 'ok' | 'rate-limited'

export type UsageMeter = {
  status: UsageMeterStatus
  percent: number
  resetsAt: string
}

export type GoUsage = {
  rolling: UsageMeter
  weekly: UsageMeter
  monthly: UsageMeter
}

export type GoKeyStatus = GoUsage & { provider: 'go' }

export type OpenRouterLimitReset = 'daily' | 'weekly' | 'monthly'

export type OpenRouterKeyStatus = {
  provider: 'openrouter'
  usage: number
  limit: number | null
  limitRemaining: number | null
  limitReset: OpenRouterLimitReset | null
  usageDaily: number | null
  usageWeekly: number | null
  usageMonthly: number | null
  isFreeTier: boolean
  budgetResetsAt: string | null
}

export type KeyStatus = GoKeyStatus | OpenRouterKeyStatus

export type OpenRouterLimitKind = 'total' | OpenRouterLimitReset

export type OpenRouterLimit = {
  kind: OpenRouterLimitKind
  limit: number
  spent?: number
  remaining?: number
  percent?: number
}

export type OpencodeTokens = {
  input?: number
  output?: number
  reasoning?: number
  cache_read?: number
  cache_write_5m?: number
  cache_write_1h?: number
}

export type OpencodeUsage = {
  billing_source?: string
  list_cost?: number
  allowance?: number
  tokens?: OpencodeTokens
}

export type RawUsage = {
  input_tokens?: number
  total_input_tokens?: number
  output_tokens?: number
  total_output_tokens?: number
  prompt_tokens?: number
  completion_tokens?: number
  total_tokens?: number
  cost?: number
  opencode?: OpencodeUsage
  cost_details?: Record<string, unknown>
  is_byok?: boolean
  input_tokens_details?: Record<string, unknown>
}

export type NormalizedUsage = {
  inputTokens?: number
  outputTokens?: number
  totalTokens?: number
  reasoningTokens?: number
  cacheReadTokens?: number
  billingSource?: string
  cost?: number
  listCost?: number
  allowance?: number
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

function finiteNonNegative(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined
  return value === 0 ? 0 : value
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

export function isGoBilling(source: string | undefined): boolean {
  return source === 'go' || source === 'go-plus'
}

export function parseUsage(raw: unknown): NormalizedUsage {
  if (!isRecord(raw)) return {}
  const opencode = isRecord(raw.opencode) ? raw.opencode : undefined
  const ocTokens = opencode && isRecord(opencode.tokens) ? opencode.tokens : undefined

  const inputTokens =
    finiteNonNegative(raw.input_tokens) ??
    finiteNonNegative(raw.total_input_tokens) ??
    finiteNonNegative(raw.prompt_tokens) ??
    finiteNonNegative(ocTokens?.input)
  const outputTokens =
    finiteNonNegative(raw.output_tokens) ??
    finiteNonNegative(raw.total_output_tokens) ??
    finiteNonNegative(raw.completion_tokens) ??
    finiteNonNegative(ocTokens?.output)
  const totalTokens = finiteNonNegative(raw.total_tokens)
  const reasoningTokens = finiteNonNegative(ocTokens?.reasoning)
  const cacheReadTokens = finiteNonNegative(ocTokens?.cache_read)
  const billingSource = nonEmptyString(opencode?.billing_source)
  const cost = finiteNonNegative(raw.cost)
  const listCost = finiteNonNegative(opencode?.list_cost)
  const allowance = finiteNonNegative(opencode?.allowance)

  return {
    ...(inputTokens !== undefined && { inputTokens }),
    ...(outputTokens !== undefined && { outputTokens }),
    ...(totalTokens !== undefined && { totalTokens }),
    ...(reasoningTokens !== undefined && { reasoningTokens }),
    ...(cacheReadTokens !== undefined && { cacheReadTokens }),
    ...(billingSource !== undefined && { billingSource }),
    ...(cost !== undefined && { cost }),
    ...(listCost !== undefined && { listCost }),
    ...(allowance !== undefined && { allowance }),
  }
}

export function formatUsd(value: number, locale?: Locale): string {
  const clean = value === 0 ? 0 : value
  const options: Intl.NumberFormatOptions =
    clean === 0
      ? { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }
      : Math.abs(clean) < 0.01 - 1e-9
        ? {
            style: 'currency',
            currency: 'USD',
            minimumFractionDigits: 4,
            maximumFractionDigits: 6,
          }
        : {
            style: 'currency',
            currency: 'USD',
            minimumFractionDigits: 2,
            maximumFractionDigits: 4,
          }
  return formatNumber(clean, options, locale)
}

export function billingSummary(raw: unknown, locale: Locale = getLocale()): string | undefined {
  const u = parseUsage(raw)
  const go = isGoBilling(u.billingSource) || (u.billingSource === undefined && u.allowance !== undefined)

  if (go) {
    if (u.cost !== undefined && u.cost > 0) {
      if (u.allowance !== undefined) {
        return `${tFor(locale, 'usage.goAllowance', { allowance: formatUsd(u.allowance, locale) })} · ${tFor(locale, 'usage.cost', { cost: formatUsd(u.cost, locale) })}`
      }
      if (u.listCost !== undefined && u.listCost !== u.cost) {
        return tFor(locale, 'usage.costAndList', {
          cost: formatUsd(u.cost, locale),
          list: formatUsd(u.listCost, locale),
        })
      }
      return tFor(locale, 'usage.cost', { cost: formatUsd(u.cost, locale) })
    }
    if (u.allowance !== undefined && u.listCost !== undefined) {
      return tFor(locale, 'usage.goAllowanceAndList', {
        allowance: formatUsd(u.allowance, locale),
        list: formatUsd(u.listCost, locale),
      })
    }
    if (u.allowance !== undefined) {
      return tFor(locale, 'usage.goAllowance', { allowance: formatUsd(u.allowance, locale) })
    }
    if (u.listCost !== undefined) {
      return tFor(locale, 'usage.listCost', { list: formatUsd(u.listCost, locale) })
    }
    // Within Go plans, `cost` is 0; showing "$0.00" alone would be misleading.
    return undefined
  }

  if (
    u.cost !== undefined &&
    (u.billingSource === 'balance' || u.billingSource === 'byok' || u.cost > 0)
  ) {
    if (u.listCost !== undefined && u.listCost !== u.cost) {
      return tFor(locale, 'usage.costAndList', {
        cost: formatUsd(u.cost, locale),
        list: formatUsd(u.listCost, locale),
      })
    }
    return tFor(locale, 'usage.cost', { cost: formatUsd(u.cost, locale) })
  }

  if (u.listCost !== undefined) {
    return tFor(locale, 'usage.listCost', { list: formatUsd(u.listCost, locale) })
  }

  return undefined
}

export type AggregateBilling = {
  allowance?: number
  listCost?: number
  cost?: number
  reported: number
  total: number
}

export function aggregateBilling(usages: readonly unknown[]): AggregateBilling | undefined {
  let allowance = 0
  let hasAllowance = false
  let listCost = 0
  let hasListCost = false
  let cost = 0
  let hasCost = false
  let reported = 0

  for (const raw of usages) {
    const u = parseUsage(raw)
    const go = isGoBilling(u.billingSource) || (u.billingSource === undefined && u.allowance !== undefined)
    const countsCost =
      u.cost !== undefined &&
      (go ? u.cost > 0 : u.billingSource === 'balance' || u.billingSource === 'byok' || u.cost > 0)

    let itemReported = false
    if (u.allowance !== undefined) {
      allowance += u.allowance
      hasAllowance = true
      itemReported = true
    }
    if (u.listCost !== undefined) {
      listCost += u.listCost
      hasListCost = true
      itemReported = true
    }
    if (countsCost && u.cost !== undefined) {
      cost += u.cost
      hasCost = true
      itemReported = true
    }
    if (itemReported) reported++
  }

  if (!reported) return undefined
  return {
    ...(hasAllowance && Number.isFinite(allowance) && { allowance }),
    ...(hasListCost && Number.isFinite(listCost) && { listCost }),
    ...(hasCost && Number.isFinite(cost) && { cost }),
    reported,
    total: usages.length,
  }
}

export function aggregateBillingSummary(
  usages: readonly unknown[],
  locale: Locale = getLocale(),
): string | undefined {
  const agg = aggregateBilling(usages)
  if (!agg) return undefined
  const parts: string[] = []
  if (agg.allowance !== undefined) {
    parts.push(tFor(locale, 'usage.goAllowance', { allowance: formatUsd(agg.allowance, locale) }))
  }
  if (agg.cost !== undefined) {
    parts.push(tFor(locale, 'usage.cost', { cost: formatUsd(agg.cost, locale) }))
  }
  if (agg.listCost !== undefined) {
    parts.push(tFor(locale, 'usage.listCost', { list: formatUsd(agg.listCost, locale) }))
  }
  if (!parts.length) return undefined
  const summary = parts.join(' · ')
  return agg.reported < agg.total
    ? tFor(locale, 'usage.partialSummary', { summary, reported: agg.reported, total: agg.total })
    : summary
}

export function openRouterLimit(status: OpenRouterKeyStatus): OpenRouterLimit | undefined {
  if (status.limit == null) return undefined
  const limit = status.limit
  const kind: OpenRouterLimitKind = status.limitReset ?? 'total'
  const windowSpend =
    kind === 'daily'
      ? status.usageDaily
      : kind === 'weekly'
        ? status.usageWeekly
        : kind === 'monthly'
          ? status.usageMonthly
          : status.usage
  const spent =
    status.limitRemaining != null
      ? Math.max(0, limit - status.limitRemaining)
      : windowSpend != null
        ? windowSpend
        : undefined
  const remaining =
    status.limitRemaining ??
    (windowSpend != null ? Math.max(0, limit - windowSpend) : undefined)
  const percent =
    limit > 0 && spent != null
      ? Math.min(100, Math.max(0, (spent / limit) * 100))
      : undefined
  return {
    kind,
    limit,
    ...(spent != null && { spent }),
    ...(remaining != null && { remaining }),
    ...(percent != null && { percent }),
  }
}

export function formatResetTime(iso: string, locale?: Locale): string {
  const timestamp = Date.parse(iso)
  if (!Number.isFinite(timestamp)) return iso
  return formatDateTime(timestamp, locale)
}
