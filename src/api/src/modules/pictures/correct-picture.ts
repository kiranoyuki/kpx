/**
 * Correct what was said of a picture: its kind, its teeth, the day, the
 * description. The file stays. As with a finding (rule 15) nothing is rewritten: a
 * new row with the same file takes its place, and the old one stays, marked
 * Replaced.
 *
 * | Code                  | When                                       | Status |
 * |-----------------------|--------------------------------------------|--------|
 * | `PICTURE_NOT_CURRENT` | it was corrected or marked since           | 409    |
 * | `RECORD_NOT_IN_USE`   | it is on a record that is only read        | 409    |
 * | `PICTURE_UNCHANGED`   | nothing differs                            | 422    |
 *
 * What is said is checked as for a new one (`checkFacts`). The two rows and their
 * trail (rule 127) are one `write()`.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { appendClinicalEntry } from '../clinical/append-clinical-entry.js'
import { mustBeInUse } from '../clinical/record-in-use.js'
import { checkFacts, describePicture, type AddedPicture } from './add-picture.js'
import { getPicture, insertPicture, setPictureStatus, teethOn, type PictureFacts } from './pictures.repository.js'

export interface CorrectPictureDeps {
  input: PictureFacts & { pictureId: string }
  tx: Transactor
  clock: Clock
  ids: Ids
  /** `app_user.id` of whoever says it was wrong. */
  actingUserId: string
}

export function correctPicture({ input: { pictureId, ...now }, tx, clock, ids, actingUserId }: CorrectPictureDeps): AddedPicture {
  return tx.write((t) => {
    const was = getPicture(t, pictureId)
    if (was === undefined) throw notFound('NOT_FOUND')
    mustBeInUse(t, was)
    if (was.status !== 'Active') throw conflict('PICTURE_NOT_CURRENT')
    const at = clock.now()
    checkFacts(t, now, at)
    const teeth = teethOn(t, [was.id]).get(was.id) ?? []
    if (was.type === now.type && was.stage === now.stage && was.notes === now.notes && was.taken_at === now.takenAt && teeth.join() === [...now.teeth].sort().join()) {
      throw unprocessable('PICTURE_UNCHANGED')
    }

    const id = ids.next()
    insertPicture(t, {
      ...now, id, patientId: was.patient_id, clinicalRecordId: was.clinical_record_id, takenBy: was.taken_by, uploadedBy: was.uploaded_by, uploadedAt: was.uploaded_at,
      file: was.file_url, fileName: was.file_name, bytes: was.file_bytes, replacesId: was.id,
    })
    setPictureStatus(t, was.id, 'Replaced')

    const before = describePicture({ type: was.type, teeth })
    const entry = { patientId: was.patient_id, entityType: 'PatientMedia' as const, recordedBy: actingUserId, at, ids }
    appendClinicalEntry(t, { ...entry, entityId: was.id, action: 'Updated', summary: `Replaced ${before}: corrected.`, beforeSummary: was.status, afterSummary: 'Replaced' })
    appendClinicalEntry(t, { ...entry, entityId: id, action: 'Corrected', summary: `Corrected ${before} to ${describePicture(now)}.`, beforeSummary: was.notes, afterSummary: now.notes, reason: `Was ${before}.` })
    return { id, recordId: was.clinical_record_id }
  })
}
