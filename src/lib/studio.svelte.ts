import {
  cancel,
  credentialStatus,
  decide,
  desktop,
  fetchChatModels,
  fetchModelCatalog,
  generateEmbeddings,
  generateText,
  type ChatCatalogSource,
  type ChatModelInfo,
  type ChatProtocol,
  type Message,
  type ModelCatalogResponse,
  type TextModel,
  type TextReply,
} from './api'
import { chatModelName, DEFAULT_CHAT_MODEL, fallbackChatModels } from './chat-catalog'
import { examples, examplesFor, exampleRun } from './examples'
import {
  defaultEmbeddingDimensions,
  embeddingDimensionOptions,
  embeddingModels,
  exampleEmbedding,
  exampleEmbeddingFor,
  readEmbeddingDraft,
  type EmbeddingDraft,
  type EmbeddingModel,
  type EmbeddingRun,
} from './embedding'
import type { MediaCase } from './multimodal'
import { decisionMediaError, decisionModels, DEFAULT_DECISION, type DecisionModel } from './models'
import {
  modelLabel,
  providerOfDecisionModel,
  providerOfEmbeddingModel,
  type Provider,
  type ProviderOrigins,
} from './providers'
import { WorkspaceStore } from './workspace.svelte'
import type { TextTurn, Workspace } from './workspace'
import {
  defaultBench,
  defaultBenchFor,
  expectedValid,
  readSuite,
  type BenchResult,
  type BenchRun,
  type BenchState,
} from './bench'
import { onLocaleChange, t, type Locale } from './i18n'
import {
  chatPayload,
  clone,
  decodeDecisionPayload,
  editableBody,
  emptyScenario,
  inputOf,
  invalidPrompt,
  newPrompt,
  promptIdValid,
  promptIssue,
  questionOf,
  readDecisionPayload,
  payloadOf,
  pretty,
  sameInput,
  shortError,
  type Execution,
  type Payload,
  type Prompt,
  type Question,
  type Run,
  type Scenario,
} from './decision'

export type View = 'lab' | 'compare' | 'chat' | 'embeddings' | 'bench' | 'docs'
export type Dialog =
  | 'key'
  | 'model'
  | 'text-models'
  | 'embedding-models'
  | 'compare-decisions'
  | 'compare-text'
  | 'create'
  | 'rename'
  | 'remove'
  | 'clear-chat'
  | 'clear-history'
  | null

export type ModelPickerTarget = 'current' | 'decision-a' | 'decision-b' | 'text-a' | 'text-b'

export type TextCompareEntry = {
  slot: 'A' | 'B'
  model: TextModel
  protocol: ChatProtocol
  reply?: TextReply
  error?: string
  stopped?: boolean
}

export type TextCompareResult = {
  question: string
  includeScenario: boolean
  at: number
  entries: TextCompareEntry[]
}

export type MediaReport = { payload: Payload; output: Execution } | { error: string }

// Equivalente a comparar JSON.stringify, sem alocar as duas strings enormes a cada edição.
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (!sameJson(a[i], b[i])) return false
    return true
  }
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  const leftKeys = Object.keys(left)
  const rightKeys = Object.keys(right)
  if (leftKeys.length !== rightKeys.length) return false
  for (let i = 0; i < leftKeys.length; i++) {
    const key = leftKeys[i]
    if (key !== rightKeys[i] || !sameJson(left[key], right[key])) return false
  }
  return true
}

const questionComparisons = new WeakMap<object, WeakMap<object, boolean>>()

function equalRequest(a: Payload, b: Payload): boolean {
  if (a.model !== b.model || !sameInput(a.input, b.input)) return false
  if (a.questions === b.questions) return true
  let row = questionComparisons.get(a.questions)
  const cached = row?.get(b.questions)
  if (cached !== undefined) return cached
  const same = sameJson(a.questions, b.questions)
  if (!row) {
    row = new WeakMap()
    questionComparisons.set(a.questions, row)
  }
  row.set(b.questions, same)
  return same
}

class PromptState {
  prompt!: Prompt
  idValid = $derived(promptIdValid(this.prompt.id))
  issue = $derived(promptIssue(this.prompt))
  question = $derived(questionOf(this.prompt))

  constructor(prompt: Prompt) {
    this.prompt = prompt
  }
}

