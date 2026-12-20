/**
 * The one notification writer (slice S16), inside the caller's write — the
 * outbox contract (`conventions.md` §3): a command that owes a message
 * records it in its own transaction and sends nothing. Delivery is out of
 * scope (`decisions.md`, ruling 6); the row is the record of what is owed.
 *
 * | Rule  | Code                               | Field              | Status |
 * |-------|------------------------------------|--------------------|--------|
 * | —     | `ck_notif_*` codes (title, body, one recipient, Page direct, Announcement broad, not to self) | — | 422 |
 * | 74    | `NOTIF_TO_DEPARTED`                | `recipientId`      | 422    |
 * | 80–87 | `NOTIF_TARGET_MISSING_*`, one per target type | `relatedEntityId` | 422 |
 * | 75–78 | `NOTIF_*_OTHER_PATIENT`, one per owned type   | `relatedEntityId` | 422 |
 *
 * A missing target is checked before whose it is: a row that does not exist
 * belongs to no one. Ownership (75–78) applies when the recipient is a
 * patient; staff are told about patients' records as part of their work.
 */

import type { Tx } from '@kpx/db'

import { unprocessable } from '../../shared/errors/AppError.js'
import { ownerOf, OWNED_ENTITIES } from '../people/owner-of.js'
import { OTHER_PATIENT, TARGET_MISSING } from './domain/targets.js'
import { insertNotification, personFacts, targetExists, type NewNotification } from './notifications.repository.js'

/** Rule 74: who is no longer at the clinic to be paged. */
const AWAY: ReadonlySet<string> = new Set(['Departed', 'OnLeave'])

export function recordNotification(t: Tx, n: NewNotification): void {
  if (n.title.trim() === '') throw unprocessable('NOTIFICATION_NEEDS_TITLE', undefined, 'title')
  if (n.body.trim() === '') throw unprocessable('NOTIFICATION_NEEDS_BODY', undefined, 'body')
  if ((n.recipientId === null) === (n.recipientRole === null)) throw unprocessable('NOTIFICATION_NEEDS_ONE_RECIPIENT', undefined, 'recipientId')
  if (n.type === 'Page' && n.recipientId === null) throw unprocessable('PAGE_NEEDS_RECIPIENT', undefined, 'recipientId')
  if (n.type === 'Announcement' && n.recipientRole === null) throw unprocessable('ANNOUNCEMENT_NEEDS_ROLE', undefined, 'recipientRole')
  if (n.senderId !== null && n.senderId === n.recipientId) throw unprocessable('NOTIFICATION_TO_SELF', undefined, 'recipientId')

  const recipient = n.recipientId === null ? undefined : personFacts(t, n.recipientId)
  if (n.recipientId !== null && recipient === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'recipientId')
  // Rule 74.
  if (recipient?.employment_status != null && AWAY.has(recipient.employment_status) && (n.type === 'Page' || n.type === 'Announcement')) {
    throw unprocessable('NOTIF_TO_DEPARTED', undefined, 'recipientId')
  }

  if (n.about !== null) {
    // Rules 80–87.
    if (!targetExists(t, n.about.type, n.about.id)) throw unprocessable(TARGET_MISSING[n.about.type], undefined, 'relatedEntityId')
    // Rules 75–78: a patient hears only about what is theirs.
    const owned = OWNED_ENTITIES.find((e) => e === n.about?.type)
    if (recipient !== undefined && recipient.employment_status === null && owned !== undefined) {
      if (ownerOf(t, owned, n.about.id) !== recipient.id) throw unprocessable(OTHER_PATIENT[owned], undefined, 'relatedEntityId')
    }
  }
  insertNotification(t, n)
}
