import fallbackData from '../../src-tauri/data/chat_models_fallback.json' with { type: 'json' }
import { formatNumber, tFor, getLocale, type Locale } from './i18n'

export type ChatProtocol =
  | 'chat-completions'
  | 'messages'
  | 'responses'
  | 'interactions'
  | 'generate-content'

export type ChatModelInfo = {
  id: string
  name: string
  family?: string
  description?: string
  protocol: ChatProtocol
  endpoint: string
  inputPrice?: number
  outputPrice?: number
  hasPeakMultiplier: boolean
  peakFactor?: number
  contextLimit?: number
  outputLimit?: number
  featured: boolean
}

export type ChatCatalogSource = 'live' | 'cache' | 'fallback'

export type ChatCatalogResponse = {
  models: ChatModelInfo[]
  source: ChatCatalogSource
}

export type ChatSort = 'defaults' | 'intelligence' | 'speed' | 'price'

export const CHAT_SORT_OPTIONS: readonly ChatSort[] = [
  'defaults',
  'intelligence',
  'speed',
  'price',
] as const

export const DEFAULT_CHAT_MODEL = 'glm-5.3-flash'

export const FEATURED_CHAT_MODELS = [
  'deepseek-v4.1-flash',
  'kimi-k3.1-pro',
  'glm-5.4',
  'claude-haiku-5-5',
] as const

export const MAX_FILTERED_CHAT_RESULTS = 5

export const AA_INDEX_VERSION = 'v5.1'
export const AA_SNAPSHOT_DATE = '2026-12-19'
export const AA_LEADERBOARD_URL = 'https://artificialanalysis.ai/leaderboards/models'

export type AaChatBenchmark = {
  aaIndex: number | null
  outputSpeed: number | null
  aaVariant?: string
}

/**
 * Verifiable snapshot fetched from https://artificialanalysis.ai/leaderboards/models
 * on 2026-12-19 (Artificial Analysis Intelligence Index v5.1).
 * Models without a confirmed exact v5.1 composite score or output speed remain null.
 */
export const aaChatBenchmarks: Readonly<Record<string, AaChatBenchmark>> = {
  'kimi-k3.1-pro': { aaIndex: 43.1, outputSpeed: 35.4, aaVariant: 'Kimi K3.1 Pro' },
  'minimax-m4': { aaIndex: 42.7, outputSpeed: 79.8, aaVariant: 'MiniMax-M4 (Max)' },
  'qwen4-max': { aaIndex: 39.2, outputSpeed: 84.4, aaVariant: 'Qwen4 Max' },
  'deepseek-v4.1-flash': {
    aaIndex: 37.7,
    outputSpeed: 233.1,
    aaVariant: 'DeepSeek V4.1 Flash 1214 (Max)',
  },
  'glm-5.4': { aaIndex: 37.2, outputSpeed: 95.5, aaVariant: 'GLM-5.4 (Max)' },
  'muse-ember-1.1': { aaIndex: 37.1, outputSpeed: 244.9, aaVariant: 'Muse Ember 1.1 (Max)' },
  'step-5': { aaIndex: 36.5, outputSpeed: 138.1, aaVariant: 'Step 5' },
  'claude-haiku-5-5': { aaIndex: 34.1, outputSpeed: 257.7, aaVariant: 'Claude Haiku 5.5 (Max)' },
  'grok-4.7': { aaIndex: 34.0, outputSpeed: 96.8, aaVariant: 'Grok 4.7 (Xhigh)' },
  hy4: { aaIndex: 32.2, outputSpeed: 95.9, aaVariant: 'Tencent Hy4' },
  'mimo-v2.6-pro': { aaIndex: 27.4, outputSpeed: 46.4, aaVariant: 'MiMo-V2.6-Pro' },
  'glm-5.3-flash': { aaIndex: 25.9, outputSpeed: 62.0, aaVariant: 'GLM-5.3-Flash (Max)' },
  'gpt-6-luna': { aaIndex: 24.4, outputSpeed: 141.0, aaVariant: 'GPT-6 Luna (Max)' },
  'hy4-flash': { aaIndex: 22.3, outputSpeed: 118.0, aaVariant: 'Tencent Hy4 Flash' },
  'beam-contributor': { aaIndex: 15.4, outputSpeed: 365.9, aaVariant: 'Beam 1.0' },
  'minimax-m3.1-flash': { aaIndex: null, outputSpeed: 140.4, aaVariant: 'MiniMax-M3.1-Flash' },
  'deepseek-v4-pro': { aaIndex: null, outputSpeed: 88.3, aaVariant: 'DeepSeek V4 Pro 0813 (Max)' },
  'gemini-4-argon': { aaIndex: null, outputSpeed: 87.4, aaVariant: 'Gemini 4 Argon (High)' },
  'qwen3.7-plus': { aaIndex: null, outputSpeed: 56.2, aaVariant: 'Qwen3.7 Plus' },
  'mimo-v2.6-flash': { aaIndex: null, outputSpeed: 39.4, aaVariant: 'MiMo-V2.6-Flash' },
}

export const fallbackChatModels: readonly ChatModelInfo[] = fallbackData as ChatModelInfo[]

export const protocolLabels: Readonly<Record<ChatProtocol, string>> = {
  'chat-completions': 'Chat Completions',
  messages: 'Messages',
  responses: 'Responses',
  interactions: 'Interactions',
  'generate-content': 'Generate Content',
}

export function protocolLabel(protocol: ChatProtocol): string {
  return Object.hasOwn(protocolLabels, protocol) ? protocolLabels[protocol] : String(protocol)
}

