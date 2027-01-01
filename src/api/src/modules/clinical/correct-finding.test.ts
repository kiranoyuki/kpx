/**
 * "Sửa": a finding corrected, and what becomes of the work planned for it.
 *
 * Seed facts relied on (`0409`, `0509`): `tc-07` is `pp-03`'s decay on 36 (MOD),
 * with a root canal `pr-07` (Scheduled, `pt-04`) and a crown `pr-08` (Accepted,
 * two sessions, `pt-05`) planned for it on `tp-03`. `tc-01` is Resolved, `tc-10`
 * EnteredInError.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds, type Ids } from '../../shared/ids.js'
import { TEST_NOW, createTestApi, type TestApi } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { acceptProcedures } from '../planning/accept-procedures.js'
import { moveProcedure } from '../planning/move-procedure.js'
import { planningRoutes } from '../planning/planning.routes.js'
import { proposeProcedure } from '../planning/propose-procedure.js'
import { clinicalRoutes } from './clinical.routes.js'
import { confirmProcedureTooth } from './confirm-procedure-tooth.js'
import { correctFinding } from './correct-finding.js'
import { getPatientChart } from './get-chart.js'
import { markFindingEnteredInError } from './mark-finding-entered-in-error.js'
import { recordFindings, type FindingInput } from './record-findings.js'
import { startSession } from './start-session.js'

const open: Array<{ close: () => unknown }> = []
afterEach(async () => {
  for (const one of open.splice(0)) await one.close()
})
function database(): TestDatabase {
  const db = createTestDatabase()
  open.push(db)
  return db
}
function refusal(fn: () => unknown): AppError {
  try {
    fn()
  } catch (error) {
    if (AppError.is(error)) return error
    throw error
  }
  throw new Error('expected a refusal, but the command succeeded')
}
const queuedIds = (...queue: string[]): Ids => ({ next: () => queue.shift() ?? 'exhausted' })

/** `tc-07` as it is recorded. */
const TC_07: FindingInput = {
  toothCode: '36', surfaces: 'MOD', conditionType: 'Caries', status: 'Active', decayLevel: null, grade: null,
  note: 'Deep caries into the pulp chamber. Needs endodontics, then a crown to protect the remaining structure.',
}
const by = (db: TestDatabase, ids: Ids) => ({ tx: db.tx, clock: FixedClock(TEST_NOW), ids, actingUserId: 'u-doc01' })
const correct = (db: TestDatabase, change: Partial<FindingInput>, findingId = 'tc-07', ids: Ids = SeqIds('new')) =>
  correctFinding({ input: { ...TC_07, ...change, findingId }, ...by(db, ids) })
const move = (db: TestDatabase, procedureId: string, ids: Ids = SeqIds('mv')) =>
  moveProcedure({ input: { procedureId, reason: 'Recorded on the wrong tooth.' }, ...by(db, ids) })
const row = (db: TestDatabase, sql: string, ...args: unknown[]) => db.sqlite.prepare(sql).get(...args)
const all = (db: TestDatabase, sql: string, ...args: unknown[]) => db.sqlite.prepare(sql).all(...args)
const workFor = (db: TestDatabase) => all(db, "SELECT procedure_tooth_id AS id, condition_id AS finding FROM procedure_tooth_condition WHERE procedure_tooth_id IN ('pt-04', 'pt-05') ORDER BY 1, 2")

