import { invoke, isTauri } from '@tauri-apps/api/core'
import fallbackData from '../../src-tauri/data/chat_models_fallback.json' with { type: 'json' }
import type { ModelCatalogResponse } from './catalog'
import type { ChatCatalogResponse, ChatModelInfo } from './chat-catalog'
import type { Execution, Payload } from './decision'
import type { EmbeddingModel, EmbeddingReply } from './embedding'
import type { Provider, ProviderOrigins } from './providers'
import type { GoKeyStatus, KeyStatus, OpenRouterKeyStatus, RawUsage } from './usage'

export type {
  CatalogSource,
  DecisionCatalogItem,
  EmbeddingCatalogItem,
  LiveModelEntry,
  ModelCatalogResponse,
  ModelCatalogSection,
} from './catalog'
export type {
  ChatCatalogResponse,
  ChatCatalogSource,
  ChatModelInfo,
  ChatProtocol,
} from './chat-catalog'
export type { Provider, ProviderOrigins } from './providers'
export type {
  GoKeyStatus,
  GoUsage,
  KeyStatus,
  OpenRouterKeyStatus,
  RawUsage,
  UsageMeter,
  UsageMeterStatus,
} from './usage'

export type DecisionPreview = {
  provider: Provider
  endpoint: string
  body: unknown
}

export const desktop = isTauri()

const fallbackCatalog = (): ModelCatalogResponse => ({
  decisions: { source: 'fallback', entries: {} },
  embeddings: { source: 'fallback', entries: {} },
})

// A WebView não recebe o valor de credenciais carregadas pelo Rust.
export const credentialStatus = (): Promise<ProviderOrigins> =>
  desktop
    ? invoke<ProviderOrigins>('credential_status')
    : Promise.resolve({ go: null, openrouter: null })
export const setKey = (provider: Provider, key: string | null) =>
  invoke<void>('set_key', { provider, key })
export const reloadKey = (provider: Provider) => invoke<void>('reload_key', { provider })
export function checkKey(provider: 'go'): Promise<GoKeyStatus>
export function checkKey(provider: 'openrouter'): Promise<OpenRouterKeyStatus>
export function checkKey(provider: Provider): Promise<KeyStatus>
export function checkKey(provider: Provider): Promise<KeyStatus> {
  return invoke<KeyStatus>('check_key', { provider })
}
export const fetchModelCatalog = (): Promise<ModelCatalogResponse> =>
  desktop ? invoke<ModelCatalogResponse>('model_catalog') : Promise.resolve(fallbackCatalog())
export const decide = (requestId: string, payload: Payload) =>
  invoke<Execution>('decide', { requestId, payload })
export const cancel = (requestId: string) => invoke<void>('cancel_decision', { requestId })
export const previewDecision = (payload: Payload): Promise<DecisionPreview> =>
  invoke<DecisionPreview>('preview_decision', { payload })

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
