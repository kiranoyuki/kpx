import { describe, expect, it } from 'vitest'

import type { ChartFinding, ChartProcedure, ChartProcedureTooth, PatientChart } from '../src/features/clinical/api'
import { carried, earlier, itemsFor, itemsOn, teethInPlans, toCheck, toothLook, unplanned, waitsAgain } from '../src/features/clinical/teeth'

const finding = (over: Partial<ChartFinding> = {}): ChartFinding => ({
  id: 'f1', toothCode: '26', surfaces: 'O', conditionType: 'Caries', conditionName: 'Răng sâu', layer: 'Care', usualWork: 'Filling', status: 'Active', decayLevel: null, grade: null, severity: null, note: null,
  observedById: 'u-doc01', observedByName: 'Minh', observedByRole: 'Doctor', observedAt: '2026-09-04T03:00:00.000Z', replacesId: null, lastEntry: null, ...over,
})
const item = (id: string, status: string, planStatus = 'Active'): ChartProcedure => ({
  id, planId: 'p', onRecord: true, planTitle: 'Plan', planStatus, sequence: 1, service: 'Filling', serviceVi: null, material: null, area: null, quantity: 1, toothScope: 'SingleTooth', leavesSomething: true, usualWork: 'Filling', status, plannedSessions: 1, linkable: true, unlinkable: true, sessions: [], materials: [],
})
const link = (procedureId: string, addressesConditionId: string | null, toothCode = '26'): ChartProcedureTooth => ({
  id: `l-${procedureId}`, procedureId, toothCode, surfaces: null, addressesConditionId, role: null, service: 'Filling', procedureStatus: '', planned: true,
})
const chart = (findings: ChartFinding[], procedures: ChartProcedure[] = [], procedureTeeth: ChartProcedureTooth[] = []): PatientChart => ({
  personId: 'u', patientId: 'pp', patientName: 'Ngọc', openVisit: null, record: null, records: [], away: null, findings, procedures, procedureTeeth,
})
const missing = (c: PatientChart) => unplanned(c).map((f) => f.id)

describe('what no plan covers yet', () => {
  it('a problem with no item, but not one only watched or noted, treated, mistaken or already restored', () => {
    expect(missing(chart([
      finding(), finding({ id: 'watched', status: 'Monitoring' }), finding({ id: 'treated', status: 'Resolved' }), finding({ id: 'wrong', status: 'EnteredInError' }),
      finding({ id: 'filled', conditionType: 'FilledHere', layer: 'Fixed' }), finding({ id: 'gone', conditionType: 'Missing', layer: 'Gone', surfaces: null }),
      finding({ id: 'leans', conditionType: 'TiltedBuccal', layer: 'Note', surfaces: null }), finding({ id: 'attention', conditionType: 'Attention', layer: 'Watch', surfaces: null }),
    ]))).toEqual(['f1'])
  })

  it('an item covers the finding it names, or any on its tooth when it names none', () => {
    expect(missing(chart([finding()], [item('a', 'Accepted')], [link('a', 'f1')]))).toEqual([])
    expect(missing(chart([finding()], [item('a', 'Accepted')], [link('a', null)]))).toEqual([])
    expect(missing(chart([finding()], [item('a', 'Accepted')], [link('a', 'another')]))).toEqual(['f1'])
    expect(missing(chart([finding()], [item('a', 'Accepted')], [link('a', null, '27')]))).toEqual(['f1'])
  })

  it('a skipped item or a cancelled plan covers nothing; a declined item still stands in an open plan', () => {
    expect(missing(chart([finding()], [item('a', 'Skipped')], [link('a', 'f1')]))).toEqual(['f1'])
    expect(missing(chart([finding()], [item('a', 'Accepted', 'Cancelled')], [link('a', 'f1')]))).toEqual(['f1'])
    expect(missing(chart([finding()], [item('a', 'Declined')], [link('a', 'f1')]))).toEqual([])
    expect(missing(chart([finding()], [item('a', 'Declined', 'Completed')], [link('a', 'f1')]))).toEqual(['f1'])
  })

  it('a deleted item leaves the tooth, and its condition waits again unless something else is for it', () => {
    const [one, two] = [item('a', 'Accepted'), item('b', 'Proposed')]
    expect(waitsAgain(chart([finding()], [one], [link('a', 'f1')]), 'a')).toEqual(['26'])
    expect(waitsAgain(chart([finding()], [one, two], [link('a', 'f1'), link('b', 'f1')]), 'a')).toEqual([])
    expect(waitsAgain(chart([finding(), finding({ id: 'other', toothCode: '27' })], [one], [link('a', 'f1')]), 'a')).toEqual(['26'])

    const on = (...items: ChartProcedure[]) => itemsOn(chart([], items, items.map((i) => link(i.id, null))), '26').map((p) => p.id)
    expect(on(item('deleted', 'Skipped'), item('cancelled', 'Skipped', 'Cancelled'), item('refused', 'Declined'))).toEqual(['cancelled', 'refused'])
  })

  it('a scaling covers the plaque as well as the tartar it names; a filling does not cover a second cavity', () => {
    const [tartar, plaque, cavity] = [finding({ id: 't', usualWork: 'Scaling', surfaces: null }), finding({ id: 'p', usualWork: 'Scaling', surfaces: null }), finding({ id: 'c', surfaces: 'B' })]
    const scaling = { ...item('s', 'Proposed'), usualWork: 'Scaling', leavesSomething: false }
    expect(missing(chart([finding(), tartar, plaque], [scaling], [link('s', 't')]))).toEqual(['f1'])
    expect(missing(chart([finding(), cavity], [item('a', 'Accepted')], [link('a', 'f1')]))).toEqual(['c'])
  })

  it('a filling chosen for a loose tooth does not cover the wear beside it', () => {
    const [worn, loose] = [finding({ id: 'worn', surfaces: null }), finding({ id: 'loose', surfaces: null, usualWork: null })]
    expect(missing(chart([worn, loose], [item('a', 'Accepted')], [link('a', 'loose')]))).toEqual(['worn'])
    expect(missing(chart([worn, loose], [item('a', 'Accepted')], [link('a', 'worn')]))).toEqual(['loose'])
  })

  it('a film on the tooth covers nothing', () => {
    expect(missing(chart([finding()], [{ ...item('film', 'Accepted'), usualWork: null, leavesSomething: false }], [link('film', null)]))).toEqual(['f1'])
  })

  it('a tooth has a service when any open plan has one on it, done or not', () => {
    const items = [item('a', 'Accepted'), { ...item('b', 'Completed'), planId: 'q' }, item('no', 'Declined'), item('deleted', 'Skipped'), item('ended', 'Completed', 'Completed')]
    const on = [link('a', null, '26'), link('b', null, '36'), link('no', null, '11'), link('deleted', null, '12'), link('ended', null, '13')]
    expect([...teethInPlans(chart([], items, on))]).toEqual(['26', '36'])
  })

  it('finished work on the tooth does not cover a new problem it never named', () => {
    expect(itemsFor(chart([finding()], [item('a', 'Completed')], [link('a', null)]), finding())).toEqual([])
  })
})