export class Notebook {
  draft: Scenario = $state(emptyScenario())
  history = $state.raw<Run[]>([])
  conversations = $state.raw<Run[]>([])
  textTurns = $state.raw<TextTurn[]>([])
  textCompare = $state.raw<TextCompareResult | undefined>()
  textDraft = $state('')
  textModel = $state<TextModel>(DEFAULT_CHAT_MODEL)
  decisionModel = $state<DecisionModel>(DEFAULT_DECISION)
  textSession = crypto.randomUUID()
  includeScenario = $state(false)
  sample = $state.raw<Run | undefined>()
  inputMode = $state<'text' | 'json'>('text')
  json = $state('')
  originalJson = $state('')
  jsonEdited = $derived(this.inputMode === 'json' && this.json !== this.originalJson)
  chatQuestion = $state(newPrompt('noul', 'pergunta'))
  useHistory = $state(true)
  chatContext = $state.raw<Payload['input'] | undefined>()
  count = 0
  error = $state('')
  invalid = $state(false)
  inspected = $state<number | null>(null)

  constructor(
    draft: Scenario,
    showSample = false,
    readonly exampleIndex?: number,
  ) {
    this.draft = draft
    if (showSample) this.sample = exampleRun(draft)
  }

  private promptStateMap = new WeakMap<Prompt, PromptState>()
  private promptStates = $derived.by(() => {
    const prompts = this.draft.prompts
    const states: PromptState[] = []
    for (let i = 0; i < prompts.length; i++) {
      const prompt = prompts[i]
      let state = this.promptStateMap.get(prompt)
      if (!state) {
        state = new PromptState(prompt)
        this.promptStateMap.set(prompt, state)
      }
      states.push(state)
    }
    return states
  })
  private questionsCache:
    | { ids: string[]; questions: Question[]; map: Record<string, Question> }
    | undefined

  private draftPayload(): Payload | null {
    const { text, files, prompts } = this.draft
    if (!text.trim() && !files.length) return null
    if (prompts.length < 1 || prompts.length > 1000) return null
    const states = this.promptStates
    const ids = new Set<string>()
    const keys: string[] = []
    const questions: Question[] = []
    for (let i = 0; i < states.length; i++) {
      const state = states[i]
      const prompt = state.prompt
      if (!state.idValid) return null
      const id = prompt.id
      if (ids.has(id)) return null
      ids.add(id)
      if (state.issue) return null
      keys.push(id)
      questions.push(state.question)
    }
    const mediaIssue = decisionMediaError(this.decisionModel, files)
    if (mediaIssue) return null
    const input = inputOf(text, files)
    let map: Record<string, Question>
    const cached = this.questionsCache
    if (
      cached &&
      cached.questions.length === questions.length &&
      cached.ids.every((id, i) => id === keys[i] && cached.questions[i] === questions[i])
    ) {
      map = cached.map
    } else {
      map = Object.fromEntries(keys.map((id, i) => [id, questions[i]]))
      this.questionsCache = { ids: keys, questions, map }
    }
    return { model: this.decisionModel, input, questions: map }
  }

  request = $derived.by(() => {
    try {
      if (!this.jsonEdited) return this.draftPayload()
      return decodeDecisionPayload(this.json, this.draft.name).payload
    } catch {
      return null
    }
  })
  selected = $derived.by(() => {
    if (this.inspected !== null) return this.history.find((h) => h.seq === this.inspected)
    return (
      this.history.at(-1) ??
      (this.sample && this.request && equalRequest(this.sample.payload, this.request)
        ? this.sample
        : undefined)
    )
  })
  changed = $derived(
    !!this.selected && (!this.request || !equalRequest(this.request, this.selected.payload)),
  )
  duplicateIds = $derived.by(() => {
    const seen = new Set<string>()
    const duplicates = new Set<string>()
    for (const prompt of this.draft.prompts) {
      if (seen.has(prompt.id)) duplicates.add(prompt.id)
      else seen.add(prompt.id)
    }
    return duplicates
  })

  openJson() {
    try {
      this.json = this.originalJson = pretty(editableBody(this.draft, this.decisionModel))
      this.inputMode = 'json'
      this.error = ''
    } catch (e) {
      this.invalid = true
      this.error = shortError(e)
    }
  }

  applyJson(close = true): boolean {
    try {
      if (this.jsonEdited) {
        const { scenario, model } = readDecisionPayload(this.json, this.draft.name)
        this.draft = scenario
        this.decisionModel = model
        this.json = this.originalJson = pretty(payloadOf(this.draft, model))
      }
      this.error = ''
      this.invalid = false
      if (close) {
        this.inputMode = 'text'
        this.json = this.originalJson = ''
      }
      return true
    } catch (e) {
      this.invalid = true
      this.error = shortError(e)
      return false
    }
  }

  selectDecision(model: DecisionModel) {
    if (!this.applyJson(false)) return false
    const issue = decisionMediaError(model, this.draft.files)
    if (issue) {
      this.error = issue
      return false
    }
    this.decisionModel = model
    this.error = ''
    if (this.inputMode === 'json') this.json = this.originalJson = pretty(editableBody(this.draft, model))
    return true
  }

