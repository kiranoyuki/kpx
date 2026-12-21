/**
 * The stub-auth default is a security decision, so it is pinned here rather
 * than left to whoever reads the ternary next.
 */
import { describe, expect, it } from 'vitest'

import { __parseAllowStubAuthForTest as parseAllowStubAuth, __parseTrustProxyForTest as parseTrustProxy } from './config.js'

describe('ALLOW_STUB_AUTH', () => {
  it('is on by default outside production, so a clean clone runs', () => {
    expect(parseAllowStubAuth(undefined, 'development')).toBe(true)
    expect(parseAllowStubAuth(undefined, 'test')).toBe(true)
  })

  it('is OFF by default in production — the accident actually worth preventing', () => {
    expect(parseAllowStubAuth(undefined, 'production')).toBe(false)
  })

  it('honours an explicit true, even in production', () => {
    expect(parseAllowStubAuth('true', 'production')).toBe(true)
  })

  it('honours an explicit false, even in development', () => {
    expect(parseAllowStubAuth('false', 'development')).toBe(false)
  })

  it('treats a misspelled value as off, never as on', () => {
    expect(parseAllowStubAuth('TRUE', 'development')).toBe(false)
    expect(parseAllowStubAuth('1', 'development')).toBe(false)
    expect(parseAllowStubAuth('yes', 'development')).toBe(false)
  })
})

describe('TRUST_PROXY', () => {
  it('trusts no proxy by default, so X-Forwarded-For is ignored', () => {
    expect(parseTrustProxy(undefined)).toBeUndefined()
  })

  it('takes addresses, ranges and presets, comma-separated', () => {
    expect(parseTrustProxy('172.30.0.0/24, loopback')).toBe('172.30.0.0/24,loopback')
  })

  it('refuses an empty entry at startup rather than guessing', () => {
    for (const bad of ['', ' ', '10.0.0.1,,loopback']) expect(() => parseTrustProxy(bad)).toThrow(/TRUST_PROXY/)
  })
})
