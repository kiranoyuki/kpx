/**
 * The planning use cases on their own: no HTTP, a fresh seeded database.
 *
 * Seed facts relied on (`0409`): `tp-03` is an Active PerSession plan for
 * `u-pat03`; `sc-06` crown requires a material, `sc-05` RCT does not.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock, type Clock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds, type Ids } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { createPlan } from './create-plan.js'
import { proposeProcedure, type ProposeProcedureInput } from './propose-procedure.js'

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

function procedureRow(db: TestDatabase, id: string) {
  return db.sqlite
    .prepare('SELECT status, completed_date FROM treatment_procedure WHERE id = ?')
    .get(id) as { status: string; completed_date: string | null }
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
