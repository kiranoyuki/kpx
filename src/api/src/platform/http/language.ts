/**
 * Which language an error's wording goes out in.
 *
 * Read from `Accept-Language` (RFC 9110 §12.5.4): the highest-weighted range
 * the catalogue speaks wins, `vi-VN` counting as `vi`. Anything else, or no
 * header, is English. Codes never change with it — they are the contract
 * (`conventions.md` §8); only `message` does.
 */

import type { Language } from '../../shared/errors/catalogue.js'

const SPOKEN: readonly Language[] = ['en', 'vi']

export function languageFrom(header: string | undefined): Language {
  if (header === undefined) return 'en'
  const ranges = header
    .split(',')
    .map((part, index) => {
      const [tag = '', ...params] = part.trim().split(';')
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='))
      return { primary: tag.trim().toLowerCase().split('-')[0] ?? '', q: q === undefined ? 1 : Number(q.slice(2)), index }
    })
    .filter((range) => Number.isFinite(range.q) && range.q > 0)
    // Highest weight first; equal weights keep the order they were sent in.
    .sort((a, b) => b.q - a.q || a.index - b.index)
  const best = ranges.find((range) => (SPOKEN as readonly string[]).includes(range.primary))
  return (best?.primary as Language | undefined) ?? 'en'
}
