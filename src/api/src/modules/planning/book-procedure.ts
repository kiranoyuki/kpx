/**
 * Book an agreed item into the calendar from its plan ("Đặt lịch").
 *
 * The booking is scheduling's, with every one of its rules (`bookWithin`:
 * 1, 2, 4, 5, 6). This adds what only the plan knows: which patient, that the
 * item may be worked on, and the link that lets the plan show its next visit.
 *
 * | Code                      | When |
 * |---------------------------|------|
 * | `PLAN_CLOSED`             | the plan is Completed or Cancelled |
 * | `BOOKING_NEEDS_ACCEPTED`  | the patient has not agreed, or the item is finished |
 * | `PLAN_SPECIAL_JUSTIFICATION_REQUIRED` | an older special item with none on file (`special-services.ts`) |
 *
 * An Accepted item becomes Scheduled in the same `write()`; one already under
 * way keeps its status and just gains its next visit.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { bookWithin, type BookAppointmentInput, type BookedAppointment } from '../scheduling/book-appointment.js'
import { linkAppointment } from '../scheduling/scheduling.repository.js'
import { advanceProcedure } from './advance-procedure.js'
import { isPlanClosed } from './domain/plan-chain.js'
import { getPlan, getProcedure } from './planning.repository.js'
import { justifySpecials } from './special-services.js'

export interface BookProcedureDeps {
  procedureId: string
  input: Omit<BookAppointmentInput, 'personId'>
  clinicalJustification?: string | null
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
  /** The login typing it in. Defaults to `actingUserId`. */
  recordedBy?: string
}

const BOOKABLE: ReadonlySet<string> = new Set(['Accepted', 'Scheduled', 'InProgress'])

export function bookProcedure({ procedureId, input, clinicalJustification = null, tx, clock, ids, actingUserId, recordedBy = actingUserId }: BookProcedureDeps): BookedAppointment & { procedureStatus: string } {
  return tx.write((t) => {
    const procedure = getProcedure(t, procedureId)
    const plan = procedure === undefined ? undefined : getPlan(t, procedure.treatment_plan_id)
    if (procedure === undefined || plan === undefined) throw notFound('NOT_FOUND')
    if (isPlanClosed(plan.status)) throw conflict('PLAN_CLOSED')
    if (!BOOKABLE.has(procedure.status)) throw unprocessable('BOOKING_NEEDS_ACCEPTED')

    const at = clock.now()
    if (procedure.is_special === 1) justifySpecials(t, { planId: plan.id, justification: clinicalJustification, recordedBy, at, ids })
    const booked = bookWithin(t, { input: { ...input, personId: plan.person_id }, ids, staffId: actingUserId, createdAt: at })
    linkAppointment(t, booked.id, procedure.id)
    const procedureStatus = advanceProcedure(t, {
      procedureId: procedure.id,
      currentStatus: procedure.status,
      steps: procedure.status === 'Accepted' ? [{ from: 'Accepted', to: 'Scheduled' }] : [],
      at, by: actingUserId, ids, note: null,
    })
    return { ...booked, procedureStatus }
  })
}
