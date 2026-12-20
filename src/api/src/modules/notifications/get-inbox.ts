/**
 * My inbox (slice S16), from `v_inbox`: what was addressed to me, and the
 * announcements to my role, newest first. The unread count is of direct
 * notifications only — an announcement has no single reader, so it can
 * never be marked read and would never leave the count.
 */

import type { Transactor } from '@kpx/db'

import { canonicalStamp } from '../planning/domain/decision-chain.js'
import { inboxOf, pageableStaff, toPatients } from './notifications.repository.js'

export interface InboxEntry {
  id: string
  type: string
  title: string
  body: string
  /** `direct`, or `broadcast` to the reader's role. */
  addressed: string
  sender: string
  about: { type: string; id: string } | null
  isRead: boolean
  sent: string
}

const about = (type: string | null, id: string | null) => (type === null || id === null ? null : { type, id })

export function getInbox(tx: Transactor, readerId: string): { unread: number; entries: InboxEntry[] } {
  return tx.read((t) => {
    const entries = inboxOf(t, readerId)
      .map((r) => ({
        id: r.notification_id, type: r.type, title: r.title, body: r.body, addressed: r.addressed, sender: r.sender,
        about: about(r.related_entity_type, r.related_entity_id), isRead: r.is_read === 1, sent: canonicalStamp(r.sent_at),
      }))
      .sort((a, b) => b.sent.localeCompare(a.sent) || b.id.localeCompare(a.id))
    return { unread: entries.filter((e) => e.addressed === 'direct' && !e.isRead).length, entries }
  })
}

export interface PatientNotice {
  id: string
  patient: string
  type: string
  title: string
  body: string
  sender: string
  about: { type: string; id: string } | null
  sent: string
}

/** Who can be paged: the staff at the clinic today, by name. */
export function getRecipients(tx: Transactor): { recipients: { id: string; name: string; role: string }[] } {
  return tx.read((t) => ({ recipients: pageableStaff(t).map((r) => ({ id: r.id, name: r.full_name, role: r.role })) }))
}

/** What is owed to patients — recorded here, delivered by a channel that does not exist yet. Newest first. */
export function getPatientNotices(tx: Transactor): { notices: PatientNotice[] } {
  return tx.read((t) => ({
    notices: toPatients(t, 50).map((r) => ({
      id: r.id, patient: r.patient, type: r.type, title: r.title, body: r.body, sender: r.sender ?? 'system',
      about: about(r.related_entity_type, r.related_entity_id), sent: canonicalStamp(r.sent_at),
    })),
  }))
}
