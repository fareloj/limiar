import { getLocale, t } from './i18n'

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
    get input() {
      return t('models.decision.gemini2.input')
    },
    get description() {
      return t('models.decision.gemini2.description')
    },
    media: ['image', 'audio', 'video', 'document'],
    context: 262144,
  },
  'gemini-decision-1': {
    name: 'Gemini Decision 1',
    get input() {
      return t('models.decision.gemini1.input')
    },
    get description() {
      return t('models.decision.gemini1.description')
    },
    media: ['image', 'audio', 'video', 'document'],
    context: 262144,
  },
  'gpt-6-luna-decision': {
    name: 'GPT-6 Luna Decision',
    get input() {
      return t('models.decision.gpt6.input')
    },
    get description() {
      return t('models.decision.gpt6.description')
    },
    media: ['image'],
    imageMimes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
    context: 1050000,
  },
  'jev-1.16': {
    name: 'Jev 1.16',
    get input() {
      return t('models.decision.jev116.input')
    },
    get description() {
      return t('models.decision.jev116.description')
    },
    media: ['image'],
    imageMimes: ['image/png', 'image/jpeg'],
    context: 64000,
  },
  'jev-1.14': {
    name: 'Jev 1.14',
    get input() {
      return t('models.decision.jev114.input')
    },
    get description() {
      return t('models.decision.jev114.description')
    },
    media: ['image'],
    imageMimes: ['image/png', 'image/jpeg'],
    context: 64000,
  },
} satisfies Record<string, DecisionModelInfo>

export type DecisionModel = keyof typeof decisionModelData
export const decisionModels: Record<DecisionModel, DecisionModelInfo> = decisionModelData
export const DEFAULT_DECISION: DecisionModel = 'gemini-decision-2'

export function isDecisionModel(value: unknown): value is DecisionModel {
  return typeof value === 'string' && Object.hasOwn(decisionModels, value)
}

const mediaLabelKeys = {
  image: 'models.media.image',
  audio: 'models.media.audio',
  video: 'models.media.video',
  document: 'models.media.document',
} as const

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
      const media = Object.hasOwn(mediaLabelKeys, type)
        ? t(mediaLabelKeys[type])
        : t('models.media.unknown')
      const accepted = getLocale() === 'pt-BR' ? info.input.toLowerCase() : info.input
      return t('models.error.mediaType', { model: info.name, media, accepted })
    }
    if (type === 'image' && info.imageMimes && !info.imageMimes.includes(file.mime_type)) {
      return t('models.error.imageFormat', {
        model: info.name,
        mime: file.mime_type,
        formats: imageNames(info.imageMimes).join(', '),
      })
    }
  }
  return undefined
}
