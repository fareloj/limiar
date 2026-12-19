export type EmbeddingModelInfo = {
  readonly name: string
  readonly description: string
  readonly dimensions: readonly number[]
  readonly defaultDimensions: number | null
  readonly maxDimensions: number
  readonly context: number
}

export const embeddingModels = {
  'gemini-embedding-2': {
    name: 'Gemini Embedding 2',
    description: 'Embeddings do Google para texto com dimensões ajustáveis: 768, 1.536 ou 3.072.',
    dimensions: [768, 1536, 3072],
    defaultDimensions: 768,
    maxDimensions: 3072,
    context: 8192,
  },
  'qwen3-embedding-8b': {
    name: 'Qwen3 Embedding 8B',
    description: 'Embeddings multilíngues do Qwen com dimensão nativa de 4.096.',
    dimensions: [],
    defaultDimensions: null,
    maxDimensions: 4096,
    context: 32768,
  },
  'text-embedding-3-small': {
    name: 'text-embedding-3-small',
    description: 'Embeddings compactos da OpenAI com dimensões de 512 ou 1.536.',
    dimensions: [512, 1536],
    defaultDimensions: 1536,
    maxDimensions: 1536,
    context: 8192,
  },
} as const satisfies Record<string, EmbeddingModelInfo>

export type EmbeddingModel = keyof typeof embeddingModels
export const DEFAULT_EMBEDDING_MODEL: EmbeddingModel = 'gemini-embedding-2'
export const EMBEDDING_ENDPOINT = 'https://opencode.ai/inference/go/openai/v1/embeddings'

export type EmbeddingDraft = {
  model: EmbeddingModel
  query: string
  items: string[]
  dimensions: number | null
}

export type EmbeddingReply = {
  vectors: number[][]
  dimensions: number
  durationMs: number
  usage?: { prompt_tokens?: number; total_tokens?: number }
}

export type EmbeddingRun = EmbeddingReply & {
  model: EmbeddingModel
  input: string[]
  requestedDimensions: number | null
}

export const EMBEDDING_INPUT_BYTES = 8192

export function isEmbeddingModel(value: unknown): value is EmbeddingModel {
  return typeof value === 'string' && Object.hasOwn(embeddingModels, value)
}

export function embeddingDimensionOptions(model: EmbeddingModel): readonly number[] {
  return embeddingModels[model].dimensions
}

export function defaultEmbeddingDimensions(model: EmbeddingModel): number | null {
  return embeddingModels[model].defaultDimensions
}

export function validEmbeddingDimensions(model: EmbeddingModel, value: unknown): value is number | null {
  const options = embeddingDimensionOptions(model)
  if (value === null) return options.length === 0
  return typeof value === 'number' && Number.isInteger(value) && options.includes(value)
}

const encoder = new TextEncoder()
export const utf8Bytes = (value: string) => encoder.encode(value).length

export function readEmbeddingDraft(value: unknown): EmbeddingDraft {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Rascunho de embeddings inválido.')
  const input = value as Record<string, unknown>
  if (!isEmbeddingModel(input.model))
    throw Error('Escolha um modelo de embedding disponível no Limiar.')
  if (typeof input.query !== 'string' || !input.query.trim())
    throw Error('Preencha a consulta dos embeddings.')
  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 8)
    throw Error('Use uma consulta e de 1 a 8 textos de comparação.')
  if (!input.items.every((item): item is string => typeof item === 'string' && !!item.trim()))
    throw Error('Preencha a consulta e todos os textos de comparação.')
  const query = input.query.trim()
  const items = input.items.map((item) => item.trim())
  if ([query, ...items].some((text) => utf8Bytes(text) > EMBEDDING_INPUT_BYTES))
    throw Error('Use textos de até 8 KiB (8.192 bytes UTF-8) cada.')
  if (!validEmbeddingDimensions(input.model, input.dimensions)) {
    const options = embeddingDimensionOptions(input.model)
    throw Error(
      options.length
        ? 'Escolha dimensões suportadas por ' +
            embeddingModels[input.model].name +
            ': ' +
            options.map((size) => size.toLocaleString('pt-BR')).join(' ou ') +
            '.'
        : embeddingModels[input.model].name +
            ' usa a dimensão nativa do modelo; não escolha dimensões.',
    )
  }
  return {
    model: input.model,
    query,
    items,
    dimensions: input.dimensions,
  }
}

export function exampleEmbedding(): EmbeddingDraft {
  return {
    model: DEFAULT_EMBEDDING_MODEL,
    query: 'Como pedir estorno de uma cobrança duplicada?',
    items: [
      'Se o mesmo pagamento aparecer duas vezes, solicite o estorno à equipe de cobranças.',
      'Para alterar a senha, abra as configurações de segurança da sua conta.',
      'Quando houver cobrança indevida no cartão, fale com o suporte financeiro e envie o comprovante.',
    ],
    dimensions: 768,
  }
}

export function cosine(query: number[], document: number[]) {
  if (query.length !== document.length) throw Error('Vetores com dimensões diferentes.')
  let dot = 0
  let queryNorm = 0
  let documentNorm = 0
  for (let i = 0; i < query.length; i++) {
    dot += query[i] * document[i]
    queryNorm += query[i] ** 2
    documentNorm += document[i] ** 2
  }
  return Math.min(1, Math.max(-1, dot / Math.sqrt(queryNorm * documentNorm)))
}
