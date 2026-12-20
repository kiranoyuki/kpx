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

describe('wait tickets (S7.3)', () => {
  const post = (testApi: TestApi, url: string, payload: Record<string, unknown>) =>
    testApi.inject({ method: 'POST', url: `/api/clinic${url}`, as: testApi.staffId, payload })

  it('E2E path: a walk-in, a lab wait with an owner, the board shows the reason, then it clears', async () => {
    const testApi = api()
    const { id } = (await openVisit(testApi, { personId: 'u-pat01', reason: 'Denture reline' })).json() as { id: string }

    const added = await post(testApi, `/visits/${id}/waits`, {
      reason: 'LabNotBack', detail: 'Reline at the lab', ownerId: 'u-ast01', expectedTime: '17:45',
    })
    expect(added.statusCode).toBe(201)
    const board = async () => (await testApi.inject({ method: 'GET', url: '/api/clinic/visit-queue', as: testApi.staffId })).json()
      .queue.find((e: { visitId: string }) => e.visitId === id)
    expect((await board()).blocking).toMatchObject({ reason: 'LabNotBack', owner: 'Đỗ Văn Nam', expectedReady: { time: '17:45' } })

    const resolved = await post(testApi, `/visit-waits/${(added.json() as { id: string }).id}/resolve`, { note: 'Back from the lab' })
    expect(resolved.statusCode).toBe(200)
    expect((await board()).blocking).toBeNull()
  })

  it('refuses an unknown reason or a malformed time at the boundary', async () => {
    const testApi = api()

    const reason = await post(testApi, '/visits/v-08/waits', { reason: 'Bored', ownerId: 'u-ast01' })
    const time = await post(testApi, '/visits/v-08/waits', { reason: 'DoctorBusy', ownerId: 'u-ast01', expectedTime: '25:00' })

    expect([reason.statusCode, reason.json().error.field]).toEqual([400, 'reason'])
    expect([time.statusCode, time.json().error.field]).toEqual([400, 'expectedTime'])
  })

  it('a closed visit and a resolved wait are 409s with their codes; an unknown visit is 404', async () => {
    const testApi = api()

    const closed = await post(testApi, '/visits/v-01/waits', { reason: 'DoctorBusy', ownerId: 'u-ast01' })
    const again = await post(testApi, '/visit-waits/vw-01/resolve', { note: 'again' })
    const missing = await post(testApi, '/visits/v-nope/waits', { reason: 'DoctorBusy', ownerId: 'u-ast01' })

    expect([closed.statusCode, closed.json().error.code]).toEqual([409, 'VISIT_NOT_OPEN'])
    expect([again.statusCode, again.json().error.code]).toEqual([409, 'VISIT_WAIT_ALREADY_RESOLVED'])
    expect(missing.statusCode).toBe(404)
  })

  it('offers the owners and the reasons the wait form needs', async () => {
    const testApi = api()
    const r = await testApi.inject({ method: 'GET', url: '/api/clinic/visit-options', as: testApi.staffId })

    expect(r.statusCode).toBe(200)
    expect(r.json().waitReasons).toContain('LabNotBack')
    expect(r.json().owners).toContainEqual({ id: 'u-ast01', fullName: 'Đỗ Văn Nam', role: 'Assistant' })
  })
})

