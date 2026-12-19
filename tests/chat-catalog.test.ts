import { beforeAll, describe, expect, it } from 'vitest'
import {
  aaChatBenchmarks,
  fallbackChatModels,
  FEATURED_CHAT_MODELS,
  filterAndSortChatModels,
  formatModelPricePair,
  MAX_FILTERED_CHAT_RESULTS,
  validChatModelId,
} from '../src/lib/chat-catalog'
import { emptyScenario } from '../src/lib/decision'
import { loadLocale } from '../src/lib/i18n'
import { decodeWorkspace, encodeWorkspace } from '../src/lib/workspace'

beforeAll(async () => {
  await Promise.all([loadLocale('en'), loadLocale('pt-BR')])
})

describe('dynamic chat model catalog', () => {
  it('ships all 30 fallback chat models covering every OpenCode Go protocol group', () => {
    expect(fallbackChatModels.length).toBe(30)
    const protocols = new Set(fallbackChatModels.map((model) => model.protocol))
    expect(protocols.has('chat-completions')).toBe(true)
    expect(protocols.has('messages')).toBe(true)
    expect(protocols.has('responses')).toBe(true)
    expect(protocols.has('generate-content')).toBe(true)
  })

  it('guards against prototype keys and duplicate catalog entries', () => {
    const deduped = filterAndSortChatModels([
      ...fallbackChatModels.slice(0, 2),
      fallbackChatModels[0],
      {
        id: 'constructor',
        name: 'Constructor Test',
        protocol: 'chat-completions',
        endpoint: 'https://opencode.ai/inference/go/openai/v1/chat/completions',
        hasPeakMultiplier: false,
        featured: false,
      },
    ], { sort: 'intelligence' })
    expect(deduped.matched).toBe(3)
    const ctor = deduped.items.find((item) => item.id === 'constructor')
    expect(ctor?.aaIndex).toBeNull()
    expect(ctor?.outputSpeed).toBeNull()
  })

  it('shows the 4 featured defaults and keeps a non-featured active model visible', () => {
    const def = filterAndSortChatModels(fallbackChatModels, {
      selectedId: 'deepseek-v4.1-flash',
    })
    expect(def.filtered).toBe(false)
    expect(def.items.map((item) => item.id)).toEqual([...FEATURED_CHAT_MODELS])

    const withCurrent = filterAndSortChatModels(fallbackChatModels, {
      selectedId: 'glm-5.3-flash',
    })
    expect(withCurrent.items.map((item) => item.id)).toEqual([
      ...FEATURED_CHAT_MODELS,
      'glm-5.3-flash',
    ])
  })

  it('filters by name, id, and family and caps filtered results at 5', () => {
    const byFamily = filterAndSortChatModels(fallbackChatModels, { query: 'qwen' })
    expect(byFamily.filtered).toBe(true)
    expect(byFamily.matched).toBeGreaterThanOrEqual(4)
    expect(byFamily.items.length).toBeLessThanOrEqual(MAX_FILTERED_CHAT_RESULTS)
    expect(byFamily.items.every((item) => item.id.includes('qwen'))).toBe(true)

    const allSorted = filterAndSortChatModels(fallbackChatModels, { sort: 'price' })
    expect(allSorted.truncated).toBe(true)
    expect(allSorted.matched).toBe(fallbackChatModels.length)
    expect(allSorted.items).toHaveLength(MAX_FILTERED_CHAT_RESULTS)
  })

  it('sorts by AA v5.1, speed, and output price with missing values always last', () => {
    const byAa = filterAndSortChatModels(fallbackChatModels, { sort: 'intelligence' })
    expect(byAa.items).toHaveLength(5)
    expect(byAa.items[0].id).toBe('kimi-k3.1-pro')
    for (let i = 1; i < byAa.items.length; i++) {
      expect(byAa.items[i - 1].aaIndex ?? -1).toBeGreaterThanOrEqual(byAa.items[i].aaIndex ?? -1)
    }

    const bySpeed = filterAndSortChatModels(fallbackChatModels, { sort: 'speed' })
    expect(bySpeed.items[0].id).toBe('beam-contributor')
    for (let i = 1; i < bySpeed.items.length; i++) {
      expect(bySpeed.items[i - 1].outputSpeed ?? -1).toBeGreaterThanOrEqual(
        bySpeed.items[i].outputSpeed ?? -1,
      )
    }

    const byPrice = filterAndSortChatModels(fallbackChatModels, { sort: 'price' })
    expect(byPrice.items[0].outputPrice).toBe(0)
    for (let i = 1; i < byPrice.items.length; i++) {
      expect(byPrice.items[i - 1].outputPrice ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(
        byPrice.items[i].outputPrice ?? Number.POSITIVE_INFINITY,
      )
    }

    // Search containing both scored and unscored models puts unscored last.
    const kimiSearch = filterAndSortChatModels(fallbackChatModels, {
      query: 'kimi',
      sort: 'intelligence',
    })
    expect(kimiSearch.items.map((item) => item.id)).toEqual(['kimi-k3.1-pro', 'kimi-k3'])
    expect(aaChatBenchmarks['kimi-k3']).toBeUndefined()
  })

  it('formats free models as $0 and keeps peak multiplier metadata', () => {
    const free = fallbackChatModels.find((item) => item.id === 'subq-savant-1.4-free')!
    expect(formatModelPricePair(free, 'en')).toBe('$0 (free)')
    expect(formatModelPricePair(free, 'pt-BR')).toBe('$0 (grátis)')
    const deepseek = fallbackChatModels.find((item) => item.id === 'deepseek-v4.1-flash')!
    expect(deepseek.hasPeakMultiplier).toBe(true)
    expect(deepseek.peakFactor).toBe(2)
  })

  it('validates dynamic textModel IDs safely in workspaces', () => {
    expect(validChatModelId('claude-haiku-5-5')).toBe(true)
    expect(validChatModelId('gemini-4-argon')).toBe(true)
    expect(validChatModelId('deepseek-v4.1-flash')).toBe(true)
    expect(validChatModelId('../bad')).toBe(false)
    expect(validChatModelId('bad?q=1')).toBe(false)
    expect(validChatModelId('')).toBe(false)

    const encoded = encodeWorkspace({
      active: 0,
      books: [
        {
          draft: emptyScenario(),
          decisionModel: 'gemini-decision-2',
          history: [],
          count: 0,
          conversations: [],
          textTurns: [
            {
              question: 'Oi',
              text: 'Olá',
              model: 'claude-haiku-5-5',
              durationMs: 120,
            },
          ],
          textDraft: '',
          textModel: 'gemini-4-argon',
          includeScenario: false,
          chatQuestion: {
            id: 'q',
            type: 'noul',
            instructions: 'Check',
            options: [],
            levels: [],
            yes: '',
            no: '',
          },
          useHistory: false,
        },
      ],
    })
    const decoded = decodeWorkspace(encoded)
    expect(decoded.books[0].textModel).toBe('gemini-4-argon')
    expect(decoded.books[0].textTurns[0].model).toBe('claude-haiku-5-5')

    // Regression: legacy/IPC text turns may serialize usage as null
    const withNullUsage = encoded.replace(
      '"durationMs":120}',
      '"durationMs":120,"usage":null}',
    )
    expect(decodeWorkspace(withNullUsage).books[0].textTurns[0].usage).toBeNull()
  })
})
