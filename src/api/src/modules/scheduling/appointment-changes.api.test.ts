/**
 * S3's gate through the real router: reschedule/cancel release the old
 * chair (rule 131), a stale change is refused 409 (rule 132), the
 * reschedule overlap re-check fires (rule 3), a late arrival promised a
 * new time without the recorded capacity check is refused, and
 * `appointment_change` has no edit path (rule 134). Codes only (§8).
 */

import { afterEach, describe, expect, it } from 'vitest'

import { createTestApi, type TestApi } from '../../../test/helpers/api.js'
import { schedulingRoutes } from './scheduling.routes.js'
import { visitRoutes } from '../visits/visits.routes.js'
import { FixedClock } from '../../shared/clock.js'
import { SeqIds } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { rescheduleAppointment } from './change-appointment.js'
import type { Transactor } from '@kpx/db'

const open: TestApi[] = []
function api(): TestApi {
  const created = createTestApi({ routes: { clinic: [schedulingRoutes] } })
  open.push(created)
  return created
}
afterEach(async () => {
  for (const c of open.splice(0)) await c.close()
})

const VALID = {
  personId: 'u-pat01', doctorId: 'st-doc01', chairId: 'ch-01',
  date: '2026-09-10', time: '09:00', durationMinutes: 30, type: 'Consultation',
}

function book(testApi: TestApi, body: Record<string, unknown> = VALID) {
  return testApi.inject({ method: 'POST', url: '/api/clinic/appointments', as: testApi.staffId, payload: body })
}

async function bookedId(testApi: TestApi): Promise<string> {
  const r = await book(testApi)
  expect(r.statusCode).toBe(201)
  return (r.json() as { id: string }).id
}

function post(testApi: TestApi, url: string, payload: Record<string, unknown>) {
  return testApi.inject({ method: 'POST', url, as: testApi.staffId, payload })
}

