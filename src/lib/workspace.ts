import { type TextModel, type TextReply } from './api'
import { validChatModelId } from './chat-catalog'
import {
  accepted,
  byteSize,
  FILE_LIMIT,
  kinds,
  readDecisionPayload,
  type Attachment,
  type Part,
  type Prompt,
  type Run,
  type Scenario,
} from './decision'
import { isDecisionModel, type DecisionModel } from './models'
import { readBenchState, type BenchState } from './bench'
import { readEmbeddingDraft, type EmbeddingDraft } from './embedding'
import { t } from './i18n'

export type TextTurn = TextReply & { question: string; model: TextModel }
export type WorkspaceBook = {
  draft: Scenario
  decisionModel: DecisionModel
  history: Run[]
  count: number
  conversations: Run[]
  textTurns: TextTurn[]
  textDraft: string
  textModel: TextModel
  includeScenario: boolean
  chatQuestion: Prompt
  useHistory: boolean
  chatContext?: string | Part[]
  json?: { value: string; original: string }
}

export type Workspace = {
  books: WorkspaceBook[]
  active: number
  bench?: BenchState
  embedding?: EmbeddingDraft
}
export const MAX_WORKSPACE_BYTES = 64 * 1024 * 1024

export function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function assert(condition: unknown): asserts condition {
  if (!condition) throw Error(t('workspace.error.invalidData'))
}

const fileTypes: ReadonlySet<string> = new Set(['image', 'audio', 'video', 'document'])
const mediaFields = (value: Record<string, unknown>) =>
  typeof value.type === 'string' && fileTypes.has(value.type) && typeof value.mime_type === 'string'

export function encodeWorkspace(workspace: Workspace) {
  const blobs: string[] = []
  const indexes = new Map<string, number>()
  const content = JSON.stringify(workspace, function (this: Record<string, unknown>, key, value) {
    if (key !== 'data' || typeof value !== 'string' || !mediaFields(this)) return value
    let index = indexes.get(value)
    if (index === undefined) {
      index = blobs.length
      indexes.set(value, index)
      blobs.push(value)
    }
    return { ref: index }
  })
  const document =
    '{"format":"limiar.workspace","version":1,"data":' + content + ',"blobs":' + JSON.stringify(blobs) + '}'
  if (new TextEncoder().encode(document).length > MAX_WORKSPACE_BYTES)
    throw Error(t('workspace.error.tooLarge'))
  return document
}

const integer = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const string = (value: unknown): value is string => typeof value === 'string'
const bool = (value: unknown): value is boolean => typeof value === 'boolean'
const number = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const prob = (value: unknown) => number(value) && value >= 0 && value <= 1
const textModel = (value: unknown): value is TextModel => validChatModelId(value)

function validPrompt(value: unknown): value is Prompt {
  return (
    isRecord(value) &&
    string(value.type) &&
    Object.hasOwn(kinds, value.type) &&
    string(value.id) &&
    string(value.instructions) &&
    string(value.yes) &&
    string(value.no) &&
    Array.isArray(value.levels) &&
    value.levels.length <= 255 &&
    value.levels.every(string) &&
    Array.isArray(value.options) &&
    value.options.length <= 255 &&
    value.options.every((option) => isRecord(option) && string(option.label) && string(option.description))
  )
}

function validMedia(value: unknown): boolean {
  return (
    isRecord(value) &&
    mediaFields(value) &&
    string(value.mime_type) &&
    accepted.includes(value.mime_type) &&
    value.mime_type.includes('/') &&
    (value.type === 'document'
      ? value.mime_type === 'application/pdf'
      : value.mime_type.startsWith(String(value.type) + '/')) &&
    string(value.data) &&
    value.data.length > 0 &&
    value.data.length % 4 === 0 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(value.data)
  )
}

function validFiles(value: unknown): value is Attachment[] {
  return (
    Array.isArray(value) &&
    value.every((file) => isRecord(file) && string(file.name) && validMedia(file)) &&
    value.reduce((size, file) => size + byteSize(file.data), 0) <= FILE_LIMIT
  )
}

function validInput(value: unknown): value is string | Part[] {
  return (
    string(value) ||
    (Array.isArray(value) &&
      value.every(
        (part) => isRecord(part) && (part.type === 'text' ? string(part.text) : validMedia(part)),
      ))
  )
}

