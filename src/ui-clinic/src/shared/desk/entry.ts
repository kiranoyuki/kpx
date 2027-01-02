/** What an entry dialog is made of. `EntryDialog.tsx` draws it. */

import { createContext, useContext, type ReactElement, type ReactNode } from 'react'

import type { Role } from './api'

export type Values = Record<string, string | number | boolean | undefined>

interface Named {
  name: string
  label?: string
  optional?: boolean
  /** Half the dialog's width. */
  half?: boolean
  /** A sentence under the field; `warns` when it asks for a second look. */
  hint?: string | undefined
  warns?: boolean
}

export type Field =
  | (Named & { kind: 'text' | 'area' | 'time'; value?: string | null | undefined })
  /** `from` and `to`: the days that can be chosen, both included. */
  | (Named & { kind: 'date'; value?: string | null | undefined; from?: string | undefined; to?: string | undefined })
  | (Named & { kind: 'number' | 'money'; value?: number | null | undefined; min?: number; decimals?: number })
  | (Named & { kind: 'select'; options: ReadonlyArray<{ value: string; label: string; /** Other words it is found by. */ search?: string }>; value?: string | null | undefined; blank?: string })
  /** Several of these, kept as `36,37`; `list` takes them apart. */
  | (Named & { kind: 'many'; options: ReadonlyArray<{ value: string; label: string }>; value?: string; blank?: string })
  /** A few, each with its own box, kept as `many` keeps them; with `one`, a single choice. A `note` says more, such as why it cannot be chosen. */
  | (Named & { kind: 'boxes'; one?: boolean; label: string; options: ReadonlyArray<{ value: string; label: string; note?: string; disabled?: boolean }>; value?: string | undefined })
  | (Named & { kind: 'check'; label: string; value?: boolean })
  /** Anything else that is one value: `control` takes `value` and `onChange`, both text, and can be left empty unless it is `required`. */
  | (Named & { kind: 'own'; control: ReactElement; value?: string | undefined; required?: boolean })
  /** One of a few, all in sight. A role shows its stamp. */
  | (Named & { kind: 'pick'; label: string; options: ReadonlyArray<{ value: string; label: string; role?: Role }>; value: string; disabled?: boolean })
  /** A sentence that is most often one of these: one press each, and another to type it. */
  | (Named & { kind: 'quick'; label: string; options: readonly string[]; value?: string | undefined })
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
  /** For a table in it. */
  wide?: boolean
  /** Said once it is saved. */
  done?: string
  /** Absent: the dialog only shows. */
  submit?: (values: Values) => Promise<unknown>
  /** After saving, with what the API answered. */
  then?: (result: unknown) => void
  onChange?: (changed: Values, values: Values, set: (patch: Values) => void) => void
  /** Other things to do instead, opened from this dialog. In red, unless said otherwise. */
  others?: ReadonlyArray<{ label: string; run: () => void; danger?: boolean }>
}
type Maybe<T> = T | false | null | undefined

export type Ask = (spec: EntrySpec) => void

export const AskContext = createContext<Ask>(() => undefined)
/** `ask({ title, fields, submit })` opens the entry dialog. */
export const useAsk = (): Ask => useContext(AskContext)

export const text = (v: Values[string]): string | undefined => (v === undefined || v === '' || v === null ? undefined : String(v))
/** What was chosen of a `many` or of `boxes`. */
export const list = (v: Values[string]): string[] => text(v)?.split(',') ?? []
export const number = (v: Values[string]): number => Number(v ?? 0)
/** One key per dialog, so pressing save twice records the money once. */
export const newKey = (): string => (typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${String(Date.now())}-${String(Math.random()).slice(2)}`)
