import { draftOf, payloadOf, type Answer, type Run, type Scenario } from './decision'
import { getLocale, tFor, type Locale } from './i18n'

export function examplesFor(locale: Locale): Scenario[] {
  const tr = (key: Parameters<typeof tFor>[1]) => tFor(locale, key)
  return [
    {
      name: tr('examples.triage.name'),
      text: tr('examples.triage.text'),
      files: [],
      prompts: [
        draftOf(tr('examples.triage.teamId'), {
          type: 'choice',
          instructions: tr('examples.triage.teamInstruction'),
          criteria: {
            [tr('examples.triage.finance')]: tr('examples.triage.financeDesc'),
            [tr('examples.triage.support')]: tr('examples.triage.supportDesc'),
            [tr('examples.triage.other')]: tr('examples.triage.otherDesc'),
          },
        }),
        draftOf(tr('examples.triage.urgentId'), {
          type: 'noul',
          instructions: tr('examples.triage.urgentInstruction'),
        }),
        draftOf(tr('examples.triage.impactId'), {
          type: 'score',
          instructions: tr('examples.triage.impactInstruction'),
          criteria: [
            tr('examples.triage.level0'),
            tr('examples.triage.level1'),
            tr('examples.triage.level2'),
            tr('examples.triage.level3'),
            tr('examples.triage.level4'),
          ],
        }),
      ],
    },
    {
      name: tr('examples.review.name'),
      text: tr('examples.review.text'),
      files: [],
      prompts: [
        draftOf(tr('examples.review.failureId'), {
          type: 'noul',
          instructions: tr('examples.review.failureInstruction'),
        }),
        draftOf(tr('examples.review.actionId'), {
          type: 'choice',
          instructions: tr('examples.review.actionInstruction'),
          criteria: {
            [tr('examples.review.reviewLabel')]: tr('examples.review.reviewDesc'),
            [tr('examples.review.approveLabel')]: tr('examples.review.approveDesc'),
            [tr('examples.review.investigateLabel')]: tr('examples.review.investigateDesc'),
          },
        }),
        draftOf(tr('examples.review.riskId'), {
          type: 'score',
          instructions: tr('examples.review.riskInstruction'),
          criteria: [
            tr('examples.review.level0'),
            tr('examples.review.level1'),
            tr('examples.review.level2'),
          ],
        }),
      ],
    },
    {
      name: tr('examples.memory.name'),
      text: tr('examples.memory.text'),
      files: [],
      prompts: [
        draftOf(tr('examples.memory.preferenceId'), {
          type: 'noul',
          instructions: tr('examples.memory.preferenceInstruction'),
          criteria: {
            true_description: tr('examples.memory.trueDescription'),
            false_description: tr('examples.memory.falseDescription'),
          },
        }),
        draftOf(tr('examples.memory.confirmationId'), {
          type: 'noul',
          instructions: tr('examples.memory.confirmationInstruction'),
        }),
      ],
    },
  ]
}

export function examples(): Scenario[] {
  return examplesFor(getLocale())
}

function exampleChoice(options: { label: string }[]): Answer | undefined {
  const labels = options.map((option) => option.label)
  if (!labels.length) return undefined
  const probabilities: Record<string, number> = {}
  labels.forEach((label, index) => {
    probabilities[label] = index === 0 ? 0.94 : index === 1 ? 0.04 : index === 2 ? 0.02 : 0
  })
  return { type: 'choice', choice: labels[0], probabilities, confidence: 0.94 }
}

function exampleScore(levels: string[]): Answer {
  const probabilities: Record<string, number> = {}
  let score = 0
  let confidence = 0.79
  if (levels.length === 5) {
    Object.assign(probabilities, { '0': 0, '1': 0.02, '2': 0.16, '3': 0.72, '4': 0.1 })
    score = 2.9
  } else if (levels.length === 3) {
    Object.assign(probabilities, { '0': 0.1, '1': 0.3, '2': 0.6 })
    score = 1.5
    confidence = 0.6
  } else {
    levels.forEach((_, index) => {
      probabilities[String(index)] = index === levels.length - 1 ? 0.7 : 0.3 / Math.max(1, levels.length - 1)
    })
    score = Math.max(0, levels.length - 1) * 0.7
  }
  return {
    type: 'score',
    score,
    legend: Object.fromEntries(levels.map((label, index) => [String(index), label])),
    probabilities,
    confidence,
  }
}

// Dados ilustrativos para apresentar o formato. Nunca entram no histórico de inferências.
export function exampleRun(s: Scenario): Run {
  const answers: Record<string, Answer> = {}
  for (const prompt of s.prompts) {
    if (prompt.type === 'noul') {
      answers[prompt.id] = { type: 'noul', noul: 0.87, confidence: 0.87 }
    } else if (prompt.type === 'choice') {
      const answer = exampleChoice(prompt.options)
      if (answer) answers[prompt.id] = answer
    } else {
      answers[prompt.id] = exampleScore(prompt.levels)
    }
  }
  return {
    seq: 0,
    at: 0,
    sample: true,
    durationMs: 182,
    payload: payloadOf(s),
    response: {
      model: 'gemini-decision-2',
      answers,
      usage: { input_tokens: 146, output_tokens: 0 },
    },
  }
}
