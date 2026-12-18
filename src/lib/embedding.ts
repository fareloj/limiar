export const EMBEDDING_MODEL = 'gemini-embedding-2'
export const EMBEDDING_ENDPOINT = 'https://opencode.ai/inference/go/openai/v1/embeddings'
export const dimensions = [768, 1536, 3072] as const
export type Dimension = (typeof dimensions)[number]
export type EmbeddingReply = {
  vectors: number[][]
  durationMs: number
  usage?: { prompt_tokens?: number; total_tokens?: number }
}
export type EmbeddingRun = EmbeddingReply & { input: string[]; dimensions: Dimension }

export function exampleEmbedding() {
  return {
    query: 'Como pedir estorno de uma cobrança duplicada?',
    items: [
      'Se o mesmo pagamento aparecer duas vezes, solicite o estorno à equipe de cobranças.',
      'Para alterar a senha, abra as configurações de segurança da sua conta.',
      'Quando houver cobrança indevida no cartão, fale com o suporte financeiro e envie o comprovante.',
    ],
    dimensions: 768 as Dimension,
  }
}

export function cosine(query: number[], document: number[]) {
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