  saveRun(run: Run, chat: boolean) {
    if (chat) {
      this.conversations = [...this.conversations.slice(-29), run]
      this.chatContext = inputOf(this.draft.text, this.draft.files)
      this.chatQuestion.instructions = ''
      this.chatQuestion.yes = this.chatQuestion.no = ''
    } else {
      this.history = [...this.history.slice(-29), run]
      this.inspected = null
    }
  }

  clearChat() {
    this.conversations = []
    this.chatContext = undefined
    this.chatQuestion = newPrompt('noul', 'pergunta')
  }

  clearTextChat() {
    this.textTurns = []
    this.textCompare = undefined
    this.textDraft = ''
    this.textSession = crypto.randomUUID()
  }

  clearHistory() {
    this.history = []
    this.inspected = null
    this.sample = undefined
  }

  hasDifferentContext() {
    if (!this.chatContext) return false
    return !sameInput(this.chatContext, inputOf(this.draft.text, this.draft.files))
  }
}

// Lê cada folha do estado reativo para o efeito de autosave acompanhar mudanças,
// sem clonar o rascunho inteiro a cada tecla (o snapshot acontece ao serializar).
function trackPrompt(prompt: Prompt): void {
  void prompt.id
  void prompt.type
  void prompt.instructions
  void prompt.yes
  void prompt.no
  for (const level of prompt.levels) void level
  for (const option of prompt.options) {
    void option.label
    void option.description
  }
}

function trackDraft(draft: Scenario, deep: boolean): void {
  void draft.name
  // No editor JSON o rascunho não é editado em profundidade; aplicar troca a
  // referência de draft (observada pelo efeito), então basta acompanhar o nome.
  if (!deep) return
  void draft.text
  for (const file of draft.files) {
    void file.name
    void file.type
    void file.mime_type
    void file.data
  }
  for (const prompt of draft.prompts) trackPrompt(prompt)
}

function trackContext(input: Payload['input'] | undefined): void {
  if (!input || typeof input === 'string') return
  for (const part of input) {
    if (part.type === 'text') void part.text
    else {
      void part.type
      void part.mime_type
      void part.data
    }
  }
}

function trackEmbedding(draft: Studio['embedding']): void {
  void draft.model
  void draft.query
  void draft.dimensions
  for (const item of draft.items) void item
}

function trackBench(state: BenchState): void {
  void state.model
  void state.suite.format
  void state.suite.name
  void state.suite.questions
  for (const item of state.suite.cases) {
    void item.id
    void item.input
    for (const key in item.expected) {
      void item.expected[key]
    }
  }
  void state.run
  void state.baseline
}

export class Studio {
  books = $state(examples().map((scenario, i) => new Notebook(scenario, i === 0, i)))
  active = $state(0)
  book = $derived(this.books[this.active])
  view = $state<View>('lab')
  labMode = $state<'editor' | 'games' | 'media'>('editor')
  chatMode = $state<'decisions' | 'text'>('decisions')
  textChatView = $state<'single' | 'compare'>('single')
  compareDecisionA = $state<DecisionModel>('jev-1.16')
  compareDecisionB = $state<DecisionModel>('gpt-6-luna-decision')
  compareTextA = $state<TextModel>('deepseek-v4.1-flash')
  compareTextB = $state<TextModel>('kimi-k3.1-pro')
  modelTarget = $state<ModelPickerTarget>('current')
  chatModels = $state.raw<readonly ChatModelInfo[]>(fallbackChatModels)
  chatCatalogSource = $state<ChatCatalogSource>('fallback')
  chatCatalogLoading = $state(false)
  private chatCatalogFetched = false
  modelCatalog = $state.raw<ModelCatalogResponse | undefined>(undefined)
  modelCatalogLoading = $state(false)
  private modelCatalogFetched = false
  embedding = $state(exampleEmbedding())
  embeddingRun = $state.raw<EmbeddingRun | undefined>()
  mediaReports = $state.raw<Record<string, MediaReport>>({})
  mediaActive = $state('')
  bench = $state<BenchState>(defaultBench())
  benchActive = $state('')
  assistantOpen = $state(false)
  workspace = new WorkspaceStore(
    () => this.captureWorkspace(),
    (state) => this.restoreWorkspace(state),
  )
  modal = $state<Dialog>(null)
  origins = $state<ProviderOrigins>({ go: null, openrouter: null })
  keyProvider = $state<Provider>('go')
  checking = $state(true)
  waiting = $state(false)
  loadingFile = $state(false)
  busy = $derived(this.waiting || this.loadingFile || this.workspace.working || !!this.workspace.pending)
  progress = $state('')
  notice = $state('')
  noticeTimer: ReturnType<typeof setTimeout> | undefined
  private currentId = ''
  private stopped = false

