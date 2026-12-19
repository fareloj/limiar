import { invoke, isTauri } from '@tauri-apps/api/core'
import fallbackData from '../../src-tauri/data/chat_models_fallback.json' with { type: 'json' }
import type { ChatCatalogResponse, ChatModelInfo } from './chat-catalog'
import type { Execution, Payload } from './decision'
import type { EmbeddingModel, EmbeddingReply } from './embedding'
import type { GoUsage, RawUsage } from './usage'

export type {
  ChatCatalogResponse,
  ChatCatalogSource,
  ChatModelInfo,
  ChatProtocol,
} from './chat-catalog'
export type { GoUsage, RawUsage, UsageMeter, UsageMeterStatus } from './usage'

export const desktop = isTauri()

// A WebView não recebe o valor de credenciais carregadas pelo Rust.
export const credentialStatus = () =>
  desktop ? invoke<string | null>('credential_status') : Promise.resolve(null)
export const setKey = (key: string | null) => invoke<void>('set_key', { key })
export const reloadKey = () => invoke<void>('reload_key')
export const checkKey = () => invoke<GoUsage>('check_key')
export const decide = (requestId: string, payload: Payload) =>
  invoke<Execution>('decide', { requestId, payload })
export const cancel = (requestId: string) => invoke<void>('cancel_decision', { requestId })
export const previewGo = (payload: Payload) => invoke<unknown>('preview_go', { payload })

const fallbackChatModels = fallbackData as ChatModelInfo[]

export const textModels: Readonly<Record<string, string>> = Object.fromEntries(
  fallbackChatModels.map((model) => [model.id, model.name]),
)

export type TextModel = string
export type Message = { role: 'user' | 'assistant'; content: string }
export type TextReply = {
  text: string
  durationMs: number
  usage?: RawUsage
  finishReason?: string
}

export const fetchChatModels = (): Promise<ChatCatalogResponse> =>
  desktop
    ? invoke<ChatCatalogResponse>('chat_models')
    : Promise.resolve({ models: [...fallbackChatModels], source: 'fallback' })

export const generateText = (
  requestId: string,
  sessionId: string,
  model: TextModel,
  messages: Message[],
) => invoke<TextReply>('generate_text', { requestId, sessionId, model, messages })

export const generateEmbeddings = (
  requestId: string,
  input: string[],
  model: EmbeddingModel,
  dimensions: number | null,
) => invoke<EmbeddingReply>('generate_embeddings', { requestId, input, model, dimensions })
