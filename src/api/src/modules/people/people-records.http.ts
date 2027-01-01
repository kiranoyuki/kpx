/** HTTP shapes for the staff list and the health record. */

import { z } from 'zod'

import { blankToUndefined, clockTime, isCalendarDate, optionalText } from '../../platform/http/fields.js'
import { RECORDED_ROLES, STARTING, type AddStaffInput } from './add-staff.js'
import { WORKING_HERE, type EditStaffInput } from './edit-staff.js'

const day = z.string().trim().refine(isCalendarDate, 'must be a real calendar day (YYYY-MM-DD)')

/** 0 is a wage too: none agreed yet, or taken away again. */
const wage = z.object({ type: z.enum(['Monthly', 'Hourly']), rateVnd: z.number().int().min(0) })
export const wageBody = wage.extend({ from: day, reason: optionalText(200) })

export const addStaffBody = z.object({
  fullName: z.string().trim().min(1).max(200),
  phone: z.string().trim().min(1).max(30),
  email: z.preprocess(blankToUndefined, z.string().trim().pipe(z.email().max(200)).optional()),
  role: z.enum(RECORDED_ROLES),
  employmentStatus: z.enum(STARTING),
  joinDate: z.preprocess(blankToUndefined, day.optional()),
  specialty: optionalText(200),
  licenseNumber: optionalText(100),
  wage: wage.nullish(),
})
/** A role or a status left out stays as it is: Quản lý's form asks for neither. */
export const editStaffBody = addStaffBody.omit({ wage: true }).partial({ role: true }).extend({ employmentStatus: z.enum(WORKING_HERE).optional() })

export const hoursBody = z.object({ hours: z.array(z.object({ weekday: z.number().int().min(0).max(6), from: clockTime, until: clockTime })).max(28) })
export const leaveBody = z.object({ lastDay: day })
export const returnBody = z.object({ employmentStatus: z.enum(STARTING) })

const details = (b: z.infer<typeof editStaffBody>) => ({
  fullName: b.fullName, phone: b.phone, email: b.email ?? null, joinDate: b.joinDate ?? null,
  specialty: b.specialty ?? null, licenseNumber: b.licenseNumber ?? null,
})
export const toAddStaffInput = (b: z.infer<typeof addStaffBody>): AddStaffInput => ({ ...details(b), role: b.role, employmentStatus: b.employmentStatus, wage: b.wage ?? null })
export const toEditStaffInput = (staffId: string, b: z.infer<typeof editStaffBody>): EditStaffInput =>
  ({ ...details(b), staffId, role: b.role ?? null, employmentStatus: b.employmentStatus ?? null })

/** Roomy: a form the patient signed adds its answers to what staff wrote, and that has to stay editable. */
export const healthBody = z.object({ allergies: optionalText(8000), medications: optionalText(8000), conditions: optionalText(8000) })
