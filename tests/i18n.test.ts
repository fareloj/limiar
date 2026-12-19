import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_LOCALE,
  LOCALES,
  STORAGE_KEY,
  formatDateTime,
  formatNumber,
  getLocale,
  intlLocale,
  isLocale,
  resolveLocale,
  setLocale,
  t,
  tFor,
  translateFor,
} from '../src/lib/i18n'
import { en } from '../src/lib/locales/en'
import { ptBR } from '../src/lib/locales/pt-BR'
import {
  decimal,
  duration,
  emptyScenario,
  percent,
  payloadOf,
  time,
  verdict,
} from '../src/lib/decision'
import { defaultBench, readSuite } from '../src/lib/bench'
import {
  cosine,
  embeddingModels,
  exampleEmbedding,
  readEmbeddingDraft,
} from '../src/lib/embedding'
import { examples, exampleRun } from '../src/lib/examples'
import * as modelDocs from '../src/lib/model-docs'
import { decisionMediaError, decisionModels } from '../src/lib/models'
import { mediaCasesFor } from '../src/lib/multimodal'
import { assistantPrompt, embeddingsOutput, parseAssistantReply } from '../src/lib/assistant'
import { MODEL } from '../src/lib/decision'

afterEach(() => {
  setLocale('pt-BR')
})

