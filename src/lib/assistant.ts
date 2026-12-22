import { readSuite, measure, sameSuite, type BenchRun, type BenchSuite } from './bench'
import {
  decimal,
  duration,
  MODEL,
  percent,
  readDecisionPayload,
  tokens,
  verdict,
  type Payload,
  type Run,
  type Scenario,
} from './decision'
import {
  cosine,
  embeddingModels,
  readEmbeddingDraft,
  type EmbeddingDraft,
  type EmbeddingRun,
} from './embedding'
import { formatNumber, t } from './i18n'
import { decisionModels, isDecisionModel, type DecisionModel } from './models'
import { modelLabel, providerLabel } from './providers'
import { textModels } from './api'

export const ASSISTANT_MODEL = 'glm-5.3-flash'
export const ASSISTANT_PROTOCOL = 'LIMIAR_ASSISTANT_V1'
export type { EmbeddingDraft } from './embedding'

function decisionCatalog() {
  return Object.entries(decisionModels)
    .map(
      ([id, model]) =>
        id + ' (' + model.name + '; ' + providerLabel(model.provider) + '; ' + model.input + ')',
    )
    .join('; ')
}

function embeddingCatalog() {
  return Object.entries(embeddingModels)
    .map(
      ([id, model]) =>
        id +
        ' (' +
        model.name +
        '; ' +
        providerLabel(model.provider) +
        '; ' +
        (model.dimensions.length
          ? t('assistantLib.catalogEmbeddingDimensions', {
              options: model.dimensions.join('/'),
            })
          : t('assistantLib.catalogEmbeddingNative')) +
        ')',
    )
    .join('; ')
}

function textCatalog() {
  return Object.entries(textModels)
    .map(([id, name]) => id + ' (' + name + ')')
    .join('; ')
}

export type AssistantAction =
  | { kind: 'draft_scenario'; scenario: Scenario; model: DecisionModel }
  | { kind: 'run_scenario'; model?: DecisionModel }
  | { kind: 'draft_bench'; suite: BenchSuite; model: DecisionModel }
  | { kind: 'run_bench'; model?: DecisionModel }
  | { kind: 'draft_embeddings'; draft: EmbeddingDraft }
  | { kind: 'run_embeddings' }

type AssistantReply = { message: string; action?: AssistantAction; warning?: string }
export type AssistantSnapshot = {
  screen: string
  decisionModel: DecisionModel
  benchModel: DecisionModel
  caseCount: number
  optional: { scenario?: unknown; result?: unknown; history?: { question: string; answer: string }[] }
}

export function assistantPrompt(question: string, context: AssistantSnapshot): string {
  return (
    ASSISTANT_PROTOCOL +
    '\n' +
    t('assistantLib.instructions', {
      decisionCatalog: decisionCatalog(),
      embeddingCatalog: embeddingCatalog(),
      textCatalog: textCatalog(),
      assistantModel: ASSISTANT_MODEL,
    }) +
    '\n\n' +
    JSON.stringify({ question, context })
  )
}

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

function allowed(value: Record<string, unknown>, fields: string[]) {
  if (Object.keys(value).some((key) => !fields.includes(key)))
    throw Error(t('assistantLib.error.unknownFields'))
}

function modelOf(value: unknown): DecisionModel {
  if (!isDecisionModel(value)) throw Error(t('assistantLib.error.model'))
  return value
}

export function embeddingDraft(value: unknown): EmbeddingDraft {
  if (!record(value)) throw Error(t('assistantLib.error.invalidEmbeddingDraft'))
  const extra = Object.keys(value).find(
    (key) => !['model', 'query', 'items', 'dimensions'].includes(key),
  )
  if (extra) throw Error(t('assistantLib.error.unknownEmbeddingField', { field: extra }))
  return readEmbeddingDraft({
    model: value.model,
    query: value.query,
    items: value.items,
    dimensions: value.dimensions ?? null,
  })
}

