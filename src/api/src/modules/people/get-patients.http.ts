/**
 * The HTTP boundary for the patient list. One optional search fragment.
 */

import { z } from 'zod'

import type { GetPatientsDeps } from './get-patients.js'

export const getPatientsQuery = z.object({
  q: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().max(100).optional(),
  ),
})

export type GetPatientsQuery = z.infer<typeof getPatientsQuery>

export function toGetPatientsDeps(query: GetPatientsQuery): Pick<GetPatientsDeps, 'q'> {
  return { q: query.q ?? '' }
}
