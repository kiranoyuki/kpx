/**
 * How every form shows an API refusal. The contract's `field` (`conventions.md`
 * §8) is what lets a message land on the input that caused it — a chair clash
 * on the time picker, a duplicate national ID on the CCCD box. A refusal with
 * no field, or one this form does not have, is the caller's to show at form
 * level; `errorText` gives it a uniform `CODE: message` line.
 */

import type { FormInstance } from 'antd'

import { ApiError } from '../api/client'
import { defineMessages, translate } from '../i18n/messages'

const t = translate(
  defineMessages({
    en: { requestFailed: 'Request failed' },
    vi: { requestFailed: 'Yêu cầu thất bại' },
  }),
)

/** Maps an API field name to this form's field name, or `undefined` if it has none. */
export type FieldFor = (apiField: string) => string | undefined

/** The common case: the form's field names are the API's. */
export const fieldIn =
  (fields: readonly string[]): FieldFor =>
  (apiField) =>
    fields.includes(apiField) ? apiField : undefined

/**
 * Puts `error` on the input it names. Returns `false` when it names none of this
 * form's inputs, so the caller can show it at form level instead.
 */
export function applyFieldError<T>(
  form: FormInstance<T>,
  error: ApiError,
  fieldFor: FieldFor,
  message: string = error.message,
): boolean {
  const name = error.field === undefined ? undefined : fieldFor(error.field)
  if (name === undefined) return false
  form.setFields([{ name: name as never, errors: [message] }])
  return true
}

export function errorText(error: unknown): string {
  if (error instanceof ApiError) return `${error.code}: ${error.message}`
  return error instanceof Error ? error.message : t('requestFailed')
}

/** A refusal as a sentence, without its code, for whoever is filling in a form. */
export function refusalText(error: unknown): string {
  if (!(error instanceof ApiError) || error.code === 'NETWORK_ERROR') return errorText(error)
  const words = error.message
  return words.charAt(0).toUpperCase() + words.slice(1) + (/[.!?]$/.test(words) ? '' : '.')
}
