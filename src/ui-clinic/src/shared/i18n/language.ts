/**
 * The language the clinic app speaks: English or Vietnamese.
 *
 * A module store, like `actingUser.ts`, rather than a context: `apiFetch` and
 * `errorText` are plain functions that need the language too, and a store is
 * readable from both sides. The choice survives a reload through localStorage.
 *
 * Switching also moves the two things outside React that render words:
 * `<html lang>` (screen readers, hyphenation) and dayjs, whose locale names the
 * months and weekdays inside AntD's date pickers.
 */

import { useSyncExternalStore } from 'react'
import dayjs from 'dayjs'
import 'dayjs/locale/vi'

export type Language = 'en' | 'vi'

const STORAGE_KEY = 'kpx.language'
const DEFAULT_LANGUAGE: Language = 'vi'

function isLanguage(value: unknown): value is Language {
  return value === 'en' || value === 'vi'
}

function storedLanguage(): Language {
  try {
    const value = globalThis.localStorage?.getItem(STORAGE_KEY)
    return isLanguage(value) ? value : DEFAULT_LANGUAGE
  } catch {
    // Storage can be unavailable; the toggle still works until a reload.
    return DEFAULT_LANGUAGE
  }
}

function applyToDocument(language: Language): void {
  dayjs.locale(language)
  if (typeof document !== 'undefined') document.documentElement.lang = language
}

let current: Language = storedLanguage()
applyToDocument(current)
const listeners = new Set<() => void>()

export function getLanguage(): Language {
  return current
}

export function setLanguage(language: Language): void {
  current = language
  applyToDocument(language)
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, language)
  } catch {
    // Losing persistence is not losing the choice for this page.
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Re-renders when the toggle changes, without a context provider. */
export function useLanguage(): Language {
  return useSyncExternalStore(subscribe, getLanguage, getLanguage)
}
