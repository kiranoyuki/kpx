/**
 * Finished work on the tooth chart (`chart-finished-work.ts`).
 *
 * Seed facts relied on: caries `tc-07` on 36 needs both `pr-07` (root canal,
 * session `ps-05` booked) and `pr-08` (crown, 2 sessions). `sc-03` is a filling
 * priced by surface, `sc-04` an extraction; `u-pat03` has an active plan `tp-03`.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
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
function item(deps: Deps, serviceCategoryId: string, tooth: { toothCode: string; surfaces?: string; addressesConditionId?: string }): string {
  const { id } = proposeProcedure({
    ...deps,
    input: {
      planId: 'tp-03', serviceCategoryId, materialOptionId: serviceCategoryId === 'sc-03' ? 'mo-fill-std' : null, plannedSessions: 1, doctorNote: null,
      teeth: [{ surfaces: null, ...tooth }],
    },
  })
  acceptProcedures({ ...deps, input: { planId: 'tp-03', procedureIds: [id], note: null } })
  return id
}

const finish = (deps: Deps, procedureId: string, ids: Ids = deps.ids) =>
  recordSession({ ...deps, ids, input: { procedureId, performedBy: null, assistantId: null, progressNote: 'Done.', nextStepNote: null } })

const onTooth = (db: TestDatabase, code: string) =>
  (getPatientChart(db.tx, 'u-pat03')?.findings ?? []).filter((f) => f.toothCode === code).map((f) => [f.conditionType, f.surfaces, f.status])

describe('finished work on the chart', () => {
  it('a filling resolves the caries it was planned against and is charted on the same surfaces', () => {
    const { db, deps } = setup()
    const caries = chart(deps, {})
    finish(deps, item(deps, 'sc-03', { toothCode: '26', addressesConditionId: caries }))

    expect(onTooth(db, '26')).toEqual(expect.arrayContaining([['Caries', 'O', 'Resolved'], ['Filling', 'O', 'Active']]))
    // Rule 127: both changes are on the trail, by whoever the work is recorded for.
    const trail = db.sqlite.prepare("SELECT action, recorded_by FROM clinical_entry_log WHERE entity_type = 'ToothCondition' AND summary LIKE '% on 26 (O): %' ORDER BY action").all()
    expect(trail).toEqual([{ action: 'Created', recorded_by: 'u-doc01' }, { action: 'Updated', recorded_by: 'u-doc01' }])
  })

  it('an item that names no finding resolves the open problems on its tooth, not what is only watched or noted', () => {
    const { db, deps } = setup()
    chart(deps, {})
    chart(deps, { conditionType: 'TiltedBuccal', surfaces: null })
    chart(deps, { conditionType: 'Sensitivity', surfaces: null, status: 'Monitoring' })
    finish(deps, item(deps, 'sc-03', { toothCode: '26', surfaces: 'MO' }))

    expect(onTooth(db, '26')).toEqual(expect.arrayContaining([['Caries', 'O', 'Resolved'], ['Sensitivity', null, 'Monitoring'], ['TiltedBuccal', null, 'Active'], ['Filling', 'MO', 'Active']]))
  })

  it('a filling planned for a loose tooth leaves the wear beside it open', () => {
    const { db, deps } = setup()
    chart(deps, { toothCode: '11', conditionType: 'Abrasion', surfaces: null })
    const loose = chart(deps, { toothCode: '11', conditionType: 'Mobility', surfaces: null })
    finish(deps, item(deps, 'dv00066', { toothCode: '11', addressesConditionId: loose }))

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
    const filling = item(deps, 'sc-03', { toothCode: '26', addressesConditionId: chart(deps, {}) })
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
  const caries: CurrentFinding = { id: 'a', toothCode: '26', surfaces: 'O', conditionType: 'Caries', layer: 'Care', status: 'Active', usualWork: 'Filling' }
  const on = (id: string, conditionType: string, usualWork: string | null): CurrentFinding => ({ ...caries, id, surfaces: null, conditionType, usualWork })

  it('a service that leaves nothing behind treats only the finding it names', () => {
    const tooth = { result: null, usualWork: null, current: [caries], stillNeeded: new Set<string>() }
    expect(treatedBy({ ...tooth, addressesConditionId: null })).toEqual([])
    expect(treatedBy({ ...tooth, addressesConditionId: 'a' })).toEqual([caries])
  })

  it('takes what needs the same kind of work along with the finding it names, and nothing else', () => {
    const [tartar, plaque] = [on('t', 'Calculus', 'Scaling'), on('p', 'Plaque', 'Scaling')]
    const current = [caries, tartar, plaque, { ...plaque, id: 'w', status: 'Monitoring' }]
    expect(treatedBy({ result: null, usualWork: 'Scaling', addressesConditionId: 't', current, stillNeeded: new Set() })).toEqual([tartar, plaque])
    // A second cavity on the tooth is not filled by the first one's filling.
    expect(treatedBy({ result: null, usualWork: 'Filling', addressesConditionId: 'a', current: [caries, { ...caries, id: 'b', surfaces: 'B' }], stillNeeded: new Set() })).toEqual([caries])
    // Another item is planned against the plaque, so that one treats it.
    expect(treatedBy({ result: null, usualWork: 'Scaling', addressesConditionId: 't', current, stillNeeded: new Set(['p']) })).toEqual([tartar])
  })
})
