/**
 * The reminder a booking owes its patient (slice S16), recorded inside the
 * booking's own write — the outbox contract (`conventions.md` §3). Nothing
 * is sent: the row is what a delivery channel will one day pick up
 * (`decisions.md`, ruling 6). The wording is the clinic's own record, in
 * English like every other note the API writes.
 */

import type { Tx } from '@kpx/db'

import { personFacts } from './notifications.repository.js'
import { recordNotification } from './record-notification.js'

export function recordAppointmentReminder(t: Tx, r: {
  id: string
  appointmentId: string
  personId: string
  doctorUserId: string
  date: string
  time: string
  at: string
}): void {
  const doctor = personFacts(t, r.doctorUserId)?.full_name ?? 'your doctor'
  recordNotification(t, {
    id: r.id,
    senderId: null,
    recipientId: r.personId,
    recipientRole: null,
    type: 'Reminder',
    title: `Appointment on ${r.date} at ${r.time}`,
    body: `Reminder: you have an appointment on ${r.date} at ${r.time} with ${doctor}. Please arrive ten minutes early.`,
    about: { type: 'Appointment', id: r.appointmentId },
    at: r.at,
  })
}