describe('correctFinding', () => {
  it('a new entry takes the place of the old one, which stays word for word', () => {
    const db = database()
    const before = row(db, "SELECT * FROM tooth_condition WHERE id = 'tc-07'") as object
    expect(correct(db, { decayLevel: 4, grade: 2, note: 'Into the pulp.' })).toMatchObject({ id: 'new-1', toothCode: '36', surfaces: 'MOD', decayLevel: 4, grade: 2, observedBy: 'u-doc01' })

    expect(row(db, "SELECT * FROM tooth_condition WHERE id = 'tc-07'")).toEqual({ ...before, status: 'Replaced' })
    expect(row(db, "SELECT replaces_id, status, note, severity FROM tooth_condition WHERE id = 'new-1'")).toEqual({ replaces_id: 'tc-07', status: 'Active', note: 'Into the pulp.', severity: null })
    expect(getPatientChart(db.tx, 'u-pat03')?.findings.find((f) => f.id === 'new-1')?.replacesId).toBe('tc-07')
    expect(all(db, "SELECT entity_id, action FROM clinical_entry_log WHERE entity_id IN ('tc-07', 'new-1') AND recorded_at = ? ORDER BY rowid", '2026-09-04T10:00:00.000Z')).toEqual([
      { entity_id: 'tc-07', action: 'Updated' }, { entity_id: 'new-1', action: 'Corrected' },
    ])
  })

  it('the plan follows while it is the same condition in the same place', () => {
    const db = database()
    correct(db, { decayLevel: 4 })
    expect(workFor(db)).toEqual([{ id: 'pt-04', finding: 'new-1' }, { id: 'pt-05', finding: 'new-1' }])
  })

  it.each([['tooth', { toothCode: '38' }], ['condition', { conditionType: 'Fracture', surfaces: null }], ['surfaces', { surfaces: 'O' }]])(
    'another %s leaves the plan on the old entry, to be looked at', (_what, change) => {
      const db = database()
      correct(db, change)
      expect(workFor(db)).toEqual([{ id: 'pt-04', finding: 'tc-07' }, { id: 'pt-05', finding: 'tc-07' }])
    })

  it('an old Mức độ stays while nothing says otherwise, but not on another condition', () => {
    const db = database()
    correct(db, { note: 'Shorter.' })
    expect(row(db, "SELECT severity FROM tooth_condition WHERE id = 'new-1'")).toEqual({ severity: 'Severe' })
    correct(db, { conditionType: 'Fracture', surfaces: null }, 'new-1', SeqIds('next'))
    expect(row(db, "SELECT severity FROM tooth_condition WHERE id = 'next-1'")).toEqual({ severity: null })
  })

  it('FINDING_NOT_CURRENT: treated, a mistake, or replaced already', () => {
    const db = database()
    expect(refusal(() => correct(db, {}, 'tc-01')).code).toBe('FINDING_NOT_CURRENT')
    expect(refusal(() => correct(db, {}, 'tc-10')).code).toBe('FINDING_NOT_CURRENT')
    correct(db, { grade: 1 })
    expect(refusal(() => correct(db, { grade: 2 })).code).toBe('FINDING_NOT_CURRENT')
    expect(refusal(() => markFindingEnteredInError({ input: { findingId: 'tc-07' }, ...by(db, SeqIds('x')) })).code).toBe('FINDING_NOT_CURRENT')
    expect(refusal(() => correct(db, {}, 'tc-404')).code).toBe('NOT_FOUND')
  })

  it('FINDING_ALREADY_ON_TOOTH: the tooth has that condition; FINDING_UNCHANGED: nothing differs', () => {
    const db = database()
    recordFindings({ input: { personId: 'u-pat03', findings: [{ ...TC_07, toothCode: '38', surfaces: 'O' }] }, ...by(db, SeqIds('tc-38')) })
    expect(refusal(() => correct(db, { toothCode: '38' }))).toMatchObject({ code: 'FINDING_ALREADY_ON_TOOTH', field: 'conditionType' })
    expect(refusal(() => correct(db, {})).code).toBe('FINDING_UNCHANGED')
  })

  it('16 — what is typed is checked as a new entry is, on its own fields', () => {
    const db = database()
    expect(refusal(() => correct(db, { surfaces: 'DOM' }))).toMatchObject({ code: 'FINDING_SURFACES_INVALID', field: 'surfaces' })
    expect(refusal(() => correct(db, { toothCode: '39' }))).toMatchObject({ code: 'REFERENCED_ROW_MISSING', field: 'toothCode' })
  })

  it('rolls back: when it cannot be logged, the old entry is still the one', () => {
    const db = database()
    const used = (row(db, 'SELECT id FROM clinical_entry_log LIMIT 1') as { id: string }).id
    expect(() => correct(db, { toothCode: '38' }, 'tc-07', queuedIds('new-1', used))).toThrow(/UNIQUE|PRIMARY KEY/i)
    expect(row(db, "SELECT status FROM tooth_condition WHERE id = 'tc-07'")).toEqual({ status: 'Active' })
    expect(row(db, "SELECT id FROM tooth_condition WHERE id = 'new-1'")).toBeUndefined()
  })
})