describe('chair readiness (S8.1)', () => {
  const post = (testApi: TestApi, url: string, payload: Record<string, unknown>) =>
    testApi.inject({ method: 'POST', url: `/api/clinic${url}`, as: testApi.staffId, payload })

  it('the board lists the day; marking the blocked chair Ready shows on it', async () => {
    const testApi = api()
    const board = async () =>
      (await testApi.inject({ method: 'GET', url: '/api/clinic/chair-readiness?date=2026-09-05', as: testApi.staffId })).json()
    expect((await board()).appointments[0].readiness.status).toBe('Blocked')

    const r = await post(testApi, '/appointments/ap-04/readiness', { chairId: 'ch-01', status: 'Ready' })

    expect(r.statusCode).toBe(200)
    expect((await board()).appointments[0].readiness).toMatchObject({ status: 'Ready', blockerReason: null })
  })

  it('97, 98 and 99 answer with their codes and fields', async () => {
    const testApi = api()

    const chair = await post(testApi, '/appointments/ap-04/readiness', { chairId: 'ch-02', status: 'Ready' })
    const closed = await post(testApi, '/appointments/ap-03/readiness', { chairId: 'ch-01', status: 'Ready' })
    const owner = await post(testApi, '/appointments/ap-04/readiness', {
      chairId: 'ch-01', status: 'Blocked', blockerReason: 'x', blockerOwnerId: 'u-doc02',
    })

    expect([chair.statusCode, chair.json().error]).toEqual([422, expect.objectContaining({ code: 'READINESS_CHAIR_MISMATCH', field: 'chairId' })])
    expect([closed.statusCode, closed.json().error.code]).toEqual([409, 'READINESS_APPOINTMENT_CLOSED'])
    expect([owner.statusCode, owner.json().error]).toEqual([422, expect.objectContaining({ code: 'READINESS_OWNER_NOT_ACTIVE', field: 'blockerOwnerId' })])
  })

  it('refuses an unknown status or a malformed day at the boundary', async () => {
    const testApi = api()

    const status = await post(testApi, '/appointments/ap-04/readiness', { chairId: 'ch-01', status: 'Maybe' })
    const day = await testApi.inject({ method: 'GET', url: '/api/clinic/chair-readiness?date=2026-02-30', as: testApi.staffId })

    expect([status.statusCode, status.json().error.field]).toEqual([400, 'status'])
    expect([day.statusCode, day.json().error.field]).toEqual([400, 'date'])
  })
})

describe('the handover to the chair (S8.3)', () => {
  const post = (testApi: TestApi, url: string, as: string, payload?: Record<string, unknown>) =>
    testApi.inject({ method: 'POST', url: `/api/clinic${url}`, as, ...(payload === undefined ? {} : { payload }) })

  it('E2E path: reception sends the walk-in, the assistant sees and accepts it, the visit is InChair', async () => {
    const testApi = api()

    const sent = await post(testApi, '/visits/v-08/send-to-chair', 'u-rec01', {})
    expect(sent.statusCode).toBe(201)
    const { id } = sent.json() as { id: string }
    const pending = await testApi.inject({ method: 'GET', url: '/api/clinic/handovers/pending', as: 'u-ast01' })
    expect(pending.json().handovers).toContainEqual(expect.objectContaining({ id, kind: 'ToChair', patient: 'Lý Văn Hùng', from: 'Phạm Thu Hà' }))

    const accepted = await post(testApi, `/handovers/${id}/accept`, 'u-ast01')

    expect([accepted.statusCode, accepted.json().visitStatus]).toEqual([200, 'InChair'])
  })

  it('92 and 100 answer with their codes; a decline needs a reason', async () => {
    const testApi = api()
    const visit = (await post(testApi, '/visits', 'u-rec01', { personId: 'u-prv01', appointmentId: 'ap-04', reason: 'Follow-up' })).json() as { id: string }

    const blocked = await post(testApi, `/visits/${visit.id}/send-to-chair`, 'u-rec01', {})
    const { id } = (await post(testApi, '/visits/v-08/send-to-chair', 'u-rec01', {})).json() as { id: string }
    const doctor = await post(testApi, `/handovers/${id}/accept`, 'u-doc01')
    const noReason = await post(testApi, `/handovers/${id}/decline`, 'u-ast01', { reason: ' ' })

    expect([blocked.statusCode, blocked.json().error.code]).toEqual([409, 'VISIT_CHAIR_NOT_READY'])
    expect([doctor.statusCode, doctor.json().error.code]).toEqual([409, 'HANDOVER_ROLE_MISMATCH'])
    expect([noReason.statusCode, noReason.json().error.field]).toEqual([400, 'reason'])
  })
})