describe('dicionários de idioma', () => {
  it('têm as mesmas chaves e os mesmos marcadores nos dois idiomas', () => {
    const enKeys = Object.keys(en).sort()
    const ptKeys = Object.keys(ptBR).sort()
    expect(ptKeys).toEqual(enKeys)
    const placeholders = (value: string) => [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort()
    for (const key of enKeys as (keyof typeof en)[]) {
      expect(placeholders(ptBR[key]), key).toEqual(placeholders(en[key]))
      expect(ptBR[key].length, key).toBeGreaterThan(0)
    }
  })

  it('interpola parâmetros por idioma sem alterar chaves JSON literais', () => {
    expect(translateFor('en', 'results.confidence', { value: '94%' })).toBe('94% confidence')
    expect(translateFor('pt-BR', 'results.confidence', { value: '94%' })).toBe('Confiança de 94%')
    expect(tFor('en', 'toolbar.runTimes', { count: 3 })).toBe('Run 3 times and compare')
    expect(tFor('en', 'assistantLib.instructions', { decisionCatalog: 'X' })).toContain('{"message":')
  })

  it('resolve a preferência salva e o idioma do navegador', () => {
    expect(isLocale('en')).toBe(true)
    expect(isLocale('pt-BR')).toBe(true)
    expect(isLocale('es')).toBe(false)
    expect([...LOCALES]).toEqual(['en', 'pt-BR'])
    expect(DEFAULT_LOCALE).toBe('pt-BR')
    expect(STORAGE_KEY).toBe('limiar.locale')
    expect(resolveLocale({ stored: 'en', navigatorLanguage: 'pt-BR', browser: true })).toBe('en')
    expect(resolveLocale({ stored: 'pt-BR', navigatorLanguage: 'en-US', browser: true })).toBe('pt-BR')
    expect(resolveLocale({ stored: 'es', navigatorLanguage: 'pt-BR', browser: true })).toBe('pt-BR')
    expect(resolveLocale({ stored: 'es', navigatorLanguage: 'pt-PT', browser: true })).toBe('pt-BR')
    expect(resolveLocale({ stored: null, navigatorLanguage: 'en-US', browser: true })).toBe('en')
    expect(resolveLocale({ stored: null, navigatorLanguage: 'fr-FR', browser: true })).toBe('en')
    expect(resolveLocale({ stored: null, navigatorLanguage: 'en-US', browser: false })).toBe('pt-BR')
  })

  it('inicia em pt-BR sem window e ignora idiomas inválidos', () => {
    expect(getLocale()).toBe('pt-BR')
    expect(setLocale('es')).toBe(false)
    expect(getLocale()).toBe('pt-BR')
    expect(setLocale('en')).toBe(true)
    expect(setLocale('en')).toBe(false)
    expect(getLocale()).toBe('en')
  })
})

describe('textos e formatação em inglês', () => {
  it('traduz rótulos, formatação e veredictos', () => {
    setLocale('en')
    expect(t('results.ready')).toBe('Ready to evaluate')
    expect(t('toolbar.navLab')).toBe('Lab')
    expect(t('toolbar.navBench')).toBe('Bench')
    expect(verdict({ type: 'noul', noul: 0.995 })).toBe('Yes')
    expect(verdict({ type: 'noul', noul: 0.5 })).toBe('Tie')
    expect(verdict({ type: 'noul', noul: 0.004 })).toBe('No')
    expect(verdict({ type: 'refusal' })).toBe('No decision')
    expect(percent(0.995)).toBe('99.5%')
    expect(percent(1)).toBe('100%')
    expect(decimal(1.055)).toBe('1.055')
    expect(duration(1055)).toBe('1.055 s')
    expect(formatNumber(1536)).toBe('1,536')
    const at = Date.UTC(2026, 0, 1, 15, 4, 5)
    expect(time(at)).toBe(
      new Date(at).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    )
    setLocale('pt-BR')
    expect(percent(0.004)).toBe('0,4%')
    expect(verdict({ type: 'noul', noul: 0.5 })).toBe('Empate')
  })

  it('troca descrições de modelos e documentação de forma reativa', () => {
    const decision = decisionModels['gemini-decision-2']
    const embedding = embeddingModels['gemini-embedding-2']
    const llm = modelDocs.llmDocs.find((item) => item.model === 'glm-5.3-flash')!
    expect(decision.input).toBe('Texto, imagem, áudio, vídeo e PDF')
    setLocale('en')
    expect(decision.input).toBe('Text, image, audio, video, and PDF')
    expect(decision.description).toContain('Google multimodal model')
    expect(embedding.description).toContain('Google embeddings for text')
    expect(llm.description).toContain('Fast and inexpensive')
    expect(modelDocs.docsUpdatedAt()).toBe('Dec 19, 2026')
    expect(modelDocs.docsUpdatedAt('pt-BR')).toBe('19/12/2026')
    expect(modelDocs.embeddingQualityNote()).toContain('Qualitative order')
    expect(modelDocs.decisionQualityNote()).toContain('Limiar qualitative order')
    expect(modelDocs.decisionLatency.method).toContain('Warm-up')
    setLocale('pt-BR')
    expect(decision.input).toBe('Texto, imagem, áudio, vídeo e PDF')
    expect(llm.description).toContain('Rápido e econômico')
    expect(modelDocs.docsUpdatedAt()).toBe('19/12/2026')
  })

  it('fornece exemplos, bancada e rascunho de embeddings em inglês', () => {
    setLocale('en')
    const [triage, review, memory] = examples()
    expect(triage.name).toBe('Support ticket triage')
    expect(triage.prompts.map((prompt) => prompt.id)).toEqual(['team', 'urgent', 'impact'])
    expect(triage.prompts[0].options.map((option) => option.label)).toEqual([
      'Finance',
      'Support',
      'Other',
    ])
    const run = exampleRun(triage)
    expect(run.response.answers.team).toMatchObject({ type: 'choice', choice: 'Finance' })
    expect(run.response.answers.urgent).toMatchObject({ type: 'noul', noul: 0.87 })
    expect(run.response.answers.impact).toMatchObject({ type: 'score', score: 2.9 })
    expect(review.prompts[1].options.map((option) => option.label)).toEqual([
      'Review',
      'Approve',
      'Investigate',
    ])
    expect(memory.prompts[0].yes).toBe('Both preferences were honored.')
    expect(memory.prompts[0].no).toBe('At least one preference was ignored.')

    const state = defaultBench()
    expect(state.suite.name).toBe('Support triage')
    expect(Object.keys(state.suite.questions)).toEqual(['team', 'urgent'])
    expect(state.suite.cases.map((item) => item.id)).toEqual(['refund', 'password', 'receipt'])
    expect(state.suite.cases[0].expected).toEqual({ team: 'Finance', urgent: true })
    expect(readSuite(state.suite).cases).toHaveLength(3)

    const draft = exampleEmbedding()
    expect(draft.query).toBe('How do I request a refund for a duplicate charge?')
    expect(draft.items[0]).toContain('billing team')

    setLocale('pt-BR')
    expect(examples()[0].name).toBe('Triagem de chamados')
    expect(examples()[0].prompts[0].id).toBe('equipe')
    expect(defaultBench().suite.name).toBe('Triagem de atendimento')
    expect(exampleEmbedding().query).toBe('Como pedir estorno de uma cobrança duplicada?')
  })

  it('localiza erros de validação e mídia', () => {
    setLocale('en')
    expect(() => payloadOf(emptyScenario())).toThrow('Write an input or attach a file.')
    expect(() => readEmbeddingDraft({ model: 'outro', query: 'a', items: ['b'] })).toThrow(
      'Choose an embedding model available in Limiar.',
    )
    expect(() =>
      readEmbeddingDraft({
        model: 'qwen3-embedding-8b',
        query: 'a',
        items: ['b'],
        dimensions: 1024,
      }),
    ).toThrow(/native dimension/)
    expect(() => readSuite({})).toThrow(/limiar\.bench\/1/)
    expect(() => cosine([1], [1, 2])).toThrow('Vectors with different dimensions.')
    expect(decisionMediaError('jev-1.16', [{ type: 'audio', mime_type: 'audio/wav' }])).toBe(
      'Jev 1.16 does not accept audio. Accepted input: Text and images (PNG and JPEG).',
    )
    expect(
      decisionMediaError('jev-1.16', [{ type: 'image', mime_type: 'image/webp' }]),
    ).toBe('Jev 1.16 does not accept this image format (image/webp). Accepted formats: PNG, JPEG.')
  })

  it('mantém fixtures multimodais em inglês consistentes com o gabarito', () => {
    for (const item of mediaCasesFor('en')) {
      for (const [id, expected] of Object.entries(item.expected)) {
        const question = item.questions[id] as
          | { type: 'choice'; criteria: Record<string, string> }
          | { type: 'noul' }
          | { type: 'score'; criteria: string[] }
        if (question.type === 'choice')
          expect(Object.hasOwn(question.criteria, String(expected)), item.id + '/' + id).toBe(true)
        if (question.type === 'noul') expect(typeof expected, item.id + '/' + id).toBe('boolean')
        if (question.type === 'score')
          expect(typeof expected === 'number' && expected < question.criteria.length).toBe(true)
      }
    }
    expect(mediaCasesFor('en')[0].title).toBe('Shape and color')
    expect(mediaCasesFor('en')[0].expected).toEqual({ forma: 'Triangle', laranja: true })
    expect(mediaCasesFor('pt-BR')[0].title).toBe('Forma e cor')
    expect(mediaCasesFor('pt-BR')[0].expected).toEqual({ forma: 'Triângulo', laranja: true })
  })

  it('traduz o assistente, o protocolo e os resultados', () => {
    setLocale('en')
    const prompt = assistantPrompt('Qual modelo usar?', {
      screen: 'Lab',
      decisionModel: MODEL,
      benchModel: MODEL,
      caseCount: 0,
      optional: {},
    })
    expect(prompt).toContain('You are the usage assistant for the Limiar Windows app.')
    expect(prompt).toContain('gemini-decision-2')
    expect(prompt).toContain('qwen3-embedding-8b')
    const reply = parseAssistantReply(
      JSON.stringify({ message: 'Done', action: { kind: 'unknown_tool' } }),
    )
    expect(reply.warning).toBe('The proposed action does not belong to the assistant tools.')
    expect(parseAssistantReply(JSON.stringify({ message: 'Hello' })).message).toBe('Hello')
    const output = embeddingsOutput({
      model: 'qwen3-embedding-8b',
      input: ['query', 'text'],
      requestedDimensions: null,
      dimensions: 4096,
      vectors: [Array(4096).fill(1), Array(4096).fill(1)],
      durationMs: 100,
    })
    expect(output.detail).toBe('2 vectors · 4,096 dimensions · 100 ms')
    expect(output.rows).toEqual(['Text 1 · cosine 1'])
  })
})

describe('carregamento sob demanda dos dicionários', () => {
  function browserGlobals(stored: string | null = null, language = 'pt-BR') {
    const storage = new Map<string, string>()
    if (stored !== null) storage.set(STORAGE_KEY, stored)
    const documentElement = { lang: '' }
    vi.stubGlobal('window', {})
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
    })
    vi.stubGlobal('document', { documentElement })
    vi.stubGlobal('navigator', { language })
    return { storage, documentElement }
  }

  function cleanupFreshI18n() {
    vi.unstubAllGlobals()
    vi.doUnmock('../src/lib/locales/en')
    vi.resetModules()
  }

  it('detecta o idioma inicial e carrega somente o dicionário ativo antes do uso', async () => {
    vi.resetModules()
    const { documentElement } = browserGlobals(null, 'en-US')
    try {
      const i18n = await import('../src/lib/i18n')
      expect(i18n.getLocale()).toBe('en')
      expect(documentElement.lang).toBe('en')
      expect(i18n.isLocaleLoaded('en')).toBe(false)
      expect(i18n.isLocaleLoaded('pt-BR')).toBe(false)
      expect(await i18n.loadLocale('en')).toBe(true)
      expect(i18n.isLocaleLoaded('en')).toBe(true)
      expect(i18n.isLocaleLoaded('pt-BR')).toBe(false)
      expect(i18n.t('results.ready')).toBe('Ready to evaluate')
      expect(await i18n.loadLocale('en')).toBe(true)
      expect(await i18n.loadLocale('es')).toBe(false)
    } finally {
      cleanupFreshI18n()
    }
  })

  it('respeita a preferência salva sobre o idioma do navegador', async () => {
    vi.resetModules()
    const { storage, documentElement } = browserGlobals('pt-BR', 'en-US')
    try {
      const i18n = await import('../src/lib/i18n')
      expect(i18n.getLocale()).toBe('pt-BR')
      expect(documentElement.lang).toBe('pt-BR')
      expect(await i18n.loadLocale('pt-BR')).toBe(true)
      expect(i18n.t('results.ready')).toBe('Pronto para avaliar')
      expect(storage.get(STORAGE_KEY)).toBe('pt-BR')
    } finally {
      cleanupFreshI18n()
    }
  })

  it('carrega o dicionário ausente ao trocar de idioma, atualiza a interface e persiste', async () => {
    vi.resetModules()
    const { storage, documentElement } = browserGlobals(null, 'pt-BR')
    try {
      const i18n = await import('../src/lib/i18n')
      expect(i18n.getLocale()).toBe('pt-BR')
      expect(i18n.isLocaleLoaded('en')).toBe(false)
      expect(await i18n.loadLocale('pt-BR')).toBe(true)
      const changes: [string, string][] = []
      i18n.onLocaleChange((previous, next) => changes.push([previous, next]))
      const switched = new Promise<void>((resolve) => {
        i18n.onLocaleChange(() => resolve())
      })
      expect(i18n.setLocale('en')).toBe(true)
      expect(i18n.getLocale()).toBe('pt-BR')
      expect(i18n.t('results.ready')).toBe('Pronto para avaliar')
      expect(storage.get(STORAGE_KEY)).toBeUndefined()
      await switched
      expect(i18n.getLocale()).toBe('en')
      expect(i18n.isLocaleLoaded('en')).toBe(true)
      expect(i18n.t('results.ready')).toBe('Ready to evaluate')
      expect(storage.get(STORAGE_KEY)).toBe('en')
      expect(documentElement.lang).toBe('en')
      expect(changes).toEqual([['pt-BR', 'en']])
    } finally {
      cleanupFreshI18n()
    }
  })

  it('cancela a troca pendente se o usuário voltar ao idioma atual', async () => {
    vi.resetModules()
    const { storage, documentElement } = browserGlobals(null, 'pt-BR')
    try {
      const i18n = await import('../src/lib/i18n')
      expect(await i18n.loadLocale('pt-BR')).toBe(true)
      const changes: string[] = []
      i18n.onLocaleChange((_, next) => changes.push(next))
      expect(i18n.setLocale('en')).toBe(true)
      expect(i18n.setLocale('pt-BR')).toBe(false)
      expect(await i18n.loadLocale('en')).toBe(true)
      await Promise.resolve()
      expect(i18n.getLocale()).toBe('pt-BR')
      expect(changes).toEqual([])
      expect(storage.get(STORAGE_KEY)).toBeUndefined()
      expect(documentElement.lang).toBe('pt-BR')
    } finally {
      cleanupFreshI18n()
    }
  })

  it('mantém o idioma anterior e permite tentar de novo quando o chunk falha', async () => {
    vi.resetModules()
    vi.doMock('../src/lib/locales/en', () => {
      throw new Error('offline')
    })
    const { storage, documentElement } = browserGlobals(null, 'pt-BR')
    try {
      const i18n = await import('../src/lib/i18n')
      expect(await i18n.loadLocale('pt-BR')).toBe(true)
      const changes: string[] = []
      i18n.onLocaleChange((_, next) => changes.push(next))
      expect(i18n.setLocale('en')).toBe(true)
      expect(await i18n.loadLocale('en')).toBe(false)
      expect(i18n.getLocale()).toBe('pt-BR')
      expect(i18n.t('results.ready')).toBe('Pronto para avaliar')
      expect(storage.get(STORAGE_KEY)).toBeUndefined()
      expect(documentElement.lang).toBe('pt-BR')
      expect(changes).toEqual([])
      vi.doUnmock('../src/lib/locales/en')
      vi.resetModules()
      expect(i18n.setLocale('en')).toBe(true)
      expect(await i18n.loadLocale('en')).toBe(true)
      await Promise.resolve()
      expect(i18n.getLocale()).toBe('en')
      expect(i18n.t('results.ready')).toBe('Ready to evaluate')
      expect(storage.get(STORAGE_KEY)).toBe('en')
      expect(documentElement.lang).toBe('en')
      expect(changes).toEqual(['en'])
    } finally {
      cleanupFreshI18n()
    }
  })
})