  chatModelName(id: string): string {
    return chatModelName(id, this.chatModels)
  }

  chatModelProtocol(id: string): ChatProtocol {
    return (
      this.chatModels.find((item) => item.id === id)?.protocol ??
      fallbackChatModels.find((item) => item.id === id)?.protocol ??
      'chat-completions'
    )
  }

  async ensureChatCatalog(force = false): Promise<void> {
    if (this.chatCatalogLoading || (this.chatCatalogFetched && !force)) return
    this.chatCatalogLoading = true
    try {
      const response = await fetchChatModels()
      if (response.models.length) {
        this.chatModels = response.models
        this.chatCatalogSource = response.source
        if (response.source !== 'fallback') this.chatCatalogFetched = true
      }
    } catch {
      this.chatCatalogSource = 'fallback'
    } finally {
      this.chatCatalogLoading = false
    }
  }

  async ensureModelCatalog(force = false): Promise<void> {
    if (this.modelCatalogLoading || (this.modelCatalogFetched && !force)) return
    this.modelCatalogLoading = true
    try {
      const response = await fetchModelCatalog()
      this.modelCatalog = response
      this.modelCatalogFetched =
        response.decisions.source !== 'fallback' && response.embeddings.source !== 'fallback'
    } catch {
      this.modelCatalogFetched = false
    } finally {
      this.modelCatalogLoading = false
    }
  }

  hasKey(provider: Provider): boolean {
    return this.origins[provider] !== null
  }

  requireKey(provider: Provider): boolean {
    if (desktop && this.hasKey(provider)) return true
    this.keyProvider = provider
    this.modal = 'key'
    return false
  }

  contextProvider(): Provider {
    if (this.view === 'embeddings') return providerOfEmbeddingModel(this.embedding.model)
    if (this.view === 'chat' && this.chatMode === 'text') return 'go'
    if (this.view === 'docs') return 'go'
    if (this.view === 'bench') return providerOfDecisionModel(this.bench.model)
    if (this.view === 'compare') return providerOfDecisionModel(this.compareDecisionA)
    if (this.view === 'lab' && this.labMode === 'media') return 'go'
    return providerOfDecisionModel(this.book.decisionModel)
  }

  openKeyDialog(provider?: Provider) {
    this.keyProvider = provider ?? this.contextProvider()
    this.modal = 'key'
  }

  openModelPicker(modal: 'model' | 'text-models', target: ModelPickerTarget = 'current') {
    this.modelTarget = target
    this.modal = modal
  }

  validateDecisionCompare(
    a: DecisionModel = this.compareDecisionA,
    b: DecisionModel = this.compareDecisionB,
  ): { payloadA: Payload; payloadB: Payload } | undefined {
    const book = this.book
    book.error = ''
    try {
      if (!book.applyJson(false)) return
      const payloadA = payloadOf(book.draft, a)
      const payloadB = payloadOf(book.draft, b)
      book.invalid = false
      return { payloadA, payloadB }
    } catch (e) {
      book.error = shortError(e)
      return
    }
  }

  requestDecisionCompare() {
    if (this.busy || this.checking || this.modal) return
    if (!this.validateDecisionCompare()) return
    const providerA = providerOfDecisionModel(this.compareDecisionA)
    const providerB = providerOfDecisionModel(this.compareDecisionB)
    if (!this.requireKey(providerA)) return
    if (providerB !== providerA && !this.requireKey(providerB)) return
    this.modal = 'compare-decisions'
  }

  async compareDecisionModels(
    a: DecisionModel = this.compareDecisionA,
    b: DecisionModel = this.compareDecisionB,
  ) {
    if (this.busy || this.checking || this.modal) return
    const validated = this.validateDecisionCompare(a, b)
    if (!validated) return
    const providerA = providerOfDecisionModel(a)
    const providerB = providerOfDecisionModel(b)
    if (!this.requireKey(providerA)) return
    if (providerB !== providerA && !this.requireKey(providerB)) return
    const book = this.book
    const pairs: [DecisionModel, Payload][] = [
      [a, validated.payloadA],
      [b, validated.payloadB],
    ]
    this.waiting = true
    this.stopped = false
    let completed = 0
    try {
      for (let i = 0; i < pairs.length && !this.stopped; i++) {
        const [model, payload] = pairs[i]
        this.currentId = crypto.randomUUID()
        this.progress = t('studio.runningCompare', {
          slot: i === 0 ? 'A' : 'B',
          current: i + 1,
          total: 2,
          model: modelLabel(decisionModels[model]),
        })
        const output = await decide(this.currentId, payload)
        if (this.stopped) break
        const run = {
          ...output,
          seq: ++book.count,
          at: Date.now(),
          payload,
        }
        book.saveRun(run, false)
        completed++
      }
      if (completed >= 1) this.view = 'compare'
    } catch (e) {
      if (!this.stopped) {
        book.error = shortError(e)
        if (completed >= 1) this.view = 'compare'
      }
    } finally {
      if (this.stopped) this.toast(t('studio.runInterruptedToast'))
      this.currentId = ''
      this.progress = ''
      this.waiting = false
    }
  }

