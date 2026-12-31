/**
 * "Xoá ghế". Not while a patient is in it. Bookings still to come keep their
 * day, time and doctor and are left without a chair ("Chưa xếp ghế"), each with
 * its line of history; patients waiting for it are asked for a chair when they
 * sit down. What already happened keeps naming the chair.
 *
 * | Rule | Code             | Status | How |
 * |------|------------------|--------|-----|
 * | —    | `CHAIR_OCCUPIED` | 409    | a visit is `InChair` there now |
 * | 131  | —                |        | `chair_released` is written with every booking let go |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { clinicDateOf } from '../../shared/time.js'
import { visitInChair } from '../visits/visits.repository.js'
import { bookingsAhead, chairsInUse, freeWaitingVisits, updateChair } from './chairs.repository.js'
import { insertAppointmentChange, updateAppointment } from './scheduling.repository.js'

export interface RemoveChairDeps {
  chairId: string
  tx: Transactor
  clock: Clock
  ids: Ids
  staffId: string
}

/** `moved`: the bookings that need another chair now. */
export function removeChair({ chairId, tx, clock, ids, staffId }: RemoveChairDeps): { id: string; moved: number } {
  return tx.write((t) => {
    if (!chairsInUse(t).some((c) => c.id === chairId)) throw notFound('NOT_FOUND')
    if (visitInChair(t, chairId) !== undefined) throw conflict('CHAIR_OCCUPIED')

    const at = clock.now()
    const ahead = bookingsAhead(t, chairId, clinicDateOf(at))
    for (const booking of ahead) {
      insertAppointmentChange(t, {
        id: ids.next(), appointmentId: booking.id, changeType: 'ChairChanged', previousScheduledAt: null, newScheduledAt: null,
        previousChairId: chairId, newChairId: null, reason: null, chairReleased: 1,
        capacityChecked: null, capacityCheckedBy: null, note: null, changedBy: staffId, changedAt: at,
      })
      updateAppointment(t, booking.id, { chairId: null })
    }
    freeWaitingVisits(t, chairId)
    updateChair(t, chairId, { status: 'Retired' })
    return { id: chairId, moved: ahead.length }
  })
}

/** What removing it would leave without a chair, for the question asked first. */
export function getChairBookings(tx: Transactor, clock: Clock, chairId: string): { today: number; later: number } {
  const today = clinicDateOf(clock.now())
  return tx.read((t) => {
    if (!chairsInUse(t).some((c) => c.id === chairId)) throw notFound('NOT_FOUND')
    const ahead = bookingsAhead(t, chairId, today)
    const now = ahead.filter((a) => a.scheduled_at.startsWith(today)).length
    return { today: now, later: ahead.length - now }
  })
}
