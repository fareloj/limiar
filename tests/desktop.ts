import { expect, type Page } from '@playwright/test'
import type { Payload } from '../src/lib/decision'
import type { Message } from '../src/lib/api'
import type { CatalogSource, LiveModelEntry, ModelCatalogResponse } from '../src/lib/catalog'
import { fallbackChatModels, type ChatCatalogResponse } from '../src/lib/chat-catalog'
import type { Provider, ProviderOrigins } from '../src/lib/providers'
import type { GoUsage, OpenRouterKeyStatus } from '../src/lib/usage'
import providerModels from '../src-tauri/data/provider_models.json' with { type: 'json' }

export type EmbeddingCall = {
  model: string
  input: string[]
  dimensions: number | null
  returned: number
}

export type AssistantBridge = {
  reply: string
  prompts: Message[][]
  decisions: Payload[]
  embeddings: string[][]
  embeddingCalls: EmbeddingCall[]
  pauseAfter: number | null
}

export type CompareControl = {
  pauseOnDecisionModel: string
  failOnDecisionModel: string
  malformedDecisionModel: string
  pauseOnTextModel: string
  failOnTextModel: string
  decisionModelsCalled: string[]
  decisionProvidersCalled: Provider[]
  textModelsCalled: string[]
  textReplies: Record<string, string>
}

export type TestCalls = {
  credentialStatus: number
  setKey: { provider: Provider; hasKey: boolean }[]
  reloadKey: Provider[]
  checkKey: Provider[]
  modelCatalog: number
  previewDecision: { provider: Provider; model: string }[]
  decide: {
    provider: Provider
    model: string
    requestId: string
    payload: Payload
  }[]
  generateEmbeddings: {
    provider: Provider
    model: string
    dimensions: number | null
    input: string[]
    returned: number
  }[]
  generateText: { model: string; sessionId: string }[]
}

export type TestDesktopControl = {
  origins: ProviderOrigins
  env: ProviderOrigins
  failOnDecisionModel: string
  failOnEmbeddingModel: string
  malformedDecisionModel: string
  setSessionKey(provider: Provider): void
  clearKey(provider: Provider): void
  setEnv(provider: Provider, origin: string | null): void
}

export type CatalogControl = {
  response: ModelCatalogResponse
  calls: number
  initial: ModelCatalogResponse
  setFallback(): void
  setLive(): void
  setSection(
    section: 'decisions' | 'embeddings',
    source: CatalogSource,
    entries: Record<string, LiveModelEntry>,
  ): void
  removeEntry(section: 'decisions' | 'embeddings', key: string): void
  setAvailable(section: 'decisions' | 'embeddings', key: string, available: boolean): void
}

export type OpenRouterUsageControl = {
  calls: number
  reply: OpenRouterKeyStatus
  error: string
}

export type DesktopWindow = Window & {
  testTextSessions: string[]
  testLocaleCalls: string[]
  testAssistant: AssistantBridge
  testUsage: {
    calls: number
    reply: GoUsage
    error: string
    billing: {
      cost?: number
      list_cost?: number
      allowance?: number
      billing_source?: string
    } | null
  }
  testOpenRouterUsage: OpenRouterUsageControl
  testCompareControl: CompareControl
  testChatCatalog: { response: ChatCatalogResponse }
  testDesktop: TestDesktopControl
  testCalls: TestCalls
  testModelCatalog: CatalogControl
  __TAURI_INTERNALS__: {
    invoke(cmd: string, args: Record<string, unknown>): Promise<unknown>
  }
}

export type DesktopOptions = {
  origins?: Partial<ProviderOrigins>
  env?: Partial<ProviderOrigins>
  openRouterUsage?: Partial<OpenRouterKeyStatus>
}

type RegistryModel = {
  key: string
  provider: Provider
  remoteId: string
  name: string
  canonicalSlugs?: string[]
  context: number
  decisionIndex?: number | null
  pricePerMillion: number
  dimensions?: number[]
  maxDimensions?: number
  media?: { type: string; mimes: string[] }[]
}

type Registry = {
  providers: Record<
    Provider,
    {
      envKey: string
      decisionEndpoint: string
      embeddingEndpoint: string
      keyStatusEndpoint: string
      decisionCatalogEndpoint?: string
      embeddingCatalogEndpoint?: string
    }
  >
  decisions: RegistryModel[]
  embeddings: RegistryModel[]
}

