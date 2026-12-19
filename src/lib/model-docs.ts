import { textModels, type TextModel } from './api'
import type { DecisionModel } from './models'
import type { EmbeddingModel } from './embedding'

export const docsUpdatedAt = '18/12/2026'
export const AA_INDEX_VERSION = 'v5.1'
export const AA_LEADERBOARD_URL = 'https://artificialanalysis.ai/leaderboards/models'

export type LlmDoc = {
  model: TextModel
  name: string
  protocol: 'Chat Completions' | 'Messages'
  description: string
  aaIndex: number | null
  aaVariant?: string
}

const llmDetails: Record<
  TextModel,
  Pick<LlmDoc, 'protocol' | 'description' | 'aaIndex' | 'aaVariant'>
> = {
  'glm-5.3-flash': {
    protocol: 'Chat Completions',
    description: 'Rápido e econômico para uso em volume e tarefas do dia a dia.',
    aaIndex: 25.9,
    aaVariant: 'GLM-5.3-Flash (Max)',
  },
  'mimo-v2.6-flash': {
    protocol: 'Chat Completions',
    description: 'Flash multimodal da Xiaomi para contexto longo e automação.',
    aaIndex: null,
  },
  'kimi-k3': {
    protocol: 'Chat Completions',
    description: 'Kimi multimodal com contexto de 1M e raciocínio sempre ativo.',
    aaIndex: null,
  },
  'kimi-k3.1-pro': {
    protocol: 'Chat Completions',
    description: 'Modelo aberto mais bem colocado no Artificial Analysis Intelligence Index v5.1.',
    aaIndex: 43.1,
    aaVariant: 'Kimi K3.1 Pro',
  },
  'deepseek-v4.1-flash': {
    protocol: 'Chat Completions',
    description: 'Raciocínio forte com boa relação custo-benefício para código e análise.',
    aaIndex: 37.7,
    aaVariant: 'DeepSeek V4.1 Flash 1214 (Max)',
  },
  'qwen3.8-flash': {
    protocol: 'Messages',
    description: 'Multimodal da Alibaba via Messages, para raciocínio visual e documentos.',
    aaIndex: null,
  },
}

export const llmDocs: LlmDoc[] = (Object.keys(textModels) as TextModel[]).map((model) => ({
  model,
  name: textModels[model],
  ...llmDetails[model],
}))

export type EmbeddingDoc = {
  model: EmbeddingModel
  qualityRank: number
  dimensions: string
  pricePerMillion: number
  summary: string
}

export const embeddingQualityNote =
  'Ordem qualitativa recomendada pelo Limiar (melhor → pior). O OpenCode Go não publica um benchmark único de embeddings.'

export const embeddingDocs: EmbeddingDoc[] = [
  {
    model: 'gemini-embedding-2',
    qualityRank: 1,
    dimensions: '768, 1.536 ou 3.072 dimensões',
    pricePerMillion: 0.2,
    summary: 'Embeddings do Google com dimensões ajustáveis e melhor qualidade geral do catálogo.',
  },
  {
    model: 'qwen3-embedding-8b',
    qualityRank: 2,
    dimensions: '4.096 dimensões nativas',
    pricePerMillion: 0.01,
    summary: 'Multilíngue, forte em recuperação e código, com contexto de 32K e menor custo.',
  },
  {
    model: 'text-embedding-3-small',
    qualityRank: 3,
    dimensions: '512 ou 1.536 dimensões',
    pricePerMillion: 0.02,
    summary: 'Compacto e eficiente para buscas simples e alto volume.',
  },
]

export type DecisionDoc = {
  model: DecisionModel
  qualityRank: number
  latencyMs: number
  summary: string
}

export const decisionQualityNote =
  'Ordem qualitativa do Limiar por capacidades, contexto e geração (melhor → pior). O OpenCode Go não publica benchmark de qualidade para modelos de decisão.'

export const decisionLatency = {
  measuredAt: docsUpdatedAt,
  method:
    'Aquecimento + mediana de 3 chamadas locais via OpenCode Go, com uma pergunta curta de sim ou não. É uma amostra, não um SLA oficial.',
  samplesMs: {
    'gemini-decision-2': [289, 296, 298],
    'gemini-decision-1': [455, 319, 405],
    'gpt-6-luna-decision': [368, 350, 424],
    'jev-1.16': [1528, 239, 236],
    'jev-1.14': [249, 215, 244],
  } satisfies Record<DecisionModel, number[]>,
}

export const decisionDocs: DecisionDoc[] = [
  {
    model: 'gemini-decision-2',
    qualityRank: 1,
    latencyMs: 296,
    summary:
      'Topo da linha: texto, imagem, áudio, vídeo e PDF, até 1.000 perguntas e probabilidades calibradas.',
  },
  {
    model: 'gemini-decision-1',
    qualityRank: 2,
    latencyMs: 405,
    summary: 'Multimodal completo da geração anterior, com o mesmo conjunto de mídias do Decision 2.',
  },
  {
    model: 'gpt-6-luna-decision',
    qualityRank: 3,
    latencyMs: 368,
    summary: 'GPT-6 Luna para decisões tipadas sobre texto e imagens, com contexto de mais de 1M de tokens.',
  },
  {
    model: 'jev-1.16',
    qualityRank: 4,
    latencyMs: 239,
    summary: 'Jev rápido e barato para escolhas, sim ou não e escalas sobre texto, PNG e JPEG.',
  },
  {
    model: 'jev-1.14',
    qualityRank: 5,
    latencyMs: 244,
    summary: 'Geração anterior do Jev para decisões de baixo custo sobre texto, PNG e JPEG.',
  },
]

export const decisionLatencyRanks = Object.fromEntries(
  [...decisionDocs]
    .sort((a, b) => a.latencyMs - b.latencyMs)
    .map((item, index) => [item.model, index + 1]),
) as Record<DecisionModel, number>
