/**
 * Staff send a notification (slice S16): page a colleague, alert someone,
 * announce to a role, or record a reminder for a patient. Recorded, not
 * delivered (`decisions.md`, ruling 6): the sender is the acting user and
 * every check is `recordNotification`'s.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import type { Ids } from '../../shared/ids.js'
import type { TargetType } from './domain/targets.js'
import type { NewNotification } from './notifications.repository.js'
import { recordNotification } from './record-notification.js'

export interface SendNotificationInput {
  recipientId: string | null
  recipientRole: string | null
  type: NewNotification['type']
  title: string
  body: string
  about: { type: TargetType; id: string } | null
}

export function sendNotification({ input, tx, clock, ids, actingUserId }: {
  input: SendNotificationInput
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}): { id: string } {
  const at = clock.now()
  return tx.write((t) => {
    const id = ids.next()
    recordNotification(t, { id, senderId: actingUserId, ...input, title: input.title.trim(), body: input.body.trim(), at })
    return { id }
  })
}