describe('appointment changes (S3)', () => {
  it('reschedule moves the booking and records chair_released=1 (rule 131)', async () => {
    const testApi = api()
    const id = await bookedId(testApi)

    const r = await post(testApi, `/api/clinic/appointments/${id}/reschedule`, {
      date: '2026-09-10', time: '11:00',
      expectedScheduledAt: '2026-09-10 09:00:00', expectedChairId: 'ch-01',
    })
    expect(r.statusCode).toBe(200)
    expect(r.json()).toMatchObject({ scheduledAt: '2026-09-10 11:00:00', changeType: 'Rescheduled' })

    const changes = await testApi.inject({
      method: 'GET', url: `/api/clinic/appointments/${id}/changes`, as: testApi.staffId,
    })
    expect(changes.statusCode).toBe(200)
    expect(changes.json().changes).toMatchObject([{
      changeType: 'Rescheduled', previousScheduledAt: '2026-09-10 09:00:00',
      newScheduledAt: '2026-09-10 11:00:00', chairReleased: true,
    }])

    // The old slot is free again: the same chair/time now books.
    expect((await book(testApi, { ...VALID, personId: 'u-pat02', doctorId: 'st-doc04' })).statusCode).toBe(201)
  })

  it('reschedule into an occupied chair is refused CHAIR_DOUBLE_BOOKED_ON_RESCHEDULE (rule 3)', async () => {
    const testApi = api()
    expect((await book(testApi)).statusCode).toBe(201)
    const other = (await book(testApi, {
      ...VALID, personId: 'u-pat02', doctorId: 'st-doc04', time: '11:00',
    })).json().id as string

    const r = await post(testApi, `/api/clinic/appointments/${other}/reschedule`, {
      date: '2026-09-10', time: '09:15',
      expectedScheduledAt: '2026-09-10 11:00:00', expectedChairId: 'ch-01',
    })
    expect(r.statusCode).toBe(409)
    expect(r.json().error).toMatchObject({ code: 'CHAIR_DOUBLE_BOOKED_ON_RESCHEDULE', field: 'time' })
  })

  it('re-applying a stale change is refused 409 APPOINTMENT_CHANGE_STALE (rule 132)', async () => {
    const testApi = api()
    const id = await bookedId(testApi)
    const payload = {
      date: '2026-09-10', time: '11:00',
      expectedScheduledAt: '2026-09-10 09:00:00', expectedChairId: 'ch-01',
    }
    expect((await post(testApi, `/api/clinic/appointments/${id}/reschedule`, payload)).statusCode).toBe(200)

    const r = await post(testApi, `/api/clinic/appointments/${id}/reschedule`, payload)
    expect(r.statusCode).toBe(409)
    expect(r.json().error.code).toBe('APPOINTMENT_CHANGE_STALE')
  })

  it('a change without the expected previous state is rejected, not applied (rule 132)', async () => {
    const testApi = api()
    const id = await bookedId(testApi)
    const r = await post(testApi, `/api/clinic/appointments/${id}/reschedule`, {
      date: '2026-09-10', time: '10:00',
    })
    expect(r.statusCode).toBe(400)
    const changes = await testApi.inject({
      method: 'GET', url: `/api/clinic/appointments/${id}/changes`, as: testApi.staffId,
    })
    expect(changes.json().changes).toHaveLength(0)
  })

  it('cancel requires a reason, releases the chair, and frees the slot (rule 131)', async () => {
    const testApi = api()
    const id = await bookedId(testApi)

    const noReason = await post(testApi, `/api/clinic/appointments/${id}/cancel`, {})
    expect(noReason.statusCode).toBe(400)

    const r = await post(testApi, `/api/clinic/appointments/${id}/cancel`, {
      reason: 'Patient asked to cancel',
      expectedScheduledAt: '2026-09-10 09:00:00', expectedChairId: 'ch-01',
    })
    expect(r.statusCode).toBe(200)
    expect(r.json()).toMatchObject({ status: 'Cancelled' })

    const changes = await testApi.inject({
      method: 'GET', url: `/api/clinic/appointments/${id}/changes`, as: testApi.staffId,
    })
    expect(changes.json().changes).toMatchObject([{
      changeType: 'Cancelled', reason: 'Patient asked to cancel', chairReleased: true,
    }])
    expect((await book(testApi, { ...VALID, personId: 'u-pat02', doctorId: 'st-doc04' })).statusCode).toBe(201)
  })

  it('late arrival promising a new time without the capacity check is refused', async () => {
    const testApi = api()
    const id = await bookedId(testApi)

    const refused = await post(testApi, `/api/clinic/appointments/${id}/late-arrival`, {
      date: '2026-09-10', time: '09:20', capacityChecked: false, expectedScheduledAt: '2026-09-10 09:00:00', expectedChairId: 'ch-01',
    })
    expect(refused.statusCode).toBe(409)
    expect(refused.json().error).toMatchObject({
      code: 'APPOINTMENT_CAPACITY_NOT_CHECKED', field: 'capacityChecked',
    })

    const patientChecker = await post(testApi, `/api/clinic/appointments/${id}/late-arrival`, {
      date: '2026-09-10', time: '09:20', capacityChecked: true, capacityCheckedBy: 'u-pat01', expectedScheduledAt: '2026-09-10 09:00:00', expectedChairId: 'ch-01',
    })
    expect(patientChecker.statusCode).toBe(422)
    expect(patientChecker.json().error).toMatchObject({
      code: 'REFERENCED_ROW_MISSING', field: 'capacityCheckedBy',
    })

    const departedChecker = await post(testApi, `/api/clinic/appointments/${id}/late-arrival`, {
      date: '2026-09-10', time: '09:20', capacityChecked: true, capacityCheckedBy: 'u-doc03',
      expectedScheduledAt: '2026-09-10 09:00:00', expectedChairId: 'ch-01',
    })
    expect(departedChecker.statusCode).toBe(422)
    expect(departedChecker.json().error).toMatchObject({
      code: 'REFERENCED_ROW_MISSING', field: 'capacityCheckedBy',
    })

    const ok = await post(testApi, `/api/clinic/appointments/${id}/late-arrival`, {
      date: '2026-09-10', time: '09:20', capacityChecked: true, capacityCheckedBy: 'u-rec01', expectedScheduledAt: '2026-09-10 09:00:00', expectedChairId: 'ch-01',
    })
    expect(ok.statusCode).toBe(200)
    expect(ok.json()).toMatchObject({ scheduledAt: '2026-09-10 09:20:00' })

    const changes = await testApi.inject({
      method: 'GET', url: `/api/clinic/appointments/${id}/changes`, as: testApi.staffId,
    })
    expect(changes.json().changes[0]).toMatchObject({
      changeType: 'LateArrival', capacityChecked: true, capacityCheckedByName: 'Phạm Thu Hà',
    })
  })

  it('chair change and no-show record history', async () => {
    const testApi = api()
    const id = await bookedId(testApi)

    const moved = await post(testApi, `/api/clinic/appointments/${id}/chair-change`, {
      chairId: 'ch-02', expectedScheduledAt: '2026-09-10 09:00:00', expectedChairId: 'ch-01',
    })
    expect(moved.statusCode).toBe(200)
    expect(moved.json()).toMatchObject({ chairId: 'ch-02' })

    const noShow = await post(testApi, `/api/clinic/appointments/${id}/no-show`, {
      expectedScheduledAt: '2026-09-10 09:00:00', expectedChairId: 'ch-02',
    })
    expect(noShow.statusCode).toBe(200)
    expect(noShow.json()).toMatchObject({ status: 'NoShow' })

    const changes = await testApi.inject({
      method: 'GET', url: `/api/clinic/appointments/${id}/changes`, as: testApi.staffId,
    })
    expect(changes.json().changes.map((c: { changeType: string }) => c.changeType))
      .toEqual(['NoShow', 'ChairChanged'])
  })

  it('appointment_change is append-only: no PUT/PATCH/DELETE route (rule 134)', async () => {
    const testApi = api()
    const id = await bookedId(testApi)
    expect((await post(testApi, `/api/clinic/appointments/${id}/cancel`, { reason: 'x', expectedScheduledAt: '2026-09-10 09:00:00', expectedChairId: 'ch-01' })).statusCode).toBe(200)

    for (const method of ['PUT', 'PATCH', 'DELETE'] as const) {
      const r = await testApi.inject({
        method, url: `/api/clinic/appointments/${id}/changes`, as: testApi.staffId, payload: {},
      })
      expect(r.statusCode).toBe(404)
    }
    // And the recorded history is untouched.
    const changes = await testApi.inject({
      method: 'GET', url: `/api/clinic/appointments/${id}/changes`, as: testApi.staffId,
    })
    expect(changes.json().changes).toHaveLength(1)
  })

  it('unknown appointment is 404 on changes read', async () => {
    const testApi = api()
    const r = await testApi.inject({
      method: 'GET', url: '/api/clinic/appointments/nope/changes', as: testApi.staffId,
    })
    expect(r.statusCode).toBe(404)
  })
})

