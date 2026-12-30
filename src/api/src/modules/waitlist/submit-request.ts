/**
 * Someone asks for an appointment from the patient app (slice S17). It goes on
 * the waitlist: no chair, no doctor, no money, no appointment — a receptionist
 * turns it into a real booking later, through the normal booking path
 * (`decisions.md`, ruling 3). An unauthenticated write, as the health survey's are.
 *
 * | Rule | Code                           | Status | How |
 * |------|--------------------------------|--------|-----|
 * | 135  | `WAITLIST_NOT_APPOINTMENT`     | 422    | a request names a window, never a slot: a doctor, time or appointment is refused (`waitlist.http.ts`); this writes no appointment |
 * | 136  | `WAITLIST_NO_CAPACITY_HOLD`    | 422    | a chair is refused; the table has no chair column |
 * | 137  | `WAITLIST_NOTIFY_STAFF`        | 500    | the assistant and manager alerts are recorded in this same write; if they can't be, the request isn't kept either |
 * | 138  | `WAITLIST_NO_PAYMENT`          | 422    | a deposit or payment is refused; this writes no money |
 * | 139  | `WAITLIST_DUPLICATE`           | 409    | an open request for this phone, day and part of the day already exists |
 * | —    | `WAITLIST_DATE_OUT_OF_RANGE`   | 422    | today up to 90 days ahead |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { AppError, conflict, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { normalisePhone } from '../../shared/phone.js'
import { addDays, clinicDateOf, type LocalDate } from '../../shared/time.js'
import { recordNotification } from '../notifications/record-notification.js'
import { HORIZON_DAYS, showReference, type Period } from './domain/request.js'
import { referenceFor } from './reference.js'
import { insertRequest, openRequestFor, referenceTaken, serviceIsForPatients } from './waitlist.repository.js'

export interface SubmitRequestInput {
  fullName: string
  phone: string
  email: string | null
  preferredDate: string
  preferredPeriod: Period
  serviceCategoryId: string | null
  note: string | null
}

/** Who hears about a new request (rule 137). */
const TOLD: readonly string[] = ['Assistant', 'Manager']

export function submitRequest({ input, tx, clock, ids }: {
  input: SubmitRequestInput
  tx: Transactor
  clock: Clock
  ids: Ids
}): { reference: string; status: 'Pending' } {
  const now = clock.now()
  const today = clinicDateOf(now)
  const phone = normalisePhone(input.phone)
  if (phone.length < 9 || phone.length > 11) throw unprocessable('VALIDATION_FAILED', undefined, 'phone')
  if (input.preferredDate < today || input.preferredDate > addDays(today as LocalDate, HORIZON_DAYS)) {
    throw unprocessable('WAITLIST_DATE_OUT_OF_RANGE', undefined, 'preferredDate')
  }

  return tx.write((t) => {
    if (input.serviceCategoryId !== null && !serviceIsForPatients(t, input.serviceCategoryId)) {
      throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'serviceCategoryId')
    }
    // Rule 139.
    if (openRequestFor(t, phone, input.preferredDate, input.preferredPeriod)) throw conflict('WAITLIST_DUPLICATE', undefined, 'phone')

    const id = ids.next()
    const reference = referenceFor(id)
    if (referenceTaken(t, reference)) throw conflict('DUPLICATE_VALUE')
    insertRequest(t, { id, reference, ...input, fullName: input.fullName.trim(), phone, submittedAt: now })

    // Rule 137: told in the same write, or not kept at all.
    try {
      for (const role of TOLD) {
        recordNotification(t, {
          id: ids.next(), senderId: null, recipientId: null, recipientRole: role, type: 'Alert',
          title: `New booking request ${showReference(reference)}`,
          body: `${input.fullName.trim()} asks for the ${input.preferredPeriod.toLowerCase()} of ${input.preferredDate}. Book or decline it from the requests queue.`,
          about: null, at: now,
        })
      }
    } catch (cause) {
      throw new AppError({ code: 'WAITLIST_NOTIFY_STAFF', status: 500, cause })
    }
    return { reference: showReference(reference), status: 'Pending' as const }
  })
}
