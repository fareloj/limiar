import { invoke } from '@tauri-apps/api/core'
import { fromStore, get, writable } from 'svelte/store'
import { desktop } from './api'
import type { TranslationDictionary, TranslationKey } from './locales/en'

export const LOCALES = ['en', 'pt-BR'] as const
export type Locale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'pt-BR'
export const STORAGE_KEY = 'limiar.locale'

export function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'pt-BR'
}

export type LocaleDetection = {
  stored?: unknown
  navigatorLanguage?: string | null
  browser: boolean
}

// Preferência salva > idioma do navegador > pt-BR (Vitest/Node, sem window).
export function resolveLocale(input: LocaleDetection): Locale {
  if (isLocale(input.stored)) return input.stored
  if (input.browser) {
    return (input.navigatorLanguage ?? '').toLowerCase().startsWith('pt') ? 'pt-BR' : 'en'
  }
  return DEFAULT_LOCALE
}

function readStoredLocale(): unknown {
  try {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function detectInitialLocale(): Locale {
  const browser = typeof window !== 'undefined'
  return resolveLocale({
    stored: readStoredLocale(),
    navigatorLanguage: typeof navigator !== 'undefined' ? navigator.language : null,
    browser,
  })
}

const initial = detectInitialLocale()
// Store do Svelte: reativo no cliente (fromStore) e legível em Node/testes sem runes.
const localeStore = writable<Locale>(initial)
const localeValue = fromStore(localeStore)

type LocaleListener = (previous: Locale, next: Locale) => void
const listeners = new Set<LocaleListener>()

export function getLocale(): Locale {
  return localeValue.current
}

export function intlLocale(locale: Locale = getLocale()): string {
  return locale === 'en' ? 'en-US' : 'pt-BR'
}

const loaders: Record<Locale, () => Promise<TranslationDictionary>> = {
  en: () => import('./locales/en').then((module) => module.en),
  'pt-BR': () => import('./locales/pt-BR').then((module) => module.ptBR),
}

const dictionaries: Partial<Record<Locale, TranslationDictionary>> = {}
const loading = new Map<Locale, Promise<boolean>>()
let activeDictionary: TranslationDictionary | undefined

export async function loadLocale(locale: Locale | string): Promise<boolean> {
  if (!isLocale(locale)) return false
  if (dictionaries[locale] !== undefined) return true
  const pending = loading.get(locale)
  if (pending !== undefined) return pending
  const target = locale
  const task = (async () => {
    try {
      const dictionary = await loaders[target]()
      dictionaries[target] = dictionary
      if (target === getLocale()) activeDictionary = dictionary
      return true
    } catch {
      return false
    } finally {
      loading.delete(target)
    }
  })()
  loading.set(target, task)
  return task
}

export function isLocaleLoaded(locale: Locale = getLocale()): boolean {
  return dictionaries[locale] !== undefined
}

type CompiledTemplate = {
  readonly literals: readonly string[]
  readonly names: readonly string[]
}

const compiledTemplates: Partial<Record<Locale, Map<TranslationKey, CompiledTemplate>>> = {}

function compileTemplate(template: string): CompiledTemplate {
  const literals: string[] = []
  const names: string[] = []
  const pattern = /\{(\w+)\}/g
  let start = 0
  let match = pattern.exec(template)
  while (match !== null) {
    literals.push(template.slice(start, match.index))
    names.push(match[1])
    start = match.index + match[0].length
    match = pattern.exec(template)
  }
  literals.push(template.slice(start))
  return { literals, names }
}

function compiledTemplateFor(
  locale: Locale,
  key: TranslationKey,
  template: string,
): CompiledTemplate {
  let cache = compiledTemplates[locale]
  if (cache === undefined) {
    cache = new Map()
    compiledTemplates[locale] = cache
  }
  let compiled = cache.get(key)
  if (compiled === undefined) {
    compiled = compileTemplate(template)
    cache.set(key, compiled)
  }
  return compiled
}

function interpolate(compiled: CompiledTemplate, params: Record<string, string | number>): string {
  if (compiled.names.length === 0) return compiled.literals[0]
  let result = compiled.literals[0]
  for (let index = 0; index < compiled.names.length; index++) {
    const name = compiled.names[index]
    result += Object.hasOwn(params, name) ? String(params[name]) : '{' + name + '}'
    result += compiled.literals[index + 1]
  }
  return result
}

export function translateFor(
  locale: Locale,
  key: TranslationKey,
  params?: Record<string, string | number>,
): string {
  let source = locale
  let dictionary = dictionaries[source]
  if (dictionary === undefined) {
    source = getLocale()
    dictionary = dictionaries[source]
    if (dictionary === undefined) return key
  }
  const template = dictionary[key]
  if (template === undefined) return key
  if (params === undefined) return template
  return interpolate(compiledTemplateFor(source, key, template), params)
}

export function t(key: TranslationKey, params?: Record<string, string | number>): string {
  const locale = getLocale()
  const dictionary = activeDictionary
  if (dictionary === undefined) return translateFor(locale, key, params)
  const template = dictionary[key]
  if (params === undefined) return template
  return interpolate(compiledTemplateFor(locale, key, template), params)
}

export const tFor = translateFor

type NumberFormatter = (value: number | bigint) => string
type DateTimeFormatter = (date?: Date | number) => string

const numberFormats = new Map<string, NumberFormatter>()
const dateTimeFormats = new Map<string, DateTimeFormatter>()

function optionsKey(options: object | undefined): string {
  if (options === undefined) return ''
  const record = options as Record<string, unknown>
  let key = ''
  for (const name of Object.keys(record).sort()) {
    const value = record[name]
    if (value === undefined) continue
    const text = String(value)
    key += name + ':' + typeof value + ':' + text.length + ':' + text
  }
  return key
}

function numberFormat(locale: Locale, options?: Intl.NumberFormatOptions): NumberFormatter {
  const tag = intlLocale(locale)
  const key = options === undefined ? tag : tag + '\u0000' + optionsKey(options)
  let format = numberFormats.get(key)
  if (format === undefined) {
    format = new Intl.NumberFormat(tag, options).format
    numberFormats.set(key, format)
  }
  return format
}

// Mesmos padrões de Date.prototype.toLocaleString: data e hora numéricas.
const DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
}

function dateTimeFormat(locale: Locale): DateTimeFormatter {
  const tag = intlLocale(locale)
  let format = dateTimeFormats.get(tag)
  if (format === undefined) {
    format = new Intl.DateTimeFormat(tag, DATE_TIME_OPTIONS).format
    dateTimeFormats.set(tag, format)
  }
  return format
}

export function formatNumber(
  value: number,
  options?: Intl.NumberFormatOptions,
  locale: Locale = getLocale(),
): string {
  return numberFormat(locale, options)(value)
}

export function formatDateTime(at: number, locale: Locale = getLocale()): string {
  return dateTimeFormat(locale)(at)
}

function syncLocaleToBackend(locale: Locale) {
  if (!desktop) return
  try {
    void Promise.resolve(invoke<void>('set_locale', { locale })).catch(() => {})
  } catch {
    // Fora do Tauri (ou com a ponte indisponível), o idioma só vale no frontend.
  }
}

export function onLocaleChange(listener: LocaleListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function applyLocale(previous: Locale, next: Locale) {
  activeDictionary = dictionaries[next]
  localeStore.set(next)
  try {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined')
      localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // Armazenamento indisponível: o idioma continua ativo nesta sessão.
  }
  if (typeof document !== 'undefined') document.documentElement.lang = next
  syncLocaleToBackend(next)
  for (const listener of listeners) listener(previous, next)
}

let switchSequence = 0

// Se o dicionário ainda não foi carregado, busca o chunk e aplica a troca só após
// a carga; em falha, mantém o idioma atual e permite tentar de novo.
export function setLocale(next: Locale | string): boolean {
  const previous = get(localeStore)
  if (!isLocale(next)) return false
  if (next === previous) {
    switchSequence++
    return false
  }
  const request = ++switchSequence
  if (dictionaries[next] !== undefined) {
    applyLocale(previous, next)
    return true
  }
  void loadLocale(next).then((loaded) => {
    if (!loaded || request !== switchSequence) return
    const current = get(localeStore)
    if (current === next) return
    applyLocale(current, next)
  })
  return true
}

if (typeof document !== 'undefined') document.documentElement.lang = initial
syncLocaleToBackend(initial)

// Em Node/Vitest não há bootstrap assíncrono (main.ts): pré-carrega os dicionários
// para manter t()/translateFor() síncronos nos testes.
if (typeof window === 'undefined')
  await Promise.all(LOCALES.map((locale) => loadLocale(locale)))
