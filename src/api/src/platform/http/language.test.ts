import { describe, expect, it } from 'vitest'

import { languageFrom } from './language.js'

describe('languageFrom (Accept-Language)', () => {
  it.each([
    [undefined, 'en'],
    ['', 'en'],
    ['vi', 'vi'],
    ['vi-VN', 'vi'],
    ['VI-vn', 'vi'],
    ['vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7', 'vi'],
    ['en-US,en;q=0.9,vi;q=0.8', 'en'],
    ['fr-FR, vi;q=0.3', 'vi'],
    ['en;q=0.2, vi;q=0.6', 'vi'],
    ['fr', 'en'],
    ['*', 'en'],
    ['vi;q=0, en;q=0.1', 'en'],
    ['vi;q=abc', 'en'],
  ] as const)('%j → %s', (header, expected) => {
    expect(languageFrom(header)).toBe(expected)
  })
})
