import { describe, expect, it } from 'vitest'
import { checkCase, defaultBench, measure, readSuite, sameSuite, type BenchRun } from '../src/lib/bench'
import { newPrompt, payloadOf } from '../src/lib/decision'
import { examples, exampleRun } from '../src/lib/examples'
import { decodeWorkspace, encodeWorkspace, type Workspace } from '../src/lib/workspace'

describe('Workspace', () => {
  it('preserva anexos, histórico, rascunhos incompletos e baseline com uma cópia de cada blob', () => {
    const draft = examples()[0]
    draft.files = [{ name: 'anexo.png', type: 'image', mime_type: 'image/png', data: 'YWJj' }]
    const run = { ...exampleRun(draft), seq: 1, sample: undefined, payload: payloadOf(draft) }
    draft.prompts.push(newPrompt('noul', 'rascunho'))
    const bench = defaultBench()
    bench.baseline = {
      suite: bench.suite,
      model: bench.model,
      startedAt: 100,
      status: 'complete',
      results: bench.suite.cases.map((test) => ({ id: test.id, error: 'Teste de persistência' })),
    }
    const state: Workspace = {
      active: 0,
      bench,
      embedding: {
        model: 'qwen3-embedding-8b',
        query: 'consulta',
        items: ['texto 1', 'texto 2'],
        dimensions: null,
      },
      books: [
        {
          draft,
          history: [run],
          count: 1,
          conversations: [],
          textTurns: [],
          textDraft: '',
          textModel: 'qwen3.8-flash',
          decisionModel: 'gemini-decision-2',
          includeScenario: false,
          chatQuestion: newPrompt('noul'),
          useHistory: true,
          json: { value: '{incompleto', original: '{}' },
        },
      ],
    }
    const encoded = encodeWorkspace(state)
    expect(JSON.parse(encoded).blobs).toEqual(['YWJj'])
    expect(encoded).not.toContain('OPENCODE_GO_KEY')
    const decoded = decodeWorkspace(encoded)
    expect(decoded.books[0].draft).toEqual(draft)
    expect(decoded.books[0].history[0].payload).toEqual(run.payload)
    expect(decoded.books[0].json?.value).toBe('{incompleto')
    expect(decoded.bench?.baseline).toEqual(bench.baseline)
    expect(decoded.embedding).toEqual(state.embedding)
    const bad = JSON.parse(encoded)
    bad.blobs = []
    expect(() => decodeWorkspace(JSON.stringify(bad))).toThrow(/dados inválidos/)
    const badEmbedding = JSON.parse(encoded)
    badEmbedding.data.embedding = { ...state.embedding, dimensions: 1024 }
    expect(() => decodeWorkspace(JSON.stringify(badEmbedding))).toThrow(/dimensão nativa/)
    const legacy = JSON.parse(encoded)
    delete legacy.data.embedding
    expect(decodeWorkspace(JSON.stringify(legacy)).embedding).toBeUndefined()
  })
})

describe('Bancada', () => {
  it('rejeita IDs repetidos, gabaritos incompatíveis e entrada vazia antes de chamar o modelo', () => {
    const { suite } = defaultBench()
    expect(() => readSuite({ ...suite, cases: [suite.cases[0], suite.cases[0]] })).toThrow(/ID único/)
    const item = suite.cases[0]
    expect(() => readSuite({ ...suite, cases: [{ ...item, expected: { equipe: 'Inválida' } }] })).toThrow(
      /Gabarito inválido/,
    )
    expect(() => readSuite({ ...suite, cases: [{ ...item, input: ' ' }] })).toThrow(/entrada/)
  })

  it('calcula acertos incluindo erros e empates, permitindo baseline entre modelos da mesma suíte', () => {
    const { suite } = defaultBench()
    const run: BenchRun = {
      suite,
      model: 'gemini-decision-2',
      startedAt: 1,
      status: 'complete',
      results: [
        {
          id: 'estorno',
          output: {
            durationMs: 150,
            response: {
              answers: {
                equipe: { type: 'choice', choice: 'Financeiro', probabilities: { Financeiro: 1 } },
                urgente: { type: 'noul', noul: 0.5 },
              },
            },
          },
        },
        {
          id: 'senha',
          output: {
            durationMs: 215,
            response: {
              answers: {
                equipe: { type: 'refusal' },
                urgente: { type: 'noul', noul: 0.05 },
              },
            },
          },
        },
        { id: 'comprovante', error: 'HTTP 500' },
      ],
    }
    expect(checkCase(suite.cases[0], run.results[0]).map((check) => check.matches)).toEqual([true, false])
    expect(measure(run)).toEqual({ matches: 2, checks: 6, refusals: 1, errors: 1, p50: 150, p95: 215 })
    expect(sameSuite(run.suite, { ...run.suite, name: 'Renomeada' })).toBe(true)
    expect(sameSuite(run.suite, { ...run.suite, cases: run.suite.cases.slice(1) })).toBe(false)
  })
})
