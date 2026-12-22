/**
 * Notifications through the real router (slice S16): the inbox, sending,
 * reading once, what is owed to patients, and the routes that do not exist.
 * The book → reminder → inbox path runs with the scheduling routes mounted
 * too, as the app mounts them. Codes and fields only (§8).
 */

import { afterEach, describe, expect, it } from 'vitest'

import { createTestApi, type TestApi } from '../../../test/helpers/api.js'
import { CLINIC_ROUTES } from '../../clinic-routes.js'

const open: TestApi[] = []
function api(): TestApi {
  const created = createTestApi({ routes: { clinic: [...CLINIC_ROUTES] } })
  open.push(created)
  return created
}
afterEach(async () => {
  for (const c of open.splice(0)) await c.close()
})

const inbox = async (t: TestApi, as: string) => (await t.inject({ method: 'GET', url: '/api/clinic/inbox', as })).json()

describe('a booking → its reminder is owed to the patient, recorded and not sent', () => {
  it('POST /appointments records the reminder; GET /patient-notices lists it for the desk', async () => {
    const t = api()
    const booked = await t.inject({
      method: 'POST', url: '/api/clinic/appointments', as: 'u-mgr01',
      payload: { personId: 'u-pat01', doctorId: 'st-doc01', chairId: 'ch-01', date: '2026-09-10', time: '09:00', durationMinutes: 30, type: 'Consultation' },
    })
    const notices = await t.inject({ method: 'GET', url: '/api/clinic/patient-notices', as: 'u-mgr01' })

    expect(booked.statusCode).toBe(201)
    expect(notices.json().notices[0]).toMatchObject({
      patient: 'Hoàng Văn Tuấn', type: 'Reminder', title: 'Appointment on 2026-09-10 at 09:00', sender: 'system',
      about: { type: 'Appointment', id: booked.json().id },
    })
  })
})

describe('page → inbox → read once', () => {
  it('the page is unread, then read, and a second read changes nothing', async () => {
    const t = api()
    const sent = await t.inject({ method: 'POST', url: '/api/clinic/notifications', as: 'u-mgr01', payload: { doneBy: 'u-rec01', recipientId: 'u-mgr01', type: 'Page', title: 'Chair 1', body: 'Your 15:00 is seated.' } })
    const id = sent.json().id
    const before = await inbox(t, 'u-mgr01')
    const first = await t.inject({ method: 'POST', url: `/api/clinic/notifications/${id}/read`, as: 'u-mgr01' })
    const again = await t.inject({ method: 'POST', url: `/api/clinic/notifications/${id}/read`, as: 'u-mgr01' })
    const after = await inbox(t, 'u-mgr01')

    expect(sent.statusCode).toBe(201)
    expect(before.entries[0]).toMatchObject({ id, isRead: false, sender: 'Phạm Thu Hà' })
    expect([first.statusCode, again.json()]).toEqual([200, first.json()])
    expect(after.unread).toBe(before.unread - 1)
  })

  it.each([
    [{ recipientId: 'u-doc03', type: 'Page', title: 'x', body: 'y' }, 422, 'NOTIF_TO_DEPARTED', 'recipientId'],
    [{ recipientId: 'u-doc01', type: 'Page', title: 'x', body: 'y', relatedEntityType: 'Equipment', relatedEntityId: 'eq-nope' }, 422, 'NOTIF_TARGET_MISSING_EQUIPMENT', 'relatedEntityId'],
    [{ recipientId: 'u-pat03', type: 'Reminder', title: 'x', body: 'y', relatedEntityType: 'Invoice', relatedEntityId: 'inv-01' }, 422, 'NOTIF_INVOICE_OTHER_PATIENT', 'relatedEntityId'],
    [{ recipientId: 'u-doc01', type: 'Letter', title: 'x', body: 'y' }, 400, 'VALIDATION_FAILED', 'type'],
  ])('%j → %s %s', async (payload, status, code, field) => {
    const r = await api().inject({ method: 'POST', url: '/api/clinic/notifications', as: 'u-mgr01', payload })
    expect([r.statusCode, r.json().error]).toEqual([status, expect.objectContaining({ code, field })])
  })

  it('someone else\'s notification is a 404; an announcement cannot be marked read', async () => {
    const t = api()
    const other = await t.inject({ method: 'POST', url: '/api/clinic/notifications/nt-06/read', as: 'u-mgr01' })
    const broadcast = await t.inject({ method: 'POST', url: '/api/clinic/notifications/nt-11/read', as: 'u-mgr01' })
    expect([other.statusCode, broadcast.statusCode, broadcast.json().error.code]).toEqual([404, 409, 'BROADCAST_CANNOT_BE_READ'])
  })

  it('the recipients to page are the staff at the clinic: no one who left or is on leave', async () => {
    const r = await api().inject({ method: 'GET', url: '/api/clinic/notification-recipients', as: 'u-mgr01' })
    const ids = r.json().recipients.map((p: { id: string }) => p.id)
    expect(ids).toEqual(expect.arrayContaining(['u-mgr01', 'u-doc01', 'u-ast01']))
    expect(ids).not.toEqual(expect.arrayContaining(['u-doc03']))
    expect(ids.some((id: string) => id === 'u-doc02' || id.startsWith('u-pat'))).toBe(false)
  })

  it('73 and 79: no route edits, un-reads or removes a notification', async () => {
    const t = api()
    for (const [method, url] of [['PUT', 'nt-06'], ['PATCH', 'nt-06'], ['DELETE', 'nt-06'], ['POST', 'nt-06/unread'], ['DELETE', 'nt-06/read']] as const) {
      expect((await t.inject({ method, url: `/api/clinic/notifications/${url}`, as: 'u-mgr01' })).statusCode).toBe(404)
    }
  })
})
