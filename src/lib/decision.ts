import { decisionMediaError, DEFAULT_DECISION, isDecisionModel, type DecisionModel } from './models'
import { formatNumber, intlLocale, t } from './i18n'

export const MODEL = DEFAULT_DECISION
export const ENDPOINT = 'https://opencode.ai/inference/go/systemone/v1/systemone'
export const FILE_LIMIT = 8 * 1024 * 1024
export type Kind = 'choice' | 'noul' | 'score'
export const kinds: Record<Kind, string> = {
  get choice() {
    return t('kind.choice')
  },
  get noul() {
    return t('kind.noul')
  },
  get score() {
    return t('kind.score')
  },
}
export type Option = { label: string; description: string }

// Rascunhos permitem IDs incompletos e a troca de tipo sem perder critérios já digitados.
export type Prompt = {
  id: string
  type: Kind
  instructions: string
  options: Option[]
  levels: string[]
  yes: string
  no: string
}

export type MediaType = 'image' | 'audio' | 'video' | 'document'
export type Media = { type: MediaType; mime_type: string; data: string }
export type Attachment = Media & { name: string }
export type Part = Media | { type: 'text'; text: string }
export type Scenario = {
  name: string
  text: string
  files: Attachment[]
  prompts: Prompt[]
}
export type Question =
  | {
      type: 'noul'
      instructions: string
      criteria?: { true_description?: string; false_description?: string }
    }
  | { type: 'choice'; instructions: string; criteria: Record<string, string> }
  | { type: 'score'; instructions: string; criteria: string[] }
export type Payload = {
  model: DecisionModel
  input: string | Part[]
  questions: Record<string, Question>
}
export type Answer =
  | { type: 'noul'; noul: number; confidence?: number }
  | { type: 'choice'; choice: string; probabilities: Record<string, number>; confidence?: number }
  | {
      type: 'score'
      score: number
      probabilities: Record<string, number>
      confidence?: number
      legend?: Record<string, string>
    }
  | { type: 'refusal'; message?: string }
export type Reply = {
  model?: string
  answers: Record<string, Answer>
  usage?: {
    input_tokens?: number
    total_input_tokens?: number
    output_tokens?: number
    cost?: number
    opencode?: { billing_source?: string }
  }
}
export type Execution = { response: Reply; durationMs: number }
export type Run = Execution & {
  seq: number
  at: number
  payload: Payload
  sample?: boolean
}
export type Expected = string | boolean | number

export function matchesExpected(answer: Answer | undefined, expected: Expected): boolean {
  if (!answer || answer.type === 'refusal') return false
  if (answer.type === 'choice') return answer.choice === expected
  if (answer.type === 'noul')
    return typeof expected === 'boolean' && (expected ? answer.noul > 0.5 : answer.noul < 0.5)
  if (typeof expected !== 'number') return false
  const target = answer.probabilities[String(expected)]
  return (
    target > 0 &&
    Object.entries(answer.probabilities).every(
      ([level, probability]) => level === String(expected) || probability < target,
    )
  )
}

export function newPrompt(type: Kind, id = t('decision.defaultPromptId')): Prompt {
  return {
    type,
    id,
    instructions: '',
    options: [emptyOption(), emptyOption()],
    levels: ['', '', ''],
    yes: '',
    no: '',
  }
}

export function emptyOption(): Option {
  return { label: '', description: '' }
}

export function nextId(prompts: Prompt[], base = t('decision.defaultPromptId')): string {
  const ids = new Set(prompts.map((p) => p.id))
  base = base.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 58) || t('decision.defaultPromptId')
  let index = 1
  while (ids.has(base + '_' + index)) index++
  return base + '_' + index
}

export function emptyScenario(name = t('decision.newScenario')): Scenario {
  return { name, text: '', files: [], prompts: [newPrompt('noul', t('decision.firstPromptId'))] }
}

const promptIdPattern = /^[A-Za-z0-9_-]{1,64}$/

export function promptIdValid(id: string): boolean {
  return promptIdPattern.test(id)
}

