/**
 * An exam before it is saved: its lines, and what pressing a tooth does with the
 * condition chosen. A line is new, or changes one on record (`replacesId`).
 */

import type { ChartFinding, ChartTooth, ConditionType, PatientChart } from './api'
import { entryKey, type Choice } from './conditions'
import { flip, isCurrent } from './teeth'

/** A line not saved yet. It is drawn like one on record, so it has the same shape. */
export const lineOf = (id: string, toothCode: string, type: ConditionType): ChartFinding => ({
  id, toothCode, conditionType: type.value, conditionName: type.name, layer: type.layer, usualWork: type.usualWork, surfaces: null, status: 'Active', decayLevel: null, grade: null, severity: null, note: null,
  observedById: '', observedByName: '', observedByRole: 'Doctor', observedAt: '', replacesId: null, lastEntry: null,
})

/**
 * Pressing a tooth, or one of its surfaces, with a condition chosen: it goes
 * on, and pressing again takes it off. A tooth has one line for a condition,
 * so more surfaces, an S level or a Phân loại change the line that is there.
 */
export function press(lines: readonly ChartFinding[], choice: Choice, tooth: Pick<ChartTooth, 'code' | 'validSurfaces'>, surface: string | null, grade: number | null): ChartFinding[] {
  const { type, level } = choice
  const here = lines.find((f) => f.toothCode === tooth.code && f.conditionType === type.value)
  const face = type.bySurface ? surface : null
  if (here === undefined) return [...lines, { ...lineOf(`${tooth.code}-${type.value}`, tooth.code, type), surfaces: face, decayLevel: level, grade }]

  const next = { ...here }
  if (level !== null && here.decayLevel !== level) {
    next.decayLevel = level
    if (face !== null && here.surfaces?.includes(face) !== true) next.surfaces = flip(here.surfaces ?? '', face, tooth)
  } else if (face !== null) next.surfaces = flip(here.surfaces ?? '', face, tooth) || null
  else if (level !== null) next.decayLevel = null
  else if (grade === null || here.grade === grade) return lines.filter((f) => f !== here)
  if (grade !== null) next.grade = grade
  const empty = type.bySurface && next.surfaces === null && next.decayLevel === null
  return empty ? lines.filter((f) => f !== here) : lines.map((f) => (f === here ? next : f))
}

/** The entries of the list that are on this tooth in this exam. */
export const entriesOn = (lines: readonly ChartFinding[], toothCode: string): ReadonlySet<string> =>
  new Set(lines.filter((f) => f.toothCode === toothCode).map((f) => entryKey(f.conditionType, f.decayLevel)))

export const lineFor = (lines: readonly ChartFinding[], toothCode: string, choice: Choice): ChartFinding | undefined =>
  lines.find((f) => f.toothCode === toothCode && f.conditionType === choice.type.value)

/** Recorded on surfaces, and the list alone does not say on which. */
export const needsSurface = (choice: Choice): boolean => choice.type.bySurface && choice.level === null

/**
 * Pressing an entry of the list with the tooth already chosen: it goes on that
 * tooth, and pressing it again takes it off. One that needs a surface waits for it.
 */
export function put(lines: readonly ChartFinding[], choice: Choice, tooth: Pick<ChartTooth, 'code' | 'validSurfaces'>): readonly ChartFinding[] {
  const here = lineFor(lines, tooth.code, choice)
  if (here !== undefined && entryKey(here.conditionType, here.decayLevel) === choice.key) return lines.filter((f) => f !== here)
  return needsSurface(choice) ? lines : press(lines, choice, tooth, null, null)
}

/** A line that starts as what is on record, to be changed. */
export const changing = (was: ChartFinding): ChartFinding => ({ ...was, replacesId: was.id })

/** Whether it says anything the record does not. */
export const differs = (was: ChartFinding, now: Pick<ChartFinding, 'surfaces' | 'decayLevel' | 'grade' | 'note' | 'status'>): boolean =>
  was.surfaces !== now.surfaces || was.decayLevel !== now.decayLevel || was.grade !== now.grade || (was.note ?? '') !== (now.note ?? '') || was.status !== now.status

/** Only what says something the record does not: a line changed back is no change. */
export const tidy = (chart: PatientChart, lines: readonly ChartFinding[]): readonly ChartFinding[] =>
  lines.filter((f) => { const was = chart.findings.find((x) => x.id === f.replacesId); return was === undefined || differs(was, f) })

/**
 * Pressing a condition that the tooth has on record: its line is changed, and
 * pressing again changes it back. It is never taken off (that is "Ghi nhầm").
 * Undefined when there is nothing to change, or no surface would be left.
 */
