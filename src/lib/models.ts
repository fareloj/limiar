export type DecisionMedia = 'image' | 'audio' | 'video' | 'document'

export type DecisionModelInfo = {
  readonly name: string
  readonly input: string
  readonly description: string
  readonly media: readonly DecisionMedia[]
  readonly imageMimes?: readonly string[]
  readonly context: number
}

const decisionModelData = {
  'gemini-decision-2': {
    name: 'Gemini Decision 2',
    input: 'Texto, imagem, áudio, vídeo e PDF',
    description:
      'Modelo multimodal do Google para probabilidades calibradas em perguntas de sim ou não, escolha e escala.',
    media: ['image', 'audio', 'video', 'document'],
    context: 262144,
  },
  'gemini-decision-1': {
    name: 'Gemini Decision 1',
    input: 'Texto, imagem, áudio, vídeo e PDF',
    description:
      'Primeira geração do modelo de decisões do Google, com o mesmo suporte multimodal do Decision 2.',
    media: ['image', 'audio', 'video', 'document'],
    context: 262144,
  },
  'gpt-6-luna-decision': {
    name: 'GPT-6 Luna Decision',
    input: 'Texto e imagens (PNG, JPEG, WebP e GIF)',
    description:
      'GPT-6 Luna na API de decisões da OpenAI, para perguntas tipadas sobre texto e imagens.',
    media: ['image'],
    imageMimes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
    context: 1050000,
  },
  'jev-1.16': {
    name: 'Jev 1.16',
    input: 'Texto e imagens (PNG e JPEG)',
    description:
      'Modelo System One da TypeSafe para decisões probabilísticas rápidas sobre texto e imagens.',
    media: ['image'],
    imageMimes: ['image/png', 'image/jpeg'],
    context: 64000,
  },
  'jev-1.14': {
    name: 'Jev 1.14',
    input: 'Texto e imagens (PNG e JPEG)',
    description:
      'Versão anterior do Jev para decisões tipadas de baixo custo sobre texto e imagens.',
    media: ['image'],
    imageMimes: ['image/png', 'image/jpeg'],
    context: 64000,
  },
} as const satisfies Record<string, DecisionModelInfo>

export type DecisionModel = keyof typeof decisionModelData
export const decisionModels: Record<DecisionModel, DecisionModelInfo> = decisionModelData
export const DEFAULT_DECISION: DecisionModel = 'gemini-decision-2'

export function isDecisionModel(value: unknown): value is DecisionModel {
  return typeof value === 'string' && Object.hasOwn(decisionModels, value)
}

const mediaLabels: Record<DecisionMedia, string> = {
  image: 'imagens',
  audio: 'áudio',
  video: 'vídeo',
  document: 'PDFs',
}

const imageNames = (mimes: readonly string[]) =>
  mimes.map((mime) =>
    mime === 'image/jpeg' ? 'JPEG' : mime === 'image/png' ? 'PNG' : mime.split('/')[1].toUpperCase(),
  )

export function decisionMediaError(
  model: DecisionModel,
  files: readonly { type: string; mime_type: string }[],
): string | undefined {
  const info = decisionModels[model]
  for (const file of files) {
    const type = file.type as DecisionMedia
    if (!info.media.includes(type)) {
      return (
        info.name +
        ' não aceita ' +
        (mediaLabels[type] ?? 'este tipo de arquivo') +
        '. Entrada aceita: ' +
        info.input.toLowerCase() +
        '.'
      )
    }
    if (type === 'image' && info.imageMimes && !info.imageMimes.includes(file.mime_type)) {
      return (
        info.name +
        ' não aceita este formato de imagem (' +
        file.mime_type +
        '). Formatos aceitos: ' +
        imageNames(info.imageMimes).join(', ') +
        '.'
      )
    }
  }
  return undefined
}
