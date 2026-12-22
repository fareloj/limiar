import providerModels from '../../src-tauri/data/provider_models.json' with { type: 'json' }
import { formatNumber, getLocale, t, tFor, type Locale } from './i18n'
import type { TranslationKey } from './locales/en'
import type { Provider } from './providers'
import type { RawUsage } from './usage'

export type EmbeddingModelInfo = {
  readonly name: string
  readonly description: string
  readonly provider: Provider
  readonly remoteId: string
  readonly dimensions: readonly number[]
  readonly defaultDimensions: number | null
  readonly maxDimensions: number
  readonly context: number
  readonly pricePerMillion: number
}

const goEmbeddingKeys = [
  'gemini-embedding-2',
  'qwen3-embedding-8b',
  'text-embedding-3-small',
] as const

const openRouterEmbeddingKeys = [
  'openrouter:google/gemini-embedding-2',
  'openrouter:qwen/qwen3-embedding-8b',
  'openrouter:openai/text-embedding-3-small',
  'openrouter:openai/text-embedding-3-large',
] as const

const embeddingKeys = [...goEmbeddingKeys, ...openRouterEmbeddingKeys] as const

export type GoEmbeddingModel = (typeof goEmbeddingKeys)[number]
export type EmbeddingModel = (typeof embeddingKeys)[number]

type RegistryEmbedding = {
  key: string
  provider: Provider
  remoteId: string
  name: string
  descriptionKey: string
  canonicalSlugs: string[]
  dimensions: number[]
  defaultDimensions: number | null
  maxDimensions: number
  context: number
  pricePerMillion: number
}

const registry = providerModels as { embeddings: RegistryEmbedding[] }
const registryEmbeddings = new Map(registry.embeddings.map((entry) => [entry.key, entry]))

if (
  registry.embeddings.length !== embeddingKeys.length ||
  registryEmbeddings.size !== embeddingKeys.length ||
  embeddingKeys.some((key) => !registryEmbeddings.has(key))
)
  throw Error('Embedding model registry does not match the TypeScript catalog.')

const embeddingModelData = {} as Record<EmbeddingModel, EmbeddingModelInfo>
for (const key of embeddingKeys) {
  const entry = registryEmbeddings.get(key)!
  embeddingModelData[key] = {
    name: entry.name,
    get description() {
      return t(entry.descriptionKey as TranslationKey)
    },
    provider: entry.provider,
    remoteId: entry.remoteId,
    dimensions: entry.dimensions,
    defaultDimensions: entry.defaultDimensions,
    maxDimensions: entry.maxDimensions,
    context: entry.context,
    pricePerMillion: entry.pricePerMillion,
  }
}

export const embeddingModels: Record<EmbeddingModel, EmbeddingModelInfo> = embeddingModelData
export const DEFAULT_EMBEDDING_MODEL: EmbeddingModel = 'gemini-embedding-2'

export type EmbeddingDraft = {
  model: EmbeddingModel
  query: string
  items: string[]
  dimensions: number | null
}

export type EmbeddingReply = {
  vectors: number[][]
  dimensions: number
  durationMs: number
  usage?: RawUsage
}

export type EmbeddingRun = EmbeddingReply & {
  model: EmbeddingModel
  input: string[]
  requestedDimensions: number | null
}

export const EMBEDDING_INPUT_BYTES = 8192

export function isEmbeddingModel(value: unknown): value is EmbeddingModel {
  return typeof value === 'string' && Object.hasOwn(embeddingModels, value)
}

export function embeddingDimensionOptions(model: EmbeddingModel): readonly number[] {
  return embeddingModels[model].dimensions
}

export function defaultEmbeddingDimensions(model: EmbeddingModel): number | null {
  return embeddingModels[model].defaultDimensions
}

export function validEmbeddingDimensions(model: EmbeddingModel, value: unknown): value is number | null {
  const options = embeddingDimensionOptions(model)
  if (value === null) return options.length === 0
  return typeof value === 'number' && Number.isInteger(value) && options.includes(value)
}

const encoder = new TextEncoder()
export const utf8Bytes = (value: string) => encoder.encode(value).length

export function readEmbeddingDraft(value: unknown): EmbeddingDraft {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error(t('embedding.error.draft'))
  const input = value as Record<string, unknown>
  if (!isEmbeddingModel(input.model))
    throw Error(t('embedding.error.model'))
  if (typeof input.query !== 'string' || !input.query.trim())
    throw Error(t('embedding.error.query'))
  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 8)
    throw Error(t('embedding.error.itemsRange'))
  if (!input.items.every((item): item is string => typeof item === 'string' && !!item.trim()))
    throw Error(t('embedding.error.itemsEmpty'))
  const query = input.query.trim()
  const items = input.items.map((item) => item.trim())
  if ([query, ...items].some((text) => utf8Bytes(text) > EMBEDDING_INPUT_BYTES))
    throw Error(t('embedding.error.tooLong'))
  if (!validEmbeddingDimensions(input.model, input.dimensions)) {
    const options = embeddingDimensionOptions(input.model)
    if (options.length) {
      throw Error(
        t('embedding.error.dimensions', {
          model: embeddingModels[input.model].name,
          options: options.map((size) => formatNumber(size)).join(' ' + t('embedding.or') + ' '),
        }),
      )
    }
    throw Error(
      t('embedding.error.nativeDimensions', {
        model: embeddingModels[input.model].name,
      }),
    )
  }
  return {
    model: input.model,
    query,
    items,
    dimensions: input.dimensions,
  }
}

export function exampleEmbeddingFor(locale: Locale): EmbeddingDraft {
  return {
    model: DEFAULT_EMBEDDING_MODEL,
    query: tFor(locale, 'embedding.example.query'),
    items: [
      tFor(locale, 'embedding.example.item1'),
      tFor(locale, 'embedding.example.item2'),
      tFor(locale, 'embedding.example.item3'),
    ],
    dimensions: 768,
  }
}

export function exampleEmbedding(): EmbeddingDraft {
  return exampleEmbeddingFor(getLocale())
}

export function cosine(query: number[], document: number[]) {
  if (query.length !== document.length) throw Error(t('embedding.error.cosine'))
  let dot = 0
  let queryNorm = 0
  let documentNorm = 0
  for (let i = 0; i < query.length; i++) {
    dot += query[i] * document[i]
    queryNorm += query[i] ** 2
    documentNorm += document[i] ** 2
  }
  return Math.min(1, Math.max(-1, dot / Math.sqrt(queryNorm * documentNorm)))
}
