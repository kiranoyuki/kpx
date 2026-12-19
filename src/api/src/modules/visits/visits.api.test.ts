/**
 * S7's gate through the real router: opening a visit for a booked patient or a
 * walk-in puts them on the queue exactly once; rules 90 and 91 refuse with
 * their codes; a second open visit is a clean 409. Codes only (§8).
 */

import { afterEach, describe, expect, it } from 'vitest'

import { createTestApi, type TestApi } from '../../../test/helpers/api.js'
import { visitRoutes } from './visits.routes.js'

const open: TestApi[] = []
function api(): TestApi {
  const created = createTestApi({ routes: { clinic: [visitRoutes] } })
  open.push(created)
  return created
}
afterEach(async () => {
  for (const c of open.splice(0)) await c.close()
})

const openVisit = (testApi: TestApi, payload: Record<string, unknown>) =>
  testApi.inject({ method: 'POST', url: '/api/clinic/visits', as: testApi.staffId, payload })

const queue = async (testApi: TestApi) => {
  const r = await testApi.inject({ method: 'GET', url: '/api/clinic/visit-queue', as: testApi.staffId })
  expect(r.statusCode).toBe(200)
  return (r.json() as { queue: Array<{ visitId: string; patient: string; source: string }> }).queue
}

describe('POST /visits and GET /visit-queue (S7)', () => {
  it('a walk-in goes onto the board exactly once', async () => {
    const testApi = api()

    const r = await openVisit(testApi, { personId: 'u-pat01', reason: 'Toothache', waitingArea: 'Ghế chờ A' })

    expect(r.statusCode).toBe(201)
    const { id } = r.json() as { id: string }
    const board = await queue(testApi)
    expect(board.filter((e) => e.visitId === id)).toEqual([
      expect.objectContaining({ patient: 'Hoàng Văn Tuấn', source: 'WalkIn' }),
    ])
  })

  it('a booked patient goes onto the board against their appointment', async () => {
    const testApi = api()

    const r = await openVisit(testApi, { personId: 'u-prv01', appointmentId: 'ap-04', reason: 'Implant review', path: 'ExamOnly' })

    expect(r.statusCode).toBe(201)
    expect(r.json()).toMatchObject({ source: 'Booked', appointmentId: 'ap-04' })
    expect((await queue(testApi)).map((e) => e.source)).toContain('Booked')
  })

  it('90 — someone else’s appointment is refused 422 on appointmentId', async () => {
    const r = await openVisit(api(), { personId: 'u-pat01', appointmentId: 'ap-04', reason: 'x' })

    expect(r.statusCode).toBe(422)
    expect(r.json().error).toMatchObject({ code: 'VISIT_APPOINTMENT_OTHER_PERSON', field: 'appointmentId' })
  })

  it('91 — a no-show appointment is refused 409 on appointmentId', async () => {
    const r = await openVisit(api(), { personId: 'u-prv02', appointmentId: 'ap-03', reason: 'x' })

    expect(r.statusCode).toBe(409)
    expect(r.json().error).toMatchObject({ code: 'VISIT_APPOINTMENT_NOT_ATTENDABLE', field: 'appointmentId' })
  })

  it('a second open visit for the same person is a clean 409, and the board is unchanged', async () => {
    const testApi = api()
    expect((await openVisit(testApi, { personId: 'u-pat01', reason: 'Toothache' })).statusCode).toBe(201)
    const before = await queue(testApi)

    const r = await openVisit(testApi, { personId: 'u-pat01', reason: 'Again' })

    expect(r.statusCode).toBe(409)
    expect(r.json().error).toMatchObject({ code: 'VISIT_ALREADY_OPEN', field: 'personId' })
    expect(await queue(testApi)).toEqual(before)
  })

  it('the refusal is worded in Vietnamese on request; the code and field do not change', async () => {
    const testApi = api()
    const r = await testApi.inject({
      method: 'POST', url: '/api/clinic/visits', as: testApi.staffId,
      headers: { 'accept-language': 'vi' },
      payload: { personId: 'u-pat04', reason: 'x' },
    })

    expect(r.statusCode).toBe(409)
    expect(r.json().error).toEqual({
      code: 'VISIT_ALREADY_OPEN', field: 'personId',
      message: 'người này đang có một lượt khám chưa đóng; họ đã có trên hàng chờ',
    })
  })

  it('an empty reason or an unknown path is refused before anything is written', async () => {
    const testApi = api()

    const blank = await openVisit(testApi, { personId: 'u-pat01', reason: '  ' })
    const path = await openVisit(testApi, { personId: 'u-pat01', reason: 'x', path: 'Sideways' })

    expect([blank.statusCode, blank.json().error.field]).toEqual([400, 'reason'])
    expect([path.statusCode, path.json().error.field]).toEqual([400, 'path'])
    expect(await queue(testApi)).toHaveLength(3)
  })

  it('is staff only', async () => {
    const testApi = api()
    const r = await testApi.inject({ method: 'GET', url: '/api/clinic/visit-queue' })

    expect(r.statusCode).toBe(401)
  })
})