// Validação do conteúdo da pergunta sem ID/duplicidade; permite memoizar por pergunta.
export function promptIssue(p: Prompt): string {
  if (!p.instructions.trim()) return t('decision.error.emptyQuestion')
  if (p.type === 'choice') {
    if (p.options.length < 2 || p.options.length > 255) return t('decision.error.choiceCount')
    const used = new Set<string>()
    for (const { label } of p.options) {
      if (!label.trim()) return t('decision.error.choiceName')
      if (label.trim() !== label || [...label].length > 128 || /[\p{Cc}]|[^\S ]/u.test(label))
        return t('decision.error.choiceLength')
      if (used.has(label)) return t('decision.error.choiceUnique')
      used.add(label)
    }
  }
  if (
    p.type === 'score' &&
    (p.levels.length < 2 || p.levels.length > 255 || p.levels.some((l) => !l.trim()))
  )
    return t('decision.error.levels')
  return ''
}

export function invalidPrompt(p: Prompt, ids?: Set<string>): string {
  if (!promptIdPattern.test(p.id)) return t('decision.error.invalidId')
  if (ids?.has(p.id)) return t('decision.error.duplicateId')
  return promptIssue(p)
}

export function questionOf(p: Prompt): Question {
  const { type, instructions } = p
  if (type === 'choice')
    return {
      type,
      instructions,
      criteria: Object.fromEntries(p.options.map((o) => [o.label, o.description])),
    }
  if (type === 'score') return { type, instructions, criteria: [...p.levels] }
  const criteria = {
    ...(p.yes.trim() && { true_description: p.yes }),
    ...(p.no.trim() && { false_description: p.no }),
  }
  return { type, instructions, ...(Object.keys(criteria).length > 0 && { criteria }) }
}

export function inputOf(text: string, files: Attachment[]): Payload['input'] {
  if (!files.length) return text
  const parts: Part[] = text.trim() ? [{ type: 'text', text }] : []
  for (const { type, mime_type, data } of files) parts.push({ type, mime_type, data })
  return parts
}

export function sameInput(a: Payload['input'], b: Payload['input']): boolean {
  if (a === b) return true
  if (typeof a === 'string' || typeof b === 'string') return false
  return (
    a.length === b.length &&
    a.every((part, i) => {
      const other = b[i]
      if (part.type === 'text') return other.type === 'text' && other.text === part.text
      return other.type === part.type && other.data === part.data && other.mime_type === part.mime_type
    })
  )
}

// Permite começar pelo JSON mesmo se o formulário ainda não tiver conteúdo.
// Um rascunho com IDs ou alternativas repetidos perderia dados ao virar objeto.
export function editableBody(scenario: Scenario, model: DecisionModel = MODEL): Payload {
  if (new Set(scenario.prompts.map((p) => p.id)).size !== scenario.prompts.length)
    throw Error(t('decision.error.idsBeforeJson'))
  for (const p of scenario.prompts) {
    if (p.type === 'choice' && new Set(p.options.map((o) => o.label)).size !== p.options.length)
      throw Error(t('decision.error.choiceNamesBeforeJson'))
  }
  const mediaIssue = decisionMediaError(model, scenario.files)
  if (mediaIssue) throw Error(mediaIssue)
  return {
    model,
    input: inputOf(scenario.text, scenario.files),
    questions: Object.fromEntries(scenario.prompts.map((p) => [p.id, questionOf(p)])),
  }
}

