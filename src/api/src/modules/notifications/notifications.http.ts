/** HTTP shapes for notifications (slice S16): Zod in, plain values out. */

import { z } from 'zod'

import { optionalId } from '../../platform/http/fields.js'
import { TARGET_TYPES } from './domain/targets.js'
import type { SendNotificationInput } from './send-notification.js'

export const sendNotificationBody = z.object({
  recipientId: optionalId,
  recipientRole: z.enum(['Manager', 'Doctor', 'Receptionist', 'Accountant', 'Assistant', 'Patient']).optional(),
  type: z.enum(['Reminder', 'Page', 'Alert', 'Announcement']),
  title: z.string().max(200),
  body: z.string().max(2000),
  relatedEntityType: z.enum(TARGET_TYPES).optional(),
  relatedEntityId: optionalId,
})

export const toSendNotificationInput = (b: z.infer<typeof sendNotificationBody>): SendNotificationInput => ({
  recipientId: b.recipientId ?? null,
  recipientRole: b.recipientRole ?? null,
  type: b.type,
  title: b.title,
  body: b.body,
  about: b.relatedEntityType === undefined ? null : { type: b.relatedEntityType, id: b.relatedEntityId ?? '' },
})
