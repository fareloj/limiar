import { invoke } from '@tauri-apps/api/core'
import { fromStore, get, writable } from 'svelte/store'
import { desktop } from './api'
import { en, type TranslationKey } from './locales/en'
import { ptBR } from './locales/pt-BR'

export const LOCALES = ['en', 'pt-BR'] as const
export type Locale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'pt-BR'
export const STORAGE_KEY = 'limiar.locale'

const dictionaries: Record<Locale, Record<TranslationKey, string>> = {
  en,
  'pt-BR': ptBR,
}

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

export function translateFor(
  locale: Locale,
  key: TranslationKey,
  params?: Record<string, string | number>,
): string {
  const template = dictionaries[locale][key]
  if (params === undefined) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : match,
  )
}

export function t(key: TranslationKey, params?: Record<string, string | number>): string {
  return translateFor(getLocale(), key, params)
}

export const tFor = translateFor

export function formatNumber(
  value: number,
  options?: Intl.NumberFormatOptions,
  locale: Locale = getLocale(),
): string {
  return value.toLocaleString(intlLocale(locale), options)
}

export function formatDateTime(at: number, locale: Locale = getLocale()): string {
  return new Date(at).toLocaleString(intlLocale(locale))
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

export function setLocale(next: Locale | string): boolean {
  const previous = get(localeStore)
  if (!isLocale(next) || next === previous) return false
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
  return true
}

if (typeof document !== 'undefined') document.documentElement.lang = initial
syncLocaleToBackend(initial)
