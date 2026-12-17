/**
 * Display text, per feature, in both languages side by side.
 *
 * `defineMessages` takes the English and the Vietnamese together so a reviewer
 * reads them in one place, and its type makes `vi` carry exactly the keys of
 * `en`: a missing or stray translation is a compile error, not a blank label.
 *
 * Text may hold `{name}` placeholders, filled from `vars`. Codes from the API
 * are never translated here; they are the contract (`conventions.md` §8).
 */

import { useMemo } from 'react'

import { getLanguage, useLanguage, type Language } from './language'

export interface Messages<E extends Record<string, string>> {
  en: E
  vi: { [K in keyof E]: string }
}

export type Vars = Readonly<Record<string, string | number>>

export function defineMessages<const E extends Record<string, string>>(
  messages: Messages<E>,
): Messages<E> {
  return messages
}

/** `format('Hi {name}', { name: 'Hà' })` → `'Hi Hà'`. An unknown `{x}` stays as written. */
export function format(template: string, vars?: Vars): string {
  if (vars === undefined) return template
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in vars ? String(vars[name]) : whole,
  )
}

export interface Translate<E extends Record<string, string>> {
  (key: keyof E & string, vars?: Vars): string
  /**
   * A value the API sends — a status, a type — shown as `prefix.value` from
   * the table, or as itself when the table has no entry, so a value added to
   * the schema later still shows rather than blanking.
   */
  value: (prefix: string, value: string) => string
}

/**
 * Text worded when it is shown, not when it is stored. A notice kept in state
 * as a finished string stays in the language it was written in; keep one of
 * these instead and call `text(t)` while rendering, so it follows the toggle.
 */
export interface Worded<E extends Record<string, string>> {
  text: (t: Translate<E>) => string
}

function translator<E extends Record<string, string>>(
  messages: Messages<E>,
  language: () => Language,
): Translate<E> {
  const table = (): Record<string, string> => messages[language()]
  const t = ((key, vars) => format(table()[key] as string, vars)) as Translate<E>
  t.value = (prefix, value) => table()[`${prefix}.${value}`] ?? value
  return t
}

/** In a component: `const t = useT(messages)`; re-renders on a language change. */
export function useT<E extends Record<string, string>>(messages: Messages<E>): Translate<E> {
  const language = useLanguage()
  return useMemo(() => translator(messages, () => language), [messages, language])
}

/** Outside React (a plain helper): reads the language at call time. */
export function translate<E extends Record<string, string>>(messages: Messages<E>): Translate<E> {
  return translator(messages, getLanguage)
}
