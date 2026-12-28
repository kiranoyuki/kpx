/**
 * "Hồ sơ mới": a new look at the whole mouth, for a patient whose teeth have
 * changed. It starts empty and copies nothing. It may be saved with nothing
 * found, for a healthy mouth or a patient who only wants their teeth whitened.
 *
 * | Code                | Field      | When                                              | Status |
 * |---------------------|------------|---------------------------------------------------|--------|
 * | `RECORD_NOT_IN_USE` | `replaces` | somebody else opened one since this was started   | 409    |
 *
 * The findings are checked as at any exam (`record-findings.ts`). The record
 * before it is not touched, nor are its plans: it is only read from now on, which
 * `record-in-use.ts` sees to. So `replaces` says which one that will be: without
 * it, two people saving at once would lock what the first of them just wrote.
 *
 * The record, its findings and their trail are one `write()`.
 */

import { conflict, notFound } from '../../shared/errors/AppError.js'
import { patientOfPerson } from './clinical.repository.js'
import { openNext, recordInUse } from './record-in-use.js'
import { recordWithin, type RecordedFinding, type RecordFindingsDeps, type RecordFindingsInput } from './record-findings.js'

export interface OpenRecordInput extends Pick<RecordFindingsInput, 'personId' | 'findings'> {
  /** The record in use until now; null for a patient's first. */
  replaces: string | null
}

export interface OpenedRecord {
  id: string
  openedAt: string
  findings: RecordedFinding[]
}

export function openRecord({ input, tx, clock, ids, actingUserId }: Omit<RecordFindingsDeps, 'input'> & { input: OpenRecordInput }): OpenedRecord {
  return tx.write((t) => {
    const patient = patientOfPerson(t, input.personId)
    if (patient === undefined) throw notFound('NOT_FOUND')
    if ((recordInUse(t, patient.id) ?? null) !== input.replaces) throw conflict('RECORD_NOT_IN_USE', undefined, 'replaces')

    const at = clock.now()
    const id = openNext(t, { patientId: patient.id, actingUserId, at, ids })
    return { id, openedAt: at, findings: recordWithin(t, { patientId: patient.id, recordId: id, findings: input.findings, at, ids, actingUserId }) }
  })
}
