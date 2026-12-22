import {
  AA_INDEX_VERSION,
  AA_LEADERBOARD_URL,
  aaChatBenchmarks,
  fallbackChatModels,
  protocolLabel,
} from './chat-catalog'
import { getLocale, intlLocale, t, type Locale } from './i18n'
import type { TranslationKey } from './locales/en'
import type { GoDecisionModel } from './models'
import type { GoEmbeddingModel } from './embedding'

export { AA_INDEX_VERSION, AA_LEADERBOARD_URL }

export function docsUpdatedAt(locale?: Locale): string {
  const selected = locale ?? getLocale()
  const date = new Date(Date.UTC(2026, 11, 19))
  return selected === 'en'
    ? date.toLocaleDateString(intlLocale(selected), {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : date.toLocaleDateString(intlLocale(selected), {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'UTC',
      })
}

export type LlmDoc = {
  model: string
  name: string
  protocol: string
  description: string
  aaIndex: number | null
  outputSpeed: number | null
  aaVariant?: string
}

const localizedLlmDescriptions: Readonly<Partial<Record<string, TranslationKey>>> = {
  'glm-5.3-flash': 'modelDocs.llm.glm.description',
  'mimo-v2.6-flash': 'modelDocs.llm.mimo.description',
  'kimi-k3': 'modelDocs.llm.kimiK3.description',
  'kimi-k3.1-pro': 'modelDocs.llm.kimiPro.description',
  'deepseek-v4.1-flash': 'modelDocs.llm.deepseek.description',
  'qwen3.8-flash': 'modelDocs.llm.qwen.description',
}

export const llmDocs: LlmDoc[] = fallbackChatModels.map((model) => {
  const bench = aaChatBenchmarks[model.id] ?? { aaIndex: null, outputSpeed: null }
  const descKey = localizedLlmDescriptions[model.id]
  return {
    model: model.id,
    name: model.name,
    protocol: protocolLabel(model.protocol),
    get description() {
      return descKey ? t(descKey) : (model.description ?? '')
    },
    aaIndex: bench.aaIndex,
    outputSpeed: bench.outputSpeed,
    ...(bench.aaVariant ? { aaVariant: bench.aaVariant } : {}),
  }
})

export type EmbeddingDoc = {
  model: GoEmbeddingModel
  qualityRank: number
  dimensions: string
  pricePerMillion: number
  summary: string
}

export function embeddingQualityNote(): string {
  return t('modelDocs.embeddingNote')
}

const embeddingDetails: {
  model: GoEmbeddingModel
  qualityRank: number
  pricePerMillion: number
  dimensionsKey: TranslationKey
  summaryKey: TranslationKey
}[] = [
  {
    model: 'gemini-embedding-2',
    qualityRank: 1,
    pricePerMillion: 0.2,
    dimensionsKey: 'modelDocs.embedding.gemini.dimensions',
    summaryKey: 'modelDocs.embedding.gemini.summary',
  },
  {
    model: 'qwen3-embedding-8b',
    qualityRank: 2,
    pricePerMillion: 0.01,
    dimensionsKey: 'modelDocs.embedding.qwen.dimensions',
    summaryKey: 'modelDocs.embedding.qwen.summary',
  },
  {
    model: 'text-embedding-3-small',
    qualityRank: 3,
    pricePerMillion: 0.02,
    dimensionsKey: 'modelDocs.embedding.openai.dimensions',
    summaryKey: 'modelDocs.embedding.openai.summary',
  },
]

export const embeddingDocs: EmbeddingDoc[] = embeddingDetails.map((details) => ({
  model: details.model,
  qualityRank: details.qualityRank,
  pricePerMillion: details.pricePerMillion,
  get dimensions() {
    return t(details.dimensionsKey)
  },
  get summary() {
    return t(details.summaryKey)
  },
}))

export type DecisionDoc = {
  model: GoDecisionModel
  qualityRank: number
  latencyMs: number
  summary: string
}

export function decisionQualityNote(): string {
  return t('modelDocs.decisionNote')
}

export const decisionLatency = {
  get measuredAt() {
    return docsUpdatedAt()
  },
  get method() {
    return t('modelDocs.decisionMethod')
  },
  samplesMs: {
    'gemini-decision-2': [289, 296, 298],
    'gemini-decision-1': [455, 319, 405],
    'gpt-6-luna-decision': [368, 350, 424],
    'jev-1.16': [1528, 239, 236],
    'jev-1.14': [249, 215, 244],
  } satisfies Record<GoDecisionModel, number[]>,
}

const decisionDetails: {
  model: GoDecisionModel
  qualityRank: number
  latencyMs: number
  summaryKey: TranslationKey
}[] = [
  {
    model: 'gemini-decision-2',
    qualityRank: 1,
    latencyMs: 296,
    summaryKey: 'modelDocs.decision.gemini2.summary',
  },
  {
    model: 'gemini-decision-1',
    qualityRank: 2,
    latencyMs: 405,
    summaryKey: 'modelDocs.decision.gemini1.summary',
  },
  {
    model: 'gpt-6-luna-decision',
    qualityRank: 3,
    latencyMs: 368,
    summaryKey: 'modelDocs.decision.gpt6.summary',
  },
  {
    model: 'jev-1.16',
    qualityRank: 4,
    latencyMs: 239,
    summaryKey: 'modelDocs.decision.jev116.summary',
  },
  {
    model: 'jev-1.14',
    qualityRank: 5,
    latencyMs: 244,
    summaryKey: 'modelDocs.decision.jev114.summary',
  },
]

export const decisionDocs: DecisionDoc[] = decisionDetails.map((details) => ({
  model: details.model,
  qualityRank: details.qualityRank,
  latencyMs: details.latencyMs,
  get summary() {
    return t(details.summaryKey)
  },
}))

export const decisionLatencyRanks = Object.fromEntries(
  [...decisionDocs]
    .sort((a, b) => a.latencyMs - b.latencyMs)
    .map((item, index) => [item.model, index + 1]),
) as Record<GoDecisionModel, number>