  requestTextCompare() {
    if (this.busy || this.checking || this.modal) return
    const book = this.book
    book.error = ''
    if (!book.textDraft.trim()) return
    if (!this.requireKey('go')) return
    this.modal = 'compare-text'
  }

  async compareTextModels(
    a: TextModel = this.compareTextA,
    b: TextModel = this.compareTextB,
  ) {
    if (this.busy || this.checking || this.modal) return
    const book = this.book
    const question = book.textDraft.trim()
    if (!question) return
    if (!this.requireKey('go')) return
    const includeScenario = book.includeScenario && !!book.draft.text.trim()
    const scenario = includeScenario ? book.draft.text.trim() : ''
    const content = scenario ? t('studio.textContext', { scenario, question }) : question
    const messages: Message[] = [{ role: 'user', content }]
    const targets: { slot: 'A' | 'B'; model: TextModel }[] = [
      { slot: 'A', model: a },
      { slot: 'B', model: b },
    ]
    const entries: TextCompareEntry[] = []
    const at = Date.now()
    book.error = ''
    book.textCompare = { question, includeScenario, at, entries }
    this.waiting = true
    this.stopped = false
    let bothSucceeded = false
    try {
      for (let i = 0; i < targets.length; i++) {
        const { slot, model } = targets[i]
        const protocol = this.chatModelProtocol(model)
        if (this.stopped) {
          entries.push({ slot, model, protocol, stopped: true })
          break
        }
        this.currentId = crypto.randomUUID()
        this.progress = t('studio.runningCompare', {
          slot,
          current: i + 1,
          total: 2,
          model: this.chatModelName(model),
        })
        try {
          const reply = await generateText(this.currentId, crypto.randomUUID(), model, messages)
          if (this.stopped) {
            entries.push({ slot, model, protocol, stopped: true })
            break
          }
          entries.push({ slot, model, protocol, reply })
          book.textCompare = { question, includeScenario, at, entries: [...entries] }
        } catch (e) {
          if (this.stopped) {
            entries.push({ slot, model, protocol, stopped: true })
            book.textCompare = { question, includeScenario, at, entries: [...entries] }
            break
          }
          const message = shortError(e)
          entries.push({ slot, model, protocol, error: message })
          book.textCompare = { question, includeScenario, at, entries: [...entries] }
          if (/^HTTP (401|402|403|429)\b/.test(message)) break
        }
      }
      book.textCompare = { question, includeScenario, at, entries: [...entries] }
      bothSucceeded = entries.length === 2 && entries.every((entry) => !!entry.reply)
      if (bothSucceeded) book.textDraft = ''
    } finally {
      if (this.stopped) this.toast(t('studio.runInterruptedToast'))
      this.currentId = ''
      this.progress = ''
      this.waiting = false
    }
  }

  constructor() {
    onLocaleChange((previous, next) => this.relocalize(previous, next))
  }

  private relocalize(previous: Locale, next: Locale) {
    const previousExamples = examplesFor(previous)
    const nextExamples = examplesFor(next)
    for (const book of this.books) {
      if (book.exampleIndex === undefined) continue
      const oldDraft = previousExamples[book.exampleIndex]
      const newDraft = nextExamples[book.exampleIndex]
      if (!oldDraft || !newDraft) continue
      if (JSON.stringify(book.draft) !== JSON.stringify(oldDraft)) continue
      if (book.inputMode === 'json' && book.json !== book.originalJson) continue
      const hadSample = book.sample !== undefined
      book.draft = newDraft
      if (book.inputMode === 'json') {
        const json = pretty(editableBody(newDraft, book.decisionModel))
        book.json = book.originalJson = json
      }
      book.sample = hadSample ? exampleRun(newDraft) : undefined
    }
    const oldBench = defaultBenchFor(previous)
    if (JSON.stringify(this.bench.suite) === JSON.stringify(oldBench.suite)) {
      this.bench.suite = defaultBenchFor(next).suite
    }
    const oldEmbedding = exampleEmbeddingFor(previous)
    if (
      this.embedding.model === oldEmbedding.model &&
      this.embedding.dimensions === oldEmbedding.dimensions &&
      this.embedding.query === oldEmbedding.query &&
      JSON.stringify(this.embedding.items) === JSON.stringify(oldEmbedding.items)
    ) {
      this.embedding = exampleEmbeddingFor(next)
    }
  }

