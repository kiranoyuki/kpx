/**
 * The clinic's own 294 services: the list itself, and planning one of each kind.
 *
 * Seed facts relied on: `u-pat03` has the active plan `tp-03`, decay `tc-08` on
 * 37 with no work left to do for it, and nothing recorded on 24 to 27.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds } from '../../shared/ids.js'
import { TEST_NOW, createTestApi, type TestApi } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { correctFinding } from '../clinical/correct-finding.js'
import { getPatientChart } from '../clinical/get-chart.js'
import { recordFindings } from '../clinical/record-findings.js'
import { recordSession } from '../clinical/record-session.js'
import { acceptProcedures } from './accept-procedures.js'
import { getPlanDetail, getPlanningOptions } from './get-plans.js'
import { moveProcedure } from './move-procedure.js'
import { planningRoutes } from './planning.routes.js'
import { proposeProcedure, type ProposeProcedureInput } from './propose-procedure.js'

const open: Array<{ close: () => unknown }> = []
afterEach(async () => {
  for (const one of open.splice(0)) await one.close()
})
function setup() {
  const db = createTestDatabase()
  open.push(db)
  return { db, deps: { tx: db.tx, clock: FixedClock(TEST_NOW), ids: SeqIds('new'), actingUserId: 'u-doc01' } }
}
type Deps = ReturnType<typeof setup>['deps']
const propose = (deps: Deps, code: string, more: Partial<ProposeProcedureInput> = {}) =>
  proposeProcedure({ ...deps, input: { planId: 'tp-03', serviceCategoryId: code.toLowerCase(), materialOptionId: null, plannedSessions: 1, doctorNote: null, ...more } })
const finish = (deps: Deps, procedureId: string) => {
  acceptProcedures({ ...deps, input: { planId: 'tp-03', procedureIds: [procedureId], note: null } })
  recordSession({ ...deps, input: { procedureId, performedBy: null, assistantId: null, progressNote: 'Done.', nextStepNote: null } })
}
const onTooth = (db: TestDatabase, code: string) =>
  (getPatientChart(db.tx, 'u-pat03')?.findings ?? []).filter((f) => f.toothCode === code).map((f) => [f.conditionType, f.status]).sort()
function refusal(fn: () => unknown): { code: string; field: string | undefined } {
  try {
    fn()
  } catch (error) {
    if (AppError.is(error)) return { code: error.code, field: error.field }
    throw error
  }
  throw new Error('expected a refusal, but the command succeeded')
}

describe('the list', () => {
  const all = (db: TestDatabase, sql: string) => db.sqlite.prepare(sql).all()

  it('has all 294, each with its number; the two the lab no longer makes are not offered', () => {
    const { db } = setup()
    expect(all(db, 'SELECT count(*) AS n, count(DISTINCT code) AS codes FROM service_category WHERE code IS NOT NULL')).toEqual([{ n: 294, codes: 294 }])
    expect(all(db, 'SELECT code FROM service_category WHERE code IS NOT NULL AND is_active = 0 ORDER BY code')).toEqual([{ code: 'DV00132' }, { code: 'SV000326' }])
    const offered = getPlanningOptions(db.tx, FixedClock(TEST_NOW)).services
    expect(offered.filter((s) => s.code !== null)).toHaveLength(292)
    // Of KPX's own nine only the consultation is left.
    expect(offered.filter((s) => s.code === null)).toMatchObject([{ id: 'sc-01', group: 'Exam' }])
  })

  it('every one is in a group, and none has a price yet', () => {
    const { db } = setup()
    expect(all(db, 'SELECT code FROM service_category WHERE code IS NOT NULL AND service_group IS NULL')).toEqual([])
    expect(getPlanningOptions(db.tx, FixedClock(TEST_NOW)).services.filter((s) => s.code !== null && s.unitPriceVnd !== null)).toEqual([])
  })

  it('there is a service for every kind of work a condition can need, and for every cavity', () => {
    const { db } = setup()
    expect(all(db, 'SELECT DISTINCT usual_work FROM condition_type WHERE usual_work NOT IN (SELECT usual_work FROM service_category WHERE is_active = 1 AND usual_work IS NOT NULL)')).toEqual([])
    expect(all(db, "SELECT DISTINCT cavity_class AS c FROM service_category WHERE cavity_class IS NOT NULL ORDER BY c")).toHaveLength(5)
  })
})

describe('where, and how many', () => {
  it('on a jaw or a sextant: which one has to be said', () => {
    const { db, deps } = setup()
    expect(refusal(() => propose(deps, 'DV00057'))).toEqual({ code: 'PROC_AREA_REQUIRED', field: 'area' })
    expect(refusal(() => propose(deps, 'DV00057', { area: 'Upper' }))).toEqual({ code: 'PROC_AREA_INVALID', field: 'area' })
    expect(refusal(() => propose(deps, 'DV00133', { area: 'Sextant1' }))).toEqual({ code: 'PROC_AREA_INVALID', field: 'area' })
    expect(refusal(() => propose(deps, 'DV00049', { area: 'Upper' }))).toEqual({ code: 'PROC_AREA_INVALID', field: 'area' })
    // One area of the mouth: a jaw or a sextant, either will do.
    propose(deps, 'DV00052', { area: 'Lower' })
    const { id } = propose(deps, 'DV00052', { area: 'Sextant4' })
    expect(getPlanDetail(db.tx, FixedClock(TEST_NOW), 'tp-03')?.procedures.find((p) => p.id === id)).toMatchObject({ serviceCode: 'DV00052', area: 'Sextant4', priceVnd: null, teeth: [] })
    expect(getPatientChart(db.tx, 'u-pat03')?.procedures.find((p) => p.id === id)).toMatchObject({ area: 'Sextant4', quantity: 1 })
  })

  it('in pieces: only then is there a quantity, and it is what the price is multiplied by', () => {
    const { db, deps } = setup()
    expect(refusal(() => propose(deps, 'DV00049', { quantity: 2 }))).toEqual({ code: 'PROC_QUANTITY_INVALID', field: 'quantity' })
    db.sqlite.exec("INSERT INTO price_list (id, service_category_id, unit_price, effective_from, set_by) VALUES ('pl-x', 'dv00243', 100000, '2026-01-01', 'u-mgr01')")
    const { id } = propose(deps, 'DV00243', { quantity: 3 })
    expect(getPlanDetail(db.tx, FixedClock(TEST_NOW), 'tp-03')?.procedures.find((p) => p.id === id)).toMatchObject({ quantity: 3, quantityAssumed: false, priceVnd: 300_000 })
  })
})

describe('what they leave on the teeth', () => {
  it('a filling: treated, and filled here', () => {
    const { db, deps } = setup()
    finish(deps, propose(deps, 'DV00065', { teeth: [{ toothCode: '37', surfaces: null, addressesConditionId: 'tc-08' }] }).id)
    expect(onTooth(db, '37')).toEqual([['Caries', 'Resolved'], ['FilledHere', 'Active']])
  })

  it('a temporary filling treats nothing', () => {
    const { db, deps } = setup()
    const [decay] = recordFindings({ ...deps, input: { personId: 'u-pat03', findings: [{ toothCode: '24', surfaces: 'O', conditionType: 'Caries', status: 'Active', decayLevel: 2, grade: null, note: null }] } })
    finish(deps, propose(deps, 'DV00115', { teeth: [{ toothCode: '24', surfaces: null }] }).id)
    expect(decay).toBeDefined()
    expect(onTooth(db, '24')).toEqual([['Caries', 'Active']])
  })

  it('a bridge: an abutment or a pontic, tooth by tooth', () => {
    const { db, deps } = setup()
    recordFindings({ ...deps, input: { personId: 'u-pat03', findings: [{ toothCode: '25', surfaces: null, conditionType: 'Extracted', status: 'Active', decayLevel: null, grade: null, note: null }] } })
    finish(deps, propose(deps, 'DV00169', { teeth: [
      { toothCode: '24', surfaces: null, role: 'Abutment' }, { toothCode: '25', surfaces: null, role: 'Pontic' }, { toothCode: '26', surfaces: null },
    ] }).id)
    expect(onTooth(db, '24')).toEqual([['BridgeAbutment', 'Active']])
    expect(onTooth(db, '25')).toEqual([['BridgePontic', 'Active'], ['Extracted', 'Resolved']])
    expect(onTooth(db, '26')).toEqual([['Bridge', 'Active']])
  })

  it('one scaling for several teeth treats the tartar on each, and the plaque with it', () => {
    const { db, deps } = setup()
    recordFindings({ ...deps, input: { personId: 'u-pat03', findings: [{ toothCode: '25', surfaces: null, conditionType: 'Plaque', status: 'Active', decayLevel: null, grade: null, note: null }] } })
    const tartar = recordFindings({ ...deps, input: { personId: 'u-pat03', findings: ['24', '25'].map((toothCode) => ({ toothCode, surfaces: null, conditionType: 'Calculus', status: 'Active' as const, decayLevel: null, grade: null, note: null })) } })
    finish(deps, propose(deps, 'DV00049', { teeth: tartar.map((f) => ({ toothCode: f.toothCode, surfaces: null, addressesConditionId: f.id })) }).id)
    expect([onTooth(db, '24'), onTooth(db, '25')]).toEqual([[['Calculus', 'Resolved']], [['Calculus', 'Resolved'], ['Plaque', 'Resolved']]])
  })

  it('a bridge keeps its abutments and pontics when a corrected condition moves it', () => {
    const { db, deps } = setup()
    const [gap] = recordFindings({ ...deps, input: { personId: 'u-pat03', findings: [{ toothCode: '25', surfaces: null, conditionType: 'Fracture', status: 'Active', decayLevel: null, grade: null, note: null }] } })
    const { id } = propose(deps, 'DV00169', { teeth: [{ toothCode: '24', surfaces: null, role: 'Abutment' }, { toothCode: '25', surfaces: null, role: 'Pontic', addressesConditionId: gap?.id ?? '' }] })
    correctFinding({ ...deps, input: { findingId: gap?.id ?? '', toothCode: '26', surfaces: null, conditionType: 'Fracture', status: 'Active', decayLevel: null, grade: null, note: null } })
    const moved = moveProcedure({ ...deps, input: { procedureId: id, reason: 'Wrong tooth.' } })
    expect(db.sqlite.prepare('SELECT tooth_code, role FROM procedure_tooth WHERE procedure_id = ? ORDER BY tooth_code').all(moved.id)).toEqual([{ tooth_code: '24', role: 'Abutment' }, { tooth_code: '26', role: 'Pontic' }])
  })
})

describe('over HTTP', () => {
  it('201 with a place, a quantity and a part in a bridge; 422 and 400 name the field', async () => {
    const t: TestApi = createTestApi({ routes: { clinic: [planningRoutes] } })
    open.push(t)
    const post = (payload: Record<string, unknown>) => t.inject({ method: 'POST', url: '/api/clinic/plans/tp-03/procedures', as: t.staffId, payload })
    expect((await post({ serviceCategoryId: 'dv00058', area: 'Sextant2' })).json()).toMatchObject({ area: 'Sextant2', quantity: 1 })
    expect((await post({ serviceCategoryId: 'dv00260', quantity: 4 })).json()).toMatchObject({ area: null, quantity: 4 })
    expect((await post({ serviceCategoryId: 'dv00169', teeth: [{ toothCode: '24', role: 'Abutment' }, { toothCode: '25', role: 'Pontic' }] })).statusCode).toBe(201)
    const missing = await post({ serviceCategoryId: 'dv00058' })
    expect([missing.statusCode, missing.json().error]).toEqual([422, expect.objectContaining({ code: 'PROC_AREA_REQUIRED', field: 'area' })])
    const odd = await post({ serviceCategoryId: 'dv00058', area: 'Middle' })
    expect([odd.statusCode, odd.json().error]).toEqual([400, expect.objectContaining({ field: 'area' })])
  })
})