describe('rollback: change + appointment update are one write()', () => {
  it('a failure on the appointment update leaves neither row changed', () => {
    const db: TestDatabase = createTestDatabase()
    try {
      // Seed a Scheduled appointment directly (ap-04/ch-01/2026-09-05 16:00).
      const before = db.sqlite.prepare(
        "SELECT scheduled_at FROM appointment WHERE id = 'ap-04'",
      ).get() as { scheduled_at: string }

      let runs = 0
      const failingTx: Transactor = {
        read: db.tx.read.bind(db.tx),
        write: (fn) => db.tx.write((t) => fn({
          qb: t.qb, all: t.all.bind(t), get: t.get.bind(t),
          run: (q) => {
            runs += 1
            if (runs === 2) throw new Error('forced mid-transaction failure')
            return t.run(q)
          },
        })),
      }

      expect(() => rescheduleAppointment(
        { tx: failingTx, clock: FixedClock(TEST_NOW), ids: SeqIds('chg'), staffId: 'u-rec01' },
        {
          appointmentId: 'ap-04', date: '2026-09-06', time: '10:00', chairId: 'ch-01',
          expectedScheduledAt: before.scheduled_at, expectedChairId: 'ch-01',
        },
      )).toThrow('forced mid-transaction failure')

      const after = db.sqlite.prepare(
        "SELECT scheduled_at FROM appointment WHERE id = 'ap-04'",
      ).get() as { scheduled_at: string }
      const changeCount = db.sqlite.prepare(
        "SELECT count(*) AS n FROM appointment_change WHERE appointment_id = 'ap-04'",
      ).get() as { n: number }
      expect(after.scheduled_at).toBe(before.scheduled_at)
      expect(changeCount.n).toBe(0)
    } finally {
      db.close()
    }
  })
})

