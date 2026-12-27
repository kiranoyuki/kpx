/** What an entry dialog is made of. `EntryDialog.tsx` draws it. */

import { createContext, useContext, type ReactNode } from 'react'

import type { Role } from './api'

export type Values = Record<string, string | number | boolean | undefined>

interface Named {
  name: string
  label?: string
  optional?: boolean
  /** Half the dialog's width. */
  half?: boolean
}

export type Field =
  | (Named & { kind: 'text' | 'area' | 'date' | 'time'; value?: string | null | undefined })
  | (Named & { kind: 'number' | 'money'; value?: number | null | undefined; min?: number; decimals?: number })
  | (Named & { kind: 'select'; options: ReadonlyArray<{ value: string; label: string; /** Other words it is found by. */ search?: string }>; value?: string | null | undefined; blank?: string })
  | (Named & { kind: 'check'; label: string; value?: boolean })
  /** Any of a few one-letter choices, kept as the letters in the order offered: tooth surfaces, "MOD". */
  | (Named & { kind: 'letters'; options: ReadonlyArray<{ value: string; label: string }>; value?: string | null | undefined })
  /**
   * "Ghi nhận cho": prefilled, and a missing name never stops an entry, except
   * where the API has nothing to record without one (`required`: a booking's
   * doctor). `value: null` starts empty; `undefined` offers the last one used.
   */
  | (Named & { kind: 'who'; role: Role; as?: 'user' | 'staff'; value?: string | null | undefined; required?: boolean })
  /** Someone the entry is recorded for without asking, shown so it is no surprise. */
  | { kind: 'fixed'; role: Role; person: string }
  | { kind: 'node'; node: ReactNode }

export interface EntrySpec {
  title: string
  intro?: ReactNode
  /** A function when some fields depend on what is typed so far. */
  fields: Maybe<Field>[] | ((values: Values) => Maybe<Field>[])
  ok?: string
  danger?: boolean
  /** Said once it is saved. */
  done?: string
  /** Absent: the dialog only shows. */
  submit?: (values: Values) => Promise<unknown>
  /** After saving, with what the API answered. */
  then?: (result: unknown) => void
  onChange?: (changed: Values, values: Values, set: (patch: Values) => void) => void
  /** Other things to do instead, opened from this dialog. */
  others?: ReadonlyArray<{ label: string; run: () => void }>
}
type Maybe<T> = T | false | null | undefined

export type Ask = (spec: EntrySpec) => void

export const AskContext = createContext<Ask>(() => undefined)
/** `ask({ title, fields, submit })` opens the entry dialog. */
export const useAsk = (): Ask => useContext(AskContext)

export const text = (v: Values[string]): string | undefined => (v === undefined || v === '' || v === null ? undefined : String(v))
export const number = (v: Values[string]): number => Number(v ?? 0)
/** One key per dialog, so pressing save twice records the money once. */
export const newKey = (): string => (typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${String(Date.now())}-${String(Math.random()).slice(2)}`)
