import { textModels, type TextModel } from './api'
import { getLocale, intlLocale, t, type Locale } from './i18n'
import type { TranslationKey } from './locales/en'
import type { DecisionModel } from './models'
import type { EmbeddingModel } from './embedding'

export function docsUpdatedAt(locale?: Locale): string {
  const selected = locale ?? getLocale()
  const date = new Date(Date.UTC(2026, 11, 18))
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

export const AA_INDEX_VERSION = 'v5.1'
export const AA_LEADERBOARD_URL = 'https://artificialanalysis.ai/leaderboards/models'

export type LlmDoc = {
  model: TextModel
  name: string
  protocol: 'Chat Completions' | 'Messages'
  description: string
  aaIndex: number | null
  aaVariant?: string
}

const llmDetails: Record<
  TextModel,
  {
    protocol: 'Chat Completions' | 'Messages'
    descriptionKey: TranslationKey
    aaIndex: number | null
    aaVariant?: string
  }
> = {
  'glm-5.3-flash': {
    protocol: 'Chat Completions',
    descriptionKey: 'modelDocs.llm.glm.description',
    aaIndex: 25.9,
    aaVariant: 'GLM-5.3-Flash (Max)',
  },
  'mimo-v2.6-flash': {
    protocol: 'Chat Completions',
    descriptionKey: 'modelDocs.llm.mimo.description',
    aaIndex: null,
  },
  'kimi-k3': {
    protocol: 'Chat Completions',
    descriptionKey: 'modelDocs.llm.kimiK3.description',
    aaIndex: null,
  },
  'kimi-k3.1-pro': {
    protocol: 'Chat Completions',
    descriptionKey: 'modelDocs.llm.kimiPro.description',
    aaIndex: 43.1,
    aaVariant: 'Kimi K3.1 Pro',
  },
  'deepseek-v4.1-flash': {
    protocol: 'Chat Completions',
    descriptionKey: 'modelDocs.llm.deepseek.description',
    aaIndex: 37.7,
    aaVariant: 'DeepSeek V4.1 Flash 1214 (Max)',
  },
  'qwen3.8-flash': {
    protocol: 'Messages',
    descriptionKey: 'modelDocs.llm.qwen.description',
    aaIndex: null,
  },
}

export const llmDocs: LlmDoc[] = (Object.keys(textModels) as TextModel[]).map((model) => {
  const details = llmDetails[model]
  return {
    model,
    name: textModels[model],
    protocol: details.protocol,
    get description() {
      return t(details.descriptionKey)
    },
    aaIndex: details.aaIndex,
    ...(details.aaVariant ? { aaVariant: details.aaVariant } : {}),
  }
})

export type EmbeddingDoc = {
  model: EmbeddingModel
  qualityRank: number
  dimensions: string
  pricePerMillion: number
  summary: string
}

export function embeddingQualityNote(): string {
  return t('modelDocs.embeddingNote')
}

const embeddingDetails: {
  model: EmbeddingModel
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
  model: DecisionModel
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
  } satisfies Record<DecisionModel, number[]>,
}

const decisionDetails: {
  model: DecisionModel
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
) as Record<DecisionModel, number>
