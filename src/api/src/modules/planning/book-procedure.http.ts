import type { z } from 'zod'

import { optionalText } from '../../platform/http/fields.js'
import { bookAppointmentBody, toBookAppointmentInput } from '../scheduling/book-appointment.http.js'
import type { BookProcedureDeps } from './book-procedure.js'

/** A booking without its patient: the plan knows who that is. */
export const bookProcedureBody = bookAppointmentBody.omit({ personId: true, fromFollowUp: true, type: true })
  .extend({ clinicalJustification: optionalText(2000) })

export function toBookProcedureInput(body: z.infer<typeof bookProcedureBody>): BookProcedureDeps['input'] {
  return toBookAppointmentInput({ ...body, personId: '', type: 'Procedure' })
}
