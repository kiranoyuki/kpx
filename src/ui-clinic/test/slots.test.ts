import { describe, expect, it } from 'vitest'

import { freeTimes, goneUntil, slotAt } from '../src/features/scheduling/slots'
import { timeOf } from '../src/shared/desk/format'
import type { Appointment } from '../src/shared/desk/api'

const booked = (chairId: string | null, time: string, durationMinutes: number, doctorId: string): Appointment => ({
  id: `${String(chairId)}-${time}`, personId: 'u', patient: '', date: '2026-09-08', time, durationMinutes, status: 'Scheduled', chairId, chair: null, doctorId, doctor: '',
  assistantId: null, assistant: null, notes: null, service: null, serviceVi: null, planId: null, arrived: false, scheduledAt: '',
})
/** Minh works the morning, Quỳnh from nine to six. It is 10:20. */
const day = {
  date: '2026-09-08', today: '2026-09-08', now: '10:20',
  roster: [{ doctorId: 'minh', doctor: '', from: '08:00', until: '12:00' }, { doctorId: 'quynh', doctor: '', from: '09:00', until: '18:00' }],
  appointments: [booked('1', '11:00', 45, 'minh'), booked('1', '13:45', 45, 'quynh'), booked('2', '15:30', 60, 'quynh'), booked(null, '16:40', 20, 'minh')],
}
const at = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
const times = (chairId: string | null, on = day) => freeTimes(on, chairId).map(timeOf)

describe('times that can be pressed', () => {
  it('starts at the next quarter hour and leaves out what is booked in that chair', () => {
    expect(times('1').slice(0, 4)).toEqual(['10:30', '10:45', '11:45', '12:00'])
    expect(times('1')).not.toContain('14:15')
    expect(times('1').at(-1)).toBe('17:45')
    expect(times('2').slice(0, 3)).toEqual(['10:30', '10:45', '11:00'])
  })

  it('leaves out a quarter hour a booking only partly covers', () => {
    expect(times(null)).toContain('16:15')
    expect(times(null)).not.toContain('16:30')
    expect(times(null)).toContain('17:00')
  })

  it('a day gone by has none, a day ahead has all of them', () => {
    expect(times('1', { ...day, today: '2026-09-09' })).toEqual([])
    expect(times('3', { ...day, today: '2026-09-07' })).toHaveLength(40)
    expect([goneUntil({ ...day, now: '07:10' }), goneUntil({ ...day, now: '21:00' })]).toEqual([at('08:00'), at('18:00')])
  })
})

describe('what a press fills in', () => {
  it('an hour with whoever on shift is free the longest', () => {
    expect(slotAt(day, '3', at('16:30'))).toEqual({ date: '2026-09-08', time: '16:30', minutes: 60, chairId: '3', doctorId: 'quynh' })
    expect(slotAt(day, '3', at('10:30'))).toMatchObject({ minutes: 60, doctorId: 'quynh' })
  })

  it.each([
    ['the chair’s next booking', '1', '13:15', 30], ['the doctor’s next booking', '3', '15:00', 30], ['the end of the day', '3', '17:30', 30],
  ])('stops at %s', (_, chairId, time, minutes) => {
    expect(slotAt(day, chairId, at(time))).toMatchObject({ minutes, doctorId: 'quynh' })
  })

  it('names nobody when nobody is working and free', () => {
    expect(slotAt(day, '3', at('14:00'))).toMatchObject({ minutes: 60, doctorId: undefined })
    expect(slotAt({ ...day, roster: [] }, '3', at('14:00')).doctorId).toBeUndefined()
  })
})