  captureWorkspace(): Workspace {
    trackBench(this.bench)
    trackEmbedding(this.embedding)
    return {
      active: this.active,
      bench: this.bench,
      embedding: this.embedding,
      books: this.books.map((book) => {
        const deep = book.inputMode !== 'json'
        trackDraft(book.draft, deep)
        if (deep) {
          trackPrompt(book.chatQuestion)
          trackContext(book.chatContext)
        }
        return {
          draft: book.draft,
          decisionModel: book.decisionModel,
          history: book.history,
          count: book.count,
          conversations: book.conversations,
          textTurns: book.textTurns,
          textDraft: book.textDraft,
          textModel: book.textModel,
          includeScenario: book.includeScenario,
          chatQuestion: book.chatQuestion,
          useHistory: book.useHistory,
          chatContext: book.chatContext,
          ...(book.inputMode === 'json' && { json: { value: book.json, original: book.originalJson } }),
        }
      }),
    }
  }

  restoreWorkspace(state: Workspace) {
    this.books = state.books.map((saved) => {
      const notebook = new Notebook(saved.draft)
      const { draft, json, ...properties } = saved
      Object.assign(notebook, properties)
      if (json) {
        notebook.inputMode = 'json'
        notebook.json = json.value
        notebook.originalJson = json.original
      }
      return notebook
    })
    this.active = state.active
    this.view = 'lab'
    this.labMode = 'editor'
    this.mediaReports = {}
    this.embedding = state.embedding
      ? { ...state.embedding, items: [...state.embedding.items] }
      : exampleEmbedding()
    this.embeddingRun = undefined
    this.bench = state.bench ?? defaultBench()
  }

  selectEmbeddingModel(model: EmbeddingModel) {
    if (!Object.hasOwn(embeddingModels, model)) return
    const options = embeddingDimensionOptions(model)
    this.embedding.model = model
    if (!options.length) this.embedding.dimensions = null
    else if (this.embedding.dimensions === null || !options.includes(this.embedding.dimensions))
      this.embedding.dimensions = defaultEmbeddingDimensions(model)
  }

  async refreshKeys() {
    try {
      this.origins = await credentialStatus()
    } catch {
      this.book.error = t('studio.keyCheckError')
    } finally {
      this.checking = false
    }
  }

  toast(message: string) {
    this.notice = message
    clearTimeout(this.noticeTimer)
    this.noticeTimer = setTimeout(() => {
      this.notice = ''
    }, 3400)
  }

  navigate(view: View) {
    if (this.busy) return
    if (this.view === 'lab' && this.labMode === 'editor' && view !== 'lab' && !this.book.applyJson()) return
    if (view === 'lab') this.labMode = 'editor'
    this.view = view
    this.book.error = ''
  }

  showLab(mode: Studio['labMode']) {
    if (this.busy || (mode !== 'editor' && this.labMode === 'editor' && !this.book.applyJson())) return
    this.labMode = mode
    this.book.error = ''
  }

  choose(i: number) {
    if (this.busy) return
    this.active = i
    if (this.book.inputMode === 'json') this.view = 'lab'
    this.book.error = ''
  }

  create(name: string, source?: Scenario, model: DecisionModel = DEFAULT_DECISION) {
    const draft = source ? clone(source) : emptyScenario()
    draft.name = name.trim()
    const notebook = new Notebook(draft)
    notebook.decisionModel = model
    this.books.push(notebook)
    this.choose(this.books.length - 1)
    this.view = 'lab'
    this.labMode = 'editor'
  }

  duplicate() {
    if (!this.book.applyJson()) return
    this.create(
      this.book.draft.name + t('studio.duplicateSuffix'),
      this.book.draft,
      this.book.decisionModel,
    )
  }

  remove() {
    this.books.splice(this.active, 1)
    if (!this.books.length) this.books.push(new Notebook(emptyScenario()))
    this.choose(Math.max(0, this.active - 1))
  }

  async stop() {
    this.stopped = true
    this.progress = t('studio.stopping')
    if (this.currentId) {
      try {
        await cancel(this.currentId)
      } catch {
        this.toast(t('studio.waitingCancel'))
      }
    }
  }

