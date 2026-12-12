/**
 * The patient list query. A simple projection (`conventions.md` §2): the desk
 * searches by name or phone and reads the rows; nothing here decides a rule.
 */

import type { Transactor } from '@kpx/db'

import { searchPatients, type PatientRow } from './people.repository.js'

export interface PatientSummary {
  id: string
  fullName: string
  phone: string
  nationalId: string | null
  status: string
  createdAt: string
}

export interface GetPatientsDeps {
  tx: Transactor
  /** Name or phone fragment; empty lists the most recently registered. */
  q?: string
}

function toSummary(row: PatientRow): PatientSummary {
  return {
    id: row.id,
    fullName: row.full_name,
    phone: row.phone,
    nationalId: row.national_id,
    status: row.status,
    createdAt: row.created_at,
  }
}

export function getPatients({ tx, q = '' }: GetPatientsDeps): PatientSummary[] {
  return tx.read((t) => searchPatients(t, q).map(toSummary))
}