export function pressAgain(was: ChartFinding, lines: readonly ChartFinding[], choice: Choice, tooth: Pick<ChartTooth, 'code' | 'validSurfaces'>, surface: string | null, grade: number | null): readonly ChartFinding[] | undefined {
  const line = lineFor(lines, tooth.code, choice)
  const here = line ?? changing(was)
  const all = line === undefined ? [...lines, here] : lines
  if (surface !== null) {
    const next = press(all, choice, tooth, surface, grade)
    return lineFor(next, tooth.code, choice) === undefined ? undefined : next
  }
  const level = choice.level === null ? here.decayLevel : choice.level === here.decayLevel ? was.decayLevel : choice.level
  const next = { ...here, decayLevel: level, grade: grade ?? here.grade }
  return differs(here, next) ? all.map((f) => (f === here ? next : f)) : undefined
}

/** The line on record that one for this tooth and condition is about. After finished work the same condition is a new line, as the API has it. */
export function openOn(chart: PatientChart, { toothCode, conditionType }: Pick<ChartFinding, 'toothCode' | 'conditionType'>): ChartFinding | undefined {
  const done = new Set(chart.procedures.filter((p) => p.status === 'Completed').map((p) => p.id))
  return chart.findings.find((f) => isCurrent(f) && f.toothCode === toothCode && f.conditionType === conditionType && !chart.procedureTeeth.some((x) => x.addressesConditionId === f.id && done.has(x.procedureId)))
}

/** What a line will say once it is saved: a change as it stands, a condition found again added to what is there. */
function onceSaved(was: ChartFinding | undefined, line: ChartFinding, teeth: readonly Pick<ChartTooth, 'code' | 'validSurfaces'>[]): ChartFinding {
  if (was === undefined) return line
  if (line.replacesId !== null) return { ...line, id: was.id, replacesId: was.replacesId }
  const both = `${was.surfaces ?? ''}${line.surfaces ?? ''}`
  const surfaces = [...(teeth.find((x) => x.code === line.toothCode)?.validSurfaces ?? '')].filter((s) => both.includes(s)).join('')
  return { ...line, surfaces: surfaces === '' ? null : surfaces, decayLevel: line.decayLevel ?? was.decayLevel, grade: line.grade ?? was.grade }
}

/** A condition on a tooth now: on record, not saved yet, or both when it is being changed. */
export type ExamRow = { now: ChartFinding } & ({ was: ChartFinding; line: undefined } | { was: ChartFinding; line: ChartFinding } | { was: undefined; line: ChartFinding })

export function examRows(chart: PatientChart, lines: readonly ChartFinding[], teeth: readonly Pick<ChartTooth, 'code' | 'validSurfaces'>[]): ExamRow[] {
  const changed = (line: ChartFinding) => chart.findings.find((f) => f.id === line.replacesId && isCurrent(f)) ?? openOn(chart, line)
  const unsavedRows = lines.map((line): ExamRow => { const was = changed(line); return { now: onceSaved(was, line, teeth), was, line } })
  return [
    ...chart.findings.filter(isCurrent).map((f): ExamRow => unsavedRows.find((r) => r.was === f) ?? { now: f, was: f, line: undefined }),
    ...unsavedRows.filter((r) => r.was === undefined),
  ]
}

/** The chart as it will be once these lines are saved. */
export const withExam = (chart: PatientChart, lines: readonly ChartFinding[], teeth: readonly Pick<ChartTooth, 'code' | 'validSurfaces'>[]): PatientChart =>
  ({ ...chart, findings: [...chart.findings.filter((f) => !isCurrent(f)), ...examRows(chart, lines, teeth).map((r) => r.now)] })

export interface Exam {
  lines: readonly ChartFinding[]
  /** The clinical record in use when it was started; null when the patient had none. */
  on: string | null
  /** It is a new record, which takes over from that one. */
  isNew: boolean
}
export const NO_EXAM: Exam = { lines: [], on: null, isNew: false }

/** Exams started and not saved, by person: looking at another page and coming back loses nothing. */
export const unsaved = new Map<string, Exam>()

/** Back after a year or more, a new record is offered before anything is added, unless the one in use is being written on already. */
export function asksForNew(chart: PatientChart): boolean {
  const under = unsaved.get(chart.personId)
  return chart.away !== null && (under === undefined || under.isNew || under.lines.length === 0)
}

/** What a new record is drawn on: nothing comes from the one before. */
export const blank = (chart: PatientChart): PatientChart => ({ ...chart, findings: [], procedureTeeth: [], procedures: [] })