describe('the work planned for it', () => {
  const confirm = (db: TestDatabase, procedureId: string, linkId: string, findingId = 'tc-07') => confirmProcedureTooth({ input: { procedureId, linkId, findingId }, tx: db.tx })

  it('still suits: the item goes on as it is, for the finding as it stands', () => {
    const db = database()
    correct(db, { surfaces: 'O' })
    expect(confirm(db, 'pr-08', 'pt-05')).toEqual({ id: 'pt-05', procedureId: 'pr-08', addressesConditionIds: ['new-1'] })
    expect(workFor(db)).toEqual([{ id: 'pt-04', finding: 'tc-07' }, { id: 'pt-05', finding: 'new-1' }])
    expect(row(db, "SELECT status FROM treatment_procedure WHERE id = 'pr-08'")).toEqual({ status: 'Accepted' })
  })

  it('cannot simply suit when the finding is on another tooth, is gone, or the item is not that one', () => {
    const db = database()
    correct(db, { toothCode: '38' })
    expect(refusal(() => confirm(db, 'pr-08', 'pt-05')).code).toBe('FINDING_OTHER_TOOTH')
    expect(refusal(() => confirm(db, 'pr-07', 'pt-05')).code).toBe('NOT_FOUND')
    expect(refusal(() => confirm(db, 'pr-09', 'pt-06', 'tc-08')).code).toBe('PROC_TOOTH_PROCEDURE_CLOSED')
    markFindingEnteredInError({ input: { findingId: 'new-1' }, ...by(db, SeqIds('x')) })
    expect(refusal(() => confirm(db, 'pr-08', 'pt-05')).code).toBe('FINDING_NOT_CURRENT')
    expect(refusal(() => move(db, 'pr-08')).code).toBe('FINDING_NOT_CURRENT')
  })

  it('moves: the old item is skipped with the reason, and the same service is proposed on the right tooth', () => {
    const db = database()
    correct(db, { toothCode: '38' })
    const moved = move(db, 'pr-08')
    expect(moved).toMatchObject({ planId: 'tp-03', serviceCategoryId: 'sc-06', materialOptionId: 'mo-crown-pfm', plannedSessions: 2, status: 'Proposed' })
    expect(row(db, "SELECT status FROM treatment_procedure WHERE id = 'pr-08'")).toEqual({ status: 'Skipped' })
    expect(row(db, "SELECT reason FROM procedure_decision WHERE procedure_id = 'pr-08' AND to_status = 'Skipped'")).toEqual({ reason: 'Recorded on the wrong tooth.' })
    expect(all(db, 'SELECT pt.tooth_code, pt.surfaces, pc.condition_id AS finding FROM procedure_tooth pt JOIN procedure_tooth_condition pc ON pc.procedure_tooth_id = pt.id WHERE pt.procedure_id = ?', moved.id)).toEqual([{ tooth_code: '38', surfaces: null, finding: 'new-1' }])
    expect(refusal(() => move(db, moved.id)).code).toBe('PROC_TOOTH_UP_TO_DATE')
  })

  describe('of a service for two findings on one tooth', () => {
    /** The crown `pr-08` is for the caries `tc-07` and this crack. */
    const both = (db: TestDatabase) => {
      recordFindings({ input: { personId: 'u-pat03', findings: [{ ...TC_07, surfaces: null, conditionType: 'Crack', decayLevel: null }] }, ...by(db, SeqIds('crack')) })
      db.sqlite.exec("INSERT INTO procedure_tooth_condition (procedure_tooth_id, condition_id) VALUES ('pt-05', 'crack-1')")
    }
    const crown = [{ id: 'pt-04', finding: 'tc-07' }, { id: 'pt-05', finding: 'crack-1' }]

    it('only the corrected one is confirmed, and the other stays as it was', () => {
      const db = database()
      both(db)
      correct(db, { surfaces: 'O' })
      expect(refusal(() => confirm(db, 'pr-08', 'pt-05', 'new-1')).code).toBe('NOT_FOUND')
      expect(confirm(db, 'pr-08', 'pt-05').addressesConditionIds).toEqual(['crack-1', 'new-1'])
      expect(workFor(db)).toEqual([...crown, { id: 'pt-05', finding: 'new-1' }])
    })

    it('rolls back: when the new one cannot be written, the old one is still there', () => {
      const db = database()
      both(db)
      correct(db, { surfaces: 'O' })
      db.sqlite.exec("CREATE TRIGGER broken BEFORE INSERT ON procedure_tooth_condition BEGIN SELECT RAISE(ABORT, 'forced'); END")
      expect(() => confirm(db, 'pr-08', 'pt-05')).toThrow(/forced/)
      expect(workFor(db)).toEqual([...crown, { id: 'pt-05', finding: 'tc-07' }])
    })

    it('it moves to the tooth of the corrected one, for that one only', () => {
      const db = database()
      both(db)
      correct(db, { toothCode: '38' })
      const moved = move(db, 'pr-08')
      expect(all(db, 'SELECT pt.tooth_code, pc.condition_id AS finding FROM procedure_tooth pt JOIN procedure_tooth_condition pc ON pc.procedure_tooth_id = pt.id WHERE pt.procedure_id = ?', moved.id)).toEqual([{ tooth_code: '38', finding: 'new-1' }])
    })
  })

  it('moves too when the clinic has stopped the service since, or made it special: the patient\'s next yes asks why', () => {
    const db = database()
    correct(db, { toothCode: '38' })
    db.sqlite.exec("UPDATE service_category SET is_active = 0, service_group = 'Endodontic', is_special = 1 WHERE id = 'sc-05'")
    const moved = move(db, 'pr-07')
    expect(moved).toMatchObject({ serviceCategoryId: 'sc-05', status: 'Proposed' })
    expect(all(db, "SELECT id FROM special_procedure_proposal WHERE treatment_plan_id = 'tp-03'")).toEqual([])
    const yes = (clinicalJustification: string | null) =>
      acceptProcedures({ input: { planId: 'tp-03', procedureIds: [moved.id], note: null, clinicalJustification }, ...by(db, SeqIds('yes')) })
    expect(refusal(() => yes(null)).code).toBe('PLAN_SPECIAL_JUSTIFICATION_REQUIRED')
    yes('Pulp exposed.')
    expect(row(db, 'SELECT status FROM treatment_procedure WHERE id = ?', moved.id)).toEqual({ status: 'Accepted' })
  })

  it('moving work that was booked gives its time back', () => {
    const db = database()
    const waiting = () => row(db, "SELECT count(*) AS n FROM procedure_session WHERE procedure_id = 'pr-07' AND status = 'Scheduled'")
    expect(waiting()).toEqual({ n: 1 })
    correct(db, { toothCode: '38' })
    move(db, 'pr-07')
    expect(waiting()).toEqual({ n: 0 })
  })

  it('work priced by surface takes the surfaces there are now', () => {
    const db = database()
    recordFindings({ input: { personId: 'u-pat03', findings: [{ ...TC_07, toothCode: '24', surfaces: 'O' }] }, ...by(db, SeqIds('tc-24')) })
    const filling = proposeProcedure({
      input: { planId: 'tp-03', serviceCategoryId: 'sc-03', materialOptionId: 'mo-fill-std', plannedSessions: 1, doctorNote: null, teeth: [{ toothCode: '24', surfaces: 'O', addressesConditionIds: ['tc-24-1'] }] },
      ...by(db, SeqIds('fill')),
    })
    correct(db, { toothCode: '24', surfaces: 'OD' }, 'tc-24-1')
    const moved = move(db, filling.id)
    expect(row(db, 'SELECT tooth_code, surfaces FROM procedure_tooth WHERE procedure_id = ?', moved.id)).toEqual({ tooth_code: '24', surfaces: 'OD' })

    correct(db, { toothCode: '24', surfaces: null, decayLevel: 1 }, 'new-1', SeqIds('none'))
    expect(refusal(() => move(db, moved.id, SeqIds('mv2')))).toMatchObject({ code: 'PROC_TOOTH_SURFACES_INVALID', field: 'surfaces' })
  })

  it('PROC_TOOTH_WORK_STARTED: work under way is not moved', () => {
    const db = database()
    startSession({ input: { procedureId: 'pr-08', performedBy: null, assistantId: null, nextStepNote: null, clinicalJustification: null }, ...by(db, SeqIds('ps')) })
    correct(db, { toothCode: '38' })
    expect(refusal(() => move(db, 'pr-08'))).toMatchObject({ code: 'PROC_TOOTH_WORK_STARTED', field: 'procedureId' })
  })

  it('rolls back: when the new item cannot be written, the old one is not skipped', () => {
    const db = database()
    correct(db, { toothCode: '38' })
    expect(() => move(db, 'pr-08', queuedIds('d-new', 'pr-01'))).toThrow(/UNIQUE|PRIMARY KEY/i)
    expect(row(db, "SELECT status FROM treatment_procedure WHERE id = 'pr-08'")).toEqual({ status: 'Accepted' })
  })
})

