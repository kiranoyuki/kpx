/**
 * "Ghi nhầm": a picture that should not be there, such as another patient's. It is
 * never deleted, neither its row nor its file: it is marked, with what was wrong,
 * and drops out of the record. On a record that is only read nothing is marked any
 * more (`RECORD_NOT_IN_USE`). The mark and its trail row are one `write()`.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { appendClinicalEntry } from '../clinical/append-clinical-entry.js'
import { mustBeInUse } from '../clinical/record-in-use.js'
import { describePicture } from './add-picture.js'
import { getPicture, setPictureStatus, teethOn } from './pictures.repository.js'

export interface MarkPictureDeps {
  input: { pictureId: string; reason: string }
  tx: Transactor
  clock: Clock
  ids: Ids
  /** `app_user.id` of whoever marks it. */
  actingUserId: string
}

export function markPictureEnteredInError({ input, tx, clock, ids, actingUserId }: MarkPictureDeps): { id: string; status: 'EnteredInError' } {
  return tx.write((t) => {
    const picture = getPicture(t, input.pictureId)
    if (picture === undefined) throw notFound('NOT_FOUND')
    mustBeInUse(t, picture)
    if (picture.status !== 'Active') throw conflict('PICTURE_NOT_CURRENT')
    setPictureStatus(t, picture.id, 'EnteredInError')
    appendClinicalEntry(t, {
      patientId: picture.patient_id, entityType: 'PatientMedia', entityId: picture.id, action: 'EnteredInError', recordedBy: actingUserId, at: clock.now(),
      summary: `Marked ${describePicture({ type: picture.type, teeth: teethOn(t, [picture.id]).get(picture.id) ?? [] })} as entered in error.`,
      beforeSummary: picture.status, afterSummary: 'EnteredInError', reason: input.reason, ids,
    })
    return { id: picture.id, status: 'EnteredInError' }
  })
}