function decodeAction(value: unknown): AssistantAction {
  if (!record(value)) throw Error(t('assistantLib.error.invalidAction'))
  switch (value.kind) {
    case 'draft_scenario': {
      allowed(value, ['kind', 'name', 'model', 'input', 'questions'])
      const model = modelOf(value.model)
      if (
        typeof value.name !== 'string' ||
        !value.name.trim() ||
        value.name.length > 100 ||
        typeof value.input !== 'string'
      )
        throw Error(t('assistantLib.error.draftNeedsNameInput'))
      const data = { model, input: value.input, questions: value.questions }
      return {
        kind: value.kind,
        model,
        scenario: readDecisionPayload(JSON.stringify(data), value.name.trim()).scenario,
      }
    }
    case 'draft_bench':
      allowed(value, ['kind', 'model', 'suite'])
      return { kind: value.kind, model: modelOf(value.model), suite: readSuite(value.suite) }
    case 'run_scenario':
      allowed(value, ['kind', 'model'])
      return {
        kind: 'run_scenario',
        model: value.model === undefined ? undefined : modelOf(value.model),
      }
    case 'run_bench':
      allowed(value, ['kind', 'model'])
      return {
        kind: 'run_bench',
        model: value.model === undefined ? undefined : modelOf(value.model),
      }
    case 'draft_embeddings':
      allowed(value, ['kind', 'model', 'query', 'items', 'dimensions'])
      return {
        kind: value.kind,
        draft: embeddingDraft({
          model: value.model,
          query: value.query,
          items: value.items,
          dimensions: value.dimensions ?? null,
        }),
      }
    case 'run_embeddings':
      allowed(value, ['kind'])
      return { kind: value.kind }
    default:
      throw Error(t('assistantLib.error.unknownAction'))
  }
}

export function parseAssistantReply(response: string, finishReason?: string): AssistantReply {
  if (finishReason === 'length')
    return { message: t('assistantLib.lengthLimit') }
  if (finishReason === 'content_filter')
    return { message: t('assistantLib.contentFilter') }
  const text = response.trim()
  const fenced = /^\x60\x60\x60(?:json)?\s*([\s\S]+?)\s*\x60\x60\x60$/i.exec(text)
  const source = fenced?.[1] ?? text
  if (!source.startsWith('{') && !source.startsWith('[')) {
    return { message: text || t('assistantLib.emptyReply') }
  }
  let message = t('assistantLib.reviseRequest')
  try {
    const data: unknown = JSON.parse(source)
    if (!record(data) || typeof data.message !== 'string' || !data.message.trim())
      throw Error(t('assistantLib.invalidReplyFormat'))
    allowed(data, ['message', 'action'])
    message = data.message.trim()
    return data.action === undefined || data.action === null
      ? { message }
      : { message, action: decodeAction(data.action) }
  } catch (error) {
    return {
      message,
      warning: error instanceof Error ? error.message : t('assistantLib.proposalNotValidated'),
    }
  }
}

export function decisionWithModel(payload: Payload, model: DecisionModel): Payload {
  const candidate = { ...payload, model }
  if (model !== payload.model) readDecisionPayload(JSON.stringify(candidate), '')
  return candidate
}

export function decisionPreview(payload: Payload) {
  return {
    ...payload,
    input:
      typeof payload.input === 'string'
        ? payload.input
        : payload.input.map((part) =>
            part.type === 'text'
              ? part
              : {
                  type: part.type,
                  mime_type: part.mime_type,
                  data: t('assistantLib.attachmentPlaceholder'),
                },
          ),
  }
}

