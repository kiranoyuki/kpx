/**
 * The clinical-record use cases on their own: no HTTP, a fresh seeded database.
 *
 * One test per rule asserting its **code** only, and a rollback test for each
 * multi-write command (`conventions.md` §11).
 *
 * Seed facts relied on (`0409`, `0509`): `u-pat03`/`pp-03` has four findings,
 * among them `tc-08` (caries on 37) and `tc-10` (already marked
 * EnteredInError); `pr-08` is `pp-03`'s crown, linked to 36 by `pt-05`.
 * `tc-01` is `pp-01`'s finding on 46.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds, type Ids } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { getPatientChart } from './get-chart.js'
import { linkProcedureTooth, type LinkProcedureToothInput } from './link-procedure-tooth.js'
import { markFindingEnteredInError } from './mark-finding-entered-in-error.js'
import { recordFindings, type FindingInput } from './record-findings.js'
import { unlinkProcedureTooth } from './unlink-procedure-tooth.js'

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

/** Hands out the given ids in order — for forcing a collision mid-command. */
function queuedIds(...queue: string[]): Ids {
  return { next: () => queue.shift() ?? 'exhausted' }
}

const CARIES_37: FindingInput = {
  toothCode: '37',
  surfaces: 'MO',
  conditionType: 'Caries',
  status: 'Active',
  severity: 'Moderate',
  note: null,
}

function chart(db: TestDatabase, findings: Partial<FindingInput>[], deps: { ids?: Ids; personId?: string } = {}) {
  return recordFindings({
    input: { personId: deps.personId ?? 'u-pat03', findings: findings.map((f) => ({ ...CARIES_37, ...f })) },
    tx: db.tx,
    clock: FixedClock(TEST_NOW),
    ids: deps.ids ?? SeqIds('tc-new'),
    actingUserId: 'u-doc01',
  })
}

function link(db: TestDatabase, input: Partial<LinkProcedureToothInput> & Pick<LinkProcedureToothInput, 'procedureId' | 'toothCode'>) {
  return linkProcedureTooth({
    input: { surfaces: null, addressesConditionId: null, role: null, note: null, ...input },
    tx: db.tx,
    ids: SeqIds('pt-new'),
  })
}

const row = <T>(db: TestDatabase, sql: string, ...args: unknown[]): T => db.sqlite.prepare(sql).get(...args) as T
const count = (db: TestDatabase, sql: string, ...args: unknown[]): number => row<{ n: number }>(db, sql, ...args).n

describe('recordFindings', () => {
  it('charts the findings, stamped with the acting user and the server clock', () => {
    const db = database()

    const recorded = chart(db, [{}, { toothCode: '11', surfaces: 'MID', conditionType: 'Fracture' }])

    expect(recorded.map((f) => [f.id, f.toothCode, f.surfaces, f.layer])).toEqual([
      ['tc-new-1', '37', 'MO', 'finding'],
      ['tc-new-2', '11', 'MID', 'finding'],
    ])
    expect(row(db, "SELECT patient_id, observed_by, observed_at, status FROM tooth_condition WHERE id = 'tc-new-1'")).toEqual({
      patient_id: 'pp-03',
      observed_by: 'u-doc01',
      observed_at: '2026-09-04T10:00:00.000Z',
      status: 'Active',
    })
  })

  it('16 — FINDING_SURFACES_INVALID: right letters in the wrong order', () => {
    const db = database()
    const error = refusal(() => chart(db, [{ surfaces: 'DOM' }]))
    expect(error).toMatchObject({ code: 'FINDING_SURFACES_INVALID', field: 'findings.0.surfaces' })
  })

  it('16 — an incisal edge on a molar, and an occlusal surface on an incisor, are refused', () => {
    const db = database()
    expect(refusal(() => chart(db, [{ toothCode: '37', surfaces: 'MI' }])).code).toBe('FINDING_SURFACES_INVALID')
    expect(refusal(() => chart(db, [{ toothCode: '11', surfaces: 'MO' }])).code).toBe('FINDING_SURFACES_INVALID')
  })

  it('16 — primary teeth follow the same rule (55 is posterior, 51 anterior)', () => {
    const db = database()
    expect(chart(db, [{ toothCode: '55', surfaces: 'OD' }, { toothCode: '51', surfaces: 'I' }])).toHaveLength(2)
  })

  it('refuses surfaces on a whole-tooth finding, on the surfaces field', () => {
    const db = database()
    const error = refusal(() => chart(db, [{ conditionType: 'Missing', surfaces: 'O' }]))
    expect(error).toMatchObject({ code: 'WHOLE_TOOTH_CONDITION_HAS_SURFACES', field: 'findings.0.surfaces' })
  })

  it('refuses a tooth that does not exist, on its own row', () => {
    const db = database()
    const error = refusal(() => chart(db, [{}, { toothCode: '19' }]))
    expect(error).toMatchObject({ code: 'REFERENCED_ROW_MISSING', field: 'findings.1.toothCode' })
  })

  it('charts nothing when any finding in the exam is refused', () => {
    const db = database()
    refusal(() => chart(db, [{}, { surfaces: 'DOM' }]))
    expect(count(db, "SELECT count(*) AS n FROM tooth_condition WHERE patient_id = 'pp-03'")).toBe(4)
  })

  it('rolls back: a failed second insert leaves the first finding unwritten', () => {
    const db = database()
    // tc-01 is a seed id, so the second insert collides on the primary key.
    expect(() => chart(db, [{}, { toothCode: '36' }], { ids: queuedIds('tc-new-1', 'tc-01') })).toThrow(
      /UNIQUE|PRIMARY KEY/i,
    )
    expect(count(db, "SELECT count(*) AS n FROM tooth_condition WHERE id = 'tc-new-1'")).toBe(0)
  })
})

