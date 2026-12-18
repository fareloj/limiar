import fixtures from '../../fixtures/decisions.json'
import { draftOf, payloadOf, readFiles, type Answer, type Scenario } from './decision'

const assets = import.meta.glob<string>('../../fixtures/media/*', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
})

const types: Record<string, { mime: string; label: string }> = {
  png: { mime: 'image/png', label: 'PNG' },
  wav: { mime: 'audio/wav', label: 'WAV' },
  mp4: { mime: 'video/mp4', label: 'MP4' },
  pdf: { mime: 'application/pdf', label: 'PDF' },
}

export type Expected = string | boolean | number
export type MediaCase = {
  id: string
  title: string
  note: string
  text: string
  files: { name: string; url: string; mime: string; label: string }[]
  questions: Record<string, unknown>
  expected: Record<string, Expected>
}

export const mediaCases: MediaCase[] = fixtures.map((item) => ({
  ...item,
  expected: Object.fromEntries(Object.entries(item.expected).filter(([, value]) => value !== undefined)),
  files: item.files.map((name) => ({
    name,
    url: assets['../../fixtures/media/' + name],
    ...types[name.split('.').at(-1)!],
  })),
}))

export async function caseScenario(item: MediaCase): Promise<Scenario> {
  const files = await Promise.all(
    item.files.map(async ({ name, url, mime }) => {
      if (!url) throw Error('Arquivo de teste ausente na compilação.')
      const response = await fetch(url)
      if (!response.ok) throw Error('Não foi possível abrir o arquivo de teste.')
      return new File([await response.blob()], name, { type: mime })
    }),
  )
  return {
    name: item.title,
    text: item.text,
    files: await readFiles(files, []),
    prompts: Object.entries(item.questions).map(([id, question]) => draftOf(id, question)),
  }
}

export async function casePayload(item: MediaCase) {
  return payloadOf(await caseScenario(item))
}

export function matchesExpected(answer: Answer | undefined, expected: Expected): boolean {
  if (!answer || answer.type === 'refusal') return false
  if (answer.type === 'choice') return answer.choice === expected
  if (answer.type === 'noul')
    return typeof expected === 'boolean' && (expected ? answer.noul > 0.5 : answer.noul < 0.5)
  if (typeof expected !== 'number') return false
  const top = Object.entries(answer.probabilities).sort((a, b) => b[1] - a[1])
  return top.length > 0 && Number(top[0][0]) === expected && top[0][1] > (top[1]?.[1] ?? 0)
}
