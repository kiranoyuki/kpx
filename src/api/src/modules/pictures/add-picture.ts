/**
 * Add one picture to a patient's clinical record in use ("Hồ sơ lâm sàng"), with
 * what is said of it (`decisions.md`, 2026-12-28).
 *
 * | Code                     | Field       | When                                               | Status |
 * |--------------------------|-------------|----------------------------------------------------|--------|
 * | `PICTURE_NOT_A_PICTURE`  | `file`      | what is in the file is not JPG, PNG or WebP        | 422    |
 * | `PICTURE_TOO_LARGE`      | `file`      | it is over 25 MB                                   | 422    |
 * | `PICTURE_TAKEN_LATER`    | `takenAt`   | the day it was taken is after today at the clinic  | 422    |
 * | `REFERENCED_ROW_MISSING` | `teeth.<i>` | there is no such tooth                             | 422    |
 * | `RECORD_NOT_IN_USE`      | `recordId`  | a later record was opened since                    | 409    |
 *
 * A patient's first picture opens their first record, as a finding does
 * (`record-in-use.ts`).
 *
 * The file is on the disk before the row that names it, and a refused row takes
 * its file with it. So no picture is ever listed without its file; the worst a
 * crash in between leaves is a file that nothing names.
 */

import type { Transactor, Tx } from '@kpx/db'

import type { PictureFiles } from '../../platform/files/picture-files.js'
import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { clinicDateOf, isAfter, type Instant } from '../../shared/time.js'
import { appendClinicalEntry } from '../clinical/append-clinical-entry.js'
import { getTooth, patientOfPerson } from '../clinical/clinical.repository.js'
import { recordInUse, recordInUseOrFirst } from '../clinical/record-in-use.js'
import { MOST_BYTES, pictureFormat } from './domain/picture-format.js'
import { insertPicture, type PictureFacts } from './pictures.repository.js'

export interface AddPictureInput extends PictureFacts {
  personId: string
  /** The clinical record it is for: refused if a later one has been opened since. */
  recordId: string | null
  file: { name: string; bytes: Uint8Array }
  /** A small JPG of it, for a page that shows many. */
  small: Uint8Array | null
}

export interface AddPictureDeps {
  input: AddPictureInput
  files: PictureFiles
  tx: Transactor
  clock: Clock
  ids: Ids
  /** `app_user.id` of who took it. */
  actingUserId: string
  /** `app_user.id` of the login that added it. */
  uploadedBy: string
}

export interface AddedPicture {
  id: string
  recordId: string
}

export async function addPicture({ input, files, tx, clock, ids, actingUserId, uploadedBy }: AddPictureDeps): Promise<AddedPicture> {
  const format = pictureFormat(input.file.bytes)
  if (format === null) throw unprocessable('PICTURE_NOT_A_PICTURE', undefined, 'file')
  if (input.file.bytes.length > MOST_BYTES) throw unprocessable('PICTURE_TOO_LARGE', undefined, 'file')
  if (input.small !== null && pictureFormat(input.small) !== 'jpg') throw unprocessable('PICTURE_NOT_A_PICTURE', undefined, 'small')

  const id = ids.next()
  const file = `${id}.${format}`
  try {
    await files.save(file, input.file.bytes, input.small ?? undefined)
    return tx.write((t) => {
      const patient = patientOfPerson(t, input.personId)
      if (patient === undefined) throw notFound('NOT_FOUND')
      if (input.recordId !== null && input.recordId !== recordInUse(t, patient.id)) throw conflict('RECORD_NOT_IN_USE', undefined, 'recordId')
      const at = clock.now()
      checkFacts(t, input, at)

      const recordId = recordInUseOrFirst(t, { patientId: patient.id, actingUserId, at, ids })
      insertPicture(t, {
        type: input.type, stage: input.stage, teeth: input.teeth, notes: input.notes, takenAt: input.takenAt,
        id, patientId: patient.id, clinicalRecordId: recordId, takenBy: actingUserId, uploadedBy, uploadedAt: at,
        file, fileName: input.file.name, bytes: input.file.bytes.length,
      })
      appendClinicalEntry(t, {
        patientId: patient.id, entityType: 'PatientMedia', entityId: id, action: 'Created', recordedBy: actingUserId, at,
        summary: `Added ${describePicture(input)}.`, afterSummary: input.notes, ids,
      })
      return { id, recordId }
    })
  } catch (error) {
    await files.remove(file)
    throw error
  }
}

/** What is said of a picture, when it is added and when it is corrected. */
export function checkFacts(t: Tx, facts: PictureFacts, at: Instant): void {
  if (isAfter(facts.takenAt, clinicDateOf(at))) throw unprocessable('PICTURE_TAKEN_LATER', undefined, 'takenAt')
  facts.teeth.forEach((code, i) => {
    if (getTooth(t, code) === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, `teeth.${String(i)}`)
  })
}

/** "Xray of 36, 37": the trail's plain words for a picture. */
export const describePicture = ({ type, teeth }: Pick<PictureFacts, 'type' | 'teeth'>): string => `${type} of ${teeth.length === 0 ? 'the whole mouth' : teeth.join(', ')}`
