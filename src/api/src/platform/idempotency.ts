/**
 * Money-changing commands run at most once per client key (`conventions.md` §7).
 *
 * A double-clicked "Issue" is not a race: the second request would run cleanly
 * after the first and do the work twice. The client sends a key it generated
 * once per action; the first answer is stored under it, and a repeat gets that
 * answer back instead of a second run.
 *
 * `once` runs **inside** the command's `write()`, so the key is stored in the
 * same transaction as the work. A refused or failed command stores nothing and
 * the same key can be retried.
 *
 * | Code                     | Status |
 * |--------------------------|--------|
 * | `IDEMPOTENCY_KEY_REUSED` | 409    |
 */

import { createHash } from 'node:crypto'

import type { Tx } from '@kpx/db'

import { conflict } from '../shared/errors/AppError.js'
import type { Instant } from '../shared/time.js'

export interface IdempotentCall {
  /** Which command, so one key can never answer for a different kind of work. */
  command: string
  key: string
  /** What was asked. The same key with a different request is refused. */
  request: unknown
  at: Instant
}

const hashOf = (request: unknown): string => createHash('sha256').update(JSON.stringify(request)).digest('hex')

export function once<T>(t: Tx, call: IdempotentCall, run: () => T): T {
  const requestHash = hashOf(call.request)
  const seen = t.get<{ request_hash: string; response: string }>(
    t.qb
      .selectFrom('idempotency_key')
      .select(['request_hash', 'response'])
      .where('command', '=', call.command)
      .where('key', '=', call.key),
  )
  if (seen !== undefined) {
    if (seen.request_hash !== requestHash) throw conflict('IDEMPOTENCY_KEY_REUSED', undefined, 'Idempotency-Key')
    return JSON.parse(seen.response) as T
  }

  const result = run()
  t.run(
    t.qb.insertInto('idempotency_key').values({
      command: call.command,
      key: call.key,
      request_hash: requestHash,
      response: JSON.stringify(result),
      created_at: call.at,
    }),
  )
  return result
}
