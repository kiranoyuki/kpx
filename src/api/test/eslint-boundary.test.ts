/**
 * The dependency boundary is enforcement, like the transaction rule in `db/`.
 * A reordered config block or a renamed glob can switch it off silently, so
 * these tests lint source through the package's real `eslint.config.js` rather
 * than testing the pattern strings in isolation.
 *
 * `conventions.md` §2: `shared/` and every `modules/<name>/domain/` directory import
 * nothing — no Kysely, no Fastify, no `better-sqlite3`, no `node:*`, no other
 * module.
 */

import { join } from 'node:path'

import { ESLint } from 'eslint'
import { describe, expect, it, vi } from 'vitest'

// The first lint in a worker also loads the whole ESLint config; on Node 26
// that can take longer than the default 5s without meaning anything is wrong.
vi.setConfig({ testTimeout: 20_000 })

// The package root, so `filePath` values below match the config's `src/…`
// globs. `./` would make them `src/api/test/src/…` and silently match nothing.
const eslint = new ESLint({ cwd: join(import.meta.dirname, '..') })

async function messagesFor(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath })
  return (result?.messages ?? [])
    .filter((m) => m.ruleId === 'no-restricted-imports')
    .map((m) => m.message)
}

describe('shared/ imports nothing external', () => {
  it.each([
    ['better-sqlite3', `import Database from 'better-sqlite3'`],
    ['kysely', `import { Kysely } from 'kysely'`],
    ['fastify', `import Fastify from 'fastify'`],
    ['node:*', `import { readFileSync } from 'node:fs'`],
    ['modules/', `import { registerPatient } from '../modules/people/register-patient.js'`],
  ])('rejects %s', async (_name, source) => {
    const messages = await messagesFor(source, 'src/shared/money.ts')

    expect(messages).toHaveLength(1)
    expect(messages[0]).toContain('conventions.md §2')
  })

  it('allows a relative import inside shared/', async () => {
    const messages = await messagesFor(
      `import { add } from './money.js'`,
      'src/shared/money.ts',
    )

    expect(messages).toEqual([])
  })
})

describe('modules/*/domain/ imports nothing outside itself and shared/', () => {
  it('allows shared/', async () => {
    const messages = await messagesFor(
      `import { add } from '../../../shared/money.js'`,
      'src/modules/people/domain/register-patient.ts',
    )

    expect(messages).toEqual([])
  })

  it('allows a sibling in the same domain directory', async () => {
    const messages = await messagesFor(
      `import { isAdult } from './age.js'`,
      'src/modules/people/domain/register-patient.ts',
    )

    expect(messages).toEqual([])
  })

  it('rejects another module', async () => {
    const messages = await messagesFor(
      `import { bookAppointment } from '../../scheduling/book-appointment.js'`,
      'src/modules/people/domain/register-patient.ts',
    )

    expect(messages).toHaveLength(1)
    expect(messages[0]).toContain('may not import another module')
  })

  it('rejects a runtime library', async () => {
    const messages = await messagesFor(
      `import Database from 'better-sqlite3'`,
      'src/modules/people/domain/register-patient.ts',
    )

    expect(messages).toHaveLength(1)
    expect(messages[0]).toContain('conventions.md §2')
  })
})
