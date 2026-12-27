/** An exam before it is saved: its lines, and what pressing a tooth does with the condition chosen. */

import type { ChartFinding, ChartTooth, ConditionType, PatientChart } from './api'
import type { Choice } from './conditions'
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

/**
 * The chart as it will be once these lines are saved. A condition still open on
 * its tooth stays one line and is added to, as the API does; one that finished
 * work was for stays beside the new line.
 */
export function withExam(chart: PatientChart, lines: readonly ChartFinding[], teeth: readonly Pick<ChartTooth, 'code' | 'validSurfaces'>[]): PatientChart {
  const done = new Set(chart.procedures.filter((p) => p.status === 'Completed').map((p) => p.id))
  const open = chart.findings.filter((f) => isCurrent(f) && !chart.procedureTeeth.some((x) => x.addressesConditionId === f.id && done.has(x.procedureId)))
  const added = new Set<ChartFinding>()
  const found = lines.map((line) => {
    const was = open.find((f) => f.toothCode === line.toothCode && f.conditionType === line.conditionType)
    if (was === undefined) return line
    added.add(was)
    const both = `${was.surfaces ?? ''}${line.surfaces ?? ''}`
    const surfaces = [...(teeth.find((x) => x.code === line.toothCode)?.validSurfaces ?? '')].filter((s) => both.includes(s)).join('')
    return { ...line, surfaces: surfaces === '' ? null : surfaces, decayLevel: line.decayLevel ?? was.decayLevel, grade: line.grade ?? was.grade }
  })
  return { ...chart, findings: [...chart.findings.filter((f) => !added.has(f)), ...found] }
}

/** Exams started and not saved, by person: looking at another page and coming back loses nothing. */
export const unsaved = new Map<string, readonly ChartFinding[]>()
export const hasUnsavedExam = (personId: string): boolean => (unsaved.get(personId)?.length ?? 0) > 0
