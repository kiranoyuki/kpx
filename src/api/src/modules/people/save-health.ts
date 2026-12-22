/**
 * "Tiền sử bệnh": what every plan page warns about. One row per patient, kept
 * current, with who last took it. The old text is not lost: each save appends a
 * clinical trail row with what it said before and after (rules 127–129).
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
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
    const at = clock.now()
    const before = healthOf(t, patientId)
    const id = before?.id ?? ids.next()
    putHealth(t, { id, patientId, allergies: input.allergies, medications: input.medications, conditions: input.conditions, by: staffId, at })
    appendClinicalEntry(t, {
      patientId, entityType: 'HealthRecord', entityId: id, action: before === undefined ? 'Created' : 'Updated', recordedBy: staffId, at,
      summary: 'Health record', ids,
      beforeSummary: before === undefined ? null : summary(before.allergies, before.current_medications, before.medical_conditions),
      afterSummary: summary(input.allergies, input.medications, input.conditions),
    })
    return { personId: input.personId }
  })
}
