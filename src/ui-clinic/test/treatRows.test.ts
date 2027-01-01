import { describe, expect, it } from 'vitest'

import type { ChartFinding, ChartProcedure, PatientChart } from '../src/features/clinical/api'
import type { Service } from '../src/features/planning/services'
import { leaderOf, saysEnough } from '../src/features/treatment/quickAdd'
import { treatRows } from '../src/features/treatment/rows'
import type { PlanItem, PlanPageData, StaffPerson } from '../src/shared/desk/api'

const TODAY = '2026-12-31'
const finding = (id: string, toothCode: string, over: Partial<ChartFinding> = {}) => ({
  id, toothCode, surfaces: null, conditionType: 'Pulpitis', conditionName: id, layer: 'Care', status: 'Active', observedAt: '2026-12-01T03:00:00.000Z', replacesId: null, ...over,
}) as ChartFinding
const tartar = (id: string, toothCode: string, over: Partial<ChartFinding> = {}) => finding(id, toothCode, { conditionType: 'Calculus', ...over })

interface Made { id: string; status?: string; on?: Array<[string, string | null]>; doneAt?: string }
/** A plan with these services, and the chart that has the same. */
function patient(findings: ChartFinding[], made: Made[], plan: { status?: string; inUse?: boolean } = {}) {
  const of = { id: 'p', status: plan.status ?? 'Active', record: { id: 'cr', openedAt: '', inUse: plan.inUse ?? true } }
  const chart = {
    findings,
    procedureTeeth: made.flatMap((m) => (m.on ?? []).map(([toothCode, addressesConditionId]) => ({ id: `${m.id}-${toothCode}`, procedureId: m.id, toothCode, surfaces: null, addressesConditionIds: addressesConditionId === null ? [] : [addressesConditionId] }))),
    procedures: plan.inUse === false ? [] : made.map((m) => ({ id: m.id, planId: 'p', planStatus: of.status, status: m.status ?? 'Proposed', sessions: m.doneAt === undefined ? [] : [{ status: 'Completed', completedAt: m.doneAt }] }) as unknown as ChartProcedure),
  } as unknown as PatientChart
  const page = { ...of, procedures: made.map((m) => ({ id: m.id, status: m.status ?? 'Proposed', teeth: (m.on ?? []).map(([toothCode]) => ({ toothCode })) }) as PlanItem) } as PlanPageData
  return (withMistakes = false) => treatRows(chart, [page], withMistakes, TODAY).map((r) => ({ key: r.key, teeth: r.teeth.join(' '), works: r.works.map((w) => w.item.id).join(' '), waits: r.waits, stands: r.stands }))
}

