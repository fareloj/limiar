import { afterEach, describe, expect, it } from 'vitest'
import { setLocale } from '../src/lib/i18n'
import {
  DEFAULT_DECISION,
  decisionMediaError,
  decisionModels,
  isDecisionModel,
} from '../src/lib/models'
import {
  DEFAULT_EMBEDDING_MODEL,
  embeddingModels,
  isEmbeddingModel,
  readEmbeddingDraft,
  validEmbeddingDimensions,
} from '../src/lib/embedding'
import {
  decisionEndpoint,
  embeddingEndpoint,
  envKey,
  isOpenRouterKey,
  providerEndpoints,
  providerLabel,
  providerOfDecisionModel,
  providerOfEmbeddingModel,
  providerOfModelKey,
  remoteModelId,
} from '../src/lib/providers'

afterEach(() => {
  setLocale('pt-BR')
})

describe('provedores e catálogo compartilhado', () => {
  it('exposes both providers and preserves legacy Go keys', () => {
    expect(envKey('go')).toBe('OPENCODE_GO_KEY')
    expect(envKey('openrouter')).toBe('OPENROUTER_API_KEY')
    expect(providerLabel('go')).toBe('OpenCode Go')
    expect(providerLabel('openrouter')).toBe('OpenRouter')
    setLocale('en')
    expect(providerLabel('go')).toBe('OpenCode Go')
    expect(providerLabel('openrouter')).toBe('OpenRouter')

    expect(DEFAULT_DECISION).toBe('gemini-decision-2')
    expect(DEFAULT_EMBEDDING_MODEL).toBe('gemini-embedding-2')
    expect(isDecisionModel('gemini-decision-2')).toBe(true)
    expect(isDecisionModel('jev-1.16')).toBe(true)
    expect(isEmbeddingModel('gemini-embedding-2')).toBe(true)
    expect(isEmbeddingModel('qwen3-embedding-8b')).toBe(true)
    expect(providerOfDecisionModel('gemini-decision-2')).toBe('go')
    expect(providerOfDecisionModel('openrouter:google/gemini-decision-2')).toBe('openrouter')
    expect(providerOfEmbeddingModel('gemini-embedding-2')).toBe('go')
    expect(providerOfEmbeddingModel('openrouter:openai/text-embedding-3-large')).toBe('openrouter')
  })

  it('parses composite keys and formats provider endpoints', () => {
    expect(isOpenRouterKey('openrouter:google/gemini-decision-2')).toBe(true)
    expect(isOpenRouterKey('gemini-decision-2')).toBe(false)
    expect(remoteModelId('openrouter:google/gemini-decision-2')).toBe('google/gemini-decision-2')
    expect(remoteModelId('gemini-decision-2')).toBe('gemini-decision-2')
    expect(remoteModelId('openrouter:openai/gpt-6-luna-decisions')).toBe(
      'openai/gpt-6-luna-decisions',
    )
    expect(providerOfModelKey('gemini-decision-2')).toBe('go')
    expect(providerOfModelKey('openrouter:google/gemini-decision-2')).toBe('openrouter')
    expect(providerOfModelKey('openrouter:openai/text-embedding-3-large')).toBe('openrouter')
    expect(providerOfModelKey('unknown-model')).toBeUndefined()

    expect(providerEndpoints('go')).toEqual({
      decision: 'https://opencode.ai/inference/go/systemone/v1/systemone',
      embedding: 'https://opencode.ai/inference/go/openai/v1/embeddings',
      keyStatus: 'https://opencode.ai/inference/go/v1/usage',
    })
    expect(providerEndpoints('openrouter')).toEqual({
      decision: 'https://openrouter.ai/api/v1/decisions',
      embedding: 'https://openrouter.ai/api/v1/embeddings',
      keyStatus: 'https://openrouter.ai/api/v1/key',
      decisionCatalog: 'https://openrouter.ai/api/v1/models?output_modalities=decisions',
      embeddingCatalog: 'https://openrouter.ai/api/v1/embeddings/models',
    })
    expect(decisionEndpoint('go')).toBe('https://opencode.ai/inference/go/systemone/v1/systemone')
    expect(decisionEndpoint('openrouter')).toBe('https://openrouter.ai/api/v1/decisions')
    expect(embeddingEndpoint('go')).toBe('https://opencode.ai/inference/go/openai/v1/embeddings')
    expect(embeddingEndpoint('openrouter')).toBe('https://openrouter.ai/api/v1/embeddings')
  })

  it('builds OR catalog entries from the shared registry', () => {
    const orGemini = decisionModels['openrouter:google/gemini-decision-2']
    expect(orGemini).toMatchObject({
      name: 'Gemini Decision 2',
      provider: 'openrouter',
      remoteId: 'google/gemini-decision-2',
      context: 262144,
      pricePerMillion: 0.1,
      decisionIndex: 79,
    })
    expect(orGemini.media).toEqual(['image', 'audio', 'video', 'document'])
    expect(orGemini.mediaRules.map((rule) => rule.type)).toEqual([
      'image',
      'audio',
      'video',
      'document',
    ])
    const orGeminiAudio = orGemini.mediaRules.find((rule) => rule.type === 'audio')!
    expect(orGeminiAudio.mimes).toContain('audio/wav')
    expect(orGeminiAudio.mimes).not.toContain('audio/l16')

    const orGpt6 = decisionModels['openrouter:openai/gpt-6-luna-decisions']
    expect(orGpt6).toMatchObject({
      provider: 'openrouter',
      remoteId: 'openai/gpt-6-luna-decisions',
      context: 1050000,
      pricePerMillion: 0.1,
      decisionIndex: 60,
      media: ['image'],
    })
    expect(orGpt6.mediaRules).toEqual([
      { type: 'image', mimes: ['image/png', 'image/jpeg', 'image/webp'] },
    ])

    const orJev116 = decisionModels['openrouter:typesafe/jev-1.16']
    expect(orJev116).toMatchObject({
      provider: 'openrouter',
      remoteId: 'typesafe/jev-1.16',
      context: 262144,
      pricePerMillion: 0.021,
      decisionIndex: null,
    })
    expect(decisionModels['openrouter:typesafe/jev-1.14'].decisionIndex).toBe(66)
    expect(decisionModels['openrouter:liquid/d1.3']).toMatchObject({
      context: 65536,
      pricePerMillion: 0.02,
      decisionIndex: 75,
    })
    expect(decisionModels['openrouter:microsoft/microsoft-decision-1.1']).toMatchObject({
      context: 32768,
      pricePerMillion: 0.042,
      decisionIndex: 68,
    })
    expect(decisionModels['openrouter:subquadratic/subq-snap-1.3']).toMatchObject({
      context: 393216,
      pricePerMillion: 0.02,
      decisionIndex: 77,
    })

    setLocale('en')
    expect(orGpt6.input).toBe('Text and images (PNG, JPEG, and WebP)')
    expect(orGemini.description).toContain('OpenRouter')
    expect(orGpt6.description).toContain('OpenRouter')
    expect(decisionModels['openrouter:liquid/d1.3'].input).toBe(
      'Text and images (PNG, JPEG, and WebP)',
    )
    expect(decisionModels['openrouter:microsoft/microsoft-decision-1.1'].input).toBe(
      'Text and images (PNG and JPEG)',
    )
    expect(decisionModels['openrouter:typesafe/jev-1.14'].description).toContain('OpenRouter')

    const orGeminiEmbedding = embeddingModels['openrouter:google/gemini-embedding-2']
    expect(orGeminiEmbedding).toMatchObject({
      name: 'Gemini Embedding 2',
      provider: 'openrouter',
      remoteId: 'google/gemini-embedding-2',
      dimensions: [768, 1536, 3072],
      defaultDimensions: 768,
      maxDimensions: 3072,
      context: 8192,
      pricePerMillion: 0.2,
    })
    expect(orGeminiEmbedding.description).toContain('OpenRouter')
    expect(embeddingModels['openrouter:qwen/qwen3-embedding-8b']).toMatchObject({
      provider: 'openrouter',
      remoteId: 'qwen/qwen3-embedding-8b',
      dimensions: [],
      defaultDimensions: null,
      maxDimensions: 4096,
      context: 40960,
      pricePerMillion: 0.01,
    })
    expect(embeddingModels['openrouter:openai/text-embedding-3-small']).toMatchObject({
      provider: 'openrouter',
      remoteId: 'openai/text-embedding-3-small',
      dimensions: [512, 1536],
      defaultDimensions: 1536,
      maxDimensions: 1536,
      context: 8192,
      pricePerMillion: 0.02,
    })
    expect(embeddingModels['openrouter:openai/text-embedding-3-large']).toMatchObject({
      provider: 'openrouter',
      remoteId: 'openai/text-embedding-3-large',
      dimensions: [1024, 3072],
      defaultDimensions: 3072,
      maxDimensions: 3072,
      context: 8192,
      pricePerMillion: 0.13,
    })
    expect(embeddingModels['openrouter:openai/text-embedding-3-large'].description).toContain(
      'OpenRouter',
    )

    const goGemini = decisionModels['gemini-decision-2']
    expect(goGemini).toMatchObject({
      provider: 'go',
      remoteId: 'gemini-decision-2',
      context: 262144,
      pricePerMillion: 0.1,
      decisionIndex: null,
    })
    expect(goGemini.mediaRules.find((rule) => rule.type === 'audio')!.mimes).toContain('audio/l16')
    expect(embeddingModels['gemini-embedding-2']).toMatchObject({
      provider: 'go',
      remoteId: 'gemini-embedding-2',
      pricePerMillion: 0.2,
    })
  })

  it('validates OR media differences and embedding dimensions', () => {
    setLocale('en')
    const image = (mime_type: string) => ({ type: 'image', mime_type })
    const audio = (mime_type: string) => ({ type: 'audio', mime_type })

    const orGpt6Gif = decisionMediaError('openrouter:openai/gpt-6-luna-decisions', [
      image('image/gif'),
    ])
    expect(orGpt6Gif).toContain('image/gif')
    expect(orGpt6Gif).toContain('PNG, JPEG, WEBP')
    expect(
      decisionMediaError('openrouter:openai/gpt-6-luna-decisions', [image('image/webp')]),
    ).toBeUndefined()
    expect(decisionMediaError('gpt-6-luna-decision', [image('image/gif')])).toBeUndefined()

    const orGeminiL16 = decisionMediaError('openrouter:google/gemini-decision-2', [
      audio('audio/l16'),
    ])
    expect(orGeminiL16).toContain('audio/l16')
    expect(orGeminiL16).toContain('Accepted formats')
    expect(
      decisionMediaError('openrouter:google/gemini-decision-2', [audio('audio/wav')]),
    ).toBeUndefined()
    expect(decisionMediaError('gemini-decision-2', [audio('audio/l16')])).toBeUndefined()

    expect(
      decisionMediaError('openrouter:typesafe/jev-1.16', [image('image/webp')]),
    ).toContain('image/webp')
    expect(
      decisionMediaError('openrouter:typesafe/jev-1.16', [image('image/png')]),
    ).toBeUndefined()
    expect(
      decisionMediaError('openrouter:openai/gpt-6-luna-decisions', [audio('audio/wav')]),
    ).toBe(
      'GPT-6 Luna Decision does not accept audio. Accepted input: Text and images (PNG, JPEG, and WebP).',
    )

    expect(validEmbeddingDimensions('openrouter:openai/text-embedding-3-large', 1024)).toBe(true)
    expect(validEmbeddingDimensions('openrouter:openai/text-embedding-3-large', 3072)).toBe(true)
    expect(validEmbeddingDimensions('openrouter:openai/text-embedding-3-large', 1536)).toBe(false)
    expect(
      readEmbeddingDraft({
        model: 'openrouter:openai/text-embedding-3-large',
        query: 'a',
        items: ['b'],
        dimensions: 1024,
      }),
    ).toMatchObject({ model: 'openrouter:openai/text-embedding-3-large', dimensions: 1024 })
    expect(() =>
      readEmbeddingDraft({
        model: 'openrouter:openai/text-embedding-3-large',
        query: 'a',
        items: ['b'],
        dimensions: 1536,
      }),
    ).toThrow(/1,024 or 3,072/)
    expect(
      readEmbeddingDraft({
        model: 'openrouter:qwen/qwen3-embedding-8b',
        query: 'a',
        items: ['b'],
        dimensions: null,
      }),
    ).toMatchObject({ dimensions: null })
    expect(() =>
      readEmbeddingDraft({
        model: 'openrouter:qwen/qwen3-embedding-8b',
        query: 'a',
        items: ['b'],
        dimensions: 1024,
      }),
    ).toThrow(/native dimension/)
    expect(validEmbeddingDimensions('openrouter:openai/text-embedding-3-small', 512)).toBe(true)
    expect(validEmbeddingDimensions('openrouter:openai/text-embedding-3-small', 1536)).toBe(true)
    expect(validEmbeddingDimensions('gemini-embedding-2', 768)).toBe(true)
    expect(validEmbeddingDimensions('text-embedding-3-small', 512)).toBe(true)
    expect(validEmbeddingDimensions('qwen3-embedding-8b', null)).toBe(true)
  })
})
