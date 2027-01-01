/**
 * The clinical-record use cases on their own: no HTTP, a fresh seeded database.
 *
 * One test per rule (15–20) asserting its **code** only, the session walk
 * along the decision chain, and a rollback test for each multi-write command
 * (`conventions.md` §11): `record-findings`, `start-session`, `complete-session`.
 *
 * Seed facts relied on (`0409`, `0509`, `1209`): `u-pat03`/`pp-03` has an open
 * visit `v-06`; `pr-07` (RCT, 1 session) is Scheduled with its session `ps-05`
 * booked ahead; `pr-08` (crown, 2 sessions) is Accepted with no session;
 * `pr-04` (`u-pat01`) is still Proposed; `pr-13` (`u-pat01`, no open visit) is
 * Accepted. `tc-01` is `pp-01`'s finding on 46, `tc-08` `pp-03`'s caries on 37,
 * `tc-10` a finding already marked EnteredInError. `pt-05` links `pr-08` to 36.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock, type Clock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds, type Ids } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { getProcedureTrail } from '../planning/get-plans.js'
import { recordDecision } from '../planning/record-decision.js'
import { completeSession } from './complete-session.js'
import { getClinicalOptions, getPatientChart } from './get-chart.js'
import { linkProcedureTooth, type LinkProcedureToothInput } from './link-procedure-tooth.js'
import { markFindingEnteredInError } from './mark-finding-entered-in-error.js'
import { recordFindings, type FindingInput } from './record-findings.js'
import { startSession } from './start-session.js'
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
  decayLevel: null,
  grade: null,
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
    input: { surfaces: null, addressesConditionIds: [], role: null, note: null, ...input },
    tx: db.tx,
    ids: SeqIds('pt-new'),
  })
}

function start(db: TestDatabase, procedureId: string, deps: { ids?: Ids; clock?: Clock } = {}) {
  return startSession({
    input: { procedureId, performedBy: 'st-doc01', assistantId: 'st-ast01', nextStepNote: null },
    tx: db.tx,
    clock: deps.clock ?? FixedClock(TEST_NOW),
    ids: deps.ids ?? SeqIds('ps-new'),
    actingUserId: 'u-ast01',
  })
}

function complete(db: TestDatabase, sessionId: string, deps: { ids?: Ids; clock?: Clock } = {}) {
  return completeSession({
    input: { sessionId, progressNote: 'Done as planned.', nextStepNote: null, dictatedBy: null },
    tx: db.tx,
    clock: deps.clock ?? FixedClock(TEST_NOW),
    ids: deps.ids ?? SeqIds('d-new'),
    actingUserId: 'u-doc01',
  })
}

const marking = (db: TestDatabase) => ({ tx: db.tx, clock: FixedClock(TEST_NOW), ids: SeqIds('cel-new'), actingUserId: 'u-doc01' })

const row = <T>(db: TestDatabase, sql: string, ...args: unknown[]): T => db.sqlite.prepare(sql).get(...args) as T
const count = (db: TestDatabase, sql: string, ...args: unknown[]): number => row<{ n: number }>(db, sql, ...args).n

describe('recordFindings', () => {
  it('charts the findings, stamped with the acting user and the server clock', () => {
    const db = database()

    const recorded = chart(db, [{ decayLevel: 3, grade: 2 }, { toothCode: '11', surfaces: 'MID', conditionType: 'Chipped' }])

    expect(recorded.map((f) => [f.id, f.toothCode, f.surfaces, f.decayLevel, f.grade])).toEqual([
      ['tc-new-1', '37', 'MO', 3, 2],
      ['tc-new-2', '11', 'MID', null, null],
    ])
    expect(row(db, "SELECT patient_id, observed_by, observed_at, status, decay_level, grade FROM tooth_condition WHERE id = 'tc-new-1'")).toEqual({
      patient_id: 'pp-03',
      observed_by: 'u-doc01',
      observed_at: '2026-09-04T10:00:00.000Z',
      status: 'Active',
      decay_level: 3,
      grade: 2,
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

  it('records every condition the clinic uses on one tooth, and only that tooth', () => {
    const db = database()
    const { conditionTypes } = getClinicalOptions(db.tx)
    const offered = conditionTypes.filter((c) => c.offered)
    // 68 on the clinic's list, S1 to S4 being levels of Răng sâu, and 8 KPX already had.
    expect(offered.filter((c) => c.group !== 'Other')).toHaveLength(68 - 4)
    expect(offered).toHaveLength(68 - 4 + 8)

    const all = offered.map((c) => ({ conditionType: c.value, surfaces: c.bySurface ? 'O' : null }))
    chart(db, all.map((one) => ({ toothCode: '24', ...one })))
    const found = getPatientChart(db.tx, 'u-pat03')?.findings.filter((f) => f.observedAt.startsWith('2026-09-04')) ?? []
    expect(new Set(found.map((f) => f.toothCode))).toEqual(new Set(['24']))
    expect(new Set(found.map((f) => f.conditionName)).size).toBe(all.length)
    for (const decayLevel of [1, 2, 3, 4]) {
      expect(chart(db, [{ toothCode: '24', surfaces: null, decayLevel }], { ids: SeqIds(`tc-s${String(decayLevel)}`) })[0]).toMatchObject({ surfaces: 'O', decayLevel })
    }
  })

  it('refuses a condition that is not on the list, and a level on anything but decay', () => {
    const db = database()
    expect(refusal(() => chart(db, [{ conditionType: 'Cavity' }]))).toMatchObject({ code: 'REFERENCED_ROW_MISSING', field: 'findings.0.conditionType' })
    expect(refusal(() => chart(db, [{ conditionType: 'Chipped', decayLevel: 2 }]))).toMatchObject({ code: 'DECAY_LEVEL_NOT_DECAY', field: 'findings.0.decayLevel' })
  })

  it('a condition found again on a tooth adds to its line; the old one stays', () => {
    const db = database()
    const [first] = chart(db, [{ toothCode: '26', surfaces: 'O', decayLevel: 1, note: 'Sticky' }])
    db.sqlite.prepare("INSERT INTO procedure_tooth (id, procedure_id, tooth_code) VALUES ('pt-new', 'pr-08', '26')").run()
    db.sqlite.prepare("INSERT INTO procedure_tooth_condition (procedure_tooth_id, condition_id) VALUES ('pt-new', ?)").run(first?.id)

    const [second] = chart(db, [{ toothCode: '26', surfaces: 'MB', decayLevel: 3 }], { ids: SeqIds('tc-more') })
    expect(second).toMatchObject({ surfaces: 'MOB', decayLevel: 3, note: 'Sticky' })
    const on26 = getPatientChart(db.tx, 'u-pat03')?.findings.filter((f) => f.toothCode === '26').map((f) => [f.id, f.surfaces, f.decayLevel, f.status])
    expect(on26).toEqual(expect.arrayContaining([[first?.id, 'O', 1, 'Replaced'], [second?.id, 'MOB', 3, 'Active']]))
    // Planned for one surface, and now there are three: somebody has to say it still suits.
    expect(row(db, "SELECT condition_id AS id FROM procedure_tooth_condition WHERE procedure_tooth_id = 'pt-new'")).toEqual({ id: first?.id })
    expect(db.sqlite.prepare("SELECT entity_id, action FROM clinical_entry_log WHERE entity_id IN (?, ?) ORDER BY rowid").all(first?.id, second?.id)).toEqual([
      { entity_id: first?.id, action: 'Created' }, { entity_id: first?.id, action: 'Updated' }, { entity_id: second?.id, action: 'Created' },
    ])

    // An item chosen for the old line is for how it stands now.
    db.sqlite.prepare("DELETE FROM procedure_tooth WHERE id = 'pt-new'").run()
    expect(link(db, { procedureId: 'pr-08', toothCode: '26', addressesConditionIds: [first?.id ?? '', second?.id ?? ''] }).addressesConditionIds).toEqual([second?.id])
  })

  it('an old line keeps its Mức độ when it grows, until it is given a Phân loại', () => {
    const db = database()
    const now = () => getPatientChart(db.tx, 'u-pat03')?.findings.find((f) => f.toothCode === '35' && f.status !== 'Replaced')
    const sensitivity = { toothCode: '35', surfaces: null, conditionType: 'Sensitivity' }
    chart(db, [{ ...sensitivity, note: 'Worse with cold' }])
    expect(now()).toMatchObject({ severity: 'Mild', grade: null, status: 'Active' })
    chart(db, [{ ...sensitivity, grade: 2 }], { ids: SeqIds('tc-graded') })
    expect(now()).toMatchObject({ severity: null, grade: 2, note: 'Worse with cold' })
  })

  it('with nothing new to say it writes nothing', () => {
    const db = database()
    const again = () => chart(db, [{ toothCode: '26', surfaces: 'O' }])[0]
    const first = again()
    expect(first?.id).toBe('tc-new-1')
    const before = count(db, 'SELECT count(*) AS n FROM clinical_entry_log')
    expect(again()).toEqual(first)
    expect(count(db, 'SELECT count(*) AS n FROM clinical_entry_log')).toBe(before)
  })

  it('decay on a tooth whose filling is done is a new problem, with a line of its own', () => {
    const db = database()
    // tc-08 is the caries that pr-09, a finished filling, was for.
    const [again] = chart(db, [{ toothCode: '37', surfaces: 'B' }])
    expect(again?.surfaces).toBe('B')
    expect(row(db, "SELECT status FROM tooth_condition WHERE id = 'tc-08'")).toEqual({ status: 'Resolved' })
  })

  it('rolls back: when the new line cannot be logged, the old one is still the open one', () => {
    const db = database()
    const [first] = chart(db, [{ toothCode: '26', surfaces: 'O' }])
    const used = row<{ id: string }>(db, 'SELECT id FROM clinical_entry_log LIMIT 1').id
    expect(() => chart(db, [{ toothCode: '26', surfaces: 'M' }], { ids: queuedIds('tc-new-9', used) })).toThrow(/UNIQUE|PRIMARY KEY/i)
    expect(db.sqlite.prepare("SELECT id, status FROM tooth_condition WHERE patient_id = 'pp-03' AND tooth_code = '26'").all()).toEqual([{ id: first?.id, status: 'Active' }])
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
    expect(() => chart(db, [{ toothCode: '38' }, { toothCode: '36', conditionType: 'Chipped' }], { ids: queuedIds('tc-new-1', 'tc-01') })).toThrow(
      /UNIQUE|PRIMARY KEY/i,
    )
    expect(count(db, "SELECT count(*) AS n FROM tooth_condition WHERE id = 'tc-new-1'")).toBe(0)
  })
})

describe('15 — findings are append-only', () => {
  it('a mistaken finding is marked EnteredInError and stays on the record', () => {
    const db = database()
    const [mistake] = chart(db, [{ toothCode: '38' }])

    markFindingEnteredInError({ input: { findingId: mistake?.id ?? '' }, ...marking(db) })

    const finding = getPatientChart(db.tx, 'u-pat03')?.findings.find((f) => f.id === mistake?.id)
    expect(finding).toMatchObject({ toothCode: '38', status: 'EnteredInError' })
  })

  it('marking it twice is refused', () => {
    const db = database()
    const error = refusal(() => markFindingEnteredInError({ input: { findingId: 'tc-10' }, ...marking(db) }))
    expect(error.code).toBe('FINDING_ENTERED_IN_ERROR')
  })
})

describe('linkProcedureTooth', () => {
  it('plans the work against the finding on the same tooth', () => {
    const db = database()
    const [caries] = chart(db, [{}])

    const linked = link(db, { procedureId: 'pr-08', toothCode: '37', surfaces: 'MO', addressesConditionIds: [caries?.id ?? ''] })

    expect(linked).toMatchObject({ id: 'pt-new-1', toothCode: '37', addressesConditionIds: ['tc-new-1'] })
    const planned = getPatientChart(db.tx, 'u-pat03')?.procedureTeeth.find((p) => p.id === 'pt-new-1')
    expect(planned).toMatchObject({ procedureId: 'pr-08', planned: true, procedureStatus: 'Accepted' })
  })

  it('is for every finding it was chosen for, each once, or for none', () => {
    const db = database()
    const [caries, crack] = chart(db, [{}, { conditionType: 'Crack', surfaces: null }])
    const both = [caries?.id ?? '', crack?.id ?? '']
    expect(link(db, { procedureId: 'pr-08', toothCode: '37', addressesConditionIds: [...both, both[0] ?? ''] }).addressesConditionIds).toEqual(both)
    const chosenFor = (of: TestDatabase) => getPatientChart(of.tx, 'u-pat03')?.procedureTeeth.find((p) => p.id === 'pt-new-1')?.addressesConditionIds
    expect(chosenFor(db)).toEqual(both)

    const other = database()
    expect(link(other, { procedureId: 'pr-08', toothCode: '37' }).addressesConditionIds).toEqual([])
    expect(chosenFor(other)).toEqual([])
  })

  it('one that is refused leaves nothing of the link behind', () => {
    const db = database()
    const [caries] = chart(db, [{}])
    expect(refusal(() => link(db, { procedureId: 'pr-08', toothCode: '37', addressesConditionIds: [caries?.id ?? '', 'tc-01'] })).code).toBe('FINDING_OTHER_PATIENT')
    db.sqlite.exec("CREATE TRIGGER broken BEFORE INSERT ON procedure_tooth_condition BEGIN SELECT RAISE(ABORT, 'forced'); END")
    expect(() => link(db, { procedureId: 'pr-08', toothCode: '37', addressesConditionIds: [caries?.id ?? ''] })).toThrow(/forced/)
    expect(count(db, "SELECT count(*) AS n FROM procedure_tooth WHERE procedure_id = 'pr-08' AND tooth_code = '37'")).toBe(0)
  })

  it("17 — FINDING_OTHER_PATIENT: pp-03's crown cannot treat pp-01's fracture", () => {
    const db = database()
    const error = refusal(() => link(db, { procedureId: 'pr-08', toothCode: '46', addressesConditionIds: ['tc-01'] }))
    expect(error).toMatchObject({ code: 'FINDING_OTHER_PATIENT', field: 'addressesConditionIds' })
  })

  it('18 — FINDING_OTHER_TOOTH: the caries on 37 cannot be treated on 47', () => {
    const db = database()
    const error = refusal(() => link(db, { procedureId: 'pr-08', toothCode: '47', addressesConditionIds: ['tc-08'] }))
    expect(error).toMatchObject({ code: 'FINDING_OTHER_TOOTH', field: 'addressesConditionIds' })
  })

  it('19 — PROC_TOOTH_SURFACES_INVALID: surfaces in the wrong order', () => {
    const db = database()
    const error = refusal(() => link(db, { procedureId: 'pr-08', toothCode: '37', surfaces: 'DOM' }))
    expect(error).toMatchObject({ code: 'PROC_TOOTH_SURFACES_INVALID', field: 'surfaces' })
  })

  it('refuses treating a finding entered in error', () => {
    const db = database()
    const error = refusal(() => link(db, { procedureId: 'pr-08', toothCode: '34', addressesConditionIds: ['tc-10'] }))
    expect(error).toMatchObject({ code: 'FINDING_ENTERED_IN_ERROR', field: 'addressesConditionIds' })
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

describe('startSession', () => {
  it('opens session 1 on the open visit and walks the procedure to InProgress', () => {
    const db = database()

    const session = start(db, 'pr-08')

    expect(session).toMatchObject({
      id: 'ps-new-1',
      sessionNumber: 1,
      status: 'Scheduled',
      visitId: 'v-06',
      procedureStatus: 'InProgress',
    })
    const trail = getProcedureTrail(db.tx, 'pr-08').map((d) => `${d.fromStatus ?? '—'}→${d.toStatus}`)
    expect(trail.slice(-2)).toEqual(['Accepted→Scheduled', 'Scheduled→InProgress'])
  })

  it('carries no visit when the patient has none open', () => {
    const db = database()
    expect(start(db, 'pr-13').visitId).toBeNull()
  })

  it('20 — SESSION_NEEDS_ACCEPTED: no work on a procedure still Proposed', () => {
    const db = database()

    const error = refusal(() => start(db, 'pr-04'))

    expect(error).toMatchObject({ code: 'SESSION_NEEDS_ACCEPTED', field: 'procedureId' })
    expect(count(db, "SELECT count(*) AS n FROM procedure_session WHERE procedure_id = 'pr-04'")).toBe(0)
  })

  it('refuses a second open session on the same procedure', () => {
    const db = database()
    const error = refusal(() => start(db, 'pr-07'))
    expect(error).toMatchObject({ code: 'SESSION_ALREADY_OPEN', field: 'procedureId' })
  })

  it('9 — a clock behind the last decision writes nothing', () => {
    const db = database()
    const behind = FixedClock('2026-08-01T00:00:00Z')

    expect(refusal(() => start(db, 'pr-08', { clock: behind })).code).toBe('DECISION_BEFORE_PREVIOUS')
    expect(count(db, "SELECT count(*) AS n FROM procedure_session WHERE procedure_id = 'pr-08'")).toBe(0)
  })

  it('rolls back: a failed decision insert leaves no session and the status unchanged', () => {
    const db = database()
    // The session is written first; the first decision collides with seed d-01.
    expect(() => start(db, 'pr-08', { ids: queuedIds('ps-new-1', 'd-01') })).toThrow(/UNIQUE|PRIMARY KEY/i)

    expect(count(db, "SELECT count(*) AS n FROM procedure_session WHERE id = 'ps-new-1'")).toBe(0)
    expect(row<{ status: string }>(db, "SELECT status FROM treatment_procedure WHERE id = 'pr-08'").status).toBe(
      'Accepted',
    )
  })
})

describe('completeSession', () => {
  it('completes the booked session and, as the only planned one, the procedure', () => {
    const db = database()

    const done = complete(db, 'ps-05')

    expect(done).toMatchObject({
      status: 'Completed',
      completedAt: '2026-09-04T10:00:00.000Z',
      visitId: 'v-06',
      completedSessions: 1,
      plannedSessions: 1,
      procedureStatus: 'Completed',
    })
    expect(row(db, "SELECT status, completed_date FROM treatment_procedure WHERE id = 'pr-07'")).toEqual({
      status: 'Completed',
      completed_date: '2026-09-04',
    })
    const trail = getProcedureTrail(db.tx, 'pr-07').map((d) => `${d.fromStatus ?? '—'}→${d.toStatus}`)
    expect(trail.slice(-2)).toEqual(['Scheduled→InProgress', 'InProgress→Completed'])
  })

  it('a two-session crown stays InProgress after session 1 and completes with session 2', () => {
    const db = database()
    const clock = FixedClock(TEST_NOW)
    const ids = SeqIds('s')

    const first = start(db, 'pr-08', { clock, ids })
    clock.advance(60_000)
    expect(complete(db, first.id, { clock, ids }).procedureStatus).toBe('InProgress')
    clock.advance(60_000)
    const second = start(db, 'pr-08', { clock, ids })
    expect(second.sessionNumber).toBe(2)
    clock.advance(60_000)
    expect(complete(db, second.id, { clock, ids })).toMatchObject({ completedSessions: 2, procedureStatus: 'Completed' })
  })

  it('refuses completing a session twice', () => {
    const db = database()
    complete(db, 'ps-05')
    expect(refusal(() => complete(db, 'ps-05')).code).toBe('SESSION_NOT_OPEN')
  })

  it('20 — skipping a procedure cancels its open session, so it cannot be completed', () => {
    const db = database()
    const clock = FixedClock(TEST_NOW)
    const session = start(db, 'pr-08', { clock })
    clock.advance(60_000)
    recordDecision({
      input: { procedureId: 'pr-08', fromStatus: 'InProgress', toStatus: 'Skipped', reason: 'Patient moved abroad', riskExplained: true, note: null },
      tx: db.tx,
      clock,
      ids: SeqIds('d-skip'),
      actingUserId: 'u-doc01',
    })
    clock.advance(60_000)

    expect(refusal(() => complete(db, session.id, { clock })).code).toBe('SESSION_NOT_OPEN')
    expect(row(db, 'SELECT status FROM procedure_session WHERE id = ?', session.id)).toEqual({ status: 'Cancelled' })
  })

  it('rolls back: a failed decision insert leaves the session open', () => {
    const db = database()
    expect(() => complete(db, 'ps-05', { ids: queuedIds('d-01') })).toThrow(/UNIQUE|PRIMARY KEY/i)

    expect(row(db, "SELECT status, completed_at FROM procedure_session WHERE id = 'ps-05'")).toEqual({
      status: 'Scheduled',
      completed_at: null,
    })
    expect(row<{ status: string }>(db, "SELECT status FROM treatment_procedure WHERE id = 'pr-07'").status).toBe(
      'Scheduled',
    )
  })
})
