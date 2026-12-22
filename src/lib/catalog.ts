import { embeddingModels, type EmbeddingModel, type EmbeddingModelInfo } from './embedding'
import { decisionModels, type DecisionModel, type DecisionModelInfo } from './models'

export type CatalogSource = 'live' | 'cache' | 'fallback'

export type LiveModelEntry = {
  key: string
  available: boolean
  canonicalSlug?: string
  contextLength?: number
  inputModalities?: string[]
  inputPricePerMillion?: number
  decisionIndex?: number
}

export type ModelCatalogSection = {
  source: CatalogSource
  entries: Record<string, LiveModelEntry>
}

export type ModelCatalogResponse = {
  decisions: ModelCatalogSection
  embeddings: ModelCatalogSection
}

type CatalogOverlay = {
  available: boolean
  pricePerMillion: number
  context: number
  source: CatalogSource
}

export type CatalogModel<T> = T & CatalogOverlay

export type DecisionCatalogItem = CatalogModel<DecisionModelInfo> & {
  id: DecisionModel
  decisionIndex: number | null
}

export type EmbeddingCatalogItem = CatalogModel<EmbeddingModelInfo> & {
  id: EmbeddingModel
}

export type ResolvedCatalog<Item> = {
  models: Item[]
  source: CatalogSource
}

// Copia os descritores para manter os getters localizados (input/description)
// preguiçosos em vez de congelar o idioma atual com um spread.
function copyInfo<T extends object>(info: T): T {
  return Object.defineProperties({}, Object.getOwnPropertyDescriptors(info)) as T
}

function sectionSource(section: ModelCatalogSection | undefined): CatalogSource {
  return section === undefined || section.source === 'fallback' ? 'fallback' : section.source
}

function decisionItem(id: DecisionModel, section: ModelCatalogSection | undefined): DecisionCatalogItem {
  const info = decisionModels[id]
  const source = sectionSource(section)
  const fallback = source === 'fallback'
  const entry =
    !fallback && info.provider === 'openrouter' ? section?.entries[id] : undefined
  const item = copyInfo(info) as DecisionCatalogItem
  item.id = id
  item.source = source
  if (fallback || info.provider === 'go') {
    item.available = true
    item.pricePerMillion = info.pricePerMillion
    item.context = info.context
    item.decisionIndex = info.decisionIndex
  } else {
    item.available = entry?.available ?? false
    item.pricePerMillion = entry?.inputPricePerMillion ?? info.pricePerMillion
    item.context = entry?.contextLength ?? info.context
    // In live/cache mode the OpenRouter catalog is authoritative for Decision
    // Index; a curated model without a live entry is not ranked.
    item.decisionIndex = entry ? (entry.decisionIndex ?? null) : null
  }
  return item
}

function embeddingItem(
  id: EmbeddingModel,
  section: ModelCatalogSection | undefined,
): EmbeddingCatalogItem {
  const info = embeddingModels[id]
  const source = sectionSource(section)
  const fallback = source === 'fallback'
  const entry =
    !fallback && info.provider === 'openrouter' ? section?.entries[id] : undefined
  const item = copyInfo(info) as EmbeddingCatalogItem
  item.id = id
  item.source = source
  if (fallback || info.provider === 'go') {
    item.available = true
    item.pricePerMillion = info.pricePerMillion
    item.context = info.context
  } else {
    item.available = entry?.available ?? false
    item.pricePerMillion = entry?.inputPricePerMillion ?? info.pricePerMillion
    item.context = entry?.contextLength ?? info.context
  }
  return item
}

export function resolveDecisionCatalog(
  catalog?: ModelCatalogResponse,
): ResolvedCatalog<DecisionCatalogItem> {
  const section = catalog?.decisions
  const source = sectionSource(section)
  const models = (Object.keys(decisionModels) as DecisionModel[]).map((id) =>
    decisionItem(id, section),
  )
  return { models, source }
}

export function resolveEmbeddingCatalog(
  catalog?: ModelCatalogResponse,
): ResolvedCatalog<EmbeddingCatalogItem> {
  const section = catalog?.embeddings
  const source = sectionSource(section)
  const models = (Object.keys(embeddingModels) as EmbeddingModel[]).map((id) =>
    embeddingItem(id, section),
  )
  return { models, source }
}
