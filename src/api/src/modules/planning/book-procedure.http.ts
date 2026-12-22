import type { z } from 'zod'

import { bookAppointmentBody, toBookAppointmentInput } from '../scheduling/book-appointment.http.js'
import type { BookProcedureDeps } from './book-procedure.js'

/** A booking without its patient: the plan knows who that is. */
export const bookProcedureBody = bookAppointmentBody.omit({ personId: true, fromFollowUp: true, type: true })

export function toBookProcedureInput(body: z.infer<typeof bookProcedureBody>): BookProcedureDeps['input'] {
  return toBookAppointmentInput({ ...body, personId: '', type: 'Procedure' })
}
