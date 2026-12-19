import { expect, type Page } from '@playwright/test'
import type { Payload } from '../src/lib/decision'
import type { Message } from '../src/lib/api'
import { fallbackChatModels, type ChatCatalogResponse } from '../src/lib/chat-catalog'
import type { GoUsage } from '../src/lib/usage'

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

// Ponte de teste isolada. O bundle do app importa somente os comandos nativos.
export async function openDesktop(
  page: Page,
  behavior: 'ok' | 'slow' | 'unauthorized' | 'no-key' | 'refusal' = 'ok',
) {
  await page.route('**/*', (route) =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort(),
  )
  await page.addInitScript(
    ({ mode, catalog }) => {
    let source: string | null = mode === 'no-key' ? null : '.env'
    let pending: ((err: string) => void) | null = null
    let active = ''
    let sequence = 0
    let locale = 'pt-BR'
    const textSessions: string[] = []
    const localeCalls: string[] = []
    const compareControl = {
      pauseOnDecisionModel: '' as string,
      failOnDecisionModel: '' as string,
      pauseOnTextModel: '' as string,
      failOnTextModel: '' as string,
      decisionModelsCalled: [] as string[],
      textModelsCalled: [] as string[],
      textReplies: {} as Record<string, string>,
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
      billing: null as { cost?: number; list_cost?: number; allowance?: number; billing_source?: string } | null,
    }
    const assistant: AssistantBridge = {
      reply: '',
      prompts: [],
      decisions: [],
      embeddings: [],
      embeddingCalls: [],
      pauseAfter: null,
    }
    Object.assign(window, {
      isTauri: true,
      testTextSessions: textSessions,
      testLocaleCalls: localeCalls,
      testAssistant: assistant,
      testUsage: usageState,
      testCompareControl: compareControl,
      testChatCatalog: chatCatalogState,
      __TAURI_INTERNALS__: {
        async invoke(
          cmd: string,
          args: {
            payload: Payload
            requestId: string
            sessionId: string
            key: string | null
            messages: Message[]
            model: string
            input: string[]
            dimensions: number | null
            document: string
            locale?: string
          },
        ) {
          if (cmd === 'set_locale') {
            locale = args.locale ?? 'pt-BR'
            localeCalls.push(locale)
            return
          }
          if (cmd === 'credential_status') return source
          if (cmd === 'set_key') {
            source = args.key ? 'session' : null
            return
          }
          if (cmd === 'reload_key') {
            source = '.env'
            return
          }
          if (cmd === 'check_key') {
            usageState.calls++
            if (usageState.error) throw Error(usageState.error)
            return structuredClone(usageState.reply)
          }
          if (cmd === 'chat_models') return structuredClone(chatCatalogState.response)
          if (cmd === 'load_autosave') return localStorage.getItem('test-autosave')
          if (cmd === 'write_autosave') {
            localStorage.setItem('test-autosave', args.document)
            return
          }
          if (cmd === 'disable_autosave') {
            localStorage.removeItem('test-autosave')
            return
          }
          if (cmd === 'save_workspace') {
            localStorage.setItem('test-workspace', args.document)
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
            textSessions.push(args.sessionId)
            if (mode === 'unauthorized')
              throw Error(
                locale === 'en'
                  ? 'HTTP 401 · Invalid or expired key. Update your OpenCode Go key.'
                  : 'HTTP 401 · Chave inválida ou expirada.',
              )
            if (mode === 'slow') {
              active = args.requestId
              return new Promise((_resolve, reject) => (pending = reject))
            }
            if (args.messages[0]?.content.startsWith('LIMIAR_ASSISTANT_V1\n')) {
              assistant.prompts.push(args.messages)
              return { text: assistant.reply, durationMs: 480, finishReason: 'stop' }
            }
            compareControl.textModelsCalled.push(args.model)
            if (compareControl.failOnTextModel === args.model) {
              throw Error(
                locale === 'en'
                  ? 'HTTP 503 · Service temporarily unavailable.'
                  : 'HTTP 503 · Serviço temporariamente indisponível.',
              )
            }
            if (compareControl.pauseOnTextModel === args.model) {
              active = args.requestId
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
            const custom = compareControl.textReplies[args.model]
            if (custom !== undefined) {
              return { text: custom, durationMs: 480, finishReason: 'stop', usage }
            }
            return {
              text:
                args.model +
                (locale === 'en' ? ' received ' : ' recebeu ') +
                args.messages.length +
                (locale === 'en' ? ' messages. ' : ' mensagens. ') +
                args.messages.at(-1)?.content,
              durationMs: 480,
              usage,
            }
          }
          if (cmd === 'generate_embeddings') {
            assistant.embeddings.push(args.input)
            const returned =
              args.dimensions ??
              (args.model === 'qwen3-embedding-8b'
                ? 4096
                : args.model === 'text-embedding-3-small'
                  ? 1536
                  : 3072)
            assistant.embeddingCalls.push({
              model: args.model,
              input: args.input,
              dimensions: args.dimensions,
              returned,
            })
            return {
              vectors: args.input.map((_, i) =>
                Array.from({ length: returned }, (_, j) =>
                  j === 0 ? (i === 2 ? 0 : 1) : j === 1 ? (i === 2 ? 1 : i === 3 ? 0.5 : 0) : 0,
                ),
              ),
              dimensions: returned,
              usage: { prompt_tokens: 43 },
              durationMs: 310,
            }
          }
          const { model, input, questions } = args.payload
          if (cmd === 'preview_go') return { model, state: input, questions }
          if (cmd !== 'decide') throw Error('Comando inesperado')
          assistant.decisions.push(args.payload)
          compareControl.decisionModelsCalled.push(model)
          if (mode === 'unauthorized')
            throw Error(
              locale === 'en'
                ? 'HTTP 401 · Invalid or expired key. Update your OpenCode Go key.'
                : 'HTTP 401 · Chave inválida ou expirada.',
            )
          if (compareControl.failOnDecisionModel === model)
            throw Error(
              locale === 'en'
                ? 'HTTP 503 · Service temporarily unavailable.'
                : 'HTTP 503 · Serviço temporariamente indisponível.',
            )
          if (
            mode === 'slow' ||
            sequence === assistant.pauseAfter ||
            compareControl.pauseOnDecisionModel === model
          ) {
            active = args.requestId
            return new Promise((_resolve, reject) => (pending = reject))
          }
          sequence++
          const answers = Object.fromEntries(
            Object.entries(questions).map(([id, q]) => {
              if (mode === 'refusal')
                return [
                  id,
                  {
                    type: 'refusal',
                    message: locale === 'en' ? 'No decision from input.' : 'Entrada sem decisão.',
                  },
                ]
              if (q.type === 'noul') {
                if (typeof input !== 'string') {
                  return [id, { type: 'noul', noul: id === 'musica' || id === 'aprovado' ? 0.03 : 0.97 }]
                }
                return [id, { type: 'noul', noul: sequence % 2 ? 0.995 : 0.15 }]
              }
              if (q.type === 'score' && id === 'sinais')
                return [id, { type: 'score', score: 1.95, probabilities: { 0: 0.01, 1: 0.03, 2: 0.96 } }]
              if (q.type === 'score')
                return [
                  id,
                  { type: 'score', score: 0.8, probabilities: { 0: 0.2, 1: 0.8 }, confidence: 0.95 },
                ]
              const labels = Object.keys(q.criteria)
              if (id === 'codigo' && labels.includes('72')) {
                labels.splice(labels.indexOf('72'), 1)
                labels.unshift('72')
              }
              const probabilities = Object.fromEntries(
                labels.map((k, i) => [k, i === 0 ? 0.975 : i === 1 ? 0.025 : 0]),
              )
              return [id, { type: 'choice', choice: labels[0], probabilities, confidence: 0.975 }]
            }),
          )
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
  }, { mode: behavior, catalog: fallbackChatModels })
  await page.goto('/')
  await expect(
    page.getByRole('button', { name: /^(Executar|Run)$/ }).first(),
  ).toBeEnabled()
  await page.evaluate(() => document.fonts.ready.then(() => true))
}
export const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })
