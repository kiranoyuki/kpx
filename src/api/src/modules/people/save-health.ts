/**
 * "Tiền sử bệnh": what every plan page warns about. One row per patient, kept
 * current, with who last took it. The old text is not lost: each save appends a
 * clinical trail row with what it said before and after (rules 127–129).
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { appendClinicalEntry } from '../clinical/append-clinical-entry.js'
import { healthOf, patientProfileId, putHealth } from './people.repository.js'

export interface SaveHealthDeps {
  input: { personId: string; allergies: string | null; medications: string | null; conditions: string | null }
  tx: Transactor
  clock: Clock
  ids: Ids
  staffId: string
}

const summary = (allergies: string | null, medications: string | null, conditions: string | null): string =>
  `Allergies: ${allergies ?? '—'} · Medications: ${medications ?? '—'} · Conditions: ${conditions ?? '—'}`

export function saveHealth({ input, tx, clock, ids, staffId }: SaveHealthDeps): { personId: string } {
  return tx.write((t) => {
    const patientId = patientProfileId(t, input.personId)
    if (patientId === undefined) throw notFound('NOT_FOUND')
    const { personId, ...said } = input
    writeHealth(t, { patientId, ...said, by: staffId, at: clock.now(), ids, summary: 'Health record' })
    return { personId }
  })
}

/** The record and its trail row, inside the caller's own `write()`: also what signing the patient's form does. */
export function writeHealth(t: Tx, h: {
  patientId: string; allergies: string | null; medications: string | null; conditions: string | null; by: string; at: Instant; ids: Ids; summary: string
}): void {
  const before = healthOf(t, h.patientId)
  const id = before?.id ?? h.ids.next()
  putHealth(t, { id, ...h })
  appendClinicalEntry(t, {
    patientId: h.patientId, entityType: 'HealthRecord', entityId: id, action: before === undefined ? 'Created' : 'Updated', recordedBy: h.by, at: h.at,
    summary: h.summary, ids: h.ids,
    beforeSummary: before === undefined ? null : summary(before.allergies, before.current_medications, before.medical_conditions),
    afterSummary: summary(h.allergies, h.medications, h.conditions),
  })
}