  async run(times = 1) {
    if (this.busy || this.checking || this.modal) return
    if (this.view === 'bench' || this.view === 'docs') return
    if (this.view === 'lab' && this.labMode !== 'editor') return
    if (this.view === 'embeddings') {
      await this.runEmbeddings()
      return
    }
    if (this.view === 'chat' && this.chatMode === 'text') {
      await this.sendText()
      return
    }
    const chat = this.view === 'chat'
    const book = this.book
    let payload: Payload
    book.error = ''
    try {
      if (!book.applyJson(false)) return
      if (chat) {
        const issue = invalidPrompt(book.chatQuestion)
        if (issue) throw Error(issue)
        if (book.hasDifferentContext())
          throw Error(t('studio.chatInputChanged'))
        payload = chatPayload(
          book.draft,
          book.chatQuestion,
          book.useHistory ? book.conversations : [],
          book.decisionModel,
        )
        times = 1
      } else {
        payload = payloadOf(book.draft, book.decisionModel)
      }
      book.invalid = false
    } catch (e) {
      if (!chat) book.invalid = true
      book.error = shortError(e)
      return
    }
    if (!this.requireKey(providerOfDecisionModel(payload.model))) return
    this.waiting = true
    this.stopped = false
    try {
      for (let i = 1; i <= times && !this.stopped; i++) {
        this.currentId = crypto.randomUUID()
        this.progress =
          times > 1
            ? t('studio.runningCount', { current: i, total: times })
            : t('studio.running')
        const output = await decide(this.currentId, payload)
        if (this.stopped) break
        const run = {
          ...output,
          seq: chat ? (book.conversations.at(-1)?.seq ?? 0) + 1 : ++book.count,
          at: Date.now(),
          payload,
        }
        book.saveRun(run, chat)
      }
      if (times > 1 && !this.stopped) this.view = 'compare'
    } catch (e) {
      if (!this.stopped) book.error = shortError(e)
    } finally {
      if (this.stopped) this.toast(t('studio.runInterruptedToast'))
      this.currentId = ''
      this.progress = ''
      this.waiting = false
    }
  }

  private async request<T>(
    label: string,
    send: (id: string) => Promise<T>,
    onError?: (message: string) => void,
    provider: Provider = 'go',
  ): Promise<T | undefined> {
    if (this.busy || this.checking || this.modal) return
    if (!this.requireKey(provider)) return
    const book = this.book
    book.error = ''
    this.waiting = true
    this.stopped = false
    this.progress = label
    this.currentId = crypto.randomUUID()
    try {
      const output = await send(this.currentId)
      if (!this.stopped) return output
    } catch (error) {
      if (!this.stopped) {
        const message = shortError(error)
        if (onError) onError(message)
        else book.error = message
      }
    } finally {
      this.waiting = false
      this.progress = ''
      this.currentId = ''
    }
  }

  askAssistant(session: string, prompt: string, onError: (message: string) => void) {
    return this.request(
      t('studio.askingAssistant'),
      async (id) => {
        const { ASSISTANT_MODEL } = await import('./assistant')
        return generateText(id, session, ASSISTANT_MODEL, [{ role: 'user', content: prompt }])
      },
      onError,
    )
  }

  async runAssistantScenario(book: Notebook, payload: Payload, onError: (message: string) => void) {
    if (!this.books.includes(book)) return
    const output = await this.request(
      t('studio.runningApproved'),
      (id) => decide(id, payload),
      onError,
      providerOfDecisionModel(payload.model),
    )
    if (!output) return
    const run = { ...output, payload, seq: ++book.count, at: Date.now() }
    book.saveRun(run, false)
    return run
  }

  showAssistantResult(view: 'lab' | 'bench' | 'embeddings', book?: Notebook, seq?: number): boolean {
    if (this.busy) return false
    if (view === 'lab' && book) {
      const index = this.books.indexOf(book)
      if (index < 0 || (seq !== undefined && !book.history.some((run) => run.seq === seq))) return false
      this.active = index
      book.inspected = seq ?? null
    }
    // A ajuda navega sem aplicar ou descartar o JSON que estava aberto no editor.
    this.view = view
    if (view === 'lab') this.labMode = 'editor'
    this.assistantOpen = false
    return true
  }

  playDecision(payload: Payload) {
    return this.request(
      t('studio.modelChoosing', { model: modelLabel(decisionModels[payload.model]) }),
      (id) => decide(id, payload),
      undefined,
      providerOfDecisionModel(payload.model),
    )
  }

  useBenchQuestions() {
    if (this.busy) return
    try {
      const { questions } = payloadOf(
        { ...this.book.draft, text: t('studio.validationInput'), files: [] },
        this.book.decisionModel,
      )
      const cases = this.bench.suite.cases.map((item) => ({
        ...item,
        expected: Object.fromEntries(
          Object.entries(item.expected).filter(
            ([id, value]) => Object.hasOwn(questions, id) && expectedValid(questions[id], value),
          ),
        ),
      }))
      this.bench.suite = { ...this.bench.suite, questions, cases }
      this.toast(t('studio.toastQuestionsCopied'))
    } catch (error) {
      this.book.error = shortError(error)
    }
  }

  async runBench() {
    return this.runBenchSnapshot(this.bench.suite, this.bench.model)
  }

