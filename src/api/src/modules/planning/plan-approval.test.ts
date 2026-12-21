import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { createPlan } from './create-plan.js'
import { proposeProcedure } from './propose-procedure.js'
import { reviewPlan } from './review-plan.js'
import { submitPlan } from './submit-plan.js'

const open: TestDatabase[] = []
function database(): TestDatabase {
  const db = createTestDatabase()
  open.push(db)
  return db
}
afterEach(() => { for (const db of open.splice(0)) db.close() })

function refusal(fn: () => unknown): AppError {
  try { fn() } catch (error) {
    if (AppError.is(error)) return error
    throw error
  }
  throw new Error('expected a refusal')
}

let draftSequence = 0
function draft(db: TestDatabase, special = false): string {
  const ids = SeqIds(`new-${++draftSequence}`)
  const plan = createPlan({
    input: { personId: 'u-pat01', doctorId: 'st-doc01', title: 'Approval test', paymentMode: 'PerSession', startDate: null, notes: null },
    tx: db.tx, clock: FixedClock(TEST_NOW), ids,
  })
  proposeProcedure({
    input: {
      planId: plan.id,
      serviceCategoryId: special ? 'sc-08' : 'sc-01',
      materialOptionId: special ? 'mo-orth-cer' : null,
      plannedSessions: 1,
      doctorNote: null,
    },
    tx: db.tx, clock: FixedClock(TEST_NOW), ids, actingUserId: 'u-doc01',
  })
  return plan.id
}

function submit(db: TestDatabase, planId: string, justification: string | null = null, actingUserId = 'u-doc01') {
  return submitPlan({
    input: { planId, clinicalJustification: justification }, tx: db.tx,
    clock: FixedClock(TEST_NOW), ids: SeqIds('proposal'), actingUserId,
    mayActForOthers: actingUserId === 'u-mgr01',
  })
}

function review(db: TestDatabase, decision: 'Approved' | 'Rejected', reviewNote: string | null = null) {
  return reviewPlan({
    input: { planId: 'tp-02', decision, reviewNote }, tx: db.tx,
    clock: FixedClock(TEST_NOW), actingUserId: 'u-mgr01',
  })
}

describe('submitPlan', () => {
  it('activates an ordinary Draft plan on the lead doctor\'s submission', () => {
    const db = database()
    const id = draft(db)
    expect(submit(db, id)).toMatchObject({ id, status: 'Active', isSpecial: false, proposalIds: [] })
    expect(db.sqlite.prepare('SELECT status, is_special, updated_at FROM treatment_plan WHERE id = ?').get(id))
      .toEqual({ status: 'Active', is_special: 0, updated_at: '2026-09-04T10:00:00.000Z' })
  })

  it('creates pending special-procedure approvals instead of activating directly', () => {
    const db = database()
    const id = draft(db, true)
    expect(submit(db, id, 'Fixed appliance is clinically indicated.')).toMatchObject({ status: 'PendingApproval', isSpecial: true, proposalIds: ['proposal-1'] })
    expect(db.sqlite.prepare('SELECT treatment_plan_id, proposed_by, service_category_id, status FROM special_procedure_proposal WHERE id = ?').get('proposal-1'))
      .toEqual({ treatment_plan_id: id, proposed_by: 'u-doc01', service_category_id: 'sc-08', status: 'Pending' })
  })

  it('refuses an empty plan, another doctor, a missing justification, and a repeat submission', () => {
    const db = database()
    const empty = createPlan({ input: { personId: 'u-pat01', doctorId: 'st-doc01', title: 'Empty', paymentMode: 'PerSession', startDate: null, notes: null }, tx: db.tx, clock: FixedClock(TEST_NOW), ids: SeqIds('empty') })
    expect(refusal(() => submit(db, empty.id))).toMatchObject({ code: 'PLAN_EMPTY' })

    const ordinary = draft(db)
    expect(refusal(() => submit(db, ordinary, null, 'u-doc04'))).toMatchObject({ code: 'PLAN_NOT_LEAD_DOCTOR', status: 403 })
    submit(db, ordinary)
    expect(refusal(() => submit(db, ordinary))).toMatchObject({ code: 'PLAN_NOT_DRAFT', status: 409 })

    const special = draft(db, true)
    expect(refusal(() => submit(db, special, '   '))).toMatchObject({ code: 'PLAN_SPECIAL_JUSTIFICATION_REQUIRED', field: 'clinicalJustification' })
  })

  it('rolls back every proposal when the plan update fails', () => {
    const db = database()
    const id = draft(db, true)
    db.sqlite.exec(`CREATE TEMP TRIGGER fail_plan BEFORE UPDATE ON treatment_plan WHEN OLD.id = '${id}' BEGIN SELECT RAISE(ABORT, 'forced'); END`)
    expect(() => submit(db, id, 'Clinical need.')).toThrow('forced')
    expect(db.sqlite.prepare('SELECT status FROM treatment_plan WHERE id = ?').get(id)).toEqual({ status: 'Draft' })
    expect(db.sqlite.prepare('SELECT count(*) AS n FROM special_procedure_proposal WHERE treatment_plan_id = ?').get(id)).toEqual({ n: 0 })
  })
})

describe('reviewPlan', () => {
  it('approves every pending proposal and activates the plan', () => {
    const db = database()
    expect(review(db, 'Approved', 'Approved for treatment.')).toMatchObject({ id: 'tp-02', status: 'Active', reviewedProposalIds: ['sp-02'], reviewedBy: 'u-mgr01' })
    expect(db.sqlite.prepare('SELECT status FROM treatment_plan WHERE id = ?').get('tp-02')).toEqual({ status: 'Active' })
    expect(db.sqlite.prepare('SELECT status, reviewed_by, reviewed_at, review_note FROM special_procedure_proposal WHERE id = ?').get('sp-02'))
      .toEqual({ status: 'Approved', reviewed_by: 'u-mgr01', reviewed_at: '2026-09-04T10:00:00.000Z', review_note: 'Approved for treatment.' })
  })

  it('requires a rejection note and returns a rejected plan to Draft', () => {
    const db = database()
    expect(refusal(() => review(db, 'Rejected', '   '))).toMatchObject({ code: 'PLAN_REVIEW_NOTE_REQUIRED', field: 'reviewNote' })
    expect(review(db, 'Rejected', 'More imaging is required.')).toMatchObject({ status: 'Draft', decision: 'Rejected' })
    expect(db.sqlite.prepare('SELECT status FROM special_procedure_proposal WHERE id = ?').get('sp-02')).toEqual({ status: 'Rejected' })
  })

  it('refuses review outside PendingApproval', () => {
    const db = database()
    expect(refusal(() => reviewPlan({ input: { planId: 'tp-03', decision: 'Approved', reviewNote: null }, tx: db.tx, clock: FixedClock(TEST_NOW), actingUserId: 'u-mgr01' })))
      .toMatchObject({ code: 'PLAN_NOT_PENDING_APPROVAL' })
  })

  it('rolls back proposal reviews when activation fails', () => {
    const db = database()
    db.sqlite.exec("CREATE TEMP TRIGGER fail_plan BEFORE UPDATE ON treatment_plan WHEN OLD.id = 'tp-02' BEGIN SELECT RAISE(ABORT, 'forced'); END")
    expect(() => review(db, 'Approved')).toThrow('forced')
    expect(db.sqlite.prepare('SELECT status, reviewed_by FROM special_procedure_proposal WHERE id = ?').get('sp-02'))
      .toEqual({ status: 'Pending', reviewed_by: null })
  })
})