describe('cache de formatação e modelos', () => {
  const locales = ['en', 'pt-BR'] as const

  it('mantém o Intl.NumberFormat idêntico ao original por idioma e opções', () => {
    const optionsList: (Intl.NumberFormatOptions | undefined)[] = [
      undefined,
      { style: 'percent', maximumFractionDigits: 2 },
      { maximumFractionDigits: 3 },
      { minimumFractionDigits: 3, maximumFractionDigits: 3 },
      { minimumFractionDigits: 1, maximumFractionDigits: 1 },
      { maximumFractionDigits: 2 },
      { maximumFractionDigits: 0 },
      { useGrouping: false },
      { style: 'currency', currency: 'USD' },
      { style: 'currency', currency: 'BRL' },
      { style: 'currency', currency: 'EUR', minimumFractionDigits: 0 },
      { notation: 'compact', maximumFractionDigits: 1 },
    ]
    const values = [0, 0.995, 0.004, 1.055, 1536, 4096, 1234567.89, -42.5]
    for (const locale of locales) {
      const tag = intlLocale(locale)
      for (const options of optionsList) {
        for (const value of values) {
          expect(
            formatNumber(value, options, locale),
            `${locale} ${JSON.stringify(options)} ${value}`,
          ).toBe(value.toLocaleString(tag, options))
        }
      }
    }
    expect(
      formatNumber(0.995, { style: 'percent', maximumFractionDigits: 2 }, 'en'),
    ).toBe('99.5%')
    expect(
      formatNumber(0.995, { style: 'percent', maximumFractionDigits: 2 }, 'pt-BR'),
    ).toBe('99,5%')
    expect(formatNumber(1536, undefined, 'en')).toBe('1,536')
    expect(formatNumber(1536, undefined, 'pt-BR')).toBe('1.536')
    expect(formatNumber(1.055, { maximumFractionDigits: 3 }, 'en')).toBe('1.055')
    expect(formatNumber(1.055, { maximumFractionDigits: 3 }, 'pt-BR')).toBe('1,055')
    expect(
      formatNumber(1234.5, { maximumFractionDigits: 1, minimumFractionDigits: 1 }, 'en'),
    ).toBe('1,234.5')
    expect(
      formatNumber(1234.5, { minimumFractionDigits: 1, maximumFractionDigits: 1 }, 'pt-BR'),
    ).toBe('1.234,5')
    setLocale('en')
    expect(formatNumber(1536)).toBe('1,536')
    setLocale('pt-BR')
    expect(formatNumber(1536)).toBe('1.536')
  })

  it('mantém o Intl.DateTimeFormat idêntico ao original por idioma', () => {
    const instants = [
      Date.UTC(2026, 0, 1, 15, 4, 5),
      Date.UTC(2026, 11, 18, 23, 59, 59),
      Date.UTC(2024, 1, 29, 12, 0, 0),
      0,
    ]
    for (const locale of locales) {
      const tag = intlLocale(locale)
      for (const at of instants) {
        expect(formatDateTime(at, locale), `${locale} ${at}`).toBe(
          new Date(at).toLocaleString(tag),
        )
      }
    }
    setLocale('en')
    expect(formatDateTime(instants[0])).toBe(new Date(instants[0]).toLocaleString('en-US'))
    setLocale('pt-BR')
    expect(formatDateTime(instants[0])).toBe(new Date(instants[0]).toLocaleString('pt-BR'))
  })

  it('interpola todos os textos exatamente como o replace original', () => {
    const dictionaries = { en, 'pt-BR': ptBR }
    const reference = (
      template: string,
      params: Record<string, string | number>,
    ): string =>
      template.replace(/\{(\w+)\}/g, (match, name: string) =>
        Object.hasOwn(params, name) ? String(params[name]) : match,
      )
    for (const locale of locales) {
      const dictionary = dictionaries[locale]
      for (const key of Object.keys(dictionary) as (keyof typeof en)[]) {
        const template = dictionary[key]
        expect(translateFor(locale, key), `${locale}/${key}`).toBe(template)
        const names = [...template.matchAll(/\{(\w+)\}/g)].map((match) => match[1])
        const params: Record<string, string | number> = {}
        for (const [index, name] of names.entries()) {
          params[name] = index === 0 ? 'valor $& {x}' : index === 1 ? 0 : `${locale}-${name}`
        }
        expect(translateFor(locale, key, params), `${locale}/${key} params`).toBe(
          reference(template, params),
        )
        expect(translateFor(locale, key, { zzz_missing: 1 }), `${locale}/${key} missing`).toBe(
          reference(template, { zzz_missing: 1 }),
        )
      }
    }
    const inherited = Object.create({ value: 'herdado' }) as Record<string, string>
    expect(translateFor('en', 'results.confidence', inherited)).toBe('{value} confidence')
    expect(translateFor('pt-BR', 'results.confidence', inherited)).toBe('Confiança de {value}')
  })
})
