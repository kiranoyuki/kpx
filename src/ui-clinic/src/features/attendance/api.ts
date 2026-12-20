/** Attendance (slice S18): my own clock, and the payroll side's timesheets. */

import { apiFetch, jsonBody } from '../../shared/api/client'

export interface Shift {
  id: string
  date: string
  clockIn: string
  clockOut: string | null
  totalMinutes: number | null
  paid: boolean
  notes: string | null
}

export interface Attendance {
  staff: { id: string; name: string }
  month: string
  hourly: boolean
  open: Shift | null
  shifts: Shift[]
  totalMinutes: number
}

export interface ShiftTimes {
  date: string
  clockIn: string
  clockOut: string
  totalMinutes?: number
}

const month = (m: string | undefined) => (m === undefined ? '' : `month=${m}`)

export const attendanceApi = {
  mine: (m?: string) => apiFetch<Attendance>(`/api/clinic/attendance/me?${month(m)}`),
  clockIn: () => apiFetch<Shift>('/api/clinic/attendance/clock-in', { method: 'POST' }),
  clockOut: () => apiFetch<Shift>('/api/clinic/attendance/clock-out', { method: 'POST' }),
  hourlyStaff: () => apiFetch<{ staff: Array<{ id: string; name: string }> }>('/api/clinic/attendance/hourly-staff'),
  ofStaff: (staffId: string, m: string) => apiFetch<Attendance>(`/api/clinic/attendance?staffId=${encodeURIComponent(staffId)}&${month(m)}`),
  log: (body: ShiftTimes & { staffId: string; notes?: string }) => apiFetch<Shift>('/api/clinic/attendance', jsonBody(body)),
  correct: (id: string, body: ShiftTimes & { reason: string }) =>
    apiFetch<Shift>(`/api/clinic/attendance/${encodeURIComponent(id)}/correct`, jsonBody(body)),
}

/** 450 → "7 h 30 min"; 1 → "1 min". */
export function hours(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${String(m)} min`
  return m === 0 ? `${String(h)} h` : `${String(h)} h ${String(m)} min`
}
