import { describe, expect, it } from 'vitest'

import { setLanguage } from '../src/shared/i18n/language'
import { defineMessages, format, translate, type Messages } from '../src/shared/i18n/messages'

/**
 * Every `messages.ts` and `…Messages.ts` in the app, found rather than listed, so a feature that
 * adds one is covered without touching this file. The type of
 * `defineMessages` already forces `vi` to carry `en`'s keys; this checks what
 * a type cannot: no blank translation, and the same `{placeholders}` on both
 * sides, so a translated sentence never drops a patient's name or a count.
 */
const modules = import.meta.glob<Record<string, Messages<Record<string, string>>>>(
  // The helper module shares the name; it holds no messages.
  ['../src/**/{messages,*Messages}.ts', '!../src/shared/i18n/**'],
  { eager: true },
)

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

describe('message modules', () => {
  const all = Object.entries(modules).flatMap(([file, exports]) =>
    Object.entries(exports).map(([name, messages]) => [`${file} ${name}`, messages] as const),
  )

  it('are found', () => {
    expect(all.length).toBeGreaterThanOrEqual(3)
  })

  it.each(all)('%s: same keys, no blanks, same placeholders', (_, messages) => {
    expect(Object.keys(messages.vi).sort()).toEqual(Object.keys(messages.en).sort())
    for (const [key, en] of Object.entries(messages.en)) {
      const vi = messages.vi[key] as string
      expect(vi.trim(), key).not.toBe('')
      expect(placeholders(vi), key).toEqual(placeholders(en))
    }
  })
})

describe('format', () => {
  it('fills placeholders and leaves unknown ones as written', () => {
    expect(format('{n} lịch hẹn cho {name}', { n: 2, name: 'Hà' })).toBe('2 lịch hẹn cho Hà')
    expect(format('Hi {who}', {})).toBe('Hi {who}')
    expect(format('no vars')).toBe('no vars')
  })
})

describe('defineMessages', () => {
  it('refuses a Vietnamese table that misses or adds a key (compile time)', () => {
    // @ts-expect-error — `vi` lacks `b`
    defineMessages({ en: { a: 'A', b: 'B' }, vi: { a: 'A' } })
    // @ts-expect-error — `vi` has a stray `c`
    defineMessages({ en: { a: 'A' }, vi: { a: 'A', c: 'C' } })
  })
})

describe('t.value', () => {
  const t = translate(
    defineMessages({
      en: { 'status.NoShow': 'No-show' },
      vi: { 'status.NoShow': 'Không đến' },
    }),
  )

  it('labels a value the table knows, in the current language', () => {
    expect(t.value('status', 'NoShow')).toBe('No-show')
    setLanguage('vi')
    expect(t.value('status', 'NoShow')).toBe('Không đến')
    setLanguage('en')
  })

  it('shows a value the table does not know as itself', () => {
    expect(t.value('status', 'Rebooked')).toBe('Rebooked')
  })
})
