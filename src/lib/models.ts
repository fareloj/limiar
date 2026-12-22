import providerModels from '../../src-tauri/data/provider_models.json' with { type: 'json' }
import { getLocale, t } from './i18n'
import type { TranslationKey } from './locales/en'
import type { Provider } from './providers'

export type DecisionMedia = 'image' | 'audio' | 'video' | 'document'

export type DecisionMediaRule = {
  readonly type: DecisionMedia
  readonly mimes: readonly string[]
}

export type DecisionModelInfo = {
  readonly name: string
  readonly input: string
  readonly description: string
  readonly provider: Provider
  readonly remoteId: string
  readonly media: readonly DecisionMedia[]
  readonly mediaRules: readonly DecisionMediaRule[]
  readonly context: number
  readonly pricePerMillion: number
  readonly decisionIndex: number | null
}

const goDecisionKeys = [
  'gemini-decision-2',
  'gemini-decision-1',
  'gpt-6-luna-decision',
  'jev-1.16',
  'jev-1.14',
] as const

const openRouterDecisionKeys = [
  'openrouter:google/gemini-decision-2',
  'openrouter:google/gemini-decision-1',
  'openrouter:openai/gpt-6-luna-decisions',
  'openrouter:typesafe/jev-1.16',
  'openrouter:typesafe/jev-1.14',
  'openrouter:liquid/d1.3',
  'openrouter:microsoft/microsoft-decision-1.1',
  'openrouter:subquadratic/subq-snap-1.3',
] as const

const decisionKeys = [...goDecisionKeys, ...openRouterDecisionKeys] as const

export type GoDecisionModel = (typeof goDecisionKeys)[number]
export type DecisionModel = (typeof decisionKeys)[number]

type RegistryDecision = {
  key: string
  provider: Provider
  remoteId: string
  name: string
  inputKey: string
  descriptionKey: string
  canonicalSlugs: string[]
  media: { type: DecisionMedia; mimes: string[] }[]
  questions: string[]
  context: number
  decisionIndex: number | null
  pricePerMillion: number
}

const registry = providerModels as { decisions: RegistryDecision[] }
const registryDecisions = new Map(registry.decisions.map((entry) => [entry.key, entry]))

if (
  registry.decisions.length !== decisionKeys.length ||
  registryDecisions.size !== decisionKeys.length ||
  decisionKeys.some((key) => !registryDecisions.has(key))
)
  throw Error('Decision model registry does not match the TypeScript catalog.')

const decisionModelData = {} as Record<DecisionModel, DecisionModelInfo>
for (const key of decisionKeys) {
  const entry = registryDecisions.get(key)!
  decisionModelData[key] = {
    name: entry.name,
    get input() {
      return t(entry.inputKey as TranslationKey)
    },
    get description() {
      return t(entry.descriptionKey as TranslationKey)
    },
    provider: entry.provider,
    remoteId: entry.remoteId,
    media: entry.media.map((rule) => rule.type),
    mediaRules: entry.media,
    context: entry.context,
    pricePerMillion: entry.pricePerMillion,
    decisionIndex: entry.decisionIndex,
  }
}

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

const formatNames = (mimes: readonly string[]) =>
  mimes.map((mime) => {
    if (mime === 'image/jpeg') return 'JPEG'
    if (mime === 'image/png') return 'PNG'
    if (mime === 'application/pdf') return 'PDF'
    return mime.split('/')[1].toUpperCase()
  })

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
    const rule = info.mediaRules.find((item) => item.type === type)
    if (rule && !rule.mimes.includes(file.mime_type)) {
      return t(type === 'image' ? 'models.error.imageFormat' : 'models.error.fileFormat', {
        model: info.name,
        mime: file.mime_type,
        formats: formatNames(rule.mimes).join(', '),
      })
    }
  }
  return undefined
}
