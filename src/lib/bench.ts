import {
  MODEL,
  draftOf,
  matchesExpected,
  payloadOf,
  type Execution,
  type Expected,
  type Question,
} from './decision'
import { isDecisionModel, type DecisionModel } from './models'

export type BenchCase = { id: string; input: string; expected: Record<string, Expected> }
export type BenchSuite = {
  format: 'limiar.bench/1'
  name: string
  questions: Record<string, Question>
  cases: BenchCase[]
}
export type BenchResult = { id: string; output: Execution } | { id: string; error: string }
export type BenchRun = {
  suite: BenchSuite
  model: DecisionModel
  startedAt: number
  results: BenchResult[]
  status: 'complete' | 'partial'
}
export type BenchState = { suite: BenchSuite; model: DecisionModel; run?: BenchRun; baseline?: BenchRun }

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
export const MAX_BENCH_BYTES = 8 * 1024 * 1024
export const MAX_CASES = 100

export function expectedValid(question: Question, value: unknown): value is Expected {
  if (question.type === 'noul') return typeof value === 'boolean'
  if (question.type === 'choice')
    return typeof value === 'string' && Object.hasOwn(question.criteria, value)
  return (
    typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < question.criteria.length
  )
}

export function readSuite(value: unknown, requireReady = true): BenchSuite {
  if (
    !record(value) ||
    value.format !== 'limiar.bench/1' ||
    typeof value.name !== 'string' ||
    value.name.length > 120 ||
    !record(value.questions) ||
    !Array.isArray(value.cases) ||
    value.cases.length > MAX_CASES
  )
    throw Error('Use um arquivo limiar.bench/1 com nome, perguntas e até 100 casos.')
  if (new TextEncoder().encode(JSON.stringify(value)).length > MAX_BENCH_BYTES)
    throw Error('A suíte excede 8 MiB.')
  if (requireReady && (!value.name.trim() || !value.cases.length))
    throw Error('Dê um nome à suíte e adicione pelo menos um caso.')
  const prompts = Object.entries(value.questions).map(([id, question]) => draftOf(id, question))
  const { questions } = payloadOf({ name: value.name, text: 'Validação da suíte', files: [], prompts })
  const ids = new Set<string>()
  const cases = value.cases.map((item: unknown) => {
    if (
      !record(item) ||
      typeof item.id !== 'string' ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(item.id) ||
      ids.has(item.id) ||
      typeof item.input !== 'string' ||
      !record(item.expected)
    )
      throw Error('Cada caso precisa de ID único, texto e gabarito.')
    const { id, input } = item
    ids.add(id)
    if (requireReady && !input.trim()) throw Error('Escreva a entrada do caso ' + id + '.')
    const expected = Object.fromEntries(
      Object.entries(item.expected).map(([key, answer]) => {
        if (!Object.hasOwn(questions, key) || !expectedValid(questions[key], answer))
          throw Error('Gabarito inválido para ' + id + ' / ' + key + '.')
        return [key, answer]
      }),
    )
    if (requireReady && !Object.keys(expected).length)
      throw Error('Defina ao menos uma resposta esperada no caso ' + id + '.')
    return { id, input, expected }
  })
  return { format: 'limiar.bench/1', name: value.name, questions, cases }
}

export function defaultBench(): BenchState {
  return {
    model: MODEL,
    suite: {
      format: 'limiar.bench/1',
      name: 'Triagem de atendimento',
      questions: {
        equipe: {
          type: 'choice',
          instructions: 'Qual equipe resolve o pedido?',
          criteria: { Financeiro: 'Pagamentos e estornos', Suporte: 'Conta e problemas técnicos' },
        },
        urgente: {
          type: 'noul',
          instructions: 'Há um pedido explícito de atendimento imediato ou para hoje?',
        },
      },
      cases: [
        {
          id: 'estorno',
          input: 'Fui cobrado duas vezes. Por favor, façam o estorno ainda hoje.',
          expected: { equipe: 'Financeiro', urgente: true },
        },
        {
          id: 'senha',
          input: 'Como atualizo minha senha quando tiver tempo?',
          expected: { equipe: 'Suporte', urgente: false },
        },
        {
          id: 'comprovante',
          input: 'Gostaria de uma cópia do comprovante do último pagamento.',
          expected: { equipe: 'Financeiro', urgente: false },
        },
      ],
    },
  }
}

export function sameSuite(a: BenchSuite, b: BenchSuite) {
  return JSON.stringify([a.questions, a.cases]) === JSON.stringify([b.questions, b.cases])
}

export function checkCase(item: BenchCase, result: BenchResult | undefined) {
  return Object.entries(item.expected).map(([id, expected]) => {
    const answer = result && 'output' in result ? result.output.response.answers[id] : undefined
    return { id, expected, answer, matches: matchesExpected(answer, expected) }
  })
}

export function measure(run: BenchRun) {
  const results = new Map(run.results.map((result) => [result.id, result]))
  let matches = 0
  let checks = 0
  let refusals = 0
  let errors = 0
  const durations: number[] = []
  for (const item of run.suite.cases) {
    const result = results.get(item.id)
    if (!result) continue
    if ('error' in result) errors++
    else durations.push(result.output.durationMs)
    for (const check of checkCase(item, result)) {
      checks++
      if (check.matches) matches++
      if (check.answer?.type === 'refusal') refusals++
    }
  }
  durations.sort((a, b) => a - b)
  const percentile = (p: number) =>
    durations.length ? durations[Math.ceil(durations.length * p) - 1] : undefined
  return { matches, checks, refusals, errors, p50: percentile(0.5), p95: percentile(0.95) }
}

export function readBenchState(value: unknown, validExecution: (value: unknown) => boolean): BenchState {
  if (!record(value) || !isDecisionModel(value.model)) throw Error('A Bancada no workspace está inválida.')
  function readRun(source: unknown): BenchRun | undefined {
    if (source === undefined) return
    if (
      !record(source) ||
      !isDecisionModel(source.model) ||
      typeof source.startedAt !== 'number' ||
      !Number.isFinite(source.startedAt) ||
      (source.status !== 'complete' && source.status !== 'partial') ||
      !Array.isArray(source.results)
    )
      throw Error('Execução da Bancada inválida.')
    const suite = readSuite(source.suite)
    const ids = new Set(suite.cases.map((item) => item.id))
    const results = source.results.map((result: unknown) => {
      if (!record(result) || typeof result.id !== 'string' || !ids.delete(result.id))
        throw Error('Caso de resultado da Bancada inválido.')
      if (typeof result.error === 'string') return { id: result.id, error: result.error }
      if (!validExecution(result.output)) throw Error('Resposta da Bancada inválida.')
      return { id: result.id, output: result.output as Execution }
    })
    if (source.status === 'complete' && ids.size) throw Error('Execução incompleta da Bancada.')
    return { suite, model: source.model, startedAt: source.startedAt, status: source.status, results }
  }
  const baseline = readRun(value.baseline)
  if (baseline && baseline.status !== 'complete')
    throw Error('Baseline precisa conter uma execução completa.')
  return { suite: readSuite(value.suite, false), model: value.model, run: readRun(value.run), baseline }
}
