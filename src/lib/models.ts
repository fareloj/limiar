export const decisionModels = {
  'gemini-decision-2': { name: 'Gemini Decision 2', input: 'Texto, imagem, áudio, vídeo e PDF' },
  'jev-1.16': { name: 'Jev 1.16', input: 'Texto' },
  'gpt-6-luna-decision': { name: 'GPT 6 Luna Decision', input: 'Texto e imagem' },
} as const

export type DecisionModel = keyof typeof decisionModels
export const DEFAULT_DECISION = 'gemini-decision-2' satisfies DecisionModel

export function isDecisionModel(value: unknown): value is DecisionModel {
  return typeof value === 'string' && Object.hasOwn(decisionModels, value)
}
