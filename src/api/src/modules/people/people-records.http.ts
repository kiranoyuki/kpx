/** HTTP shapes for the staff list and the health record. */

import { z } from 'zod'

import { optionalText } from '../../platform/http/fields.js'
import { EMPLOYMENT, RECORDED_ROLES, type SaveStaffInput } from './save-staff.js'

export const staffBody = z.object({
  fullName: z.string().trim().min(1).max(200),
  phone: z.string().trim().min(1).max(30),
  role: z.enum(RECORDED_ROLES),
  employmentStatus: z.enum(EMPLOYMENT),
  wage: z.object({ type: z.enum(['Monthly', 'Hourly']), rateVnd: z.number().int().nonnegative() }).nullish(),
})

export function toSaveStaffInput(staffId: string | null, b: z.infer<typeof staffBody>): SaveStaffInput {
  return { staffId, fullName: b.fullName, phone: b.phone, role: b.role, employmentStatus: b.employmentStatus, wage: b.wage ?? null }
}

/** Roomy: a form the patient signed adds its answers to what staff wrote, and that has to stay editable. */
export const healthBody = z.object({ allergies: optionalText(8000), medications: optionalText(8000), conditions: optionalText(8000) })
