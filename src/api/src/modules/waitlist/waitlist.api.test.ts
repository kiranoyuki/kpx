/**
 * The public waitlist through the real router (slice S17): no sign-in, a
 * reference that tells status and nothing else, the booking fields refused
 * by rule, and the rate limit. Codes only (§8).
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { createTestApi, TEST_NOW, type TestApi } from '../../../test/helpers/api.js'
import { waitlistPublicRoutes } from './waitlist.routes.js'

const open: TestApi[] = []
function api(clock = FixedClock(TEST_NOW), trustProxy?: string): TestApi {
  const created = createTestApi({ routes: { public: [waitlistPublicRoutes] }, clock, trustProxy })
  open.push(created)
  return created
}
afterEach(async () => {
  for (const c of open.splice(0)) await c.close()
})

const ASK = { fullName: 'Trương Gia Hân', phone: '0903 555 123', preferredDate: '2026-09-09', preferredPeriod: 'Afternoon', serviceCategoryId: 'sc-01' }
const post = (t: TestApi, payload: object) => t.inject({ method: 'POST', url: '/api/public/booking-requests', payload })

describe('submit → look it up, with no sign-in', () => {
  it('201 with a reference; the lookup answers its status and nothing about the person', async () => {
    const t = api()
    const made = await post(t, ASK)
    const { reference } = made.json()
    const looked = await t.inject({ method: 'GET', url: `/api/public/booking-requests/${reference.toLowerCase().replace('-', '')}` })

    expect(made.statusCode).toBe(201)
    expect(looked.json()).toEqual({ reference, status: 'Pending' })
  })

  it('the seed\'s booked request reads Booked; a wrong reference is a 404, never a 403', async () => {
    const t = api()
    const booked = await t.inject({ method: 'GET', url: '/api/public/booking-requests/B3N8-RT5W' })
    const wrong = await t.inject({ method: 'GET', url: '/api/public/booking-requests/ZZZZ-ZZZZ' })
    expect(booked.json()).toEqual({ reference: 'B3N8-RT5W', status: 'Booked' })
    expect([wrong.statusCode, wrong.json().error.code]).toEqual([404, 'REQUEST_REFERENCE_UNKNOWN'])
  })

  it('the services list carries names and a "from" price, for the patient app', async () => {
    const r = await api().inject({ method: 'GET', url: '/api/public/services' })
    expect(r.json().services[0]).toMatchObject({ id: 'sc-01', name: 'Consultation', fromPriceVnd: expect.any(Number) })
    // The clinic's 294 have no price yet: they are for staff to plan.
    expect(r.json().services.filter((s: { fromPriceVnd: number | null }) => s.fromPriceVnd === null)).toEqual([])
  })
})

describe('a request that tries to be a booking says which rule it broke', () => {
  it.each([
    ['doctorId', 'st-doc01', 'WAITLIST_NOT_APPOINTMENT'],
    ['time', '09:00', 'WAITLIST_NOT_APPOINTMENT'],
    ['chairId', 'ch-01', 'WAITLIST_NO_CAPACITY_HOLD'],
    ['depositVnd', 500000, 'WAITLIST_NO_PAYMENT'],
  ])('%s → %s', async (field, value, code) => {
    const r = await post(api(), { ...ASK, [field]: value })
    expect([r.statusCode, r.json().error]).toEqual([422, expect.objectContaining({ code, field })])
  })

  it('any other unknown field is a plain validation failure', async () => {
    const r = await post(api(), { ...ASK, favouriteColour: 'blue' })
    expect([r.statusCode, r.json().error.code]).toEqual([400, 'VALIDATION_FAILED'])
  })

  it('139 through the router: the seed\'s open morning, phone written another way', async () => {
    const r = await post(api(), { ...ASK, phone: '+84 987 000 111', preferredDate: '2026-09-08', preferredPeriod: 'Morning' })
    expect([r.statusCode, r.json().error.code, r.json().error.field]).toEqual([409, 'WAITLIST_DUPLICATE', 'phone'])
  })
})

describe('rate limit', () => {
  it('five submissions per caller per fifteen minutes; the sixth waits for the window', async () => {
    const clock = FixedClock(TEST_NOW)
    const t = api(clock)
    const statuses: number[] = []
    for (let i = 0; i < 6; i += 1) statuses.push((await post(t, { ...ASK, phone: `090355510${i}` })).statusCode)
    const sixth = await post(t, { ...ASK, phone: '0903555199' })
    clock.advance(15 * 60 * 1000)
    const later = await post(t, { ...ASK, phone: '0903555199' })

    expect(statuses).toEqual([201, 201, 201, 201, 201, 429])
    expect(sixth.json().error.code).toBe('RATE_LIMITED')
    expect(later.statusCode).toBe(201)
  })
})

describe('rate limit behind a reverse proxy', () => {
  // inject() connects from 127.0.0.1, which stands in for the proxy here.
  const from = (t: TestApi, ip: string, i: number) =>
    t.inject({ method: 'POST', url: '/api/public/booking-requests', payload: { ...ASK, phone: `09035552${String(i).padStart(2, '0')}` }, headers: { 'x-forwarded-for': ip } })

  it('behind a trusted proxy, each caller it names has its own allowance', async () => {
    const t = api(FixedClock(TEST_NOW), 'loopback')
    const statuses: number[] = []
    for (let i = 0; i < 6; i += 1) statuses.push((await from(t, '203.0.113.7', i)).statusCode)
    const other = await from(t, '198.51.100.20', 9)
    expect([...statuses, other.statusCode]).toEqual([201, 201, 201, 201, 201, 429, 201])
  })

  it('with no trusted proxy, a caller cannot dodge the limit by setting X-Forwarded-For', async () => {
    const t = api()
    const statuses: number[] = []
    for (let i = 0; i < 6; i += 1) statuses.push((await from(t, `203.0.113.${String(i)}`, i)).statusCode)
    expect(statuses).toEqual([201, 201, 201, 201, 201, 429])
  })
})
