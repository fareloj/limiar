import fixturesPt from '../../fixtures/decisions.json'
import fixturesEn from '../../fixtures/decisions.en.json'
import { draftOf, payloadOf, readFiles, type Expected, type Scenario } from './decision'
import { getLocale, t, type Locale } from './i18n'
export { matchesExpected, type Expected } from './decision'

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

export type MediaCase = {
  id: string
  title: string
  note: string
  text: string
  files: { name: string; url: string; mime: string; label: string }[]
  questions: Record<string, unknown>
  expected: Record<string, Expected>
}

type RawMediaCase = {
  id: string
  title: string
  note: string
  text: string
  files: string[]
  questions: Record<string, unknown>
  expected: Record<string, Expected | undefined>
}

function rawCases(locale: Locale): RawMediaCase[] {
  return (locale === 'en' ? fixturesEn : fixturesPt) as unknown as RawMediaCase[]
}

export function mediaCasesFor(locale: Locale): MediaCase[] {
  return rawCases(locale).map((item) => ({
    ...item,
    expected: Object.fromEntries(
      Object.entries(item.expected).filter((entry): entry is [string, Expected] => entry[1] !== undefined),
    ),
    files: item.files.map((name) => ({
      name,
      url: assets['../../fixtures/media/' + name],
      ...types[name.split('.').at(-1)!],
    })),
  }))
}

export function mediaCases(): MediaCase[] {
  return mediaCasesFor(getLocale())
}

export async function caseScenario(item: MediaCase): Promise<Scenario> {
  const files = await Promise.all(
    item.files.map(async ({ name, url, mime }) => {
      if (!url) throw Error(t('multimodalLib.missingAsset'))
      const response = await fetch(url)
      if (!response.ok) throw Error(t('multimodalLib.openAsset'))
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
  return payloadOf(await caseScenario(item), 'gemini-decision-2')
}
