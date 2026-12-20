/** The notifications API (slice S16): my inbox, paging, reading once, what is owed to patients. */

import { apiFetch, jsonBody } from '../../shared/api/client'

export type NotificationType = 'Reminder' | 'Page' | 'Alert' | 'Announcement'

export interface InboxEntry {
  id: string
  type: NotificationType
  title: string
  body: string
  /** `direct` to me, or `broadcast` to my role. */
  addressed: 'direct' | 'broadcast'
  sender: string
  about: { type: string; id: string } | null
  isRead: boolean
  sent: string
}

export interface PatientNotice {
  id: string
  patient: string
  type: NotificationType
  title: string
  body: string
  sender: string
  about: { type: string; id: string } | null
  sent: string
}

export interface Recipient { id: string; name: string; role: string }

export interface SendBody { recipientId: string; type: 'Page' | 'Alert'; title: string; body: string }

export const notificationsApi = {
  inbox: () => apiFetch<{ unread: number; entries: InboxEntry[] }>('/api/clinic/inbox'),
  read: (id: string) => apiFetch<{ readAt: string }>(`/api/clinic/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' }),
  send: (body: SendBody) => apiFetch<{ id: string }>('/api/clinic/notifications', jsonBody(body)),
  recipients: () => apiFetch<{ recipients: Recipient[] }>('/api/clinic/notification-recipients'),
  patientNotices: () => apiFetch<{ notices: PatientNotice[] }>('/api/clinic/patient-notices'),
}

export const TYPE_COLOR: Record<NotificationType, string> = { Reminder: 'blue', Page: 'purple', Alert: 'red', Announcement: 'gold' }