export function payloadOf(scenario: Scenario, model: DecisionModel = MODEL): Payload {
  const { text, files, prompts } = scenario
  if (!text.trim() && !files.length) throw Error(t('decision.error.emptyInput'))
  if (prompts.length < 1 || prompts.length > 1000) throw Error(t('decision.error.questionCount'))
  const ids = new Set<string>()
  const entries = prompts.map((p, i) => {
    const invalid = invalidPrompt(p, ids)
    if (invalid)
      throw Error(t('decision.error.questionPrefix', { index: i + 1, message: invalid }))
    ids.add(p.id)
    return [p.id, questionOf(p)]
  })
  const mediaIssue = decisionMediaError(model, files)
  if (mediaIssue) throw Error(mediaIssue)
  return { model, input: inputOf(text, files), questions: Object.fromEntries(entries) }
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function onlyKeys(obj: Record<string, unknown>, keys: string[]) {
  const extra = Object.keys(obj).find((k) => !keys.includes(k))
  if (extra !== undefined)
    throw Error(t('decision.error.unsupportedField', { field: extra.slice(0, 100) }))
}

export function draftOf(id: string, q: unknown): Prompt {
  if (
    !object(q) ||
    !(q.type === 'noul' || q.type === 'score' || q.type === 'choice') ||
    typeof q.instructions !== 'string'
  )
    throw Error(t('decision.error.questionShape'))
  onlyKeys(q, ['type', 'instructions', 'criteria'])
  const p = newPrompt(q.type, id)
  p.instructions = q.instructions
  const criteria = q.criteria
  if (q.type === 'score') {
    if (!Array.isArray(criteria) || !criteria.every((value) => typeof value === 'string'))
      throw Error(t('decision.error.scoreCriteria'))
    p.levels = [...criteria]
  } else if (q.type === 'choice') {
    if (!object(criteria)) throw Error(t('decision.error.choiceCriteria'))
    p.options = Object.entries(criteria).map(([label, description]) => {
      if (typeof description !== 'string') throw Error(t('decision.error.choiceDescription'))
      return { label, description }
    })
  } else if (criteria !== undefined) {
    if (!object(criteria) || !Object.values(criteria).every((value) => typeof value === 'string'))
      throw Error(t('decision.error.binaryCriteria'))
    onlyKeys(criteria, ['true_description', 'false_description'])
    p.yes = (criteria.true_description as string) ?? ''
    p.no = (criteria.false_description as string) ?? ''
  }
  return p
}

const formats: Record<MediaType, string[]> = {
  image: ['png', 'jpeg', 'webp', 'heic', 'heif', 'gif', 'bmp', 'tiff'],
  audio: [
    'wav',
    'mp3',
    'mpeg',
    'aiff',
    'aac',
    'ogg',
    'flac',
    'm4a',
    'opus',
    'webm',
    'l16',
    'alaw',
    'mulaw',
  ],
  video: ['mp4', 'mpeg', 'mov', 'avi', 'webm', 'wmv', 'x-flv', '3gpp'],
  document: ['pdf'],
}
export const accepted = Object.entries(formats)
  .flatMap(([kind, list]) => list.map((ext) => (kind === 'document' ? 'application' : kind) + '/' + ext))
  .concat(['.mov', '.m4a', '.avi', '.wav', '.aac', '.flac', '.aiff', '.wmv', '.opus'])
const aliases: Record<string, string> = {
  'video/quicktime': 'video/mov',
  'audio/x-wav': 'audio/wav',
  'audio/x-m4a': 'audio/m4a',
  'audio/mp4': 'audio/m4a',
  'audio/x-aiff': 'audio/aiff',
  'video/x-msvideo': 'video/avi',
  'video/x-ms-wmv': 'video/wmv',
  'audio/x-flac': 'audio/flac',
}
function mediaKind(mime: string): MediaType {
  if (!accepted.includes(mime) || mime.startsWith('.'))
    throw Error(t('decision.error.mediaFormat'))
  return mime === 'application/pdf' ? 'document' : (mime.split('/')[0] as MediaType)
}

export function byteSize(data: string): number {
  return Math.floor((data.length * 3) / 4) - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0)
}

export async function readFiles(chosen: File[], current: Attachment[]): Promise<Attachment[]> {
  const bytes =
    current.reduce((sum, f) => sum + byteSize(f.data), 0) + chosen.reduce((sum, f) => sum + f.size, 0)
  if (bytes > FILE_LIMIT) throw Error(t('decision.error.attachmentLimit'))
  const result: Attachment[] = []
  for (const file of chosen) {
    if (!file.size) throw Error(t('decision.error.emptyFile'))
    const extension = file.name.split('.').pop()?.toLowerCase()
    const mime_type =
      aliases[file.type] || file.type || accepted.find((value) => value.endsWith('/' + extension)) || ''
    const type = mediaKind(mime_type)
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve((reader.result as string).split(',')[1])
      reader.onerror = () => reject(Error(t('decision.error.readFile')))
      reader.readAsDataURL(file)
    })
    result.push({ name: file.name, type, mime_type, data })
  }
  return result
}