const registry = providerModels as unknown as Registry

const defaultOpenRouterUsage: OpenRouterKeyStatus = {
  provider: 'openrouter',
  usage: 12.5,
  limit: 100,
  limitRemaining: 75,
  limitReset: 'monthly',
  usageDaily: 1.25,
  usageWeekly: 4.5,
  usageMonthly: 12.5,
  isFreeTier: false,
  budgetResetsAt: '2027-01-01T00:00:00.000Z',
}

export function defaultLiveCatalog(): ModelCatalogResponse {
  const decisions: Record<string, LiveModelEntry> = {}
  for (const entry of registry.decisions) {
    if (entry.provider !== 'openrouter') continue
    decisions[entry.key] = {
      key: entry.key,
      available: true,
      ...(entry.canonicalSlugs?.[0] && { canonicalSlug: entry.canonicalSlugs[0] }),
      contextLength: entry.context,
      inputModalities: ['text', ...(entry.media ?? []).map((rule) => rule.type)],
      inputPricePerMillion: entry.pricePerMillion,
      ...(entry.decisionIndex != null && { decisionIndex: entry.decisionIndex }),
    }
  }
  const embeddings: Record<string, LiveModelEntry> = {}
  for (const entry of registry.embeddings) {
    if (entry.provider !== 'openrouter') continue
    embeddings[entry.key] = {
      key: entry.key,
      available: true,
      ...(entry.canonicalSlugs?.[0] && { canonicalSlug: entry.canonicalSlugs[0] }),
      contextLength: entry.context,
      inputModalities: ['text'],
      inputPricePerMillion: entry.pricePerMillion,
    }
  }
  return {
    decisions: { source: 'live', entries: decisions },
    embeddings: { source: 'live', entries: embeddings },
  }
}

const bridgeMeta = {
  providers: registry.providers,
  remoteIds: Object.fromEntries(
    [...registry.decisions, ...registry.embeddings].map((entry) => [entry.key, entry.remoteId]),
  ) as Record<string, string>,
  canonicalSlugs: Object.fromEntries(
    registry.decisions
      .filter((entry) => entry.canonicalSlugs?.length)
      .map((entry) => [entry.key, entry.canonicalSlugs![0]]),
  ) as Record<string, string>,
}

