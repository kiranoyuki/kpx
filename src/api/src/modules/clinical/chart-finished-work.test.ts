/**
 * Finished work on the tooth chart (`chart-finished-work.ts`).
 *
 * Seed facts relied on: caries `tc-07` on 36 needs both `pr-07` (root canal,
 * session `ps-05` booked) and `pr-08` (crown, 2 sessions). `sc-03` is a filling
 * priced by surface, `sc-04` an extraction; `u-pat03` has an active plan `tp-03`.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds, type Ids } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { acceptProcedures } from '../planning/accept-procedures.js'
import { proposeProcedure } from '../planning/propose-procedure.js'
import { recordDecision } from '../planning/record-decision.js'
import { completeSession } from './complete-session.js'
import { treatedBy, type CurrentFinding } from './domain/finished-work.js'
import { getPatientChart } from './get-chart.js'
import { recordFindings, type FindingInput } from './record-findings.js'
import { recordSession } from './record-session.js'

const open: TestDatabase[] = []

function setup() {
  const db = createTestDatabase()
  open.push(db)
  const deps = { tx: db.tx, clock: FixedClock(TEST_NOW), ids: SeqIds('new'), actingUserId: 'u-doc01' }
  return { db, deps }
}
type Deps = ReturnType<typeof setup>['deps']

afterEach(() => {
  for (const db of open.splice(0)) db.close()
})

const chart = (deps: Deps, finding: Partial<FindingInput>): string =>
  recordFindings({
    ...deps,
    input: { personId: 'u-pat03', findings: [{ toothCode: '26', surfaces: 'O', conditionType: 'Caries', status: 'Active', decayLevel: null, grade: null, note: null, ...finding }] },
  })[0]?.id ?? ''

/** An item on `tp-03`, agreed by the patient. */
function item(deps: Deps, serviceCategoryId: string, tooth: { toothCode: string; surfaces?: string; addressesConditionIds?: string[] }): string {
  const { id } = proposeProcedure({
    ...deps,
    input: {
      planId: 'tp-03', serviceCategoryId, materialOptionId: { 'sc-03': 'mo-fill-std', 'sc-06': 'mo-crown-pfm' }[serviceCategoryId] ?? null, plannedSessions: 1, doctorNote: null,
      teeth: [{ surfaces: null, ...tooth }],
    },
  })
  acceptProcedures({ ...deps, input: { planId: 'tp-03', procedureIds: [id], note: null } })
  return id
}

const finish = (deps: Deps, procedureId: string, ids: Ids = deps.ids, treated?: string[]) =>
  recordSession({ ...deps, ids, input: { procedureId, performedBy: null, assistantId: null, progressNote: 'Done.', nextStepNote: null, treated } })

const refusal = (fn: () => unknown): unknown => {
  try { return fn() } catch (error) { if (AppError.is(error)) return error; throw error }
}

const onTooth = (db: TestDatabase, code: string) =>
  (getPatientChart(db.tx, 'u-pat03')?.findings ?? []).filter((f) => f.toothCode === code).map((f) => [f.conditionType, f.surfaces, f.status])

