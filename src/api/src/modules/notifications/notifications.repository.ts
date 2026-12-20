/**
 * Notification rows (slice S16). `insertNotification` is reached only
 * through `recordNotification`; `markRead` is the one update, and it touches
 * only the read state (rules 73, 79).
 */

import type { Tx } from '@kpx/db'

import { TARGET_TABLE, type TargetType } from './domain/targets.js'

export function targetExists(tx: Tx, type: TargetType, id: string): boolean {
  // Eight tables, each keyed by `id`; the cast names one so the builder can type the `id` column.
  const table = TARGET_TABLE[type] as 'appointment'
  return tx.get(tx.qb.selectFrom(table).select('id').where('id', '=', id)) !== undefined
}

export interface PersonFacts {
  id: string
  full_name: string
  employment_status: string | null
}

/** A person, and their employment status if they are staff (null for a patient). */
export function personFacts(tx: Tx, userId: string): PersonFacts | undefined {
  return tx.get<PersonFacts>(
    tx.qb
      .selectFrom('app_user as u')
      .leftJoin('staff_profile as sp', 'sp.user_id', 'u.id')
      .select(['u.id', 'u.full_name', 'sp.employment_status'])
      .where('u.id', '=', userId),
  )
}

export interface NewNotification {
  id: string
  senderId: string | null
  recipientId: string | null
  recipientRole: string | null
  type: 'Reminder' | 'Page' | 'Alert' | 'Announcement'
  title: string
  body: string
  about: { type: TargetType; id: string } | null
  at: string
}

export function insertNotification(tx: Tx, n: NewNotification): void {
  tx.run(
    tx.qb.insertInto('notification').values({
      id: n.id,
      sender_id: n.senderId,
      recipient_id: n.recipientId,
      recipient_role: n.recipientRole,
      type: n.type,
      title: n.title,
      body: n.body,
      related_entity_type: n.about?.type ?? null,
      related_entity_id: n.about?.id ?? null,
      is_read: 0,
      read_at: null,
      sent_at: n.at,
    }),
  )
}

export interface NotificationRow {
  id: string
  recipient_id: string | null
  recipient_role: string | null
  is_read: number
  read_at: string | null
}

export function getNotification(tx: Tx, id: string): NotificationRow | undefined {
  return tx.get<NotificationRow>(
    tx.qb.selectFrom('notification').select(['id', 'recipient_id', 'recipient_role', 'is_read', 'read_at']).where('id', '=', id),
  )
}

/** Rules 73 and 79: the only change a notification ever takes — unread to read, never back. */
export function markRead(tx: Tx, id: string, at: string): void {
  tx.run(tx.qb.updateTable('notification').set({ is_read: 1, read_at: at }).where('id', '=', id).where('is_read', '=', 0))
}

export interface InboxRow {
  notification_id: string
  type: string
  title: string
  body: string
  addressed: string
  sender: string
  related_entity_type: string | null
  related_entity_id: string | null
  is_read: number
  sent_at: string
}

export function inboxOf(tx: Tx, userId: string): InboxRow[] {
  return tx.all<InboxRow>(
    tx.qb
      .selectFrom('v_inbox')
      .select(['notification_id', 'type', 'title', 'body', 'addressed', 'sender', 'related_entity_type', 'related_entity_id', 'is_read', 'sent_at'])
      .where('user_id', '=', userId),
  )
}

export interface RecipientRow {
  id: string
  full_name: string
  role: string
}

/** Staff who can be paged now: at the clinic, not Departed or OnLeave (rule 74). */
export function pageableStaff(tx: Tx): RecipientRow[] {
  return tx.all<RecipientRow>(
    tx.qb
      .selectFrom('app_user as u')
      .innerJoin('staff_profile as sp', 'sp.user_id', 'u.id')
      .select(['u.id', 'u.full_name', 'u.role'])
      .where('sp.employment_status', 'in', ['Intern', 'Active'])
      .orderBy('u.full_name'),
  )
}

export interface ToPatientRow {
  id: string
  patient: string
  type: string
  title: string
  body: string
  sender: string | null
  related_entity_type: string | null
  related_entity_id: string | null
  sent_at: string
}

/** What is recorded for patients — addressed to one, not to staff — newest first. */
export function toPatients(tx: Tx, limit: number): ToPatientRow[] {
  return tx.all<ToPatientRow>(
    tx.qb
      .selectFrom('notification as n')
      .innerJoin('app_user as r', 'r.id', 'n.recipient_id')
      .leftJoin('staff_profile as sp', 'sp.user_id', 'r.id')
      .leftJoin('app_user as s', 's.id', 'n.sender_id')
      .select(['n.id', 'r.full_name as patient', 'n.type', 'n.title', 'n.body', 's.full_name as sender', 'n.related_entity_type', 'n.related_entity_id', 'n.sent_at'])
      .where('sp.id', 'is', null)
      .orderBy('n.sent_at', 'desc')
      .orderBy('n.id', 'desc')
      .limit(limit),
  )
}