export function validChatModelId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= 128 &&
    !value.includes('..') &&
    /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(value)
  )
}

export function chatModelName(id: string, catalog: readonly ChatModelInfo[] = fallbackChatModels): string {
  return (
    catalog.find((item) => item.id === id)?.name ??
    fallbackChatModels.find((item) => item.id === id)?.name ??
    id
  )
}

export function chatModelBenchmark(id: string): AaChatBenchmark {
  return Object.hasOwn(aaChatBenchmarks, id)
    ? aaChatBenchmarks[id]
    : { aaIndex: null, outputSpeed: null }
}

export type EnrichedChatModel = ChatModelInfo & AaChatBenchmark

export function enrichChatModel(model: ChatModelInfo): EnrichedChatModel {
  const bench = chatModelBenchmark(model.id)
  return {
    ...model,
    aaIndex: bench.aaIndex,
    outputSpeed: bench.outputSpeed,
    ...(bench.aaVariant ? { aaVariant: bench.aaVariant } : {}),
  }
}

export type FilteredChatModels = {
  items: EnrichedChatModel[]
  matched: number
  catalogTotal: number
  filtered: boolean
  truncated: boolean
}

export function filterAndSortChatModels(
  catalog: readonly ChatModelInfo[],
  options: { query?: string; sort?: ChatSort; selectedId?: string } = {},
): FilteredChatModels {
  const query = (options.query ?? '').trim().toLowerCase()
  const sort = options.sort ?? 'defaults'
  const selectedId = options.selectedId
  const deduped = new Map<string, EnrichedChatModel>()
  for (const model of catalog) {
    if (!deduped.has(model.id)) deduped.set(model.id, enrichChatModel(model))
  }
  const enriched = [...deduped.values()]

  if (!query && sort === 'defaults') {
    const byId = new Map(enriched.map((item) => [item.id, item]))
    const defaults: EnrichedChatModel[] = []
    for (const id of FEATURED_CHAT_MODELS) {
      const found = byId.get(id)
      if (found) defaults.push(found)
    }
    if (selectedId && !FEATURED_CHAT_MODELS.some((id) => id === selectedId)) {
      const current = byId.get(selectedId)
      if (current) defaults.push(current)
    }
    return {
      items: defaults,
      matched: defaults.length,
      catalogTotal: enriched.length,
      filtered: false,
      truncated: false,
    }
  }

  const tokens = query ? query.split(/\s+/).filter(Boolean) : []
  const matches = tokens.length
    ? enriched.filter((item) => {
        const haystack = [item.name, item.id, item.family ?? ''].join(' ').toLowerCase()
        return tokens.every((token) => haystack.includes(token))
      })
    : enriched

  const featuredOrder = new Map<string, number>(
    FEATURED_CHAT_MODELS.map((id, index) => [id, index]),
  )

  const comparePriceAsc = (a: EnrichedChatModel, b: EnrichedChatModel) => {
    const ao = a.outputPrice ?? Number.POSITIVE_INFINITY
    const bo = b.outputPrice ?? Number.POSITIVE_INFINITY
    if (ao !== bo) return ao - bo
    const ai = a.inputPrice ?? Number.POSITIVE_INFINITY
    const bi = b.inputPrice ?? Number.POSITIVE_INFINITY
    if (ai !== bi) return ai - bi
    return a.name.localeCompare(b.name)
  }

  const sorted = [...matches].sort((a, b) => {
    if (sort === 'intelligence') {
      const av = a.aaIndex
      const bv = b.aaIndex
      if (av === null && bv !== null) return 1
      if (av !== null && bv === null) return -1
      if (av !== null && bv !== null && av !== bv) return bv - av
      return comparePriceAsc(a, b)
    }
    if (sort === 'speed') {
      const av = a.outputSpeed
      const bv = b.outputSpeed
      if (av === null && bv !== null) return 1
      if (av !== null && bv === null) return -1
      if (av !== null && bv !== null && av !== bv) return bv - av
      return comparePriceAsc(a, b)
    }
    if (sort === 'price') {
      return comparePriceAsc(a, b)
    }
    const af = featuredOrder.get(a.id)
    const bf = featuredOrder.get(b.id)
    if (af !== undefined && bf !== undefined) return af - bf
    if (af !== undefined) return -1
    if (bf !== undefined) return 1
    return a.name.localeCompare(b.name)
  })

  const items = sorted.slice(0, MAX_FILTERED_CHAT_RESULTS)
  return {
    items,
    matched: sorted.length,
    catalogTotal: enriched.length,
    filtered: true,
    truncated: sorted.length > MAX_FILTERED_CHAT_RESULTS,
  }
}

export function formatTokenPrice(price: number | undefined, locale: Locale = getLocale()): string {
  if (price === undefined) return '—'
  if (price === 0) return '$0'
  const maxDigits = price < 0.1 ? 3 : price < 1 ? 3 : 2
  return formatNumber(
    price,
    {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: price % 1 === 0 ? 0 : 2,
      maximumFractionDigits: maxDigits,
    },
    locale,
  )
}

export function formatModelPricePair(
  model: Pick<ChatModelInfo, 'inputPrice' | 'outputPrice'>,
  locale: Locale = getLocale(),
): string {
  if (model.inputPrice === 0 && model.outputPrice === 0) {
    return tFor(locale, 'modelCards.freePrice')
  }
  return `${formatTokenPrice(model.inputPrice, locale)} / ${formatTokenPrice(model.outputPrice, locale)}`
}
