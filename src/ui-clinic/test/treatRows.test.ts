import { describe, expect, it } from 'vitest'

import type { ChartFinding, ChartProcedure, PatientChart } from '../src/features/clinical/api'
import type { Service } from '../src/features/planning/services'
import { leaderOf, saysEnough } from '../src/features/treatment/quickAdd'
import { treatTeeth } from '../src/features/treatment/rows'
import type { PlanItem, PlanPageData, StaffPerson } from '../src/shared/desk/api'

const TODAY = '2026-12-31'
const finding = (id: string, toothCode: string, over: Partial<ChartFinding> = {}) => ({
  id, toothCode, surfaces: null, conditionType: 'Pulpitis', conditionName: id, layer: 'Care', status: 'Active', observedAt: '2026-12-01T03:00:00.000Z', replacesId: null, ...over,
}) as ChartFinding
const tartar = (id: string, toothCode: string, over: Partial<ChartFinding> = {}) => finding(id, toothCode, { conditionType: 'Calculus', ...over })

interface Made { id: string; status?: string; on?: Array<[string, string | null]>; doneAt?: string }
const codesOf = (m: Made) => [...new Set((m.on ?? []).map(([code]) => code))]
/** A plan with these services, and the chart that has the same. */
function patient(findings: ChartFinding[], made: Made[], plan: { status?: string; inUse?: boolean } = {}) {
  const of = { id: 'p', status: plan.status ?? 'Active', record: { id: 'cr', openedAt: '', inUse: plan.inUse ?? true } }
  const chart = {
    findings,
    procedureTeeth: made.flatMap((m) => codesOf(m).map((toothCode) => ({ id: `${m.id}-${toothCode}`, procedureId: m.id, toothCode, surfaces: null, addressesConditionId: (m.on ?? []).find(([code]) => code === toothCode)?.[1] ?? null }))),
    procedures: plan.inUse === false ? [] : made.map((m) => ({ id: m.id, planId: 'p', planStatus: of.status, status: m.status ?? 'Proposed', sessions: m.doneAt === undefined ? [] : [{ status: 'Completed', completedAt: m.doneAt }] }) as unknown as ChartProcedure),
  } as unknown as PatientChart
  const page = { ...of, procedures: made.map((m) => ({ id: m.id, status: m.status ?? 'Proposed', teeth: codesOf(m).map((toothCode) => ({ toothCode })) }) as PlanItem) } as PlanPageData
  return (withMistakes = false) => treatTeeth(chart, [page], withMistakes, TODAY)
}
/** Each row as "tooth: conditions | services with their buttons | services shown at another tooth", with a * where it waits. */
const said = (teeth: ReturnType<typeof treatTeeth>) => teeth.map(({ tooth, rows }) => [tooth ?? 'mouth', ...rows.map((r) => [r.findings.map((f) => f.id).join('+') + (r.waits ? '*' : ''), r.works.map((w) => w.item.id).join(' '), r.shared.map((w) => `${w.item.id}@${w.at}`).join(' ')].join(' | '))])
const flat = (teeth: ReturnType<typeof treatTeeth>) => teeth.flatMap((x) => x.rows).map((r) => ({ key: r.key, tooth: r.tooth, works: r.works.map((w) => w.item.id).join(' '), stands: r.stands }))

describe('the teeth and their services', () => {
  it('a tooth is there once, with a row for each of its conditions', () => {
    const rows = patient([finding('decay', '36', { surfaces: 'O' }), finding('crack', '11'), finding('nerve', '36')], [{ id: 'root', on: [['36', 'nerve']] }])()
    expect(said(rows)).toEqual([['11', 'crack* |  | '], ['36', 'decay* |  | ', 'nerve | root | ']])
  })

  it('the same condition on two teeth is never one row, whatever it is', () => {
    const plaque = finding('p', '16', { conditionType: 'Plaque' })
    expect(said(patient([tartar('a', '31'), tartar('b', '16'), plaque], [])())).toEqual([['16', 'b* |  | ', 'p* |  | '], ['31', 'a* |  | ']])
  })

  it('one service for several teeth is said at each of them, with its buttons once', () => {
    const teeth = [tartar('a', '31'), tartar('b', '41'), tartar('c', '11')]
    const scaling: Made = { id: 'scaling', on: [['11', 'c'], ['31', 'a']] }
    expect(said(patient(teeth, [scaling])())).toEqual([['11', 'c | scaling | '], ['41', 'b* |  | '], ['31', 'a |  | scaling@11']])
  })

  it('finished work stays where it was that day, under what it was for, and goes to the end after it', () => {
    const treated = finding('nerve', '36', { status: 'Resolved' })
    const left = finding('canal', '36', { layer: 'Fixed', observedAt: '2026-12-31T04:00:00.000Z' })
    const old = finding('old', '11', { observedAt: '2026-11-01T03:00:00.000Z' })
    const on = (doneAt: string) => patient([treated, left, old], [{ id: 'root', status: 'Completed', on: [['36', 'nerve']], doneAt }])()
    expect(flat(on('2026-12-31T04:00:00.000Z')).map((r) => [r.key, r.works, r.stands])).toEqual([['nerve', 'root', 'Open'], ['old', '', 'Open']])
    expect(flat(on('2026-12-30T04:00:00.000Z')).map((r) => [r.key, r.works, r.stands])).toEqual([['old', '', 'Open'], ['nerve', 'root', 'Now']])
  })

  it('a service for no condition has a row of its own, on its tooth or for the mouth, and a deleted one has none', () => {
    const made: Made[] = [{ id: 'exam' }, { id: 'film', on: [['36', null]] }, { id: 'bridge', on: [['24', null], ['25', null]] }, { id: 'gone', status: 'Skipped' }]
    const rows = patient([finding('nerve', '36')], made)()
    // The one added last first, before the teeth with a condition.
    expect(said(rows)).toEqual([['24', ' | bridge | '], ['mouth', ' | exam | '], ['36', 'nerve* |  | ', ' | film | ']])
  })

  it('an older record brings only what is left to do; a closed plan nothing of its own', () => {
    const made: Made[] = [{ id: 'todo', status: 'Accepted' }, { id: 'done', status: 'Completed' }]
    expect(flat(patient([], made, { inUse: false })()).map((r) => r.key)).toEqual(['todo'])
    expect(patient([], made, { status: 'Completed' })()).toEqual([])
  })

  it('a mistake is only there when asked for, and what was corrected never', () => {
    const rows = patient([finding('wrong', '36', { status: 'EnteredInError' }), finding('was', '36', { status: 'Replaced' })], [])
    expect(rows()).toEqual([])
    expect(flat(rows(true))).toEqual([{ key: 'wrong', tooth: '36', works: '', stands: 'Past' }])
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
