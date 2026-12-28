/** A patient's pictures: what is said of each, and the file behind it. */

import { useQuery } from '@tanstack/react-query'

import { apiFetch, apiFile } from '../../shared/api/client'
import { useClinic, type Role } from '../../shared/desk/api'
import type { Prepared } from './files'

export const PICTURE_TYPES = ['Photograph', 'Xray', 'Other'] as const
export type PictureType = (typeof PICTURE_TYPES)[number]
export const PICTURE_STAGES = ['Before', 'During', 'After'] as const
export type PictureStage = (typeof PICTURE_STAGES)[number]

export interface Picture {
  id: string
  /** The clinical record it belongs to. */
  recordId: string
  type: PictureType
  stage: PictureStage | null
  /** None: the whole mouth. */
  teeth: string[]
  notes: string | null
  takenAt: string
  takenBy: { name: string; role: Role }
  fileName: string
  bytes: number
  uploadedAt: string
  mistake: { reason: string | null } | null
}

/** Newest first. Those marked as a mistake are among them. */
export const usePictures = (personId: string) => useClinic<{ pictures: Picture[] }>(`/patients/${personId}/pictures`)

export interface NewPicture extends Pick<Picture, 'type' | 'stage' | 'teeth' | 'notes' | 'takenAt'> { recordId: string | undefined; doneBy: string | undefined }

export function sendPicture(personId: string, said: NewPicture, { file, small }: Prepared): Promise<{ id: string }> {
  const body = new FormData()
  body.append('data', JSON.stringify(said))
  body.append('file', file, file.name)
  body.append('small', small, 'small.jpg')
  return apiFetch(`/api/clinic/patients/${personId}/pictures`, { method: 'POST', body })
}

export const fileOf = (id: string): Promise<Blob> => apiFile(`/api/clinic/pictures/${id}/file`)

/** A file never changes, so it is asked for once. The big ones are let go soon after they were looked at. */
export const usePictureFile = (id: string, size: 'small' | 'full', wanted = true) => useQuery({
  queryKey: ['picture', id, size], queryFn: () => (size === 'full' ? fileOf(id) : apiFile(`/api/clinic/pictures/${id}/file?size=small`)),
  enabled: wanted, staleTime: 'static', gcTime: size === 'full' ? 30_000 : 300_000, retry: 1,
})