export function parsePayload(json: string, name: string): Scenario {
  return readDecisionPayload(json, name).scenario
}

export function decodeDecisionPayload(
  json: string,
  name: string,
): { scenario: Scenario; model: DecisionModel; payload: Payload } {
  let src: unknown
  try {
    src = JSON.parse(json)
  } catch {
    throw Error(t('decision.error.invalidJson'))
  }
  if (!object(src) || !isDecisionModel(src.model) || !object(src.questions))
    throw Error(t('decision.error.payloadShape'))
  onlyKeys(src, ['model', 'input', 'questions'])
  const scenario = emptyScenario(name)
  scenario.prompts = Object.entries(src.questions).map(([id, q]) => draftOf(id, q))
  if (typeof src.input === 'string') {
    scenario.text = src.input
  } else {
    const parts = Array.isArray(src.input) ? src.input : [src.input]
    for (const [index, part] of parts.entries()) {
      if (!object(part)) throw Error(t('decision.error.inputShape'))
      if (part.type === 'text') {
        onlyKeys(part, ['type', 'text'])
        if (typeof part.text !== 'string' || index !== 0)
          throw Error(t('decision.error.singleTextBlock'))
        scenario.text = part.text
        continue
      }
      onlyKeys(part, ['type', 'mime_type', 'data'])
      if (
        typeof part.mime_type !== 'string' ||
        typeof part.data !== 'string' ||
        !part.data ||
        mediaKind(part.mime_type) !== part.type ||
        part.data.length % 4 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(part.data)
      )
        throw Error(t('decision.error.attachmentShape'))
      scenario.files.push({
        name: t('decision.attachmentName', {
          index: index + 1,
          ext: part.mime_type.split('/')[1],
        }),
        type: part.type as MediaType,
        mime_type: part.mime_type,
        data: part.data,
      })
    }
    if (scenario.files.reduce((sum, f) => sum + byteSize(f.data), 0) > FILE_LIMIT)
      throw Error(t('decision.error.attachmentLimit'))
  }
  const payload = payloadOf(scenario, src.model)
  return { scenario, model: src.model, payload }
}

export function readDecisionPayload(
  json: string,
  name: string,
): { scenario: Scenario; model: DecisionModel } {
  const { scenario, model } = decodeDecisionPayload(json, name)
  return { scenario, model }
}

const percentFormat: Intl.NumberFormatOptions = {
  style: 'percent',
  maximumFractionDigits: 2,
}
const decimalFormat: Intl.NumberFormatOptions = { maximumFractionDigits: 3 }
const timeFormats = new Map<string, Intl.DateTimeFormat>()

export const percent = (value: number) => formatNumber(value, percentFormat)
export const decimal = (value: number) => formatNumber(value, decimalFormat)
export const duration = (ms: number) => (ms < 1000 ? ms + ' ms' : decimal(ms / 1000) + ' s')
export const tokens = (r: Run) => r.response.usage?.input_tokens ?? r.response.usage?.total_input_tokens
export const time = (at: number) => {
  const locale = intlLocale()
  let format = timeFormats.get(locale)
  if (!format) {
    format = new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    timeFormats.set(locale, format)
  }
  return format.format(new Date(at))
}
export const shortError = (e: unknown) => (e instanceof Error ? e.message : String(e))
export const pretty = (v: unknown) => JSON.stringify(v, null, 2)
export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value))

export function verdict(a: Answer): string {
  if (a.type === 'refusal') return t('decision.verdictNoDecision')
  if (a.type === 'noul')
    return a.noul === 0.5
      ? t('decision.verdictTie')
      : a.noul > 0.5
        ? t('decision.verdictYes')
        : t('decision.verdictNo')
  if (a.type === 'choice') return a.choice
  return decimal(a.score)
}

export function chatPayload(
  s: Scenario,
  prompt: Prompt,
  previous: Run[],
  model: DecisionModel = MODEL,
): Payload {
  let text = s.text
  if (previous.length) {
    const history = previous.map((turn) => ({
      questions: turn.payload.questions,
      answers: turn.response.answers,
    }))
    text += t('decision.chatHistoryIntro') + JSON.stringify(history)
  }
  return payloadOf({ ...s, text, prompts: [prompt] }, model)
}
