/* eslint-disable @typescript-eslint/no-explicit-any -- a JSON answer; the assertions are its type */
/**
 * Several clinical records ("Hồ sơ lâm sàng") for one patient: a new one starts
 * empty, the one before is only read, and its plans are worked on to their end.
 *
 * Seed facts relied on: `u-pat03` has the record `cr-pp-03` with caries `tc-07` on
 * 36 and `tc-08` on 37, and in it the active plan `tp-03`; `pr-08` there is a
 * crown (2 sessions) for `tc-07`. `u-pat01` has the finding `tc-03`.
 */

import { describe, expect, it } from 'vitest'

import { TEST_NOW } from '../../../test/helpers/api.js'
import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'
import { FixedClock } from '../../shared/clock.js'

const api = useManagerApi()

const OLD = 'cr-pp-03'
const caries = { toothCode: '36', surfaces: 'MOD', conditionType: 'Caries' }
const filling = { serviceCategoryId: 'sc-03', materialOptionId: 'mo-fill-std' }
const newPlan = { title: 'Điều trị 04/09/2029', doctorId: 'st-doc04', paymentMode: 'PerSession' }

const newRecord = (t: ManagerApi, findings: object[] = [], replaces: string | null = OLD, person = 'u-pat03') =>
  t.post(`/patients/${person}/clinical-records`, { doneBy: 'u-doc04', replaces, findings })
const chartOf = async (t: ManagerApi, record = '', person = 'u-pat03') => (await t.get(`/patients/${person}/chart${record && `?record=${record}`}`))[1]
const lines = (chart: any): unknown[] => chart.findings.map((f: any) => [f.toothCode, f.conditionType, f.status])
const recordsOf = (t: ManagerApi, person: string) =>
  t.rows('SELECT r.id, r.number, r.opened_by FROM clinical_record r JOIN patient_profile pp ON pp.id = r.patient_id WHERE pp.user_id = ? ORDER BY r.number', person)
const code = ([status, body]: [number, any]): unknown => [status, body.error?.code, body.error?.field]

async function newcomer(t: ManagerApi): Promise<string> {
  const [, made] = await t.post('/patients', { fullName: 'Nguyễn Văn Mẫu', phone: '0900000001' })
  return made.id
}

describe('the first record', () => {
  it('opens by itself with the first finding, and everything after goes on it', async () => {
    const t = api()
    const person = await newcomer(t)
    expect(await chartOf(t, '', person)).toMatchObject({ record: null, records: [], findings: [], away: null })

    await t.post(`/patients/${person}/findings`, { doneBy: 'u-doc04', findings: [caries] })
    await t.post(`/patients/${person}/findings`, { doneBy: 'u-doc01', findings: [{ ...caries, toothCode: '37' }] })
    await t.post(`/patients/${person}/procedure-batches`, { doneBy: 'u-doc04', newPlan, procedures: [{ serviceCategoryId: 'sc-01' }] })

    const [only, ...more] = recordsOf(t, person)
    expect([only.number, only.opened_by, more]).toEqual([1, 'u-doc04', []])
    const chart = await chartOf(t, '', person)
    expect(chart.record).toEqual({ id: only.id, number: 1, openedAt: '2026-09-04T10:00:00.000Z', openedByName: expect.any(String), openedByRole: 'Doctor', inUse: true })
    expect([chart.findings.length, chart.procedures[0].onRecord]).toEqual([2, true])
  })

  it('opens with nothing on it for a plan made before any exam', async () => {
    const t = api()
    const person = await newcomer(t)
    const [status, plan] = await t.post('/plans', { ...newPlan, personId: person, doneBy: 'u-doc04' })
    expect(status).toBe(201)
    expect(recordsOf(t, person)).toHaveLength(1)
    expect((await t.get(`/plans/${plan.id}`))[1].record).toEqual({ id: recordsOf(t, person)[0].id, openedAt: '2026-09-04T10:00:00.000Z', inUse: true })
  })

  it('rolls back: a plan that fails leaves no record behind', async () => {
    const t = api()
    const person = await newcomer(t)
    t.breakWritesTo('plan_decision')
    expect((await t.post('/plans', { ...newPlan, personId: person }))[0]).toBe(500)
    expect(recordsOf(t, person)).toEqual([])
  })
})

