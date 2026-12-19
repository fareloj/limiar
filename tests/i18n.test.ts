import { afterEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_LOCALE,
  LOCALES,
  STORAGE_KEY,
  formatNumber,
  getLocale,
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
    const llm = modelDocs.llmDocs[0]
    expect(decision.input).toBe('Texto, imagem, áudio, vídeo e PDF')
    setLocale('en')
    expect(decision.input).toBe('Text, image, audio, video, and PDF')
    expect(decision.description).toContain('Google multimodal model')
    expect(embedding.description).toContain('Google embeddings for text')
    expect(llm.description).toContain('Fast and inexpensive')
    expect(modelDocs.docsUpdatedAt()).toBe('Dec 18, 2026')
    expect(modelDocs.docsUpdatedAt('pt-BR')).toBe('18/12/2026')
    expect(modelDocs.embeddingQualityNote()).toContain('Qualitative order')
    expect(modelDocs.decisionQualityNote()).toContain('Limiar qualitative order')
    expect(modelDocs.decisionLatency.method).toContain('Warm-up')
    setLocale('pt-BR')
    expect(decision.input).toBe('Texto, imagem, áudio, vídeo e PDF')
    expect(llm.description).toContain('Rápido e econômico')
    expect(modelDocs.docsUpdatedAt()).toBe('18/12/2026')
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