describe('finished work on the chart', () => {
  it('a filling resolves the caries it was planned against and is charted on the same surfaces', () => {
    const { db, deps } = setup()
    const caries = chart(deps, {})
    finish(deps, item(deps, 'sc-03', { toothCode: '26', addressesConditionIds: [caries] }))

    expect(onTooth(db, '26')).toEqual(expect.arrayContaining([['Caries', 'O', 'Resolved'], ['Filling', 'O', 'Active']]))
    // Rule 127: both changes are on the trail, by whoever the work is recorded for.
    const trail = db.sqlite.prepare("SELECT action, recorded_by FROM clinical_entry_log WHERE entity_type = 'ToothCondition' AND summary LIKE '% on 26 (O): %' ORDER BY action").all()
    expect(trail).toEqual([{ action: 'Created', recorded_by: 'u-doc01' }, { action: 'Updated', recorded_by: 'u-doc01' }])
  })

  it('an item the doctor planned for no finding treats none, and its result is still charted', () => {
    const { db, deps } = setup()
    chart(deps, {})
    chart(deps, { conditionType: 'Sensitivity', surfaces: null, status: 'Monitoring' })
    finish(deps, item(deps, 'sc-03', { toothCode: '26', surfaces: 'MO' }))

    expect(onTooth(db, '26')).toEqual(expect.arrayContaining([['Caries', 'O', 'Active'], ['Sensitivity', null, 'Monitoring'], ['Filling', 'MO', 'Active']]))
  })

  it('a filling chosen for two cavities is charted on the surfaces of both, and treats both', () => {
    const { db, deps } = setup()
    const [back, side] = [chart(deps, { surfaces: 'D' }), chart(deps, { surfaces: 'MO', conditionType: 'Chipped' })]
    finish(deps, item(deps, 'dv00066', { toothCode: '26', addressesConditionIds: [back, side] }))
    expect(onTooth(db, '26')).toEqual(expect.arrayContaining([['Caries', 'D', 'Resolved'], ['Chipped', 'MO', 'Resolved'], ['FilledHere', 'MOD', 'Active']]))
  })

  it('a filling planned for a loose tooth leaves the wear beside it open', () => {
    const { db, deps } = setup()
    chart(deps, { toothCode: '11', conditionType: 'Abrasion', surfaces: null })
    const loose = chart(deps, { toothCode: '11', conditionType: 'Mobility', surfaces: null })
    finish(deps, item(deps, 'dv00066', { toothCode: '11', addressesConditionIds: [loose] }))

    expect(onTooth(db, '11')).toEqual(expect.arrayContaining([['Abrasion', null, 'Active'], ['Mobility', null, 'Resolved'], ['FilledHere', null, 'Active']]))
  })

  it('caries under a root canal and a crown is resolved only when both are done', () => {
    const { db, deps } = setup()
    completeSession({ ...deps, input: { sessionId: 'ps-05', progressNote: null, nextStepNote: null, dictatedBy: null } })
    expect(onTooth(db, '36')).toEqual(expect.arrayContaining([['Caries', 'MOD', 'Active'], ['RootCanalTreated', null, 'Active']]))

    // The first of two crown sessions changes nothing: a half-placed crown is not a crown.
    finish(deps, 'pr-08')
    expect(onTooth(db, '36')).toHaveLength(2)
    finish(deps, 'pr-08')
    expect(onTooth(db, '36')).toEqual(expect.arrayContaining([['Caries', 'MOD', 'Resolved'], ['Crown', null, 'Active']]))
  })

  it('the doctor says what is over: what is left out stays open, and its result is charted all the same', () => {
    const { db, deps } = setup()
    const [worn, loose] = [chart(deps, { toothCode: '11', surfaces: null, conditionType: 'Abrasion' }), chart(deps, { toothCode: '11', surfaces: null, conditionType: 'Mobility' })]
    finish(deps, item(deps, 'dv00066', { toothCode: '11', addressesConditionIds: [worn, loose] }), deps.ids, [worn])
    expect(onTooth(db, '11')).toEqual(expect.arrayContaining([['Abrasion', null, 'Resolved'], ['Mobility', null, 'Active'], ['FilledHere', null, 'Active']]))
    // Found again, what was left open is still the same line, and the next service can end it. What is over is a new problem.
    const again = chart(deps, { toothCode: '11', surfaces: null, conditionType: 'Mobility', note: 'Less than before' })
    chart(deps, { toothCode: '11', surfaces: null, conditionType: 'Abrasion' })
    expect(onTooth(db, '11').filter(([type]) => type !== 'FilledHere').map(([type, , status]) => [type, status]).sort()).toEqual([['Abrasion', 'Active'], ['Abrasion', 'Resolved'], ['Mobility', 'Active'], ['Mobility', 'Replaced']])
    finish(deps, item(deps, 'dv00066', { toothCode: '11', addressesConditionIds: [again] }), deps.ids, [again])
    expect(onTooth(db, '11').some(([type, , status]) => type === 'Mobility' && status === 'Active')).toBe(false)
  })

  it('a gap the doctor keeps open stays, though something stands there; an extraction ends everything whatever is said', () => {
    const { db, deps } = setup()
    const gap = chart(deps, { toothCode: '24', surfaces: null, conditionType: 'Missing' })
    finish(deps, item(deps, 'sc-06', { toothCode: '24', addressesConditionIds: [gap] }), deps.ids, [])
    expect(onTooth(db, '24')).toEqual(expect.arrayContaining([['Missing', null, 'Active']]))

    const caries = chart(deps, {})
    finish(deps, item(deps, 'sc-04', { toothCode: '26', addressesConditionIds: [caries] }), deps.ids, [])
    expect(onTooth(db, '26')).toEqual(expect.arrayContaining([['Caries', 'O', 'Resolved'], ['Missing', null, 'Active']]))
  })

  it('over while other work is still to be done for it, when the doctor says so', () => {
    const { db, deps } = setup()
    completeSession({ ...deps, input: { sessionId: 'ps-05', progressNote: null, nextStepNote: null, dictatedBy: null, treated: ['tc-07'] } })
    expect(onTooth(db, '36')).toEqual(expect.arrayContaining([['Caries', 'MOD', 'Resolved']]))
  })

  it('REFERENCED_ROW_MISSING on treated: a finding it was not for, and nothing is saved', () => {
    const { db, deps } = setup()
    const [caries, other] = [chart(deps, {}), chart(deps, { conditionType: 'Crack', surfaces: null })]
    const filling = item(deps, 'sc-03', { toothCode: '26', addressesConditionIds: [caries] })
    expect(refusal(() => finish(deps, filling, deps.ids, [caries, other]))).toMatchObject({ code: 'REFERENCED_ROW_MISSING', field: 'treated' })
    expect(onTooth(db, '26').map(([, , status]) => status)).toEqual(['Active', 'Active'])
    expect(db.sqlite.prepare('SELECT count(*) AS n FROM procedure_session WHERE procedure_id = ?').get(filling)).toEqual({ n: 0 })
  })

  it('a skipped crown no longer holds the finding back', () => {
    const { db, deps } = setup()
    recordDecision({ ...deps, input: { procedureId: 'pr-08', fromStatus: 'Accepted', toStatus: 'Skipped', reason: 'Later', riskExplained: null, note: null } })
    completeSession({ ...deps, input: { sessionId: 'ps-05', progressNote: null, nextStepNote: null, dictatedBy: null } })
    expect(onTooth(db, '36')).toEqual(expect.arrayContaining([['Caries', 'MOD', 'Resolved']]))
  })

  it('an extraction ends everything on the tooth', () => {
    const { db, deps } = setup()
    chart(deps, {})
    chart(deps, { conditionType: 'Filling', surfaces: 'MO' })
    finish(deps, item(deps, 'sc-04', { toothCode: '26' }))
    expect(onTooth(db, '26')).toEqual(expect.arrayContaining([['Caries', 'O', 'Resolved'], ['Filling', 'MO', 'Resolved'], ['Missing', null, 'Active']]))
  })

  it('a result already charted by hand is not charted twice', () => {
    const { db, deps } = setup()
    chart(deps, { conditionType: 'Filling', surfaces: 'O' })
    finish(deps, item(deps, 'sc-03', { toothCode: '26', surfaces: 'O' }))
    expect(onTooth(db, '26')).toEqual([['Filling', 'O', 'Active']])
  })

  it('rolls back: a chart row that cannot be written leaves the session open and the finding as it was', () => {
    const { db, deps } = setup()
    const filling = item(deps, 'sc-03', { toothCode: '26', addressesConditionIds: [chart(deps, {})] })
    const before = deps.ids
    // Every id is fresh until the finding is resolved; the new chart row then collides with a seeded one.
    const ids: Ids = {
      next: () => (db.sqlite.prepare("SELECT 1 FROM tooth_condition WHERE tooth_code = '26' AND patient_id = 'pp-03' AND status = 'Resolved'").get() === undefined ? before.next() : 'tc-01'),
    }
    expect(() => finish(deps, filling, ids)).toThrow(/UNIQUE|PRIMARY KEY/i)

    expect(onTooth(db, '26')).toEqual([['Caries', 'O', 'Active']])
    expect(db.sqlite.prepare('SELECT count(*) AS n FROM procedure_session WHERE procedure_id = ?').get(filling)).toEqual({ n: 0 })
    expect(db.sqlite.prepare('SELECT status FROM treatment_procedure WHERE id = ?').get(filling)).toEqual({ status: 'Accepted' })
  })
})