// Ponte de teste isolada. O bundle do app importa somente os comandos nativos.
export async function openDesktop(
  page: Page,
  behavior: 'ok' | 'slow' | 'unauthorized' | 'no-key' | 'refusal' = 'ok',
  options: DesktopOptions = {},
) {
  const initialOrigins: ProviderOrigins = {
    go: behavior === 'no-key' ? null : '.env',
    openrouter: null,
    ...options.origins,
  }
  const envOrigins: ProviderOrigins = {
    go: '.env',
    openrouter: null,
    ...options.env,
  }
  const liveCatalog = defaultLiveCatalog()
  await page.route('**/*', (route) =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort(),
  )
  await page.addInitScript(
    ({
      mode,
      catalog,
      liveCatalog: initialCatalog,
      providers,
      remoteIds,
      canonicalSlugs,
      initialOrigins,
      envOrigins,
      openRouterUsage: openRouterUsageFixture,
    }) => {
      type Provider = 'go' | 'openrouter'
      type Section = 'decisions' | 'embeddings'
      const providerKey = (provider: unknown): Provider =>
        provider === 'openrouter' ? 'openrouter' : 'go'
      const providerOf = (model: string): Provider =>
        model.startsWith('openrouter:') ? 'openrouter' : 'go'
      const remoteIdOf = (model: string): string =>
        remoteIds[model] ?? (model.startsWith('openrouter:') ? model.slice('openrouter:'.length) : model)
      const responseModelOf = (model: string): string => canonicalSlugs[model] ?? remoteIdOf(model)
      const upstreamOf = (remoteId: string): string => {
        const prefix = remoteId.split('/')[0]
        return (
          {
            google: 'Google',
            openai: 'OpenAI',
            typesafe: 'TypeSafe',
            liquid: 'Liquid',
            microsoft: 'Microsoft',
            subquadratic: 'Subquadratic',
          } as Record<string, string>
        )[prefix] ?? prefix
      }

      let pending: ((err: string) => void) | null = null
      let active = ''
      let sequence = 0
      let responseSequence = 0
      let locale = 'pt-BR'
      const textSessions: string[] = []
      const localeCalls: string[] = []
      const origins = { ...initialOrigins }
      const env = { ...envOrigins }
      const compareControl = {
        pauseOnDecisionModel: '',
        failOnDecisionModel: '',
        malformedDecisionModel: '',
        pauseOnTextModel: '',
        failOnTextModel: '',
        decisionModelsCalled: [] as string[],
        decisionProvidersCalled: [] as Provider[],
        textModelsCalled: [] as string[],
        textReplies: {} as Record<string, string>,
      }
      const calls: {
        credentialStatus: number
        setKey: { provider: Provider; hasKey: boolean }[]
        reloadKey: Provider[]
        checkKey: Provider[]
        modelCatalog: number
        previewDecision: { provider: Provider; model: string }[]
        decide: {
          provider: Provider
          model: string
          requestId: string
          payload: Payload
        }[]
        generateEmbeddings: {
          provider: Provider
          model: string
          dimensions: number | null
          input: string[]
          returned: number
        }[]
        generateText: { model: string; sessionId: string }[]
      } = {
        credentialStatus: 0,
        setKey: [],
        reloadKey: [],
        checkKey: [],
        modelCatalog: 0,
        previewDecision: [],
        decide: [],
        generateEmbeddings: [],
        generateText: [],
      }
      const desktopControl = {
        origins,
        env,
        failOnDecisionModel: '',
        failOnEmbeddingModel: '',
        malformedDecisionModel: '',
        setSessionKey(provider: Provider) {
          origins[providerKey(provider)] = 'session'
        },
        clearKey(provider: Provider) {
          origins[providerKey(provider)] = null
        },
        setEnv(provider: Provider, origin: string | null) {
          env[providerKey(provider)] = origin
        },
      }
      const chatCatalogState: { response: ChatCatalogResponse } = {
        response: { models: [...catalog], source: 'live' },
      }
      const defaultUsage: GoUsage = {
        rolling: { status: 'ok', percent: 30, resetsAt: '2026-12-19T15:00:00.000Z' },
        weekly: { status: 'ok', percent: 55, resetsAt: '2026-12-21T00:00:00.000Z' },
        monthly: { status: 'ok', percent: 42, resetsAt: '2027-01-01T00:00:00.000Z' },
      }
      const usageState = {
        calls: 0,
        reply: defaultUsage as GoUsage,
        error: '' as string,
        billing: null as {
          cost?: number
          list_cost?: number
          allowance?: number
          billing_source?: string
        } | null,
      }
      const openRouterUsage = {
        calls: 0,
        reply: structuredClone(openRouterUsageFixture) as OpenRouterKeyStatus,
        error: '',
      }
      const catalogState = {
        response: structuredClone(initialCatalog) as ModelCatalogResponse,
        calls: 0,
        initial: structuredClone(initialCatalog) as ModelCatalogResponse,
        setFallback() {
          catalogState.response = {
            decisions: { source: 'fallback', entries: {} },
            embeddings: { source: 'fallback', entries: {} },
          }
        },
        setLive() {
          catalogState.response = structuredClone(catalogState.initial)
        },
        setSection(
          section: Section,
          source: 'live' | 'cache' | 'fallback',
          entries: Record<string, unknown>,
        ) {
          catalogState.response[section] = {
            source,
            entries: structuredClone(entries) as Record<string, LiveModelEntry>,
          }
        },
        removeEntry(section: Section, key: string) {
          delete catalogState.response[section].entries[key]
        },
        setAvailable(section: Section, key: string, available: boolean) {
          const entry = catalogState.response[section].entries[key]
          if (entry) entry.available = available
        },
      }
      const assistant: AssistantBridge = {
        reply: '',
        prompts: [],
        decisions: [],
        embeddings: [],
        embeddingCalls: [],
        pauseAfter: null,
      }
      const english = () => locale === 'en'

      function missingLocalKey(provider: Provider): string {
        const envKey = providers[provider].envKey
        return english()
          ? `The ${envKey} key was not found. Check the local configuration.`
          : `A chave ${envKey} não foi encontrada. Confira a configuração local.`
      }

      function unauthorizedError(provider: Provider): string {
        return provider === 'openrouter'
          ? english()
            ? 'HTTP 401 · Invalid or expired key. Update your OpenRouter key.'
            : 'HTTP 401 · Chave inválida ou expirada. Atualize a chave do OpenRouter.'
          : english()
            ? 'HTTP 401 · Invalid or expired key. Update your OpenCode Go key.'
            : 'HTTP 401 · Chave inválida ou expirada.'
      }

      function unavailableError(): string {
        return english()
          ? 'HTTP 503 · Service temporarily unavailable.'
          : 'HTTP 503 · Serviço temporariamente indisponível.'
      }

      function invalidDecisionError(provider: Provider): string {
        return provider === 'openrouter'
          ? english()
            ? 'OpenRouter did not return a valid decision for every question.'
            : 'O OpenRouter não retornou uma decisão válida para cada pergunta.'
          : english()
            ? 'Go did not return a valid decision for every question.'
            : 'O Go não retornou uma decisão válida para cada pergunta.'
      }

      function adaptQuestions(questions: Record<string, Record<string, unknown>>, provider: Provider) {
        return Object.fromEntries(
          Object.entries(questions).map(([id, question]) => {
            const copy = structuredClone(question)
            if (
              provider === 'openrouter' &&
              copy.type === 'noul' &&
              copy.criteria &&
              typeof copy.criteria === 'object' &&
              !Array.isArray(copy.criteria)
            ) {
              const original = copy.criteria as Record<string, unknown>
              const translated: Record<string, unknown> = {}
              if ('true_description' in original) translated.true = original.true_description
              if ('false_description' in original) translated.false = original.false_description
              copy.criteria = translated
            }
            return [id, copy]
          }),
        )
      }

      function adaptState(input: Payload['input'], provider: Provider) {
        if (provider === 'go' || typeof input === 'string') return input
        const parts = Array.isArray(input) ? input : [input]
        const items = parts.map((part) => {
          if (part.type === 'text') return part.text
          const url = `data:${part.mime_type};base64,${part.data}`
          if (part.type === 'image') return { type: 'image_url', image_url: { url } }
          if (part.type === 'video') return { type: 'video_url', video_url: { url } }
          if (part.type === 'audio')
            return {
              type: 'input_audio',
              input_audio: { data: part.data, format: part.mime_type.split('/').slice(1).join('/') },
            }
          return { type: 'file', file: { file_data: url } }
        })
        return items.length === 1 && typeof items[0] === 'string' ? items[0] : items
      }

      function buildAnswers(
        payload: Payload,
        provider: Provider,
        sequenceValue: number,
      ): Record<string, Record<string, unknown>> {
        return Object.fromEntries(
          Object.entries(payload.questions).map(([id, q]) => {
            if (mode === 'refusal')
              return [
                id,
                {
                  type: 'refusal',
                  message: english() ? 'No decision from input.' : 'Entrada sem decisão.',
                },
              ]
            if (q.type === 'noul') {
              if (typeof payload.input !== 'string')
                return [
                  id,
                  { type: 'noul', noul: id === 'musica' || id === 'aprovado' ? 0.03 : 0.97 },
                ]
              return [id, { type: 'noul', noul: sequenceValue % 2 ? 0.995 : 0.15 }]
            }
            if (q.type === 'score') {
              const levels = q.criteria.length
              const base = id === 'sinais' ? { 0: 0.01, 1: 0.03, 2: 0.96 } : { 0: 0.2, 1: 0.8 }
              if (provider === 'go') {
                if (id === 'sinais')
                  return [id, { type: 'score', score: 1.95, probabilities: { ...base } }]
                return [
                  id,
                  {
                    type: 'score',
                    score: 0.8,
                    probabilities: { ...base },
                    confidence: 0.95,
                  },
                ]
              }
              const probabilities: Record<string, number> = {}
              for (let level = 0; level < levels; level++)
                probabilities[String(level)] = (base as Record<string, number>)[String(level)] ?? 0
              const rawScore = id === 'sinais' ? 1.95 : 0.8
              const score = Math.min(Math.max(rawScore, 0), Math.max(0, levels - 1))
              return [
                id,
                {
                  type: 'score',
                  score,
                  probabilities,
                  confidence: 0.95,
                },
              ]
            }
            const labels = Object.keys(q.criteria)
            if (id === 'codigo' && labels.includes('72')) {
              labels.splice(labels.indexOf('72'), 1)
              labels.unshift('72')
            }
            const probabilities = Object.fromEntries(
              labels.map((k, i) => [k, i === 0 ? 0.975 : i === 1 ? 0.025 : 0]),
            )
            return [
              id,
              { type: 'choice', choice: labels[0], probabilities, confidence: 0.975 },
            ]
          }),
        )
      }

      function validOpenRouterResponse(payload: Payload, answers: Record<string, unknown>): boolean {
        const ids = Object.keys(payload.questions)
        if (Object.keys(answers).length !== ids.length) return false
        return ids.every((id) => {
          const q = payload.questions[id]
          const answer = answers[id] as Record<string, unknown> | undefined
          if (!answer || typeof answer !== 'object') return false
          if (answer.type === 'refusal')
            return answer.message === undefined || typeof answer.message === 'string'
          if (answer.type !== q.type) return false
          if (
            answer.confidence !== undefined &&
            (typeof answer.confidence !== 'number' ||
              !Number.isFinite(answer.confidence) ||
              answer.confidence < 0 ||
              answer.confidence > 1)
          )
            return false
          if (q.type === 'noul')
            return (
              typeof answer.noul === 'number' &&
              Number.isFinite(answer.noul) &&
              answer.noul >= 0 &&
              answer.noul <= 1
            )
          const probabilities = answer.probabilities
          if (!probabilities || typeof probabilities !== 'object' || Array.isArray(probabilities))
            return false
          const map = probabilities as Record<string, unknown>
          if (
            !Object.values(map).every(
              (value) =>
                typeof value === 'number' &&
                Number.isFinite(value) &&
                value >= 0 &&
                value <= 1,
            )
          )
            return false
          if (q.type === 'choice') {
            if (typeof answer.choice !== 'string') return false
            const options = Object.keys(q.criteria)
            if (!options.includes(answer.choice)) return false
            if (Object.keys(map).length !== options.length) return false
            return options.every((option) => Object.hasOwn(map, option))
          }
          if (q.type === 'score') {
            const levels = q.criteria.length
            if (
              typeof answer.score !== 'number' ||
              !Number.isFinite(answer.score) ||
              answer.score < 0 ||
              answer.score > levels - 1
            )
              return false
            if (Object.keys(map).length !== levels) return false
            for (let level = 0; level < levels; level++)
              if (!Object.hasOwn(map, String(level))) return false
            return Object.keys(map).every((key) => {
              const index = Number(key)
              return Number.isInteger(index) && index >= 0 && index < levels
            })
          }
          return false
        })
      }

      Object.assign(window, {
        isTauri: true,
        testTextSessions: textSessions,
        testLocaleCalls: localeCalls,
        testAssistant: assistant,
        testUsage: usageState,
        testOpenRouterUsage: openRouterUsage,
        testCompareControl: compareControl,
        testChatCatalog: chatCatalogState,
        testDesktop: desktopControl,
        testCalls: calls,
        testModelCatalog: catalogState,
        __TAURI_INTERNALS__: {
          async invoke(cmd: string, rawArgs?: Record<string, unknown>) {
            const args = (rawArgs ?? {}) as {
              provider?: unknown
              payload?: Payload
              requestId?: string
              sessionId?: string
              key?: string | null
              messages?: Message[]
              model?: string
              input?: string[]
              dimensions?: number | null
              document?: string
              locale?: string
            }
            if (cmd === 'set_locale') {
              locale = args.locale ?? 'pt-BR'
              localeCalls.push(locale)
              return
            }
            if (cmd === 'credential_status') {
              calls.credentialStatus++
              return { go: origins.go, openrouter: origins.openrouter }
            }
            if (cmd === 'set_key') {
              const provider = providerKey(args.provider)
              calls.setKey.push({ provider, hasKey: !!args.key })
              origins[provider] = args.key ? 'session' : null
              return
            }
            if (cmd === 'reload_key') {
              const provider = providerKey(args.provider)
              calls.reloadKey.push(provider)
              const origin = env[provider]
              if (!origin) throw Error(missingLocalKey(provider))
              origins[provider] = origin
              return
            }
            if (cmd === 'check_key') {
              const provider = providerKey(args.provider)
              calls.checkKey.push(provider)
              if (provider === 'go') {
                usageState.calls++
                if (usageState.error) throw Error(usageState.error)
                return { ...structuredClone(usageState.reply), provider: 'go' }
              }
              openRouterUsage.calls++
              if (openRouterUsage.error) throw Error(openRouterUsage.error)
              return { ...structuredClone(openRouterUsage.reply), provider: 'openrouter' }
            }
            if (cmd === 'model_catalog') {
              calls.modelCatalog++
              catalogState.calls++
              return structuredClone(catalogState.response)
            }
            if (cmd === 'chat_models') return structuredClone(chatCatalogState.response)
            if (cmd === 'load_autosave') return localStorage.getItem('test-autosave')
            if (cmd === 'write_autosave') {
              localStorage.setItem('test-autosave', args.document ?? '')
              return
            }
            if (cmd === 'disable_autosave') {
              localStorage.removeItem('test-autosave')
              return
            }
            if (cmd === 'save_workspace') {
              localStorage.setItem('test-workspace', args.document ?? '')
              return 'teste.limiar.json'
            }
            if (cmd === 'open_workspace') {
              const document = localStorage.getItem('test-workspace')
              return document ? { name: 'teste.limiar.json', document } : null
            }
            if (cmd === 'cancel_decision') {
              if (args.requestId === active && pending)
                pending(locale === 'en' ? 'Run interrupted.' : 'Execução interrompida.')
              return
            }
            if (cmd === 'generate_text') {
              textSessions.push(args.sessionId ?? '')
              calls.generateText.push({ model: args.model ?? '', sessionId: args.sessionId ?? '' })
              if (mode === 'unauthorized') throw Error(unauthorizedError('go'))
              if (mode === 'slow') {
                active = args.requestId ?? ''
                return new Promise((_resolve, reject) => (pending = reject))
              }
              if (args.messages?.[0]?.content.startsWith('LIMIAR_ASSISTANT_V1\n')) {
                assistant.prompts.push(args.messages)
                return { text: assistant.reply, durationMs: 480, finishReason: 'stop' }
              }
              compareControl.textModelsCalled.push(args.model ?? '')
              if (compareControl.failOnTextModel === args.model) throw Error(unavailableError())
              if (compareControl.pauseOnTextModel === args.model) {
                active = args.requestId ?? ''
                return new Promise((_resolve, reject) => (pending = reject))
              }
              const usage = {
                completion_tokens: 12,
                ...(usageState.billing?.cost !== undefined && { cost: usageState.billing.cost }),
                ...(usageState.billing && {
                  opencode: {
                    billing_source: usageState.billing.billing_source ?? 'go',
                    ...(usageState.billing.list_cost !== undefined && {
                      list_cost: usageState.billing.list_cost,
                    }),
                    ...(usageState.billing.allowance !== undefined && {
                      allowance: usageState.billing.allowance,
                    }),
                  },
                }),
              }
              const model = args.model ?? ''
              const messages = args.messages ?? []
              const custom = compareControl.textReplies[model]
              if (custom !== undefined) {
                return { text: custom, durationMs: 480, finishReason: 'stop', usage }
              }
              return {
                text:
                  model +
                  (locale === 'en' ? ' received ' : ' recebeu ') +
                  messages.length +
                  (locale === 'en' ? ' messages. ' : ' mensagens. ') +
                  messages.at(-1)?.content,
                durationMs: 480,
                usage,
              }
            }
            if (cmd === 'generate_embeddings') {
              const model = args.model ?? ''
              const provider = providerOf(model)
              const input = args.input ?? []
              assistant.embeddings.push(input)
              const remote = remoteIdOf(model)
              const base = remote.split('/').pop() ?? remote
              const returned =
                args.dimensions ??
                (base === 'qwen3-embedding-8b'
                  ? 4096
                  : base === 'text-embedding-3-small'
                    ? 1536
                    : base === 'text-embedding-3-large'
                      ? 3072
                      : 3072)
              assistant.embeddingCalls.push({
                model,
                input,
                dimensions: args.dimensions ?? null,
                returned,
              })
              calls.generateEmbeddings.push({
                provider,
                model,
                dimensions: args.dimensions ?? null,
                input: [...input],
                returned,
              })
              if (mode === 'unauthorized') throw Error(unauthorizedError(provider))
              if (desktopControl.failOnEmbeddingModel === model) throw Error(unavailableError())
              return {
                vectors: input.map((_, i) =>
                  Array.from({ length: returned }, (_, j) =>
                    j === 0
                      ? i === 2
                        ? 0
                        : 1
                      : j === 1
                        ? i === 2
                          ? 1
                          : i === 3
                            ? 0.5
                            : 0
                        : 0,
                  ),
                ),
                dimensions: returned,
                usage:
                  provider === 'openrouter'
                    ? { prompt_tokens: 43, total_tokens: 43, cost: 0.0000123 }
                    : { prompt_tokens: 43 },
                durationMs: 310,
              }
            }
            if (cmd === 'preview_decision') {
              const payload = args.payload!
              const provider = providerOf(payload.model)
              calls.previewDecision.push({ provider, model: payload.model })
              return {
                provider,
                endpoint: providers[provider].decisionEndpoint,
                body: {
                  model: remoteIdOf(payload.model),
                  state: adaptState(payload.input, provider),
                  questions: adaptQuestions(
                    payload.questions as Record<string, Record<string, unknown>>,
                    provider,
                  ),
                },
              }
            }
            const { model } = args.payload!
            if (cmd !== 'decide') throw Error('Comando inesperado')
            const provider = providerOf(model)
            assistant.decisions.push(args.payload!)
            compareControl.decisionModelsCalled.push(model)
            compareControl.decisionProvidersCalled.push(provider)
            calls.decide.push({
              provider,
              model,
              requestId: args.requestId ?? '',
              payload: structuredClone(args.payload!),
            })
            if (mode === 'unauthorized') throw Error(unauthorizedError(provider))
            if (
              compareControl.failOnDecisionModel === model ||
              desktopControl.failOnDecisionModel === model
            )
              throw Error(unavailableError())
            if (
              mode === 'slow' ||
              sequence === assistant.pauseAfter ||
              compareControl.pauseOnDecisionModel === model
            ) {
              active = args.requestId ?? ''
              return new Promise((_resolve, reject) => (pending = reject))
            }
            sequence++
            const answers = buildAnswers(args.payload!, provider, sequence)
            const malformedModel =
              compareControl.malformedDecisionModel || desktopControl.malformedDecisionModel
            if (provider === 'openrouter' && malformedModel && malformedModel === model) {
              const first = Object.values(answers)[0]
              if (first && (first.type === 'choice' || first.type === 'score'))
                delete first.probabilities
              else if (first && first.type === 'noul') delete first.noul
            }
            if (provider === 'openrouter') {
              if (!validOpenRouterResponse(args.payload!, answers))
                throw Error(invalidDecisionError(provider))
              responseSequence++
              return {
                response: {
                  id: 'gen-' + responseSequence,
                  provider: upstreamOf(remoteIdOf(model)),
                  model: responseModelOf(model),
                  answers,
                  usage: {
                    input_tokens: 193,
                    output_tokens: 12,
                    total_tokens: 205,
                    cost: 0.0000123,
                    input_tokens_details: { cached_tokens: 0 },
                    cost_details: { upstream_inference_cost: 0.0000123 },
                    is_byok: false,
                  },
                },
                durationMs: 180 + sequence,
              }
            }
            return {
              response: {
                model,
                answers,
                usage: {
                  total_input_tokens: 193,
                  ...(usageState.billing?.cost !== undefined && { cost: usageState.billing.cost }),
                  opencode: {
                    billing_source: usageState.billing?.billing_source ?? 'go',
                    ...(usageState.billing?.list_cost !== undefined && {
                      list_cost: usageState.billing.list_cost,
                    }),
                    ...(usageState.billing?.allowance !== undefined && {
                      allowance: usageState.billing.allowance,
                    }),
                  },
                },
              },
              durationMs: 180 + sequence,
            }
          },
        },
      })
    },
    {
      mode: behavior,
      catalog: fallbackChatModels,
      liveCatalog,
      providers: bridgeMeta.providers,
      remoteIds: bridgeMeta.remoteIds,
      canonicalSlugs: bridgeMeta.canonicalSlugs,
      initialOrigins,
      envOrigins,
      openRouterUsage: { ...defaultOpenRouterUsage, ...options.openRouterUsage },
    },
  )
  await page.goto('/')
  await expect(
    page.getByRole('button', { name: /^(Executar|Run)$/ }).first(),
  ).toBeEnabled()
  await page.evaluate(() => document.fonts.ready.then(() => true))
}
export const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })
