import { describe, expect, it } from 'vitest'

import type { ChartFinding, ConditionType, PatientChart } from '../src/features/clinical/api'
import { choicesOf } from '../src/features/clinical/conditions'
import { changing, entriesOn, examRows, lineOf, openOn, press, pressAgain, put, tidy, withExam } from '../src/features/clinical/exam'

const type = (value: string, over: Partial<ConditionType> = {}): ConditionType => ({
  value, name: value, badge: value, group: 'Tooth', layer: 'Care', bySurface: false, drawing: null, usualWork: null, searchWords: null, offered: true, ...over,
})
const TYPES = [type('Mobility'), type('Caries', { name: 'Răng sâu', group: 'Surface', bySurface: true })]
const choice = (key: string) => {
  const found = choicesOf(TYPES).find((c) => c.key === key)
  if (found === undefined) throw new Error(key)
  return found
}
const [mobility, caries, s2, s3] = [choice('Mobility'), choice('Caries'), choice('Caries-2'), choice('Caries-3')]
const back = { code: '17', validSurfaces: 'MODBL' as const }
const said = (lines: readonly ChartFinding[]) => lines.map((f) => [f.toothCode, f.conditionType, f.surfaces, f.decayLevel, f.grade])

describe('pressing a tooth in an exam', () => {
  it('puts the condition on that tooth, and takes it off when pressed again', () => {
    const one = press([], mobility, back, null, null)
    expect(said(one)).toEqual([['17', 'Mobility', null, null, null]])
    expect(said(press(one, mobility, { ...back, code: '16' }, null, null))).toHaveLength(2)
    expect(press(one, mobility, back, null, null)).toEqual([])
  })

  it('keeps one line for a tooth, its surfaces in the order they are written', () => {
    const two = press(press([], caries, back, 'O', null), caries, back, 'M', null)
    expect(said(two)).toEqual([['17', 'Caries', 'MO', null, null]])
    expect(press(press(two, caries, back, 'O', null), caries, back, 'M', null)).toEqual([])
  })

  it('S2 goes on the decay already there; another level takes its place, the same one comes off', () => {
    const line = press(press([], caries, back, 'O', null), s2, back, null, null)
    expect(said(line)).toEqual([['17', 'Caries', 'O', 2, null]])
    expect(said(press(line, s3, back, null, null))).toEqual([['17', 'Caries', 'O', 3, null]])
    expect(said(press(line, s3, back, 'O', null))).toEqual([['17', 'Caries', 'O', 3, null]])
    expect(said(press(line, s2, back, null, null))).toEqual([['17', 'Caries', 'O', null, null]])
    expect(press(press([], s2, back, null, null), s2, back, null, null)).toEqual([])
  })

  it('S2 pressed on a surface marks that surface too', () => {
    expect(said(press([], s2, back, 'D', null))).toEqual([['17', 'Caries', 'D', 2, null]])
    expect(said(press(press([], caries, back, 'O', null), s2, back, 'M', null))).toEqual([['17', 'Caries', 'MO', 2, null]])
  })

  it('a new Phân loại changes the line rather than taking it off', () => {
    const graded = press([], mobility, back, null, 1)
    expect(said(press(graded, mobility, back, null, 3))).toEqual([['17', 'Mobility', null, null, 3]])
    expect(press(graded, mobility, back, null, 1)).toEqual([])
  })
})

describe('pressing the list with a tooth chosen', () => {
  it('puts the condition on that tooth, and takes it off when pressed again', () => {
    const one = put([], mobility, back)
    expect(said(one)).toEqual([['17', 'Mobility', null, null, null]])
    expect(put(one, mobility, back)).toEqual([])
  })

  it('a condition on surfaces waits for one, and comes off with all it has', () => {
    expect(put([], caries, back)).toEqual([])
    const two = press(press([], caries, back, 'O', null), caries, back, 'M', null)
    expect(put(two, caries, back)).toEqual([])
  })

  it('S2 says enough by itself, S3 takes its place, and S3 again takes the decay off', () => {
    const line = put(press([], caries, back, 'O', null), s2, back)
    expect(said(line)).toEqual([['17', 'Caries', 'O', 2, null]])
    expect(said(put(line, caries, back))).toEqual(said(line))
    expect(said(put(line, s3, back))).toEqual([['17', 'Caries', 'O', 3, null]])
    expect(put(put(line, s3, back), s3, back)).toEqual([])
  })

  it('the list shows what this tooth has, not its neighbour', () => {
    const lines = put(put([], mobility, back), s2, { ...back, code: '16' })
    expect([...entriesOn(lines, '17')]).toEqual(['Mobility'])
    expect([...entriesOn(lines, '16')]).toEqual(['Caries-2'])
  })
})