describe('over HTTP', () => {
  function api(): TestApi {
    const created = createTestApi({ routes: { clinic: [planningRoutes, clinicalRoutes] } })
    open.push(created)
    return created
  }
  const post = (t: TestApi, url: string, payload: Record<string, unknown> = {}) => t.inject({ method: 'POST', url: `/api/clinic${url}`, as: t.staffId, payload })

  it('201 correcting, 200 confirming, 201 moving; a move says why', async () => {
    const t = api()
    const corrected = await post(t, '/findings/tc-07/corrections', { toothCode: '36', surfaces: 'O', conditionType: 'Caries', decayLevel: 3 })
    expect(corrected.statusCode).toBe(201)
    const { id } = corrected.json<{ id: string }>()
    expect((await post(t, '/procedures/pr-08/teeth/pt-05/confirmation', { findingId: 'tc-07' })).json()).toMatchObject({ addressesConditionIds: [id] })
    expect((await post(t, '/procedures/pr-07/moves')).statusCode).toBe(400)
    expect((await post(t, '/procedures/pr-07/moves', { reason: 'Fewer surfaces.' })).statusCode).toBe(201)
  })

  it('409 and 400 name the field', async () => {
    const t = api()
    expect((await post(t, '/findings/tc-10/corrections', { toothCode: '36', conditionType: 'Caries' })).json()).toMatchObject({ error: { code: 'FINDING_NOT_CURRENT' } })
    const bad = await post(t, '/findings/tc-07/corrections', { toothCode: '36', conditionType: 'Caries', grade: 9 })
    expect(bad.statusCode).toBe(400)
    expect(bad.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED', field: 'grade' } })
  })
})