describe('a new record', () => {
  it('starts empty: what is found goes on it alone, and the one before stays as it was', async () => {
    const t = api()
    const before = await chartOf(t)
    const [status, made] = await newRecord(t, [caries])
    expect([status, made.findings.length]).toEqual([201, 1])

    const now = await chartOf(t)
    expect(lines(now)).toEqual([['36', 'Caries', 'Active']])
    expect(now.records.map((r: any) => [r.id, r.number, r.inUse])).toEqual([[made.id, 2, true], [OLD, 1, false]])
    // The services of the plans before it are read under the sessions done, not as work of this record.
    expect(now.procedures.map((p: any) => p.onRecord)).toEqual(before.procedures.map(() => false))

    const old = await chartOf(t, OLD)
    expect(old.record).toMatchObject({ id: OLD, inUse: false })
    expect([old.findings, old.procedures]).toEqual([before.findings, before.procedures])
  })

  it('may hold nothing at all, and is still the one written to', async () => {
    const t = api()
    const [status, made] = await newRecord(t)
    expect([status, made.findings]).toEqual([201, []])
    expect((await chartOf(t)).findings).toEqual([])
    await t.post('/patients/u-pat03/findings', { recordId: made.id, findings: [caries] })
    expect(t.rows('SELECT clinical_record_id FROM tooth_condition WHERE clinical_record_id = ?', made.id)).toHaveLength(1)
  })

  it('rolls back: when a finding or its trail fails, the record in use is still the one before', async () => {
    for (const table of ['tooth_condition', 'clinical_entry_log']) {
      const t = api()
      t.breakWritesTo(table)
      expect((await newRecord(t, [caries]))[0]).toBe(500)
      expect((await chartOf(t)).record).toMatchObject({ id: OLD, inUse: true })
    }
  })

  it('is refused when it is not the last record that it takes over from, or a finding is not right', async () => {
    const t = api()
    expect(code(await newRecord(t, [{ ...caries, surfaces: 'DOM' }]))).toEqual([422, 'FINDING_SURFACES_INVALID', 'findings.0.surfaces'])
    expect(code(await newRecord(t, [], null))).toEqual([409, 'RECORD_NOT_IN_USE', 'replaces'])
    expect((await newRecord(t))[0]).toBe(201)
    expect(code(await newRecord(t))).toEqual([409, 'RECORD_NOT_IN_USE', 'replaces'])
    expect(code(await newRecord(t, [], null, 'u-nobody'))).toEqual([404, 'NOT_FOUND', undefined])
    expect(recordsOf(t, 'u-pat03')).toHaveLength(2)
  })
})

describe('an older record is only read', () => {
  it('takes no finding, no correction and no mark of a mistake', async () => {
    const t = api()
    await newRecord(t)
    const before = t.rows('SELECT * FROM tooth_condition ORDER BY id')
    expect(code(await t.post('/patients/u-pat03/findings', { recordId: OLD, findings: [caries] }))).toEqual([409, 'RECORD_NOT_IN_USE', 'recordId'])
    expect(code(await t.post('/findings/tc-08/corrections', { ...caries, toothCode: '38' }))).toEqual([409, 'RECORD_NOT_IN_USE', undefined])
    expect(code(await t.post('/findings/tc-08/entered-in-error'))).toEqual([409, 'RECORD_NOT_IN_USE', undefined])
    expect(t.rows('SELECT * FROM tooth_condition ORDER BY id')).toEqual(before)
  })

  it('is only shown for its own patient', async () => {
    expect((await api().get('/patients/u-pat01/chart?record=cr-pp-03'))[0]).toBe(404)
  })

  it('its plans take nothing new, and a new service opens one in the record in use', async () => {
    const t = api()
    const [, record] = await newRecord(t, [caries])
    const service = { serviceCategoryId: 'sc-01' }
    expect(code(await t.post('/plans/tp-03/procedures', service))).toEqual([409, 'RECORD_NOT_IN_USE', undefined])
    expect(code(await t.post('/plans/tp-03/procedure-batches', { procedures: [service] }))).toEqual([409, 'RECORD_NOT_IN_USE', undefined])

    const [status, added] = await t.post('/patients/u-pat03/procedure-batches', { newPlan, procedures: [service] })
    expect([status, added.planCreated]).toEqual([201, true])
    const [, { plans }] = await t.get('/plans?personId=u-pat03')
    expect(plans.map((p: any) => [p.id, p.record.id, p.record.inUse])).toEqual(expect.arrayContaining([[added.planId, record.id, true], ['tp-03', OLD, false]]))
    // The next one joins it, though the older plan is the one under way.
    expect((await t.post('/patients/u-pat03/procedure-batches', { newPlan, procedures: [service] }))[1]).toMatchObject({ planId: added.planId, planCreated: false })
    // "Hôm nay" leads to it as well.
    const [, today] = await t.get('/desk/today')
    expect(today.visits.find((v: any) => v.personId === 'u-pat03').plan.id).toBe(added.planId)
  })

  it('a service is for a finding of the record its plan was made in', async () => {
    const t = api()
    const [, record] = await newRecord(t, [caries])
    const onOld = { ...filling, teeth: [{ toothCode: '37', surfaces: 'MO', addressesConditionIds: ['tc-08'] }] }
    expect(code(await t.post('/patients/u-pat03/procedure-batches', { newPlan, procedures: [onOld] }))).toEqual([422, 'FINDING_OTHER_RECORD', 'addressesConditionIds'])
    expect(code(await t.post('/procedures/pr-08/teeth', { toothCode: '36', addressesConditionIds: [record.findings[0].id] }))).toEqual([422, 'FINDING_OTHER_RECORD', 'addressesConditionIds'])
  })
})