describe('15 — findings are append-only', () => {
  it('a mistaken finding is marked EnteredInError and stays on the record', () => {
    const db = database()
    const [mistake] = chart(db, [{ toothCode: '38' }])

    markFindingEnteredInError({ input: { findingId: mistake?.id ?? '' }, tx: db.tx })

    const finding = getPatientChart(db.tx, 'u-pat03')?.findings.find((f) => f.id === mistake?.id)
    expect(finding).toMatchObject({ toothCode: '38', status: 'EnteredInError' })
  })

  it('marking it twice is refused', () => {
    const db = database()
    const error = refusal(() => markFindingEnteredInError({ input: { findingId: 'tc-10' }, tx: db.tx }))
    expect(error.code).toBe('FINDING_ENTERED_IN_ERROR')
  })
})

describe('linkProcedureTooth', () => {
  it('plans the work against the finding on the same tooth', () => {
    const db = database()
    const [caries] = chart(db, [{}])

    const linked = link(db, { procedureId: 'pr-08', toothCode: '37', surfaces: 'MO', addressesConditionId: caries?.id ?? null })

    expect(linked).toMatchObject({ id: 'pt-new-1', toothCode: '37', addressesConditionId: 'tc-new-1' })
    const planned = getPatientChart(db.tx, 'u-pat03')?.procedureTeeth.find((p) => p.id === 'pt-new-1')
    expect(planned).toMatchObject({ procedureId: 'pr-08', planned: true, procedureStatus: 'Accepted' })
  })

  it("17 — FINDING_OTHER_PATIENT: pp-03's crown cannot treat pp-01's fracture", () => {
    const db = database()
    const error = refusal(() => link(db, { procedureId: 'pr-08', toothCode: '46', addressesConditionId: 'tc-01' }))
    expect(error).toMatchObject({ code: 'FINDING_OTHER_PATIENT', field: 'addressesConditionId' })
  })

  it('18 — FINDING_OTHER_TOOTH: the caries on 37 cannot be treated on 47', () => {
    const db = database()
    const error = refusal(() => link(db, { procedureId: 'pr-08', toothCode: '47', addressesConditionId: 'tc-08' }))
    expect(error).toMatchObject({ code: 'FINDING_OTHER_TOOTH', field: 'addressesConditionId' })
  })

  it('19 — PROC_TOOTH_SURFACES_INVALID: surfaces in the wrong order', () => {
    const db = database()
    const error = refusal(() => link(db, { procedureId: 'pr-08', toothCode: '37', surfaces: 'DOM' }))
    expect(error).toMatchObject({ code: 'PROC_TOOTH_SURFACES_INVALID', field: 'surfaces' })
  })

  it('refuses treating a finding entered in error', () => {
    const db = database()
    const error = refusal(() => link(db, { procedureId: 'pr-08', toothCode: '34', addressesConditionId: 'tc-10' }))
    expect(error).toMatchObject({ code: 'FINDING_ENTERED_IN_ERROR', field: 'addressesConditionId' })
  })

  it('refuses a second row for the same procedure and tooth, on the tooth', () => {
    const db = database()
    const error = refusal(() => link(db, { procedureId: 'pr-08', toothCode: '36' }))
    expect(error).toMatchObject({ code: 'DUPLICATE_VALUE', field: 'toothCode' })
  })

  it('PROC_TOOTH_PROCEDURE_CLOSED: no new tooth on the Completed filling', () => {
    const db = database()
    const error = refusal(() => link(db, { procedureId: 'pr-09', toothCode: '38' }))
    expect(error).toMatchObject({ code: 'PROC_TOOTH_PROCEDURE_CLOSED', field: 'procedureId' })
    expect(count(db, "SELECT count(*) AS n FROM procedure_tooth WHERE procedure_id = 'pr-09'")).toBe(1)
  })

  it('PROC_TOOTH_PLAN_CLOSED: no new tooth on work in a cancelled plan', () => {
    const db = database()
    db.sqlite.prepare("UPDATE treatment_plan SET status = 'Cancelled' WHERE id = 'tp-03'").run()
    const error = refusal(() => link(db, { procedureId: 'pr-08', toothCode: '37' }))
    expect(error).toMatchObject({ code: 'PROC_TOOTH_PLAN_CLOSED', field: 'procedureId' })
  })

  it('the chart marks which procedures can still take a tooth, and give one up', () => {
    const db = database()
    const linkable = Object.fromEntries(
      (getPatientChart(db.tx, 'u-pat03')?.procedures ?? []).map((p) => [p.id, p.linkable]),
    )
    expect(linkable).toMatchObject({ 'pr-07': true, 'pr-08': true, 'pr-09': false })
    db.sqlite.prepare("UPDATE treatment_procedure SET status = 'InProgress' WHERE id = 'pr-07'").run()
    const unlinkable = Object.fromEntries(
      (getPatientChart(db.tx, 'u-pat03')?.procedures ?? []).map((p) => [p.id, p.unlinkable]),
    )
    // work started at the chair: still takes a tooth, but keeps the ones it has
    expect(unlinkable).toMatchObject({ 'pr-07': false, 'pr-08': true, 'pr-09': false })
  })
})

