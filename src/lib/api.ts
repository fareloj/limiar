import { invoke, isTauri } from '@tauri-apps/api/core'
import type { Execution, Payload } from './decision'
import type { EmbeddingModel, EmbeddingReply } from './embedding'
import type { GoUsage, RawUsage } from './usage'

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

export const textModels = {
  'glm-5.3-flash': 'GLM 5.3 Flash',
  'mimo-v2.6-flash': 'MiMo V2.6 Flash',
  'kimi-k3': 'Kimi K3',
  'kimi-k3.1-pro': 'Kimi K3.1 Pro',
  'deepseek-v4.1-flash': 'DeepSeek V4.1 Flash',
  'qwen3.8-flash': 'Qwen 3.8 Flash',
} as const

export type TextModel = keyof typeof textModels
export type Message = { role: 'user' | 'assistant'; content: string }
export type TextReply = {
  text: string
  durationMs: number
  usage?: RawUsage
  finishReason?: string
}
export const generateText = (requestId: string, sessionId: string, model: TextModel, messages: Message[]) =>
  invoke<TextReply>('generate_text', { requestId, sessionId, model, messages })

export const generateEmbeddings = (
  requestId: string,
  input: string[],
  model: EmbeddingModel,
  dimensions: number | null,
) => invoke<EmbeddingReply>('generate_embeddings', { requestId, input, model, dimensions })