describe('work of an older plan', () => {
  /** Both sessions of the crown on 36, planned for the caries of the old record. The root canal there comes first. */
  const finish = async (t: ManagerApi) => {
    for (const item of ['pr-07', 'pr-08', 'pr-08']) expect((await t.post(`/procedures/${item}/session-records`, { performedBy: 'st-doc01', progressNote: 'Done.' }))[0]).toBe(201)
  }

  it('goes on to its end, and is drawn on the record in use', async () => {
    const t = api()
    const [, record] = await newRecord(t, [caries, { ...caries, toothCode: '37' }])
    const was = t.rows('SELECT * FROM tooth_condition WHERE clinical_record_id = ? ORDER BY id', OLD)
    await finish(t)

    const chart = await chartOf(t)
    expect(chart.record.id).toBe(record.id)
    // The same caries found again is what it treated; the one next to it is not.
    expect(lines(chart)).toEqual(expect.arrayContaining([['36', 'Caries', 'Resolved'], ['36', 'RootCanalTreated', 'Active'], ['36', 'Crown', 'Active'], ['37', 'Caries', 'Active']]))
    expect(chart.procedures.filter((p: any) => p.onRecord).map((p: any) => p.id).sort()).toEqual(['pr-07', 'pr-08'])
    expect(t.rows('SELECT * FROM tooth_condition WHERE clinical_record_id = ? ORDER BY id', OLD)).toEqual(was)
  })

  it('caries found again waits, as it always has, for the crown after the root canal', async () => {
    const t = api()
    await newRecord(t, [caries])
    await t.post('/procedures/pr-07/session-records', { performedBy: 'st-doc01', progressNote: 'Done.' })
    expect(lines(await chartOf(t))).toEqual([['36', 'Caries', 'Active'], ['36', 'RootCanalTreated', 'Active']])
  })

  it('the doctor says what is over of the record in use: the chart names it, on either record', async () => {
    const t = api()
    await newRecord(t, [caries])
    const chart = await chartOf(t)
    const found = chart.findings.find((f: any) => f.conditionType === 'Caries').id
    const treats = (c: any) => c.procedureTeeth.filter((x: any) => ['pr-07', 'pr-08'].includes(x.procedureId)).map((x: any) => [x.procedureId, x.addressesConditionIds, x.treatsIds, x.takesTooth]).sort()
    expect(treats(chart)).toEqual([['pr-07', ['tc-07'], [found], false], ['pr-08', ['tc-07'], [found], false]])
    expect(treats((await t.get(`/patients/u-pat03/chart?record=${OLD}`))[1])).toEqual(treats(chart))

    const done = (treated: string[]) => t.post('/procedures/pr-07/session-records', { performedBy: 'st-doc01', progressNote: 'Done.', treated })
    expect(code(await done(['tc-07']))).toEqual([422, 'REFERENCED_ROW_MISSING', 'treated'])
    expect((await done([found]))[0]).toBe(201)
    expect(lines(await chartOf(t))).toEqual([['36', 'Caries', 'Resolved'], ['36', 'RootCanalTreated', 'Active']])
    // Over, it is not asked about again by the crown, which is still to be made.
    expect(treats(await chartOf(t))).toEqual([['pr-07', ['tc-07'], [], false], ['pr-08', ['tc-07'], [], false]])
  })

  it('on a tooth found sound, only what it leaves is drawn', async () => {
    const t = api()
    await newRecord(t)
    await finish(t)
    expect(lines(await chartOf(t))).toEqual([['36', 'RootCanalTreated', 'Active'], ['36', 'Crown', 'Active']])
  })
})

describe('back after a long time', () => {
  const YEAR = 365 * 24 * 3600 * 1000
  const arrive = (t: ManagerApi, at: string, status = 'Waiting') =>
    t.db.sqlite.prepare(`INSERT INTO visit (id, person_id, source, arrived_at, reason, status, opened_by, closed_at, closed_by) VALUES (?, 'u-doc03', 'WalkIn', ?, 'Checkup', ?, 'u-rec01', ?, ?)`)
      .run(at, at, status, status === 'Waiting' ? null : at, status === 'Waiting' ? null : 'u-rec01')

  it('says so until there is a new exam, on the record in use only', async () => {
    const clock = FixedClock(TEST_NOW)
    const t = api({ clock })
    const away = async (record = '') => (await chartOf(t, record, 'u-doc03')).away
    expect(await away()).toBeNull()

    clock.advance(3 * YEAR)
    // Nobody has come yet, or only somebody who left again.
    arrive(t, '2029-09-01T02:00:00.000Z', 'LeftWithoutBeingSeen')
    expect(await away()).toBeNull()
    arrive(t, '2029-09-03T02:00:00.000Z')
    expect(await away()).toEqual({ years: 3, lastHere: '2026-04-11' })

    await newRecord(t, [], 'cr-pp-06', 'u-doc03')
    expect(await away()).toBeNull()
    expect(await away('cr-pp-06')).toBeNull()
  })

  it('writing on the old one after all is an exam too', async () => {
    const clock = FixedClock(TEST_NOW)
    const t = api({ clock })
    clock.advance(3 * YEAR)
    arrive(t, '2029-09-03T02:00:00.000Z')
    await t.post('/patients/u-doc03/findings', { recordId: 'cr-pp-06', findings: [caries] })
    expect((await chartOf(t, '', 'u-doc03')).away).toBeNull()
  })
})
