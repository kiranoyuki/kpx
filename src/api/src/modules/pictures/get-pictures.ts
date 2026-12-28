/**
 * A patient's pictures, each with the clinical record it belongs to, and the file
 * behind one. Simple projections (`conventions.md` §2). Those marked as a mistake
 * are in the list, with what was wrong; a version that was corrected is not.
 */

import type { Transactor } from '@kpx/db'

import type { PictureFiles, StoredFile } from '../../platform/files/picture-files.js'
import { patientOfPerson } from '../clinical/clinical.repository.js'
import { trailEntries } from '../clinical/get-clinical-trail.js'
import { PICTURE_FORMATS, type PictureFormat } from './domain/picture-format.js'
import { getPicture, picturesOf, teethOn, type PictureFacts } from './pictures.repository.js'

export interface ListedPicture extends PictureFacts {
  id: string
  recordId: string
  takenBy: { name: string; role: string }
  fileName: string
  bytes: number
  uploadedAt: string
  /** Marked as a mistake, and why; null for one that counts. */
  mistake: { reason: string | null } | null
}

export function getPictures(tx: Transactor, personId: string): { pictures: ListedPicture[] } | undefined {
  return tx.read((t) => {
    const patient = patientOfPerson(t, personId)
    if (patient === undefined) return undefined
    const rows = picturesOf(t, patient.id)
    const teeth = teethOn(t, rows.map((row) => row.id))
    const reasons = new Map(trailEntries(t, patient.id).filter((e) => e.action === 'EnteredInError').map((e) => [e.entityId, e.reason]))
    return {
      pictures: rows.map((row) => ({
        id: row.id,
        recordId: row.clinical_record_id,
        type: row.type,
        stage: row.stage,
        teeth: teeth.get(row.id) ?? [],
        notes: row.notes,
        takenAt: row.taken_at,
        takenBy: { name: row.taken_by_name, role: row.taken_by_role },
        fileName: row.file_name,
        bytes: row.file_bytes,
        uploadedAt: row.uploaded_at,
        mistake: row.status === 'EnteredInError' ? { reason: reasons.get(row.id) ?? null } : null,
      })),
    }
  })
}

/** `small`: its small copy, or the picture itself when it has none. */
export async function getPictureFile({ id, small, files, tx }: { id: string; small: boolean; files: PictureFiles; tx: Transactor }): Promise<(StoredFile & { type: string }) | undefined> {
  const name = tx.read((t) => getPicture(t, id)?.file_url)
  const file = name === undefined ? undefined : await files.read(name, small)
  if (name === undefined || file === undefined) return undefined
  return { ...file, type: file.isSmall ? PICTURE_FORMATS.jpg : PICTURE_FORMATS[name.split('.').at(-1) as PictureFormat] }
}