describe('the rows of teeth and services', () => {
  it('a condition and its service are one row, two conditions on a tooth are two', () => {
    const rows = patient([finding('decay', '36', { surfaces: 'O' }), finding('nerve', '36')], [{ id: 'root', on: [['36', 'nerve']] }])()
    expect(rows).toEqual([
      { key: 'decay', teeth: '36', works: '', waits: true, stands: 'Open' },
      { key: 'nerve', teeth: '36', works: 'root', waits: false, stands: 'Open' },
    ])
  })

  it('what a finished service did not end stays on its row and waits there', () => {
    const film: Made = { id: 'film', status: 'Completed', on: [['36', 'decay']] }
    expect(patient([finding('decay', '36')], [film])()).toEqual([{ key: 'decay', teeth: '36', works: 'film', waits: true, stands: 'Open' }])
    const scaling: Made = { id: 'scaling', status: 'Completed', on: [['31', 'a'], ['41', 'b']] }
    expect(patient([tartar('a', '31'), tartar('b', '41', { status: 'Resolved' }), tartar('c', '11')], [scaling])().map((r) => [r.teeth, r.works, r.waits])).toEqual([['11', '', true], ['41 31', 'scaling', true]])
  })

  it('one scaling is one row for all its teeth, before it is added as well', () => {
    const teeth = [tartar('a', '31'), tartar('b', '41'), tartar('c', '11')]
    expect(patient(teeth, [])()).toEqual([{ key: 'c', teeth: '11 41 31', works: '', waits: true, stands: 'Open' }])
    const scaling: Made = { id: 'scaling', on: [['11', 'c'], ['31', 'a'], ['41', 'b']] }
    expect(patient(teeth, [scaling])()).toEqual([{ key: 'c', teeth: '11 41 31', works: 'scaling', waits: false, stands: 'Open' }])
  })

  it('finished work stays where it was that day, under what it was for, and goes to the end after it', () => {
    const treated = finding('nerve', '36', { status: 'Resolved' })
    const left = finding('canal', '36', { layer: 'Fixed', observedAt: '2026-12-31T04:00:00.000Z' })
    const old = finding('old', '11', { observedAt: '2026-11-01T03:00:00.000Z' })
    const on = (doneAt: string) => patient([treated, left, old], [{ id: 'root', status: 'Completed', on: [['36', 'nerve']], doneAt }])()
    expect(on('2026-12-31T04:00:00.000Z').map((r) => [r.key, r.works, r.stands])).toEqual([['nerve', 'root', 'Open'], ['old', '', 'Open']])
    expect(on('2026-12-30T04:00:00.000Z').map((r) => [r.key, r.works, r.stands])).toEqual([['old', '', 'Open'], ['nerve', 'root', 'Now']])
  })

  it('a service for no condition has its own row, the last one added first, and a deleted one has none', () => {
    const rows = patient([finding('nerve', '36')], [{ id: 'exam' }, { id: 'film', on: [['36', null]] }, { id: 'gone', status: 'Skipped' }])()
    expect(rows.map((r) => [r.key, r.teeth])).toEqual([['film', '36'], ['exam', ''], ['nerve', '36']])
  })

  it('an older record brings only what is left to do; a closed plan nothing of its own', () => {
    const made: Made[] = [{ id: 'todo', status: 'Accepted' }, { id: 'done', status: 'Completed' }]
    expect(patient([], made, { inUse: false })().map((r) => r.key)).toEqual(['todo'])
    expect(patient([], made, { status: 'Completed' })()).toEqual([])
  })

  it('a mistake is only there when asked for, and what was corrected never', () => {
    const rows = patient([finding('wrong', '36', { status: 'EnteredInError' }), finding('was', '36', { status: 'Replaced' })], [])
    expect(rows()).toEqual([])
    expect(rows(true)).toEqual([{ key: 'wrong', teeth: '36', works: '', waits: false, stands: 'Past' }])
  })
})

describe('a service added with one press', () => {
  const service = (toothScope: string, isSpecial = false) => ({ toothScope, isSpecial }) as Service
  it('needs nothing more to be said', () => {
    expect(saysEnough(service('SingleTooth'), ['36'], undefined)).toBe(true)
    expect(saysEnough(service('FullMouth'), [], undefined)).toBe(true)
    expect(saysEnough(service('SingleTooth'), [], undefined)).toBe(false)
    for (const scope of ['Bridge', 'Arch', 'Sextant', 'Area', 'Quantity']) expect(saysEnough(service(scope), ['36'], undefined)).toBe(false)
    expect(saysEnough(service('SingleTooth', true), ['36'], { justification: null })).toBe(false)
    expect(saysEnough(service('SingleTooth', true), ['36'], { justification: 'For the bone.' })).toBe(true)
  })

  it('makes a plan led by whoever found it, if they still work here', () => {
    const people = [{ userId: 'left', role: 'Doctor', working: false }, { userId: 'nurse', role: 'Assistant', working: true }, { userId: 'one', role: 'Doctor', working: true }, { userId: 'two', role: 'Doctor', working: true }] as StaffPerson[]
    expect(leaderOf(people, { observedById: 'two' })?.userId).toBe('two')
    expect(leaderOf(people, { observedById: 'left' })?.userId).toBe('one')
    expect(leaderOf(people, undefined)?.userId).toBe('one')
  })
})