describe('treatedBy', () => {
  const on = (id: string, conditionType: string, layer: CurrentFinding['layer'] = 'Care'): CurrentFinding => ({ id, toothCode: '26', surfaces: null, conditionType, layer, status: 'Active' })
  const current = [on('t', 'Calculus'), on('p', 'Plaque'), on('g', 'Missing', 'Gone'), on('f', 'FilledHere', 'Fixed')]
  const treated = (over: string[], { result = null, staying = [] }: { result?: Parameters<typeof treatedBy>[0]['result']; staying?: string[] } = {}) =>
    treatedBy({ result, over: new Set(over), staying: new Set(staying), current }).map((f) => f.id)

  it('takes the findings that are over, one or both, and nothing beside them', () => {
    expect([treated(['t']), treated(['p']), treated(['t', 'p']), treated([])]).toEqual([['t'], ['p'], ['t', 'p'], []])
  })

  it('what is already in the mouth stays, and a gap is over once something stands there, unless it is kept open', () => {
    const crown = { code: 'PorcelainCrown', layer: 'Fixed' } as const
    expect([treated(['f'], { result: crown }), treated(['f'], { result: crown, staying: ['g'] })]).toEqual([['g'], []])
    expect(treated([], { result: { code: 'Extracted', layer: 'Gone' }, staying: ['t'] })).toEqual(['t', 'p', 'g', 'f'])
  })
})