describe('how a tooth is drawn', () => {
  it('red while it needs work, and no longer once everything planned against it is done', () => {
    const done = item('a', 'Completed')
    expect(toothLook(chart([finding()], [done, item('b', 'Accepted')], [link('a', 'f1'), link('b', 'f1')]), '26')).toBe('k-care')
    expect(toothLook(chart([finding()], [done], [link('a', 'f1')]), '26')).toBe('k-fixed')
  })

  it('watched, missing, replaced, and nothing recorded', () => {
    const gone = finding({ conditionType: 'Missing', layer: 'Gone', surfaces: null })
    expect(toothLook(chart([finding({ status: 'Monitoring' })]), '26')).toBe('k-watch')
    expect(toothLook(chart([gone]), '26')).toBe('k-gone')
    expect(toothLook(chart([gone, finding({ id: 'i', conditionType: 'Implant', layer: 'Fixed' })]), '26')).toBe('k-fixed')
    expect(toothLook(chart([finding()]), '27')).toBe('')
    expect(toothLook(chart([finding({ conditionType: 'TiltedBuccal', layer: 'Note', surfaces: null })]), '26')).toBe('k-noted')
    expect(toothLook(chart([finding({ conditionType: 'Attention', layer: 'Watch', surfaces: null })]), '26')).toBe('k-watch')
  })
})

describe('a finding corrected after work was planned for it', () => {
  const old = finding({ id: 'old', status: 'Replaced' })
  const now = (over: Partial<ChartFinding> = {}) => finding({ id: 'new', replacesId: 'old', ...over })
  const planned = (f: ChartFinding, status = 'Accepted') => chart([old, f], [item('crown', status)], [link('crown', 'old')])

  it('is still covered by that item, wherever it is now', () => {
    expect(missing(planned(now({ toothCode: '27' })))).toEqual([])
    expect(itemsFor(planned(now({ toothCode: '27' })), now({ toothCode: '27' })).map((p) => p.id)).toEqual(['crown'])
  })

  it('asks for the item to be checked when the tooth, condition or surfaces differ', () => {
    for (const over of [{ toothCode: '27' }, { conditionType: 'Fracture' }, { surfaces: 'MO' }]) {
      expect(toCheck(planned(now(over)), 'crown')).toMatchObject({ linkId: 'l-crown', was: { id: 'old' }, now: { id: 'new' } })
    }
  })

  it('does not ask when only the note differs, it was corrected back, or the item is over', () => {
    expect(toCheck(planned(now({ note: 'x' })), 'crown')).toBeUndefined()
    const back = chart([old, now({ status: 'Replaced', surfaces: 'MO' }), finding({ id: 'back', replacesId: 'new' })], [item('crown', 'Accepted')], [link('crown', 'old')])
    expect(toCheck(back, 'crown')).toBeUndefined()
    expect(earlier(back, finding({ id: 'back', replacesId: 'new' })).map((f) => f.id)).toEqual(['new', 'old'])
    for (const status of ['Completed', 'Skipped', 'Declined']) expect(toCheck(planned(now({ toothCode: '27' }), status), 'crown')).toBeUndefined()
  })

  it('work finished for the old entry does not count as treating the corrected one', () => {
    expect(missing(planned(now({ surfaces: 'MO' }), 'Completed'))).toEqual(['new'])
  })

  it('surfaces go along to another tooth, O at the back being I in front', () => {
    expect(carried('MO', { validSurfaces: 'MIDBL' })).toBe('MI')
    expect(carried('ID', { validSurfaces: 'MODBL' })).toBe('OD')
  })
})
