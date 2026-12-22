import { describe, expect, it } from 'vitest'
import {
  assistantPrompt,
  decisionWithModel,
  embeddingDraft,
  embeddingsOutput,
  parseAssistantReply,
  textScenarioContext,
} from '../src/lib/assistant'
import { MODEL, type Payload } from '../src/lib/decision'

const decode = (action: unknown) =>
  parseAssistantReply(JSON.stringify({ message: 'Preparei uma proposta.', action }))

describe('protocolo local da Ajuda com IA', () => {
  it('aceita uma proposta única e fechada', () => {
    const answer = decode({ kind: 'run_scenario', model: 'jev-1.16' })
    expect(answer.action).toEqual({ kind: 'run_scenario', model: 'jev-1.16' })
    expect(answer.warning).toBeUndefined()
  })

  it('rejeita ferramentas arbitrárias, campos extras e modelos inválidos', () => {
    for (const action of [
      { kind: 'run_command', command: 'whoami' },
      { kind: 'run_embeddings', input: 'texto extra' },
      { kind: 'run_bench', model: 'outro' },
      [{ kind: 'run_scenario' }, { kind: 'run_embeddings' }],
    ]) {
      expect(decode(action).action).toBeUndefined()
      expect(decode(action).warning).toBeTruthy()
    }
  })

  it('rejeita um gabarito incompatível e parâmetros de embeddings fora do contrato', () => {
    const bench = decode({
      kind: 'draft_bench',
      model: MODEL,
      suite: {
        format: 'limiar.bench/1',
        name: 'Teste',
        questions: { urgente: { type: 'noul', instructions: 'É urgente?' } },
        cases: [{ id: 'a', input: 'Agora', expected: { urgente: 'sim' } }],
      },
    })
    expect(bench.warning).toMatch(/Gabarito inválido/)
    expect(bench.action).toBeUndefined()
    expect(
      decode({ kind: 'draft_embeddings', query: 'teste', items: [' '], dimensions: 768 }).action,
    ).toBeUndefined()
  })

  it('trata texto livre e respostas interrompidas como mensagens sem ações', () => {
    const json = JSON.stringify({ message: 'Revise', action: { kind: 'run_bench' } })
    expect(parseAssistantReply('A orientação completa')).toEqual({ message: 'A orientação completa' })
    expect(parseAssistantReply('Texto antes do JSON ' + json).action).toBeUndefined()
    expect(parseAssistantReply(json, 'length').action).toBeUndefined()
    expect(parseAssistantReply(json, 'content_filter').action).toBeUndefined()
    expect(parseAssistantReply('\x60\x60\x60json\n' + json + '\n\x60\x60\x60').action?.kind).toBe(
      'run_bench',
    )
  })

  it('formata o contexto autorizado como dados e exclui anexos', () => {
    const payload: Payload = {
      model: MODEL,
      input: [
        { type: 'text', text: 'Contexto autorizado' },
        { type: 'image', mime_type: 'image/png', data: 'BASE64-PRIVADO' },
      ],
      questions: {},
    }
    const snapshot = { screen: 'Laboratório', decisionModel: MODEL, benchModel: MODEL, caseCount: 3 } as const
    const minimal = assistantPrompt('Como funciona?', { ...snapshot, optional: {} })
    const authorized = assistantPrompt('Como funciona?', {
      ...snapshot,
      optional: { scenario: textScenarioContext(payload, '') },
    })
    expect(minimal).not.toContain('Contexto autorizado')
    expect(authorized).toContain('Contexto autorizado')
    expect(authorized).not.toContain('BASE64-PRIVADO')
  })

  it('identifica provedores no catálogo e aceita chaves OpenRouter no protocolo', () => {
    const orDecision = 'openrouter:google/gemini-decision-2'
    const orEmbedding = 'openrouter:openai/text-embedding-3-large'
    const prompt = assistantPrompt('Qual modelo usar?', {
      screen: 'Laboratório',
      decisionModel: MODEL,
      benchModel: MODEL,
      caseCount: 1,
      optional: {},
    })
    expect(prompt).toContain('gemini-decision-2 (Gemini Decision 2; OpenCode Go;')
    expect(prompt).toContain(
      'openrouter:google/gemini-decision-2 (Gemini Decision 2; OpenRouter;',
    )
    expect(prompt).toContain('gemini-embedding-2 (Gemini Embedding 2; OpenCode Go;')
    expect(prompt).toContain(
      'openrouter:openai/text-embedding-3-large (text-embedding-3-large; OpenRouter;',
    )
    expect(prompt).toMatch(/openrouter:[^\n]*(require|exigem)[^\n]*OpenRouter/i)
    expect(prompt).toMatch(/(unprefixed|sem prefixo)[^\n]*OpenCode Go/i)

    const draft = decode({
      kind: 'draft_scenario',
      name: 'Proposta OpenRouter',
      model: orDecision,
      input: 'A entrada',
      questions: { urgente: { type: 'noul', instructions: 'É urgente?' } },
    })
    expect(draft.action).toMatchObject({ kind: 'draft_scenario', model: orDecision })
    if (draft.action?.kind !== 'draft_scenario') throw Error('expected scenario draft')
    expect(draft.action.scenario.prompts[0].instructions).toBe('É urgente?')

    const payload: Payload = {
      model: MODEL,
      input: 'A entrada',
      questions: { urgente: { type: 'noul', instructions: 'É urgente?' } },
    }
    expect(decisionWithModel(payload, orDecision).model).toBe(orDecision)

    const embedding = decode({
      kind: 'draft_embeddings',
      model: orEmbedding,
      query: 'consulta',
      items: ['texto'],
      dimensions: 1024,
    })
    expect(embedding.action).toEqual({
      kind: 'draft_embeddings',
      draft: { model: orEmbedding, query: 'consulta', items: ['texto'], dimensions: 1024 },
    })
    expect(
      embeddingDraft({ model: orEmbedding, query: 'consulta', items: ['texto'], dimensions: 1024 }),
    ).toEqual({ model: orEmbedding, query: 'consulta', items: ['texto'], dimensions: 1024 })
    expect(
      embeddingsOutput({
        model: orEmbedding,
        input: ['consulta', 'texto'],
        requestedDimensions: 1024,
        dimensions: 1024,
        vectors: [
          [1, 2],
          [1, 2],
        ],
        durationMs: 100,
      }).title,
    ).toBe('text-embedding-3-large · OpenRouter')
  })
})