describe('unlinkProcedureTooth', () => {
  const unlink = (db: TestDatabase, procedureId: string, linkId: string) =>
    unlinkProcedureTooth({ input: { procedureId, linkId }, tx: db.tx })

  it('takes a wrongly linked tooth off planned work', () => {
    const db = database()
    link(db, { procedureId: 'pr-08', toothCode: '47' })

    expect(unlink(db, 'pr-08', 'pt-new-1')).toEqual({ id: 'pt-new-1', procedureId: 'pr-08', toothCode: '47' })
    expect(count(db, "SELECT count(*) AS n FROM procedure_tooth WHERE id = 'pt-new-1'")).toBe(0)
    // and the right tooth can then be linked
    expect(link(db, { procedureId: 'pr-08', toothCode: '37' })).toMatchObject({ toothCode: '37' })
  })

  it('PROC_TOOTH_PROCEDURE_CLOSED: the Completed filling keeps its tooth', () => {
    const db = database()
    expect(refusal(() => unlink(db, 'pr-09', 'pt-06'))).toMatchObject({
      code: 'PROC_TOOTH_PROCEDURE_CLOSED',
      field: 'procedureId',
    })
    expect(count(db, "SELECT count(*) AS n FROM procedure_tooth WHERE id = 'pt-06'")).toBe(1)
  })

  it('PROC_TOOTH_PLAN_CLOSED: a cancelled plan keeps its teeth', () => {
    const db = database()
    db.sqlite.prepare("UPDATE treatment_plan SET status = 'Cancelled' WHERE id = 'tp-03'").run()
    expect(refusal(() => unlink(db, 'pr-08', 'pt-05'))).toMatchObject({ code: 'PROC_TOOTH_PLAN_CLOSED' })
  })

  it('PROC_TOOTH_WORK_STARTED: once the RCT is at the chair, it keeps its tooth', () => {
    const db = database()
    db.sqlite.prepare("UPDATE treatment_procedure SET status = 'InProgress' WHERE id = 'pr-07'").run()
    expect(refusal(() => unlink(db, 'pr-07', 'pt-04'))).toMatchObject({ code: 'PROC_TOOTH_WORK_STARTED' })
    expect(count(db, "SELECT count(*) AS n FROM procedure_tooth WHERE id = 'pt-04'")).toBe(1)
  })

  it('PROC_TOOTH_WORK_STARTED: a completed session fixes the teeth too', () => {
    const db = database()
    db.sqlite
      .prepare("UPDATE procedure_session SET status = 'Completed', completed_at = '2026-09-04 03:00:00' WHERE id = 'ps-05'")
      .run()
    expect(refusal(() => unlink(db, 'pr-07', 'pt-04'))).toMatchObject({ code: 'PROC_TOOTH_WORK_STARTED' })
  })

  it("NOT_FOUND for a missing link, or another procedure's link", () => {
    const db = database()
    expect(refusal(() => unlink(db, 'pr-08', 'pt-nope'))).toMatchObject({ code: 'NOT_FOUND' })
    expect(refusal(() => unlink(db, 'pr-08', 'pt-04'))).toMatchObject({ code: 'NOT_FOUND' })
    expect(count(db, "SELECT count(*) AS n FROM procedure_tooth WHERE id = 'pt-04'")).toBe(1)
  })
})
