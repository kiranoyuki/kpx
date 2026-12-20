/**
 * Clinical work to bill, made through the real use cases rather than inserted
 * rows: propose a procedure, accept it, and do a session at the chair. Billing
 * tests (slice S6) start from here, so they bill exactly what S4 and S5 produce.
 */

import { FixedClock } from '../../src/shared/clock.js'
import { SeqIds } from '../../src/shared/ids.js'
import { completeSession } from '../../src/modules/clinical/complete-session.js'
import { startSession } from '../../src/modules/clinical/start-session.js'
import { proposeProcedure } from '../../src/modules/planning/propose-procedure.js'
import { recordDecision } from '../../src/modules/planning/record-decision.js'
import { TEST_NOW } from './api.js'
import type { TestDatabase } from './db.js'

const clock = FixedClock(TEST_NOW)

/** Keeps generated ids unique within a test file, and the same on every run. */
let serial = 0
const next = (): string => String((serial += 1))

/** Proposes a procedure on `planId` and records the patient's acceptance. Returns its id. */
export function acceptedProcedure(
  db: TestDatabase,
  planId: string,
  work: { serviceCategoryId: string; materialOptionId?: string; plannedSessions?: number },
): string {
  const { serviceCategoryId, materialOptionId = null, plannedSessions = 1 } = work
  const { id } = proposeProcedure({
    input: { planId, serviceCategoryId, materialOptionId, plannedSessions, doctorNote: null },
    tx: db.tx,
    clock,
    ids: SeqIds(`pr-${planId}-${next()}`),
    actingUserId: 'u-doc01',
  })
  recordDecision({
    input: { procedureId: id, fromStatus: 'Proposed', toStatus: 'Accepted', reason: null, riskExplained: null, note: null },
    tx: db.tx,
    clock,
    ids: SeqIds(`d-${id}-${next()}`),
    actingUserId: 'u-rec01',
  })
  return id
}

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
    input: { sessionId, progressNote: null, nextStepNote: null, dictatedBy: null },
    tx: db.tx,
    clock,
    ids: SeqIds(`d-${sessionId}-${next()}`),
    actingUserId: 'u-doc01',
  })
}
