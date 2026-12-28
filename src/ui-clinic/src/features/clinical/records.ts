/** A patient's clinical records: the one in use, the older ones to read, and what they are called. */

import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { clinicQuery } from '../../shared/desk/api'
import { clinicAt, fullDate, monthYear } from '../../shared/desk/format'
import type { ChartRecord, PatientChart } from './api'
import { unsaved, type Exam } from './exam'
import { ofRecord } from './teeth'

const chartOf = (personId: string, older?: string) => ({
  ...clinicQuery<PatientChart>(`/patients/${personId}/chart${older === undefined ? '' : `?record=${encodeURIComponent(older)}`}`), placeholderData: keepPreviousData, retry: 1,
})

/** One clinical record and what belongs to it: the one in use, unless an older one is asked for. */
export const useChart = (personId: string, older?: string) => useQuery({ ...chartOf(personId, older), select: ofRecord })
/** The same with the work of every plan, for the sessions done. */
export const useWholeChart = (personId: string, older?: string) => useQuery(chartOf(personId, older))

/** "Tình trạng răng" on the patient's page, on the record in use or on an older one. */
export const recordPath = (personId: string, older?: string): string => `/patients/${personId}/record${older === undefined ? '' : `?record=${encodeURIComponent(older)}`}`

/** `12/2026`, or the whole date where another of these is from the same month. */
export function recordName(openedAt: string, all: ReadonlyArray<Pick<ChartRecord, 'openedAt'>>): string {
  const { date } = clinicAt(openedAt)
  const alike = all.some((r) => r.openedAt !== openedAt && monthYear(clinicAt(r.openedAt).date) === monthYear(date))
  return alike ? fullDate(date) : monthYear(date)
}

export const inUseOf = (chart: PatientChart): ChartRecord | undefined => chart.records.find((r) => r.inUse)

/** What the record in use is called once there is a new one, and what that one will be. */
export function namesWithNew(chart: PatientChart): { now: string; next: string } {
  const opens = new Date().toISOString()
  const inUse = inUseOf(chart)
  return { now: inUse === undefined ? '' : recordName(inUse.openedAt, [...chart.records, { openedAt: opens }]), next: recordName(opens, chart.records) }
}

/** "Hồ sơ mới": an exam on an empty chart, waiting on the patient's own page. One already started goes on. */
export function startRecord(chart: PatientChart): Exam {
  const under = unsaved.get(chart.personId)
  const exam = under?.isNew === true ? under : { lines: [], on: inUseOf(chart)?.id ?? null, isNew: true }
  unsaved.set(chart.personId, exam)
  return exam
}
