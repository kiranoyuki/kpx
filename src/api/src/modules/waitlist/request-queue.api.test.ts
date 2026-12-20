/**
 * Online requests through the real router (slice S17): reception books one
 * and the requester's reference reads Booked; the accountant can't reach the
 * queue. Codes only (§8).
 */

import { afterEach, describe, expect, it } from 'vitest'

import { createTestApi, type TestApi } from '../../../test/helpers/api.js'
import { CLINIC_ROUTES } from '../../clinic-routes.js'
import { waitlistPublicRoutes } from './waitlist.routes.js'

const open: TestApi[] = []
function api(): TestApi {
  const created = createTestApi({ routes: { clinic: [...CLINIC_ROUTES], public: [waitlistPublicRoutes] } })
  open.push(created)
  return created
}
afterEach(async () => {
  for (const c of open.splice(0)) await c.close()
})

describe('submit on the patient side → book at the desk → the reference reads Booked', () => {
  it('the whole loop, across both route groups', async () => {
    const t = api()
    const made = await t.inject({ method: 'POST', url: '/api/public/booking-requests', payload: { fullName: 'Trương Gia Hân', phone: '0903555123', preferredDate: '2026-09-09', preferredPeriod: 'Afternoon' } })
    const queue = await t.inject({ method: 'GET', url: '/api/clinic/booking-requests', as: 'u-rec01' })
    const mine = queue.json().requests.find((r: { reference: string }) => r.reference === made.json().reference)
    const booked = await t.inject({
      method: 'POST', url: `/api/clinic/booking-requests/${mine.id}/book`, as: 'u-rec01',
      payload: { doctorId: 'st-doc01', chairId: 'ch-02', date: '2026-09-09', time: '14:00', durationMinutes: 30, type: 'Consultation' },
    })
    const again = await t.inject({
      method: 'POST', url: `/api/clinic/booking-requests/${mine.id}/book`, as: 'u-rec01',
      payload: { doctorId: 'st-doc01', chairId: 'ch-02', date: '2026-09-09', time: '15:00', durationMinutes: 30, type: 'Consultation' },
    })
    const looked = await t.inject({ method: 'GET', url: `/api/public/booking-requests/${made.json().reference}` })

    expect([booked.statusCode, booked.json().scheduledAt]).toEqual([200, '2026-09-09 14:00:00'])
    expect([again.statusCode, again.json().error.code]).toEqual([409, 'BOOKING_REQUEST_ALREADY_HANDLED'])
    expect(looked.json().status).toBe('Booked')
  })

  it('decline needs a reason; with one, the reference reads Declined', async () => {
    const t = api()
    const blank = await t.inject({ method: 'POST', url: '/api/clinic/booking-requests/breq-01/decline', as: 'u-rec01', payload: { reason: '' } })
    const ok = await t.inject({ method: 'POST', url: '/api/clinic/booking-requests/breq-01/decline', as: 'u-rec01', payload: { reason: 'Fully booked that week.' } })
    const looked = await t.inject({ method: 'GET', url: '/api/public/booking-requests/H7Q2-M4KX' })
    expect([blank.statusCode, blank.json().error.code]).toEqual([422, 'BOOKING_REQUEST_DECLINE_NEEDS_REASON'])
    expect([ok.statusCode, looked.json().status]).toEqual([200, 'Declined'])
  })

  it('the queue is reception\'s and the care team\'s, not the accountant\'s', async () => {
    const r = await api().inject({ method: 'GET', url: '/api/clinic/booking-requests', as: 'u-acc01' })
    expect([r.statusCode, r.json().error.code]).toEqual([403, 'ROLE_NOT_PERMITTED'])
  })
})