  async runBenchSnapshot(
    source: BenchState['suite'],
    model: DecisionModel,
    onError?: (message: string) => void,
  ) {
    if (this.busy || this.modal) return
    let suite
    try {
      suite = readSuite(clone(source))
    } catch (error) {
      if (onError) onError(shortError(error))
      else this.book.error = shortError(error)
      return
    }
    let report: BenchRun | undefined
    try {
      await this.request(
        t('studio.preparingBench'),
        async (id) => {
          const startedAt = Date.now()
          const results: BenchResult[] = []
          const publish = (status: BenchRun['status']) => {
            report = { suite, model, startedAt, results: [...results], status }
            this.bench.run = report
          }
          publish('partial')
          for (const [index, item] of suite.cases.entries()) {
            if (this.stopped) break
            this.benchActive = item.id
            this.progress = t('studio.benchProgress', {
              current: index + 1,
              total: suite.cases.length,
              id: item.id,
            })
            try {
              const output = await decide(id, { model, input: item.input, questions: suite.questions })
              if (this.stopped) break
              results.push({ id: item.id, output })
            } catch (err) {
              if (this.stopped) break
              const error = shortError(err)
              results.push({ id: item.id, error })
              if (/^HTTP (401|402|403|429)\b/.test(error)) {
                publish('partial')
                throw Error(error)
              }
            }
            publish('partial')
          }
          if (!this.stopped && results.length === suite.cases.length) publish('complete')
        },
        onError,
        providerOfDecisionModel(model),
      )
    } finally {
      this.benchActive = ''
    }
    return report
  }

  async runEmbeddings() {
    return this.runEmbeddingSnapshot(this.embedding)
  }

  async runEmbeddingSnapshot(draft: EmbeddingDraft, onError?: (message: string) => void) {
    let valid: EmbeddingDraft
    try {
      valid = readEmbeddingDraft(draft)
    } catch (error) {
      const message = shortError(error)
      if (onError) onError(message)
      else this.book.error = message
      return
    }
    const input = [valid.query, ...valid.items]
    const result = await this.request(
      t('studio.generatingVectors'),
      (id) => generateEmbeddings(id, input, valid.model, valid.dimensions),
      onError,
      providerOfEmbeddingModel(valid.model),
    )
    if (!result) return
    const run: EmbeddingRun = {
      ...result,
      model: valid.model,
      input,
      requestedDimensions: valid.dimensions,
    }
    this.embeddingRun = run
    return run
  }

  async runMedia(cases: MediaCase[]) {
    const reports = { ...this.mediaReports }
    try {
      await this.request(
        t('studio.preparingMedia'),
        async (id) => {
          const { casePayload } = await import('./multimodal')
          for (const test of cases) delete reports[test.id]
          this.mediaReports = { ...reports }
          for (const [index, test] of cases.entries()) {
            if (this.stopped) break
            this.mediaActive = test.id
            this.progress = t('studio.mediaProgress', {
              current: index + 1,
              total: cases.length,
              title: test.title,
            })
            try {
              const payload = await casePayload(test)
              if (this.stopped) break
              const output = await decide(id, payload)
              if (this.stopped) break
              reports[test.id] = { payload, output }
            } catch (err) {
              if (this.stopped) break
              const error = shortError(err)
              reports[test.id] = { error }
              if (/^HTTP (401|402|403|429)\b/.test(error)) {
                this.mediaReports = { ...reports }
                throw Error(error)
              }
            }
            this.mediaReports = { ...reports }
          }
        },
        undefined,
        'go',
      )
    } finally {
      this.mediaActive = ''
    }
  }

  async openMediaCase(test: MediaCase) {
    if (this.busy) return
    this.loadingFile = true
    try {
      const { caseScenario } = await import('./multimodal')
      const scenario = await caseScenario(test)
      this.loadingFile = false
      this.create(scenario.name, scenario)
    } catch (err) {
      this.book.error = shortError(err)
    } finally {
      this.loadingFile = false
    }
  }

  private async sendText() {
    const book = this.book
    const question = book.textDraft.trim()
    if (!question) return
    const model = book.textModel
    const messages: Message[] = book.textTurns.flatMap((turn) => [
      { role: 'user', content: turn.question },
      { role: 'assistant', content: turn.text },
    ])
    const scenario = book.includeScenario ? book.draft.text.trim() : ''
    const content = scenario ? t('studio.textContext', { scenario, question }) : question
    messages.push({ role: 'user', content })
    const result = await this.request(t('studio.generatingReply'), (id) =>
      generateText(id, book.textSession, model, messages),
    )
    if (result) {
      book.textTurns = [...book.textTurns.slice(-29), { ...result, question, model }]
      book.textDraft = ''
    }
  }
}
