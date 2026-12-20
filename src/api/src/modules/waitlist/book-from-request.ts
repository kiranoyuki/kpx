/**
 * Reception turns an online request into a real appointment (slice S17).
 * The booking goes through `bookWithin` — the same checks as any booking, so
 * a taken chair or a doctor on leave is refused exactly as at the desk — and
 * the request's change to Booked is saved in the same write.
 *
 * The person is either someone already on file (reception chose them, maybe
 * from the phone match the queue shows) or, if none is chosen, a new
 * Provisional person made from the request, as an online booker always was.
 *
 * | Rule | Code                              | Status | How |
 * |------|-----------------------------------|--------|-----|
 * | 88   | `BOOKING_REQUEST_ALREADY_HANDLED` | 409    | only a Pending request is booked |
 * | 89   | `BOOKING_REQUEST_BOOKED_TOGETHER` | —      | atomicity: person, appointment, reminder and Booked in one write; a refused booking leaves the request Pending |
 * | 1–6  | the booking rules                 | 409/422| from `bookWithin` |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { personExists } from '../scheduling/scheduling.repository.js'
import { bookWithin, type BookAppointmentInput } from '../scheduling/book-appointment.js'
import { emailTaken, getRequest, insertProvisionalPerson, markBooked } from './waitlist.repository.js'

export type BookFromRequestInput = Omit<BookAppointmentInput, 'personId'> & { personId: string | null }

export function bookFromRequest({ requestId, input, tx, clock, ids, staffId }: {
  requestId: string
  input: BookFromRequestInput
  tx: Transactor
  clock: Clock
  ids: Ids
  staffId: string
}): { requestId: string; appointmentId: string; personId: string; scheduledAt: string } {
  const at = clock.now()
  return tx.write((t) => {
    const request = getRequest(t, requestId)
    if (request === undefined) throw notFound('NOT_FOUND')
    // Rule 88.
    if (request.status !== 'Pending') throw conflict('BOOKING_REQUEST_ALREADY_HANDLED')

    let personId = input.personId
    if (personId !== null && !personExists(t, personId)) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'personId')
    if (personId === null) {
      personId = ids.next()
      const email = request.email !== null && !emailTaken(t, request.email) ? request.email : null
      insertProvisionalPerson(t, { id: personId, fullName: request.full_name, phone: request.phone, email, at })
    }

    // Rules 1–6, the same as at the desk.
    const booked = bookWithin(t, {
      input: { ...input, personId, notes: input.notes ?? request.note }, ids, staffId, createdAt: at, channel: 'Online',
    })
    // Rule 89: in this same write.
    markBooked(t, request.id, booked.id, staffId, at)
    return { requestId: request.id, appointmentId: booked.id, personId, scheduledAt: booked.scheduledAt }
  })
}
