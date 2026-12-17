/**
 * Clinical work to bill, made through the real use cases rather than inserted
 * rows: a session done at the chair. Billing tests (slice S6) start from here,
 * so they bill exactly what S5 produces.
 */

import { FixedClock } from '../../src/shared/clock.js'
import { SeqIds } from '../../src/shared/ids.js'
import { completeSession } from '../../src/modules/clinical/complete-session.js'
import { startSession } from '../../src/modules/clinical/start-session.js'
import { TEST_NOW } from './api.js'
import type { TestDatabase } from './db.js'

const clock = FixedClock(TEST_NOW)

/** Keeps generated ids unique within a test file, and the same on every run. */
let serial = 0
const next = (): string => String((serial += 1))

/** Starts a session on `procedureId` and, unless `open`, completes it. Returns the session id. */
export function sessionAtChair(db: TestDatabase, procedureId: string, options: { open?: boolean } = {}): string {
  const started = startSession({
    input: { procedureId, performedBy: 'st-doc01', assistantId: null, nextStepNote: null },
    tx: db.tx,
    clock,
    ids: SeqIds(`ps-${procedureId}-${next()}`),
    actingUserId: 'u-ast01',
  })
  if (options.open !== true) completeExisting(db, started.id)
  return started.id
}

/** Completes a session that already exists (the seed's pre-booked `ps-05`, say). */
export function completeExisting(db: TestDatabase, sessionId: string): void {
  completeSession({
    input: { sessionId, progressNote: null, nextStepNote: null },
    tx: db.tx,
    clock,
    ids: SeqIds(`d-${sessionId}-${next()}`),
    actingUserId: 'u-doc01',
  })
}
