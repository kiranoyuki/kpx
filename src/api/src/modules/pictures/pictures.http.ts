/** The HTTP boundary for patients' pictures: what is said of one, and the file it comes with. */

import { z } from 'zod'

import { blankToUndefined, isCalendarDate, optionalId, optionalText } from '../../platform/http/fields.js'
import { uploadedFile } from '../../platform/http/upload.js'
import { toothCode } from '../clinical/fields.http.js'
import type { AddPictureInput } from './add-picture.js'
import { PICTURE_STAGES, PICTURE_TYPES, type PictureFacts } from './pictures.repository.js'

/** What the page makes is 20 to 60 KB. */
const MOST_SMALL_BYTES = 1_000_000

export const pictureFactsBody = z.object({
  type: z.enum(PICTURE_TYPES),
  stage: z.preprocess(blankToUndefined, z.enum(PICTURE_STAGES).optional()),
  teeth: z.array(toothCode).max(52).default([]),
  notes: optionalText(1000),
  takenAt: z.string().refine(isCalendarDate),
})

export const addPictureBody = pictureFactsBody.extend({
  recordId: optionalId,
  file: uploadedFile,
  small: uploadedFile.refine((file) => file.bytes.length <= MOST_SMALL_BYTES).optional(),
})

/** Unlike a finding's, the reason is asked for: the picture may be of somebody else. */
export const markPictureBody = z.object({ reason: z.string().trim().min(1).max(500) })

export const pictureFileQuery = z.object({ size: z.enum(['small']).optional() })

export function toPictureFacts(body: z.infer<typeof pictureFactsBody>): PictureFacts {
  return { type: body.type, stage: body.stage ?? null, teeth: [...new Set(body.teeth)], notes: body.notes ?? null, takenAt: body.takenAt }
}

export function toAddPictureInput(personId: string, body: z.infer<typeof addPictureBody>): AddPictureInput {
  return {
    ...toPictureFacts(body), personId, recordId: body.recordId ?? null, small: body.small?.bytes ?? null,
    file: { name: body.file.name.trim().slice(-200) || 'ảnh', bytes: body.file.bytes },
  }
}