describe('the chart during an exam', () => {
  const decay = type('Caries', { name: 'Răng sâu', bySurface: true })
  const onRecord: ChartFinding = { ...lineOf('old', '17', decay), surfaces: 'O', decayLevel: 2, grade: 1 }
  const chart = (over: Partial<PatientChart> = {}): PatientChart => ({ personId: 'u', patientId: 'p', patientName: 'Ngọc', openVisit: null, record: null, records: [], away: null, findings: [onRecord], procedures: [], procedureTeeth: [], ...over })
  const found = press([], caries, back, 'M', null)

  it('shows a condition found again as the one line it will be', () => {
    expect(said(withExam(chart(), found, [back]).findings)).toEqual([['17', 'Caries', 'MO', 2, 1]])
    expect(said(withExam(chart(), press([], mobility, back, null, null), [back]).findings)).toHaveLength(2)
  })

  it('keeps what was treated, or marked as a mistake, apart from the new line', () => {
    const treated = chart({
      procedures: [{ id: 'filling', planId: 'x', onRecord: true, planTitle: 'Plan', planStatus: 'Active', sequence: 1, service: 'Filling', serviceVi: null, material: null, area: null, quantity: 1, toothScope: 'SingleTooth', leavesSomething: true, usualWork: 'Filling', status: 'Completed', plannedSessions: 1, linkable: false, unlinkable: false, sessions: [], materials: [] }],
      procedureTeeth: [{ id: 'l', procedureId: 'filling', toothCode: '17', surfaces: 'O', addressesConditionId: 'old', role: null, service: 'Filling', procedureStatus: 'Completed', planned: true }],
    })
    expect(withExam(treated, found, [back]).findings.map((f) => f.id)).toEqual(['old', '17-Caries'])
    expect(withExam(chart({ findings: [{ ...onRecord, status: 'EnteredInError' }] }), found, [back]).findings).toHaveLength(2)
  })
})

describe('changing what is on record', () => {
  const onRecord = (type: ConditionType, over: Partial<ChartFinding> = {}): ChartFinding => ({ ...lineOf(`f-${type.value}`, '17', type), ...over })
  const decay = onRecord(caries.type, { surfaces: 'O' })
  const loose = onRecord(mobility.type, { grade: 1, note: 'Since May' })
  const chart: PatientChart = { personId: 'u', patientId: 'p', patientName: 'Ngọc', openVisit: null, record: null, records: [], away: null, findings: [decay, loose], procedures: [], procedureTeeth: [] }

  it('starts from what is there, and is one row with it', () => {
    const lines = pressAgain(decay, [], s2, back, 'D', null) ?? []
    expect(lines.map((f) => f.replacesId)).toEqual(['f-Caries'])
    expect(said(lines)).toEqual([['17', 'Caries', 'OD', 2, null]])
    expect(examRows(chart, lines, [back]).map((r) => [r.now.id, r.now.surfaces, r.line !== undefined])).toEqual([['f-Caries', 'OD', true], ['f-Mobility', null, false]])
    expect(said(withExam(chart, lines, [back]).findings)).toEqual([['17', 'Caries', 'OD', 2, null], ['17', 'Mobility', null, null, 1]])
  })

  it('S2 pressed again changes back, and a line changed back is no change', () => {
    const lines = pressAgain(decay, [], s2, back, null, null) ?? []
    expect(tidy(chart, lines)).toEqual(lines)
    expect(tidy(chart, pressAgain(decay, lines, s2, back, null, null) ?? [])).toEqual([])
    expect(tidy(chart, [{ ...changing(loose), note: 'Since May ' }])).toHaveLength(1)
  })

  it('never takes a condition off the record', () => {
    expect(pressAgain(loose, [], mobility, back, null, null)).toBeUndefined()
    expect(pressAgain(decay, [], caries, back, 'O', null)).toBeUndefined()
    expect(said(pressAgain(loose, [], mobility, back, null, 3) ?? [])).toEqual([['17', 'Mobility', null, null, 3]])
  })

  it('a condition on another tooth, or one that is not on the tooth any more, is not the same line', () => {
    expect(openOn(chart, { toothCode: '17', conditionType: 'Caries' })).toBe(decay)
    expect(openOn(chart, { toothCode: '16', conditionType: 'Caries' })).toBeUndefined()
    expect(openOn({ ...chart, findings: [{ ...decay, status: 'Resolved' }] }, decay)).toBeUndefined()
  })
})
