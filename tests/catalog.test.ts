import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import {
  resolveDecisionCatalog,
  resolveEmbeddingCatalog,
  type LiveModelEntry,
  type ModelCatalogResponse,
  type ModelCatalogSection,
} from '../src/lib/catalog'
import { embeddingModels } from '../src/lib/embedding'
import { loadLocale, setLocale } from '../src/lib/i18n'
import { decisionModels, type DecisionModel } from '../src/lib/models'

beforeAll(async () => {
  await Promise.all([loadLocale('en'), loadLocale('pt-BR')])
})

afterEach(() => {
  setLocale('pt-BR')
})

function section(
  source: ModelCatalogSection['source'],
  entries: Record<string, LiveModelEntry>,
): ModelCatalogSection {
  return { source, entries }
}

function catalog(
  decisions: ModelCatalogSection,
  embeddings: ModelCatalogSection,
): ModelCatalogResponse {
  return { decisions, embeddings }
}

const empty = () => section('fallback', {})

describe('model catalog overlay', () => {
  it('overlays live availability, price, context and Decision Index on curated OR models', () => {
    const liveGemini: LiveModelEntry = {
      key: 'openrouter:google/gemini-decision-2',
      available: true,
      canonicalSlug: 'google/gemini-decision-2-20261215',
      contextLength: 1048576,
      inputModalities: ['text', 'image', 'audio', 'video', 'file'],
      inputPricePerMillion: 0.42,
      decisionIndex: 88,
    }
    const hiddenLiquid: LiveModelEntry = {
      key: 'openrouter:liquid/d1.3',
      available: false,
      contextLength: 131072,
      inputPricePerMillion: 0.07,
      decisionIndex: 71,
    }
    const result = resolveDecisionCatalog(
      catalog(
        section('live', {
          'openrouter:google/gemini-decision-2': liveGemini,
          'openrouter:liquid/d1.3': hiddenLiquid,
        }),
        empty(),
      ),
    )

    expect(result.source).toBe('live')
    expect(result.models.map((model) => model.id)).toEqual(Object.keys(decisionModels))

    const gemini = result.models.find(
      (model) => model.id === 'openrouter:google/gemini-decision-2',
    )!
    expect(gemini.name).toBe('Gemini Decision 2')
    expect(gemini.provider).toBe('openrouter')
    expect(gemini.remoteId).toBe('google/gemini-decision-2')
    expect(gemini.available).toBe(true)
    expect(gemini.pricePerMillion).toBe(0.42)
    expect(gemini.context).toBe(1048576)
    expect(gemini.decisionIndex).toBe(88)
    expect(gemini.source).toBe('live')

    const liquid = result.models.find((model) => model.id === 'openrouter:liquid/d1.3')!
    expect(liquid.available).toBe(false)
    expect(liquid.pricePerMillion).toBe(0.07)
    expect(liquid.context).toBe(131072)
    expect(liquid.decisionIndex).toBe(71)

    const cached = resolveDecisionCatalog(
      catalog(
        section('cache', { 'openrouter:google/gemini-decision-2': liveGemini }),
        empty(),
      ),
    )
    expect(cached.source).toBe('cache')
    expect(
      cached.models.find((model) => model.id === 'openrouter:google/gemini-decision-2')!
        .available,
    ).toBe(true)
    expect(
      cached.models.find((model) => model.id === 'openrouter:google/gemini-decision-2')!.source,
    ).toBe('cache')
  })

  it('keeps Go models unchanged and hides missing OR models via available=false', () => {
    const result = resolveDecisionCatalog(
      catalog(
        section('live', {
          'gemini-decision-2': {
            key: 'gemini-decision-2',
            available: false,
            contextLength: 1,
            inputPricePerMillion: 999,
            decisionIndex: 1,
          },
          'openrouter:google/gemini-decision-2': {
            key: 'openrouter:google/gemini-decision-2',
            available: true,
            contextLength: 4096,
            inputPricePerMillion: 0.5,
            decisionIndex: 90,
          },
        }),
        empty(),
      ),
    )

    const goGemini = result.models.find((model) => model.id === 'gemini-decision-2')!
    const goInfo = decisionModels['gemini-decision-2']
    expect(goGemini.available).toBe(true)
    expect(goGemini.pricePerMillion).toBe(goInfo.pricePerMillion)
    expect(goGemini.context).toBe(goInfo.context)
    expect(goGemini.decisionIndex).toBe(goInfo.decisionIndex)
    expect(goGemini.provider).toBe('go')
    expect(goGemini.name).toBe(goInfo.name)

    const missing = result.models.find(
      (model) => model.id === 'openrouter:liquid/d1.3',
    )!
    const missingInfo = decisionModels['openrouter:liquid/d1.3']
    expect(missing.available).toBe(false)
    expect(missing.pricePerMillion).toBe(missingInfo.pricePerMillion)
    expect(missing.context).toBe(missingInfo.context)
    expect(missing.decisionIndex).toBeNull()

    const entryWithoutIndex = result.models.find(
      (model) => model.id === 'openrouter:google/gemini-decision-2',
    )!
    expect(entryWithoutIndex.decisionIndex).toBe(90)

    const noIndexResult = resolveDecisionCatalog(
      catalog(
        section('live', {
          'openrouter:typesafe/jev-1.16': {
            key: 'openrouter:typesafe/jev-1.16',
            available: true,
          },
        }),
        empty(),
      ),
    )
    const noIndex = noIndexResult.models.find(
      (model) => model.id === 'openrouter:typesafe/jev-1.16',
    )!
    expect(noIndex.available).toBe(true)
    expect(noIndex.decisionIndex).toBeNull()
    expect(noIndex.pricePerMillion).toBe(
      decisionModels['openrouter:typesafe/jev-1.16'].pricePerMillion,
    )
    expect(noIndex.context).toBe(decisionModels['openrouter:typesafe/jev-1.16'].context)
  })

  it('uses fallback metadata when catalog is absent or section is fallback', () => {
    const absent = resolveDecisionCatalog()
    expect(absent.source).toBe('fallback')
    expect(absent.models.map((model) => model.id)).toEqual(Object.keys(decisionModels))
    expect(absent.models.every((model) => model.available)).toBe(true)
    expect(absent.models.every((model) => model.source === 'fallback')).toBe(true)
    for (const model of absent.models) {
      const info = decisionModels[model.id]
      expect(model.pricePerMillion).toBe(info.pricePerMillion)
      expect(model.context).toBe(info.context)
      expect(model.decisionIndex).toBe(info.decisionIndex)
    }

    const fallback = resolveDecisionCatalog(
      catalog(
        section('fallback', {
          'openrouter:google/gemini-decision-2': {
            key: 'openrouter:google/gemini-decision-2',
            available: false,
            contextLength: 1,
            inputPricePerMillion: 999,
            decisionIndex: 1,
          },
        }),
        empty(),
      ),
    )
    expect(fallback.source).toBe('fallback')
    expect(fallback.models.every((model) => model.available)).toBe(true)
    const orGemini = fallback.models.find(
      (model) => model.id === 'openrouter:google/gemini-decision-2',
    )!
    const info = decisionModels['openrouter:google/gemini-decision-2']
    expect(orGemini.pricePerMillion).toBe(info.pricePerMillion)
    expect(orGemini.context).toBe(info.context)
    expect(orGemini.decisionIndex).toBe(info.decisionIndex)
    expect(orGemini.source).toBe('fallback')
  })

  it('resolves embedding catalog availability and prices per provider', () => {
    const live = resolveEmbeddingCatalog(
      catalog(
        empty(),
        section('live', {
          'openrouter:openai/text-embedding-3-large': {
            key: 'openrouter:openai/text-embedding-3-large',
            available: true,
            contextLength: 16384,
            inputPricePerMillion: 0.31,
          },
          'openrouter:qwen/qwen3-embedding-8b': {
            key: 'openrouter:qwen/qwen3-embedding-8b',
            available: false,
            contextLength: 8192,
            inputPricePerMillion: 0.02,
          },
        }),
      ),
    )
    expect(live.source).toBe('live')
    expect(live.models.map((model) => model.id)).toEqual(Object.keys(embeddingModels))

    const large = live.models.find(
      (model) => model.id === 'openrouter:openai/text-embedding-3-large',
    )!
    expect(large.available).toBe(true)
    expect(large.pricePerMillion).toBe(0.31)
    expect(large.context).toBe(16384)
    expect(large.source).toBe('live')
    expect('decisionIndex' in large).toBe(false)
    expect(large.dimensions).toEqual([1024, 3072])

    const qwen = live.models.find(
      (model) => model.id === 'openrouter:qwen/qwen3-embedding-8b',
    )!
    expect(qwen.available).toBe(false)
    expect(qwen.pricePerMillion).toBe(0.02)
    expect(qwen.context).toBe(8192)

    const missing = live.models.find(
      (model) => model.id === 'openrouter:google/gemini-embedding-2',
    )!
    expect(missing.available).toBe(false)
    expect(missing.pricePerMillion).toBe(
      embeddingModels['openrouter:google/gemini-embedding-2'].pricePerMillion,
    )
    expect(missing.context).toBe(
      embeddingModels['openrouter:google/gemini-embedding-2'].context,
    )

    const goGemini = live.models.find((model) => model.id === 'gemini-embedding-2')!
    expect(goGemini.available).toBe(true)
    expect(goGemini.pricePerMillion).toBe(embeddingModels['gemini-embedding-2'].pricePerMillion)
    expect(goGemini.context).toBe(embeddingModels['gemini-embedding-2'].context)

    const absent = resolveEmbeddingCatalog()
    expect(absent.source).toBe('fallback')
    expect(absent.models.every((model) => model.available)).toBe(true)
    expect(absent.models.every((model) => model.source === 'fallback')).toBe(true)

    const fallback = resolveEmbeddingCatalog(
      catalog(
        empty(),
        section('fallback', {
          'openrouter:openai/text-embedding-3-large': {
            key: 'openrouter:openai/text-embedding-3-large',
            available: false,
            contextLength: 1,
            inputPricePerMillion: 999,
          },
        }),
      ),
    )
    expect(fallback.source).toBe('fallback')
    expect(fallback.models.every((model) => model.available)).toBe(true)
    expect(
      fallback.models.find((model) => model.id === 'openrouter:openai/text-embedding-3-large')!
        .pricePerMillion,
    ).toBe(embeddingModels['openrouter:openai/text-embedding-3-large'].pricePerMillion)
  })

  it('keeps localized description and input getters lazy after overlaying', () => {
    setLocale('en')
    const key: DecisionModel = 'openrouter:openai/gpt-6-luna-decisions'
    const result = resolveDecisionCatalog(
      catalog(
        section('live', {
          [key]: { key, available: true, inputPricePerMillion: 0.2 },
        }),
        empty(),
      ),
    )
    const item = result.models.find((model) => model.id === key)!
    expect(item.input).toBe('Text and images (PNG, JPEG, and WebP)')
    expect(item.description).toContain('OpenRouter')
    const englishDescription = item.description
    expect(englishDescription).toBe(decisionModels[key].description)
    const descriptor = Object.getOwnPropertyDescriptor(item, 'description')
    expect(descriptor?.get).toBeTypeOf('function')

    setLocale('pt-BR')
    expect(item.input).toBe('Texto e imagens (PNG, JPEG e WebP)')
    expect(item.description).toContain('OpenRouter')
    expect(item.description).toBe(decisionModels[key].description)
    expect(item.description).not.toBe(englishDescription)

    const embedding = resolveEmbeddingCatalog(
      catalog(
        empty(),
        section('live', {
          'openrouter:openai/text-embedding-3-large': {
            key: 'openrouter:openai/text-embedding-3-large',
            available: true,
          },
        }),
      ),
    ).models.find((model) => model.id === 'openrouter:openai/text-embedding-3-large')!
    setLocale('en')
    const english = embedding.description
    setLocale('pt-BR')
    const portuguese = embedding.description
    expect(english).toContain('OpenRouter')
    expect(portuguese).toContain('OpenRouter')
    expect(portuguese).not.toBe(english)
  })
})
