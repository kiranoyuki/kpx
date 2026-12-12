/**
 * The planning use cases on their own: no HTTP, a fresh seeded database.
 *
 * One test per rule (7, 8, 9, 10, 13, 14) asserting its **code** only, the
 * decision-chain ordering under a FixedClock, and a rollback test for each
 * two-write command (`conventions.md` §11).
 *
 * Seed facts relied on (`0409`): `tp-03` is an Active PerSession plan for
 * `u-pat03`; `pr-04` is Proposed (last decided 2026-08-25 02:40); `pr-08` is
 * Accepted; `pr-09` was declined then re-proposed — four decisions on record.
 * `sc-06` crown requires a material, `sc-05` RCT does not, `mo-impl-oss` is
 * an implant fixture.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock, type Clock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds, type Ids } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { createPlan } from './create-plan.js'
import { getProcedureTrail } from './get-plans.js'
import { proposeProcedure, type ProposeProcedureInput } from './propose-procedure.js'
import { recordDecision, type RecordDecisionInput } from './record-decision.js'

const open: TestDatabase[] = []

function database(): TestDatabase {
  const db = createTestDatabase()
  open.push(db)
  return db
}

afterEach(() => {
  for (const db of open.splice(0)) db.close()
})

function refusal(fn: () => unknown): AppError {
  try {
    fn()
  } catch (error) {
    if (AppError.is(error)) return error
    throw error
  }
  throw new Error('expected a refusal, but the command succeeded')
}

const PROPOSE: ProposeProcedureInput = {
  planId: 'tp-03',
  serviceCategoryId: 'sc-06',
  materialOptionId: 'mo-crown-zir',
  plannedSessions: 2,
  doctorNote: null,
}

function propose(
  db: TestDatabase,
  input: Partial<ProposeProcedureInput> = {},
  deps: { ids?: Ids; clock?: Clock } = {},
) {
  return proposeProcedure({
    input: { ...PROPOSE, ...input },
    tx: db.tx,
    clock: deps.clock ?? FixedClock(TEST_NOW),
    ids: deps.ids ?? SeqIds('pr-new'),
    actingUserId: 'u-doc01',
  })
}

function decide(
  db: TestDatabase,
  input: Partial<RecordDecisionInput> & Pick<RecordDecisionInput, 'procedureId' | 'fromStatus' | 'toStatus'>,
  deps: { ids?: Ids; clock?: Clock } = {},
) {
  return recordDecision({
    input: { reason: null, riskExplained: null, note: null, ...input },
    tx: db.tx,
    clock: deps.clock ?? FixedClock(TEST_NOW),
    ids: deps.ids ?? SeqIds('d-new'),
    actingUserId: 'u-rec01',
  })
}

function procedureRow(db: TestDatabase, id: string) {
  return db.sqlite
    .prepare('SELECT status, completed_date FROM treatment_procedure WHERE id = ?')
    .get(id) as { status: string; completed_date: string | null }
}

function decisionCount(db: TestDatabase, procedureId: string): number {
  return (
    db.sqlite
      .prepare('SELECT count(*) AS n FROM procedure_decision WHERE procedure_id = ?')
      .get(procedureId) as { n: number }
  ).n
}

describe('createPlan', () => {
  it('opens a Draft plan for the person, owned by the lead doctor', () => {
    const db = database()

    const plan = createPlan({
      input: {
        personId: 'u-pat01',
        doctorId: 'st-doc01',
        title: 'Crown review',
        paymentMode: 'PerSession',
        startDate: null,
        notes: null,
      },
      tx: db.tx,
      clock: FixedClock(TEST_NOW),
      ids: SeqIds('tp-new'),
    })

    expect(plan).toMatchObject({ id: 'tp-new-1', patientId: 'pp-01', status: 'Draft' })
    expect(
      db.sqlite.prepare("SELECT patient_id, doctor_id, status, created_at FROM treatment_plan WHERE id = 'tp-new-1'").get(),
    ).toEqual({ patient_id: 'pp-01', doctor_id: 'st-doc01', status: 'Draft', created_at: '2026-09-04T10:00:00.000Z' })
  })

  it('refuses a person with no patient profile, on personId', () => {
    const db = database()
    const error = refusal(() =>
      createPlan({
        input: { personId: 'u-rec01', doctorId: 'st-doc01', title: 'x', paymentMode: 'PerSession', startDate: null, notes: null },
        tx: db.tx,
        clock: FixedClock(TEST_NOW),
        ids: SeqIds('tp-new'),
      }),
    )
    expect(error).toMatchObject({ code: 'REFERENCED_ROW_MISSING', field: 'personId' })
  })
})

describe('proposeProcedure', () => {
  it('writes the procedure Proposed at the next sequence, with its NULL → Proposed decision', () => {
    const db = database()

    const proposed = propose(db)

    expect(proposed).toMatchObject({ id: 'pr-new-1', sequence: 4, status: 'Proposed', decisionId: 'pr-new-2' })
    expect(procedureRow(db, 'pr-new-1')).toEqual({ status: 'Proposed', completed_date: null })
    expect(
      db.sqlite.prepare("SELECT from_status, to_status, decided_by, decided_at FROM procedure_decision WHERE procedure_id = 'pr-new-1'").all(),
    ).toEqual([{ from_status: null, to_status: 'Proposed', decided_by: 'u-doc01', decided_at: '2026-09-04T10:00:00.000Z' }])
  })

  it('accepts no material where the category does not require one', () => {
    const db = database()
    expect(propose(db, { serviceCategoryId: 'sc-05', materialOptionId: null }).status).toBe('Proposed')
  })

  it('13 — PROC_MATERIAL_REQUIRED: a crown with no material', () => {
    const db = database()
    const error = refusal(() => propose(db, { materialOptionId: null }))
    expect(error).toMatchObject({ code: 'PROC_MATERIAL_REQUIRED', field: 'materialOptionId' })
  })

  it('14 — PROC_MATERIAL_WRONG_CATEGORY: an implant fixture on a crown', () => {
    const db = database()
    const error = refusal(() => propose(db, { materialOptionId: 'mo-impl-oss' }))
    expect(error).toMatchObject({ code: 'PROC_MATERIAL_WRONG_CATEGORY', field: 'materialOptionId' })
  })

  it('rolls back: a failed decision insert leaves no procedure without its first decision', () => {
    const db = database()
    // First id is fresh, second collides with seed decision d-01.
    let calls = 0
    const colliding: Ids = { next: () => (++calls === 1 ? 'pr-orphan' : 'd-01') }

    expect(() => propose(db, {}, { ids: colliding })).toThrow(/UNIQUE|PRIMARY KEY/i)

    expect(db.sqlite.prepare("SELECT count(*) AS n FROM treatment_procedure WHERE id = 'pr-orphan'").get()).toEqual({ n: 0 })
  })
})

describe('recordDecision', () => {
  it('7 — the decision moves the procedure: status is the log head', () => {
    const db = database()

    const decision = decide(db, { procedureId: 'pr-04', fromStatus: 'Proposed', toStatus: 'Accepted' })

    expect(decision).toMatchObject({ id: 'd-new-1', fromStatus: 'Proposed', toStatus: 'Accepted', procedureStatus: 'Accepted' })
    expect(procedureRow(db, 'pr-04')).toEqual({ status: 'Accepted', completed_date: null })
    expect(decisionCount(db, 'pr-04')).toBe(2)
  })

  it('7 — Completed sets completed_date to the clinic day of the decision', () => {
    const db = database()
    // 2026-09-04 20:00Z is 03:00 on the 5th at the clinic.
    const late = FixedClock('2026-09-04T20:00:00Z')
    const ids = SeqIds('d-new')
    decide(db, { procedureId: 'pr-08', fromStatus: 'Accepted', toStatus: 'Scheduled' }, { clock: late, ids })
    decide(db, { procedureId: 'pr-08', fromStatus: 'Scheduled', toStatus: 'InProgress' }, { clock: late, ids })
    decide(db, { procedureId: 'pr-08', fromStatus: 'InProgress', toStatus: 'Completed' }, { clock: late, ids })

    expect(procedureRow(db, 'pr-08')).toEqual({ status: 'Completed', completed_date: '2026-09-05' })
  })

  it('8 — DECISION_FROM_STATUS_MISMATCH: a stale decision is refused', () => {
    const db = database()
    decide(db, { procedureId: 'pr-04', fromStatus: 'Proposed', toStatus: 'Accepted' })

    // A second desk still showing Proposed tries to decline it.
    const error = refusal(() =>
      decide(db, { procedureId: 'pr-04', fromStatus: 'Proposed', toStatus: 'Declined', reason: 'cost' }),
    )

    expect(error).toMatchObject({ code: 'DECISION_FROM_STATUS_MISMATCH', field: 'fromStatus' })
    expect(procedureRow(db, 'pr-04').status).toBe('Accepted')
  })

  it('8 — a procedure with decisions cannot be restarted from null', () => {
    const db = database()
    const error = refusal(() => decide(db, { procedureId: 'pr-04', fromStatus: null, toStatus: 'Proposed' }))
    expect(error.code).toBe('DECISION_FROM_STATUS_MISMATCH')
  })

  it('9 — DECISION_BEFORE_PREVIOUS: a clock behind the last decision is refused', () => {
    const db = database()
    // pr-04's last decision is 2026-08-25 02:40:00 (seed spelling).
    const behind = FixedClock('2026-08-25T02:00:00Z')

    const error = refusal(() =>
      decide(db, { procedureId: 'pr-04', fromStatus: 'Proposed', toStatus: 'Accepted' }, { clock: behind }),
    )

    expect(error.code).toBe('DECISION_BEFORE_PREVIOUS')
    expect(decisionCount(db, 'pr-04')).toBe(1)
  })

  it('9 — the same instant as the previous decision is allowed', () => {
    const db = database()
    const same = FixedClock('2026-08-25T02:40:00Z')
    expect(
      decide(db, { procedureId: 'pr-04', fromStatus: 'Proposed', toStatus: 'Accepted' }, { clock: same }).procedureStatus,
    ).toBe('Accepted')
  })

  it('10 — DECISION_ILLEGAL_TRANSITION: Proposed → Completed skips consent', () => {
    const db = database()
    const error = refusal(() => decide(db, { procedureId: 'pr-04', fromStatus: 'Proposed', toStatus: 'Completed' }))
    expect(error).toMatchObject({ code: 'DECISION_ILLEGAL_TRANSITION', field: 'toStatus' })
  })

  it('refuses a decline without a reason, on the reason field', () => {
    const db = database()
    const error = refusal(() =>
      decide(db, { procedureId: 'pr-04', fromStatus: 'Proposed', toStatus: 'Declined', reason: '   ' }),
    )
    expect(error).toMatchObject({ code: 'DECISION_NEEDS_REASON', field: 'reason' })
  })

  it('keeps an informed refusal and its re-proposal in the trail, in order', () => {
    const db = database()
    const clock = FixedClock(TEST_NOW)
    const ids = SeqIds('d-new')
    decide(db, { procedureId: 'pr-04', fromStatus: 'Proposed', toStatus: 'Declined', reason: 'Cost; wants to wait', riskExplained: true }, { clock, ids })
    clock.advance(60_000)
    decide(db, { procedureId: 'pr-04', fromStatus: 'Declined', toStatus: 'Proposed' }, { clock, ids })
    clock.advance(60_000)
    decide(db, { procedureId: 'pr-04', fromStatus: 'Proposed', toStatus: 'Accepted' }, { clock, ids })

    const trail = getProcedureTrail(db.tx, 'pr-04')
    expect(trail.map((entry) => `${entry.fromStatus ?? '—'}→${entry.toStatus}`)).toEqual([
      '—→Proposed',
      'Proposed→Declined',
      'Declined→Proposed',
      'Proposed→Accepted',
    ])
    expect(trail[1]).toMatchObject({ reason: 'Cost; wants to wait', riskExplained: true, decidedBy: 'u-rec01' })
  })

  it('rolls back: a failed decision insert leaves the status where it was', () => {
    const db = database()
    // The status update runs first; the decision id collides with seed d-01.
    const colliding: Ids = { next: () => 'd-01' }

    expect(() =>
      decide(db, { procedureId: 'pr-04', fromStatus: 'Proposed', toStatus: 'Accepted' }, { ids: colliding }),
    ).toThrow(/UNIQUE|PRIMARY KEY/i)

    expect(procedureRow(db, 'pr-04').status).toBe('Proposed')
    expect(decisionCount(db, 'pr-04')).toBe(1)
  })
})
