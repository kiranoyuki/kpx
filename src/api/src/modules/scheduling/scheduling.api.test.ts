/**
 * S2's test gate through the real router, the staff guard and the error
 * handler: the day sheet, a booking, the 409 overlap on the time field, and
 * the departed-doctor refusal. The rule codes are asserted here at the HTTP
 * edge exactly as the client reads them (`conventions.md` §8).
 */

import { afterEach, describe, expect, it } from 'vitest'

import { createTestApi, type TestApi } from '../../../test/helpers/api.js'
import { schedulingRoutes } from './scheduling.routes.js'

const open: TestApi[] = []

function api(): TestApi {
  const created = createTestApi({ routes: { clinic: [schedulingRoutes] } })
  open.push(created)
  return created
}

afterEach(async () => {
  for (const created of open.splice(0)) await created.close()
})

const VALID = {
  personId: 'u-pat01',
  doctorId: 'st-doc01',
  chairId: 'ch-01',
  date: '2026-09-10',
  time: '09:00',
  durationMinutes: 30,
  type: 'Consultation',
}

function book(testApi: TestApi, body: Record<string, unknown> = VALID) {
  return testApi.inject({
    method: 'POST',
    url: '/api/clinic/appointments',
    as: testApi.staffId,
    payload: body,
  })
}

describe('POST /api/clinic/appointments', () => {
  it('201 with the booked appointment', async () => {
    const testApi = api()

    const response = await book(testApi)

    expect(response.statusCode).toBe(201)
    expect(response.json()).toMatchObject({
      id: 'test-1',
      personId: 'u-pat01',
      doctorId: 'st-doc01',
      chairId: 'ch-01',
      scheduledAt: '2026-09-10 09:00:00',
      status: 'Scheduled',
    })
  })

  it('201 when chair/assistant are sent as explicit nulls (the UI shape)', async () => {
    const testApi = api()

    const response = await book(testApi, { ...VALID, chairId: null, assistantId: null })

    expect(response.statusCode).toBe(201)
    expect(response.json()).toMatchObject({ chairId: null, assistantId: null })
  })

  it('409 CHAIR_DOUBLE_BOOKED on an overlap, against the time field', async () => {
    const testApi = api()
    expect((await book(testApi)).statusCode).toBe(201)

    const response = await book(testApi, {
      ...VALID,
      personId: 'u-pat02',
      doctorId: 'st-doc04',
      time: '09:15',
    })

    expect(response.statusCode).toBe(409)
    expect(response.json().error).toMatchObject({
      code: 'CHAIR_DOUBLE_BOOKED',
      field: 'time',
    })
  })

  it('409 DOCTOR_NOT_BOOKABLE for the departed doctor', async () => {
    const testApi = api()

    const response = await book(testApi, { ...VALID, doctorId: 'st-doc03' })

    expect(response.statusCode).toBe(409)
    expect(response.json().error).toMatchObject({
      code: 'DOCTOR_NOT_BOOKABLE',
      field: 'doctorId',
    })
  })

  it('400 VALIDATION_FAILED naming the field when the body is bad', async () => {
    const testApi = api()

    const response = await book(testApi, { ...VALID, time: '25:00' })

    expect(response.statusCode).toBe(400)
    expect(response.json().error).toMatchObject({ code: 'VALIDATION_FAILED', field: 'time' })
  })

  it('401 for an anonymous caller, because the route sits under the staff guard', async () => {
    const testApi = api()

    const response = await testApi.inject({
      method: 'POST',
      url: '/api/clinic/appointments',
      payload: VALID,
    })

    expect(response.statusCode).toBe(401)
    expect(response.json().error).toMatchObject({ code: 'STAFF_AUTH_REQUIRED' })
  })
})

describe('GET /api/clinic/day-sheet', () => {
  it('lists a date with ids, chair and doctor labels, in time order', async () => {
    const testApi = api()

    const response = await testApi.inject({
      method: 'GET',
      url: '/api/clinic/day-sheet?date=2026-09-03',
      as: testApi.staffId,
    })

    expect(response.statusCode).toBe(200)
    const appointments = response.json().appointments as Array<Record<string, unknown>>
    expect(appointments.map((a) => a.id)).toEqual(['ap-05', 'ap-07'])
    expect(appointments[0]).toMatchObject({
      id: 'ap-05',
      personName: 'Phạm Thị Ngọc',
      doctorName: 'Trần Văn Minh',
      chairCode: 'Phòng phẫu thuật',
      time: '08:30',
      durationMinutes: 90,
      status: 'Confirmed',
    })
    expect(appointments[1]).toMatchObject({
      id: 'ap-07',
      chairCode: 'Ghế 1',
      doctorName: 'Trần Văn Minh',
      time: '10:00',
    })
  })

  it('shows a booking just made, on its date', async () => {
    const testApi = api()
    await book(testApi)

    const response = await testApi.inject({
      method: 'GET',
      url: '/api/clinic/day-sheet?date=2026-09-10',
      as: testApi.staffId,
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().appointments).toEqual([
      expect.objectContaining({ id: 'test-1', personId: 'u-pat01', chairCode: 'Ghế 1' }),
    ])
  })

  it('400 without a real calendar date', async () => {
    const testApi = api()

    const response = await testApi.inject({
      method: 'GET',
      url: '/api/clinic/day-sheet?date=2026-02-30',
      as: testApi.staffId,
    })

    expect(response.statusCode).toBe(400)
    expect(response.json().error).toMatchObject({ code: 'VALIDATION_FAILED', field: 'date' })
  })

  it('401 without a staff principal', async () => {
    const testApi = api()

    const response = await testApi.inject({
      method: 'GET',
      url: '/api/clinic/day-sheet?date=2026-09-03',
    })

    expect(response.statusCode).toBe(401)
    expect(response.json().error).toMatchObject({ code: 'STAFF_AUTH_REQUIRED' })
  })
})

describe('GET /api/clinic/scheduling-options', () => {
  it('lists chairs and doctors with their bookable state', async () => {
    const testApi = api()

    const response = await testApi.inject({
      method: 'GET',
      url: '/api/clinic/scheduling-options',
      as: testApi.staffId,
    })

    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.chairs).toContainEqual(
      expect.objectContaining({ id: 'ch-04', code: 'Ghế chỉnh nha', bookable: false }),
    )
    expect(body.doctors).toContainEqual(
      expect.objectContaining({ id: 'st-doc01', bookable: true }),
    )
    expect(body.doctors).toContainEqual(
      expect.objectContaining({ id: 'st-doc03', employmentStatus: 'Departed', bookable: false }),
    )
    expect(body.assistants).toContainEqual(
      expect.objectContaining({ id: 'st-ast01', bookable: true }),
    )
  })
})