export function summarizeDecision(run: Run) {
  return Object.entries(run.response.answers)
    .slice(0, 20)
    .map(([id, answer]) => {
      const question = t('assistantLib.summary.question')
      const result = t('assistantLib.summary.result')
      const yes = t('assistantLib.summary.yesProbability')
      const choice = t('assistantLib.summary.choiceProbability')
      const confidence = t('assistantLib.summary.confidence')
      return {
        [question]: id,
        [result]: verdict(answer),
        ...(answer.type === 'noul' ? { [yes]: percent(answer.noul) } : {}),
        ...(answer.type === 'choice'
          ? { [choice]: answer.probabilities[answer.choice] }
          : {}),
        ...('confidence' in answer && answer.confidence !== undefined
          ? { [confidence]: answer.confidence }
          : {}),
      }
    })
}

export function decisionOutput(run: Run) {
  const rows = Object.entries(run.response.answers)
    .slice(0, 20)
    .map(([id, answer]) =>
      answer.type === 'noul'
        ? t('assistantLib.decisionRowYes', {
            question: id,
            result: verdict(answer),
            probability: percent(answer.noul),
          })
        : t('assistantLib.decisionRow', { question: id, result: verdict(answer) }),
    )
  const tokenCount = tokens(run)
  return {
    title: t('assistantLib.decisionTitle', {
      seq: run.seq,
      model: modelLabel(decisionModels[run.payload.model]),
    }),
    detail:
      tokenCount !== undefined
        ? t('assistantLib.decisionDetailTokens', {
            duration: duration(run.durationMs),
            tokens: formatNumber(tokenCount),
          })
        : duration(run.durationMs),
    rows,
  }
}

export function benchOutput(run: BenchRun, baseline?: BenchRun) {
  const stats = measure(run)
  const rows = [
    t('assistantLib.benchChecks', { matches: stats.matches, checks: stats.checks }),
    t('assistantLib.benchErrors', { errors: stats.errors, refusals: stats.refusals }),
  ]
  if (stats.p50 !== undefined)
    rows.push(t('assistantLib.benchLatency', { value: duration(stats.p50) }))
  if (
    baseline?.status === 'complete' &&
    run.status === 'complete' &&
    sameSuite(run.suite, baseline.suite)
  ) {
    const base = measure(baseline)
    rows.push(
      t('assistantLib.benchBaseline', {
        matches: base.matches,
        checks: base.checks,
        model: modelLabel(decisionModels[baseline.model]),
      }),
    )
  }
  return {
    title: t('assistantLib.benchTitle', {
      model: modelLabel(decisionModels[run.model]),
    }),
    detail: t('assistantLib.benchDetail', {
      recorded: run.results.length,
      total: run.suite.cases.length,
      partial: run.status === 'partial' ? t('assistantLib.benchPartial') : '',
    }),
    rows,
  }
}

export function embeddingsOutput(run: EmbeddingRun) {
  return {
    title: modelLabel(embeddingModels[run.model]),
    detail: t('assistantLib.embeddingsDetail', {
      vectors: run.vectors.length,
      dimensions: formatNumber(run.dimensions),
      duration: duration(run.durationMs),
    }),
    rows: run.vectors
      .slice(1)
      .map((vector, index) => ({ index, score: cosine(run.vectors[0], vector) }))
      .sort((a, b) => b.score - a.score)
      .map((item) =>
        t('assistantLib.embeddingsRow', {
          index: item.index + 1,
          score: decimal(item.score),
        }),
      ),
  }
}

export function textScenarioContext(payload: Payload | null, fallback: string) {
  const input = payload?.input
  const text =
    typeof input === 'string' ? input : (input?.find((part) => part.type === 'text')?.text ?? fallback)
  const questions = Object.entries(payload?.questions ?? {})
  const typeKey = t('assistantLib.context.type')
  const questionKey = t('assistantLib.context.question')
  return {
    model: payload?.model ?? MODEL,
    text: text.slice(0, 6000),
    questions: questions
      .slice(0, 20)
      .map(([id, question]) => ({
        id,
        [typeKey]: question.type,
        [questionKey]: question.instructions.slice(0, 350),
      })),
    truncated:
      text.length > 6000 || questions.length > 20 || questions.some(([, q]) => q.instructions.length > 350),
  }
}