describe('a mid-visit staff change (S8.5)', () => {
  it('requested by the desk, accepted by the incoming doctor; 102 and 103 answer with their codes', async () => {
    const testApi = api()
    const post = (url: string, as: string, payload?: Record<string, unknown>) =>
      testApi.inject({ method: 'POST', url: `/api/clinic${url}`, as, ...(payload === undefined ? {} : { payload }) })
    const change = { role: 'Doctor', fromStaffId: 'st-doc01', toStaffId: 'st-doc04', reason: 'Emergency extraction' }

    const role = await post('/visits/v-05/staff-changes', 'u-rec01', { ...change, toStaffId: 'st-ast01' })
    const leave = await post('/visits/v-05/staff-changes', 'u-rec01', { ...change, toStaffId: 'st-doc02' })
    const made = await post('/visits/v-05/staff-changes', 'u-rec01', change)
    const accepted = await post(`/staff-changes/${(made.json() as { id: string }).id}/accept`, 'u-doc04')

    expect([role.statusCode, role.json().error]).toEqual([422, expect.objectContaining({ code: 'STAFF_CHANGE_ROLE_MISMATCH', field: 'toStaffId' })])
    expect([leave.statusCode, leave.json().error.code]).toEqual([422, 'STAFF_CHANGE_INCOMING_NOT_BOOKABLE'])
    expect(made.statusCode).toBe(201)
    expect([accepted.statusCode, accepted.json().status]).toEqual([200, 'Accepted'])
  })
})

describe('the at-chair choices (S9)', () => {
  it('records a choice and reads it back; 105 answers with its code and field', async () => {
    const testApi = api()
    const url = '/api/clinic/visits/v-06/chair-choices'
    const choice = { choice: 'AddNow', procedureId: 'pr-09', patientConsent: true, quotedAmountVnd: 500000 }

    const other = await testApi.inject({ method: 'POST', url, as: 'u-doc01', payload: { ...choice, procedureId: 'pr-01' } })
    const made = await testApi.inject({ method: 'POST', url, as: 'u-doc01', payload: choice })
    const read = await testApi.inject({ method: 'GET', url, as: 'u-doc01' })

    expect([other.statusCode, other.json().error]).toEqual([422, expect.objectContaining({ code: 'CHOICE_PROCEDURE_OTHER_PATIENT', field: 'procedureId' })])
    expect(made.statusCode).toBe(201)
    expect(read.json().choices.at(-1)).toMatchObject({ choice: 'AddNow', quotedAmountVnd: 500000, patientConsent: true })
  })
})

describe('the end of the visit (S11)', () => {
  it('the chair sends v-05 to the desk; the desk accepts, opens a payment follow-up, and closes', async () => {
    const testApi = api()
    const post = (url: string, as: string, payload?: Record<string, unknown>) =>
      testApi.inject({ method: 'POST', url: `/api/clinic${url}`, as, ...(payload === undefined ? {} : { payload }) })

    const noNote = await post('/visits/v-05/send-to-desk', 'u-ast01', {})
    const sent = await post('/visits/v-05/send-to-desk', 'u-ast01', { actualWorkNote: 'Consultation; plan reviewed.', toUserId: '' })
    const early = await post('/visits/v-05/close', 'u-rec01')
    const accepted = await post(`/handovers/${(sent.json() as { id: string }).id}/accept`, 'u-rec01')
    const badDate = await post('/visits/v-05/follow-up-tasks', 'u-rec01', { taskType: 'PaymentFollowUp', title: 'x', ownerId: 'u-rec01', dueDate: '2026-02-30', dueTime: '09:00' })
    const closed = await post('/visits/v-05/close', 'u-rec01')
    const checkout = await testApi.inject({ method: 'GET', url: '/api/clinic/visits/v-05/checkout', as: 'u-rec01' })

    expect([noNote.statusCode, noNote.json().error]).toEqual([400, expect.objectContaining({ code: 'VALIDATION_FAILED', field: 'actualWorkNote' })])
    expect([sent.statusCode, sent.json().visitStatus]).toEqual([201, 'Checkout'])
    expect([early.statusCode, early.json().error]).toEqual([409, expect.objectContaining({ code: 'VISIT_CLOSE_BLOCKED', field: 'visitId' })])
    expect(accepted.statusCode).toBe(200)
    expect([badDate.statusCode, badDate.json().error.field]).toEqual([400, 'dueDate'])
    expect([closed.statusCode, closed.json().status]).toEqual([200, 'Closed'])
    expect(checkout.json()).toMatchObject({ status: 'Closed', blockers: ['VISIT_NOT_OPEN'], handover: { status: 'Accepted', acceptedBy: 'Phạm Thu Hà' } })
  })
})
