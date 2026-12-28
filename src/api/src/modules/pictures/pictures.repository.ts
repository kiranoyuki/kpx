/** SQL for patients' pictures (`patient_media`, module 5). Nothing here decides a rule, and nothing deletes. */

import type { Tx } from '@kpx/db'

export const PICTURE_TYPES = ['Photograph', 'Xray', 'Other'] as const
export const PICTURE_STAGES = ['Before', 'During', 'After'] as const

/** What is said of a picture. The rest is about its file. */
export interface PictureFacts {
  type: (typeof PICTURE_TYPES)[number]
  stage: (typeof PICTURE_STAGES)[number] | null
  /** None: it shows the whole mouth. */
  teeth: readonly string[]
  notes: string | null
  /** A day at the clinic. */
  takenAt: string
}

export interface PictureRow {
  id: string
  patient_id: string
  clinical_record_id: string
  type: PictureFacts['type']
  stage: PictureFacts['stage']
  notes: string | null
  taken_at: string
  taken_by: string
  uploaded_by: string
  uploaded_at: string
  file_url: string
  file_name: string
  file_bytes: number
  status: 'Active' | 'EnteredInError' | 'Replaced'
  replaces_id: string | null
}

const PICTURE = ['id', 'patient_id', 'clinical_record_id', 'type', 'stage', 'notes', 'taken_at', 'taken_by', 'uploaded_by', 'uploaded_at', 'file_url', 'file_name', 'file_bytes', 'status', 'replaces_id'] as const

export function getPicture(tx: Tx, id: string): PictureRow | undefined {
  return tx.get<PictureRow>(tx.qb.selectFrom('patient_media').select(PICTURE).where('id', '=', id))
}

export type ListedPictureRow = PictureRow & { taken_by_name: string; taken_by_role: string }

/** A patient's pictures, last taken first: those that count and those marked as a mistake, never a replaced version. */
export function picturesOf(tx: Tx, patientId: string): ListedPictureRow[] {
  return tx.all<ListedPictureRow>(
    tx.qb
      .selectFrom('patient_media as m')
      .innerJoin('app_user as u', 'u.id', 'm.taken_by')
      .select(PICTURE.map((column) => `m.${column}` as const))
      .select(['u.full_name as taken_by_name', 'u.role as taken_by_role'])
      .where('m.patient_id', '=', patientId)
      .where('m.status', '!=', 'Replaced')
      .orderBy('m.taken_at', 'desc')
      .orderBy('m.uploaded_at', 'desc')
      .orderBy('m.id'),
  )
}

/** The teeth each picture shows, in the order of their codes. */
export function teethOn(tx: Tx, pictureIds: readonly string[]): Map<string, string[]> {
  const teeth = new Map<string, string[]>()
  if (pictureIds.length === 0) return teeth
  const rows = tx.all<{ media_id: string; tooth_code: string }>(
    tx.qb.selectFrom('patient_media_tooth').select(['media_id', 'tooth_code']).where('media_id', 'in', pictureIds).orderBy('tooth_code'),
  )
  for (const row of rows) teeth.set(row.media_id, [...(teeth.get(row.media_id) ?? []), row.tooth_code])
  return teeth
}

export interface NewPicture extends PictureFacts {
  id: string
  patientId: string
  clinicalRecordId: string
  takenBy: string
  uploadedBy: string
  uploadedAt: string
  file: string
  fileName: string
  bytes: number
  /** The version this one takes the place of. */
  replacesId?: string
}

export function insertPicture(tx: Tx, picture: NewPicture): void {
  tx.run(
    tx.qb.insertInto('patient_media').values({
      id: picture.id,
      patient_id: picture.patientId,
      clinical_record_id: picture.clinicalRecordId,
      type: picture.type,
      stage: picture.stage,
      notes: picture.notes,
      taken_at: picture.takenAt,
      taken_by: picture.takenBy,
      uploaded_by: picture.uploadedBy,
      uploaded_at: picture.uploadedAt,
      file_url: picture.file,
      file_name: picture.fileName,
      file_bytes: picture.bytes,
      status: 'Active',
      replaces_id: picture.replacesId ?? null,
    }),
  )
  for (const tooth of picture.teeth) tx.run(tx.qb.insertInto('patient_media_tooth').values({ media_id: picture.id, tooth_code: tooth }))
}

/** What it says stays as it was; only what it counts for changes. */
export function setPictureStatus(tx: Tx, id: string, status: 'EnteredInError' | 'Replaced'): void {
  tx.run(tx.qb.updateTable('patient_media').set({ status }).where('id', '=', id))
}