describe('rule 133 — an appointment cannot close under an open visit (S7)', () => {
  function withVisits(): TestApi {
    const created = createTestApi({ routes: { clinic: [schedulingRoutes, visitRoutes] } })
    open.push(created)
    return created
  }
  // Seed: ap-07 (10:00 on 3 Sep, ch-01) is Nguyễn Thị Lan Anh's; her visit v-05 is InChair.
  const AP07 = { expectedScheduledAt: '2026-09-03 10:00:00', expectedChairId: 'ch-01' }

  it('133 — cancelling the appointment of a patient still in the clinic is refused 409, nothing written', async () => {
    const testApi = withVisits()
    const changesBefore = testApi.db.sqlite.prepare("SELECT COUNT(*) AS n FROM appointment_change WHERE appointment_id = 'ap-07'").get()

    const r = await post(testApi, '/api/clinic/appointments/ap-07/cancel', { reason: 'Patient asked', ...AP07 })

    expect(r.statusCode).toBe(409)
    expect(r.json().error.code).toBe('APPOINTMENT_CLOSED_VISIT_OPEN')
    expect(testApi.db.sqlite.prepare("SELECT status FROM appointment WHERE id = 'ap-07'").get()).toEqual({ status: 'InProgress' })
    expect(testApi.db.sqlite.prepare("SELECT COUNT(*) AS n FROM appointment_change WHERE appointment_id = 'ap-07'").get()).toEqual(changesBefore)
  })

  it('133 — marking them a no-show is refused the same way', async () => {
    const r = await post(withVisits(), '/api/clinic/appointments/ap-07/no-show', { ...AP07 })

    expect([r.statusCode, r.json().error.code]).toEqual([409, 'APPOINTMENT_CLOSED_VISIT_OPEN'])
  })

  it('133 — the desk path: book, open the visit, then cancel is refused; once the visit closes, cancel goes through', async () => {
    const testApi = withVisits()
    const id = await bookedId(testApi)
    const visit = await post(testApi, '/api/clinic/visits', { personId: 'u-pat01', appointmentId: id, reason: 'Consult' })
    expect(visit.statusCode).toBe(201)
    const expected = { expectedScheduledAt: '2026-09-10 09:00:00', expectedChairId: 'ch-01' }

    const refused = await post(testApi, `/api/clinic/appointments/${id}/cancel`, { reason: 'Changed mind', ...expected })
    expect([refused.statusCode, refused.json().error.code]).toEqual([409, 'APPOINTMENT_CLOSED_VISIT_OPEN'])

    // The patient left without being seen: the visit is closed, so the booking may now be cancelled.
    testApi.db.sqlite
      .prepare("UPDATE visit SET status = 'LeftWithoutBeingSeen', closed_at = ?, closed_by = 'u-rec01' WHERE id = ?")
      .run('2026-09-04T10:05:00.000Z', (visit.json() as { id: string }).id)
    const done = await post(testApi, `/api/clinic/appointments/${id}/cancel`, { reason: 'Changed mind', ...expected })
    expect([done.statusCode, done.json().status]).toEqual([200, 'Cancelled'])
  })

  it('a late arrival does not close the appointment, so an open visit does not block it', async () => {
    const r = await post(withVisits(), '/api/clinic/appointments/ap-07/late-arrival', { capacityChecked: false, ...AP07 })

    expect(r.statusCode).toBe(200)
  })

  it('regression — a late arrival with no new time is recorded as history alone (was a 500: empty UPDATE)', async () => {
    const testApi = withVisits()
    const id = await bookedId(testApi)

    const r = await post(testApi, `/api/clinic/appointments/${id}/late-arrival`, {
      capacityChecked: false, reason: 'Traffic', expectedScheduledAt: '2026-09-10 09:00:00', expectedChairId: 'ch-01',
    })

    expect(r.statusCode).toBe(200)
    expect(r.json()).toMatchObject({ changeType: 'LateArrival', scheduledAt: '2026-09-10 09:00:00' })
  })

  it('the refusal is worded in Vietnamese on request', async () => {
    const testApi = withVisits()
    const r = await testApi.inject({
      method: 'POST', url: '/api/clinic/appointments/ap-07/cancel', as: testApi.staffId,
      headers: { 'accept-language': 'vi' }, payload: { reason: 'x', ...AP07 },
    })

    expect(r.json().error).toEqual({
      code: 'APPOINTMENT_CLOSED_VISIT_OPEN',
      message: 'bệnh nhân đang có mặt tại phòng khám theo lịch hẹn này; hãy đóng lượt khám trước khi huỷ lịch hoặc đánh dấu không đến',
    })
  })
})
