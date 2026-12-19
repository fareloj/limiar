import {
  MODEL,
  draftOf,
  matchesExpected,
  payloadOf,
  type Execution,
  type Expected,
  type Question,
} from './decision'
import { getLocale, t, tFor, type Locale } from './i18n'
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
    throw Error(t('benchLib.error.format'))
  if (new TextEncoder().encode(JSON.stringify(value)).length > MAX_BENCH_BYTES)
    throw Error(t('benchLib.error.size'))
  if (requireReady && (!value.name.trim() || !value.cases.length))
    throw Error(t('benchLib.error.ready'))
  const prompts = Object.entries(value.questions).map(([id, question]) => draftOf(id, question))
  const { questions } = payloadOf({
    name: value.name,
    text: t('benchLib.validationInput'),
    files: [],
    prompts,
  })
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
      throw Error(t('benchLib.error.caseShape'))
    const { id, input } = item
    ids.add(id)
    if (requireReady && !input.trim())
      throw Error(t('benchLib.error.caseInput', { id }))
    const expected = Object.fromEntries(
      Object.entries(item.expected).map(([key, answer]) => {
        if (!Object.hasOwn(questions, key) || !expectedValid(questions[key], answer))
          throw Error(t('benchLib.error.badExpected', { id, key }))
        return [key, answer]
      }),
    )
    if (requireReady && !Object.keys(expected).length)
      throw Error(t('benchLib.error.expectedRequired', { id }))
    return { id, input, expected }
  })
  return { format: 'limiar.bench/1', name: value.name, questions, cases }
}

export function defaultBenchFor(locale: Locale): BenchState {
  const tr = (key: Parameters<typeof tFor>[1]) => tFor(locale, key)
  const teamId = tr('benchLib.default.team.id')
  const urgentId = tr('benchLib.default.urgent.id')
  const finance = tr('benchLib.default.team.finance')
  const support = tr('benchLib.default.team.support')
  return {
    model: MODEL,
    suite: {
      format: 'limiar.bench/1',
      name: tr('benchLib.default.name'),
      questions: {
        [teamId]: {
          type: 'choice',
          instructions: tr('benchLib.default.team.instructions'),
          criteria: {
            [finance]: tr('benchLib.default.team.financeDesc'),
            [support]: tr('benchLib.default.team.supportDesc'),
          },
        },
        [urgentId]: {
          type: 'noul',
          instructions: tr('benchLib.default.urgent.instructions'),
        },
      },
      cases: [
        {
          id: tr('benchLib.default.case.refund.id'),
          input: tr('benchLib.default.case.refund.input'),
          expected: { [teamId]: finance, [urgentId]: true },
        },
        {
          id: tr('benchLib.default.case.password.id'),
          input: tr('benchLib.default.case.password.input'),
          expected: { [teamId]: support, [urgentId]: false },
        },
        {
          id: tr('benchLib.default.case.receipt.id'),
          input: tr('benchLib.default.case.receipt.input'),
          expected: { [teamId]: finance, [urgentId]: false },
        },
      ],
    },
  }
}

export function defaultBench(): BenchState {
  return defaultBenchFor(getLocale())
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
  if (!record(value) || !isDecisionModel(value.model)) throw Error(t('benchLib.state.invalid'))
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
      throw Error(t('benchLib.run.invalid'))
    const suite = readSuite(source.suite)
    const ids = new Set(suite.cases.map((item) => item.id))
    const results = source.results.map((result: unknown) => {
      if (!record(result) || typeof result.id !== 'string' || !ids.delete(result.id))
        throw Error(t('benchLib.result.invalid'))
      if (typeof result.error === 'string') return { id: result.id, error: result.error }
      if (!validExecution(result.output)) throw Error(t('benchLib.output.invalid'))
      return { id: result.id, output: result.output as Execution }
    })
    if (source.status === 'complete' && ids.size) throw Error(t('benchLib.run.incomplete'))
    return { suite, model: source.model, startedAt: source.startedAt, status: source.status, results }
  }
  const baseline = readRun(value.baseline)
  if (baseline && baseline.status !== 'complete')
    throw Error(t('benchLib.baseline.incomplete'))
  return { suite: readSuite(value.suite, false), model: value.model, run: readRun(value.run), baseline }
}
