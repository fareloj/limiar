import {
  cancel,
  credentialStatus,
  decide,
  desktop,
  generateEmbeddings,
  generateText,
  type Message,
  type TextModel,
  type TextReply,
} from './api'
import { examples, exampleRun } from './examples'
import { exampleEmbedding, type EmbeddingRun } from './embedding'
import { casePayload, caseScenario, type MediaCase } from './multimodal'
import {
  chatPayload,
  clone,
  editableBody,
  emptyScenario,
  inputOf,
  invalidPrompt,
  newPrompt,
  parsePayload,
  payloadOf,
  pretty,
  sameInput,
  shortError,
  type Execution,
  type Payload,
  type Run,
  type Scenario,
} from './decision'

export type View = 'lab' | 'compare' | 'chat' | 'embeddings'
export type Dialog =
  'key' | 'model' | 'create' | 'rename' | 'remove' | 'clear-chat' | 'clear-history' | null

export type TextTurn = TextReply & { question: string; model: TextModel }
export type MediaReport = { payload: Payload; output: Execution } | { error: string }

function equalRequest(a: Payload, b: Payload): boolean {
  return sameInput(a.input, b.input) && JSON.stringify(a.questions) === JSON.stringify(b.questions)
}

export class Notebook {
  draft: Scenario = $state(emptyScenario())
  history = $state.raw<Run[]>([])
  conversations = $state.raw<Run[]>([])
  textTurns = $state.raw<TextTurn[]>([])
  textDraft = $state('')
  textModel = $state<TextModel>('glm-5.3-flash')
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

  constructor(draft: Scenario, showSample = false) {
    this.draft = draft
    if (showSample) this.sample = exampleRun(draft)
  }

  request = $derived.by(() => {
    try {
      return payloadOf(this.jsonEdited ? parsePayload(this.json, this.draft.name) : this.draft)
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

  openJson() {
    try {
      this.json = this.originalJson = pretty(editableBody(this.draft))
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
        this.draft = parsePayload(this.json, this.draft.name)
        this.json = this.originalJson = pretty(payloadOf(this.draft))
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

export class Studio {
  books = $state(examples().map((scenario, i) => new Notebook(scenario, i === 0)))
  active = $state(0)
  book = $derived(this.books[this.active])
  view = $state<View>('lab')
  labMode = $state<'editor' | 'games' | 'media'>('editor')
  chatMode = $state<'decisions' | 'text'>('decisions')
  embedding = $state(exampleEmbedding())
  embeddingRun = $state.raw<EmbeddingRun | undefined>()
  mediaReports = $state.raw<Record<string, MediaReport>>({})
  mediaActive = $state('')
  modal = $state<Dialog>(null)
  origin = $state<string | null>(null)
  checking = $state(true)
  waiting = $state(false)
  loadingFile = $state(false)
  busy = $derived(this.waiting || this.loadingFile)
  progress = $state('')
  notice = $state('')
  noticeTimer: ReturnType<typeof setTimeout> | undefined
  private currentId = ''
  private stopped = false

  async refreshKey() {
    try {
      this.origin = await credentialStatus()
    } catch {
      this.book.error = 'Não foi possível consultar a chave. Reabra o aplicativo.'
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

  create(name: string, source?: Scenario) {
    const draft = source ? clone(source) : emptyScenario()
    draft.name = name.trim()
    this.books.push(new Notebook(draft))
    this.choose(this.books.length - 1)
    this.view = 'lab'
    this.labMode = 'editor'
  }

  duplicate() {
    if (!this.book.applyJson()) return
    this.create(this.book.draft.name + ' (cópia)', this.book.draft)
  }

  remove() {
    this.books.splice(this.active, 1)
    if (!this.books.length) this.books.push(new Notebook(emptyScenario()))
    this.choose(Math.max(0, this.active - 1))
  }

  async stop() {
    this.stopped = true
    this.progress = 'Interrompendo…'
    if (this.currentId) {
      try {
        await cancel(this.currentId)
      } catch {
        this.toast('Aguardando o fim da chamada atual.')
      }
    }
  }

  async run(times = 1) {
    if (this.busy || this.checking || this.modal) return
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
          throw Error('A entrada mudou. Inicie uma nova conversa para usar a entrada atual.')
        payload = chatPayload(book.draft, book.chatQuestion, book.useHistory ? book.conversations : [])
        times = 1
      } else {
        payload = payloadOf(book.draft)
      }
      book.invalid = false
    } catch (e) {
      if (!chat) book.invalid = true
      book.error = shortError(e)
      return
    }
    if (!desktop || !this.origin) {
      this.modal = 'key'
      return
    }
    this.waiting = true
    this.stopped = false
    try {
      for (let i = 1; i <= times && !this.stopped; i++) {
        this.currentId = crypto.randomUUID()
        this.progress = times > 1 ? 'Executando ' + i + ' de ' + times : 'Executando…'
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
      if (this.stopped) this.toast('Execução interrompida. O Go pode contabilizar o que já recebeu.')
      this.currentId = ''
      this.progress = ''
      this.waiting = false
    }
  }

  private async request<T>(label: string, send: (id: string) => Promise<T>): Promise<T | undefined> {
    if (this.busy || this.checking || this.modal) return
    if (!desktop || !this.origin) {
      this.modal = 'key'
      return
    }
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
      if (!this.stopped) book.error = shortError(error)
    } finally {
      this.waiting = false
      this.progress = ''
      this.currentId = ''
    }
  }

  playDecision(payload: Payload) {
    return this.request('Gemini está escolhendo…', (id) => decide(id, payload))
  }

  async runEmbeddings() {
    const { query, items, dimensions } = this.embedding
    const input = [query, ...items].map((value) => value.trim())
    if (input.some((value) => !value)) {
      this.book.error = 'Preencha a consulta e todos os textos de comparação.'
      return
    }
    const result = await this.request('Gerando vetores…', (id) => generateEmbeddings(id, input, dimensions))
    if (result) this.embeddingRun = { ...result, input, dimensions }
  }

  async runMedia(cases: MediaCase[]) {
    const reports = { ...this.mediaReports }
    try {
      await this.request('Preparando testes multimodais…', async (id) => {
        for (const test of cases) delete reports[test.id]
        this.mediaReports = { ...reports }
        for (const [index, test] of cases.entries()) {
          if (this.stopped) break
          this.mediaActive = test.id
          this.progress = 'Testando ' + (index + 1) + ' de ' + cases.length + ' · ' + test.title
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
      })
    } finally {
      this.mediaActive = ''
    }
  }

  async openMediaCase(test: MediaCase) {
    if (this.busy) return
    this.loadingFile = true
    try {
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
    const content = scenario ? 'Contexto do cenário:\n' + scenario + '\n\nMensagem:\n' + question : question
    messages.push({ role: 'user', content })
    const result = await this.request('Gerando resposta…', (id) =>
      generateText(id, book.textSession, model, messages),
    )
    if (result) {
      book.textTurns = [...book.textTurns.slice(-29), { ...result, question, model }]
      book.textDraft = ''
    }
  }
}
