/**
 * Mark a notification read (slice S16). Only its own reader may, and only
 * once: a second call changes nothing and answers with the first read time.
 *
 * | Rule | Code                       | Status | How |
 * |------|----------------------------|--------|-----|
 * | 79   | `NOTIF_READ_ONE_WAY`       | —      | structural: no route un-reads, and `markRead` only sets read |
 * | —    | `BROADCAST_CANNOT_BE_READ` | 409    | an announcement has no single reader (`ck_notif_broadcast_unread`) |
 * | —    | `NOT_FOUND`                | 404    | not addressed to the caller: a 404, never a 403 that confirms it exists |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound } from '../../shared/errors/AppError.js'
import { canonicalStamp } from '../planning/domain/decision-chain.js'
import { getNotification, markRead } from './notifications.repository.js'

export function markNotificationRead({ notificationId, tx, clock, readerId }: {
  notificationId: string
  tx: Transactor
  clock: Clock
  readerId: string
}): { id: string; readAt: string } {
  const at = clock.now()
  return tx.write((t) => {
    const n = getNotification(t, notificationId)
    if (n === undefined) throw notFound('NOT_FOUND')
    if (n.recipient_id === null) throw conflict('BROADCAST_CANNOT_BE_READ')
    if (n.recipient_id !== readerId) throw notFound('NOT_FOUND')
    if (n.is_read === 1 && n.read_at !== null) return { id: n.id, readAt: canonicalStamp(n.read_at) }
    markRead(t, n.id, at)
    return { id: n.id, readAt: canonicalStamp(at) }
  })
}