export function validExecution(value: unknown): boolean {
  if (
    !isRecord(value) ||
    !integer(value.durationMs) ||
    !isRecord(value.response) ||
    !isRecord(value.response.answers)
  )
    return false
  return Object.values(value.response.answers).every((answer) => {
    if (!isRecord(answer) || (answer.confidence != null && !prob(answer.confidence))) return false
    if (answer.type === 'refusal') return answer.message === undefined || string(answer.message)
    if (answer.type === 'noul') return prob(answer.noul)
    if (!isRecord(answer.probabilities) || !Object.values(answer.probabilities).every(prob)) return false
    return (
      (answer.type === 'choice' && string(answer.choice)) ||
      (answer.type === 'score' && number(answer.score))
    )
  })
}

function validRuns(value: unknown): value is Run[] {
  return (
    Array.isArray(value) &&
    value.length <= 30 &&
    value.every((run) => {
      if (
        !isRecord(run) ||
        !integer(run.seq) ||
        !integer(run.at) ||
        !isRecord(run.payload) ||
        !validInput(run.payload.input) ||
        !validExecution(run)
      )
        return false
      readDecisionPayload(JSON.stringify(run.payload), '')
      return true
    })
  )
}

function readBook(value: unknown): WorkspaceBook {
  assert(isRecord(value) && isRecord(value.draft))
  const { draft } = value
  assert(
    string(draft.name) &&
      string(draft.text) &&
      validFiles(draft.files) &&
      Array.isArray(draft.prompts) &&
      draft.prompts.length <= 1000 &&
      draft.prompts.every(validPrompt),
  )
  assert(
    isDecisionModel(value.decisionModel) &&
      validRuns(value.history) &&
      validRuns(value.conversations) &&
      integer(value.count) &&
      validPrompt(value.chatQuestion) &&
      bool(value.useHistory) &&
      textModel(value.textModel) &&
      string(value.textDraft) &&
      bool(value.includeScenario) &&
      (value.chatContext === undefined || validInput(value.chatContext)),
  )
  const textTurns = value.textTurns
  const validTurnUsage = (usage: unknown) =>
    usage == null ||
    (isRecord(usage) &&
      (usage.completion_tokens == null || (number(usage.completion_tokens) && usage.completion_tokens >= 0)) &&
      (usage.prompt_tokens == null || (number(usage.prompt_tokens) && usage.prompt_tokens >= 0)))
  assert(
    Array.isArray(textTurns) &&
      textTurns.length <= 30 &&
      textTurns.every(
        (turn) =>
          isRecord(turn) &&
          string(turn.question) &&
          string(turn.text) &&
          textModel(turn.model) &&
          integer(turn.durationMs) &&
          validTurnUsage(turn.usage),
      ),
  )
  const json = value.json
  assert(json === undefined || (isRecord(json) && string(json.value) && string(json.original)))
  return {
    draft: { name: draft.name, text: draft.text, files: draft.files, prompts: draft.prompts },
    decisionModel: value.decisionModel,
    history: value.history,
    conversations: value.conversations,
    count: Math.max(value.count, ...value.history.map((run) => run.seq)),
    textTurns: textTurns as TextTurn[],
    textDraft: value.textDraft,
    textModel: value.textModel,
    includeScenario: value.includeScenario,
    chatQuestion: value.chatQuestion,
    useHistory: value.useHistory,
    chatContext: value.chatContext,
    json: json as WorkspaceBook['json'],
  }
}

export function decodeWorkspace(document: string): Workspace {
  if (new TextEncoder().encode(document).length > MAX_WORKSPACE_BYTES)
    throw Error(t('workspace.error.tooLarge'))
  let root: unknown
  try {
    root = JSON.parse(document)
  } catch {
    throw Error(t('workspace.error.invalidJson'))
  }
  if (!isRecord(root) || root.format !== 'limiar.workspace' || root.version !== 1)
    throw Error(t('workspace.error.format'))
  assert(Array.isArray(root.blobs) && root.blobs.every(string) && isRecord(root.data))
  const blobs = root.blobs
  // A árvore vinda do JSON só contém dados. Referências recuperam bytes já presentes no arquivo.
  function expand(value: unknown) {
    if (Array.isArray(value)) {
      value.forEach(expand)
    } else if (isRecord(value)) {
      if (mediaFields(value) && isRecord(value.data)) {
        const index = value.data.ref
        assert(integer(index) && index < blobs.length)
        value.data = blobs[index]
      }
      Object.values(value).forEach(expand)
    }
  }
  expand(root.data)
  assert(
    Array.isArray(root.data.books) &&
      root.data.books.length >= 1 &&
      integer(root.data.active) &&
      root.data.active < root.data.books.length,
  )
  return {
    books: root.data.books.map(readBook),
    active: root.data.active,
    ...(root.data.bench !== undefined && { bench: readBenchState(root.data.bench, validExecution) }),
    ...(root.data.embedding !== undefined && { embedding: readEmbeddingDraft(root.data.embedding) }),
  }
}
