import providerModels from '../../src-tauri/data/provider_models.json' with { type: 'json' }
import { t } from './i18n'
import type { EmbeddingModel } from './embedding'
import type { DecisionModel } from './models'

export type Provider = 'go' | 'openrouter'
export type ProviderOrigins = Record<Provider, string | null>

export type ProviderEndpoints = {
  decision: string
  embedding: string
  keyStatus: string
  decisionCatalog?: string
  embeddingCatalog?: string
}

type RegistryProvider = {
  envKey: string
  decisionEndpoint: string
  embeddingEndpoint: string
  keyStatusEndpoint: string
  decisionCatalogEndpoint?: string
  embeddingCatalogEndpoint?: string
}

type RegistryModel = {
  key: string
  provider: Provider
  remoteId: string
}

type Registry = {
  providers: Record<Provider, RegistryProvider>
  decisions: RegistryModel[]
  embeddings: RegistryModel[]
}

const registry = providerModels as Registry
const openRouterPrefix = 'openrouter:'

const modelProviders = new Map<string, Provider>([
  ...registry.decisions.map((entry): [string, Provider] => [entry.key, entry.provider]),
  ...registry.embeddings.map((entry): [string, Provider] => [entry.key, entry.provider]),
])

const remoteIds = new Map<string, string>([
  ...registry.decisions.map((entry): [string, string] => [entry.key, entry.remoteId]),
  ...registry.embeddings.map((entry): [string, string] => [entry.key, entry.remoteId]),
])

export function providerEndpoints(provider: Provider): ProviderEndpoints {
  const entry = registry.providers[provider]
  return {
    decision: entry.decisionEndpoint,
    embedding: entry.embeddingEndpoint,
    keyStatus: entry.keyStatusEndpoint,
    ...(entry.decisionCatalogEndpoint !== undefined && {
      decisionCatalog: entry.decisionCatalogEndpoint,
    }),
    ...(entry.embeddingCatalogEndpoint !== undefined && {
      embeddingCatalog: entry.embeddingCatalogEndpoint,
    }),
  }
}

export function envKey(provider: Provider): string {
  return registry.providers[provider].envKey
}

export function providerLabel(provider: Provider): string {
  return t(provider === 'go' ? 'provider.go' : 'provider.openrouter')
}

export function modelLabel(model: { readonly name: string; readonly provider: Provider }): string {
  return model.name + ' · ' + providerLabel(model.provider)
}

export function decisionEndpoint(provider: Provider): string {
  return providerEndpoints(provider).decision
}

export function embeddingEndpoint(provider: Provider): string {
  return providerEndpoints(provider).embedding
}

export function isOpenRouterKey(key: string): boolean {
  return key.startsWith(openRouterPrefix)
}

export function providerOfModelKey(key: string): Provider | undefined {
  const known = modelProviders.get(key)
  if (known !== undefined) return known
  return isOpenRouterKey(key) ? 'openrouter' : undefined
}

export function remoteModelId(key: string): string {
  const known = remoteIds.get(key)
  if (known !== undefined) return known
  return isOpenRouterKey(key) ? key.slice(openRouterPrefix.length) : key
}

export function providerOfDecisionModel(model: DecisionModel): Provider {
  const provider = providerOfModelKey(model)
  if (provider === undefined) throw Error(`Unknown decision model: ${model}`)
  return provider
}

export function providerOfEmbeddingModel(model: EmbeddingModel): Provider {
  const provider = providerOfModelKey(model)
  if (provider === undefined) throw Error(`Unknown embedding model: ${model}`)
  return provider
}
