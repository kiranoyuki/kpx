/* eslint-disable @typescript-eslint/no-explicit-any -- a JSON answer; the assertions are its type */
/**
 * The clinic's chairs: added, renamed and removed (`decisions.md`, 2026-12-31).
 *
 * Seed (`0209`, `0309`, `0409`), at 17:00 on 4 Sep 2026: Ghế 1 (`ch-01`) has a
 * patient in it and `ap-04` tomorrow at 16:00. Ghế 2 (`ch-02`) is empty, with
 * past bookings only. Ghế chỉnh nha (`ch-04`) is under repair.
 */

import { describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'
import { byChairName, nameAfterRemoval, sameChairName } from './domain/chair-names.js'

const api = useManagerApi()
const chairs = async (t: ManagerApi, day = ''): Promise<any[]> => (await t.get(`/desk/calendar${day && `?date=${day}`}`))[1].chairs
const names = async (t: ManagerApi, day?: string) => (await chairs(t, day)).map((c) => c.code)
const chair = (t: ManagerApi, id: string) => t.row('SELECT code, status FROM chair WHERE id = ?', id)
const book = async (t: ManagerApi, date: string, time: string, chairId = 'ch-02', more: object = {}): Promise<string> => {
  const [status, made] = await t.post('/appointments', { personId: 'u-pat01', doctorId: 'st-doc01', chairId, date, time, durationMinutes: 30, type: 'Consultation', ...more })
  expect(status).toBe(201)
  return made.id
}
const chairOf = (t: ManagerApi, appointmentId: string) => t.row('SELECT chair_id FROM appointment WHERE id = ?', appointmentId).chair_id

describe('names', () => {
  it('sorts as people count, and compares however it is typed', () => {
    const list = ['Phòng X-quang', 'Ghế 10', 'Phòng phẫu thuật', 'Ghế chỉnh nha', 'Ghế 2', 'Ghế 1'].map((code) => ({ code }))
    expect(list.sort(byChairName).map((c) => c.code)).toEqual(['Ghế 1', 'Ghế 2', 'Ghế 10', 'Ghế chỉnh nha', 'Phòng phẫu thuật', 'Phòng X-quang'])
    expect([sameChairName('ghe  1', 'Ghế 1'), sameChairName('Ghế 1', 'Ghế 11')]).toEqual([true, false])
    expect(nameAfterRemoval('Ghế 2', ['Ghế 2 (đã xoá)'])).toBe('Ghế 2 (đã xoá 2)')
  })
})

describe('POST /chairs', () => {
  it('adds one that every list has at once, in the order of the names', async () => {
    const t = api()
    for (const name of ['Ghế 10', '  Ghế   3 ']) expect((await t.post('/chairs', { name }))[0]).toBe(201)
    const sorted = ['Ghế 1', 'Ghế 2', 'Ghế 3', 'Ghế 10', 'Ghế chỉnh nha', 'Phòng phẫu thuật', 'Phòng X-quang']
    expect(await names(t)).toEqual(sorted)
    const lists = [(await t.get('/desk/today'))[1], (await t.get('/scheduling-options'))[1], (await t.get('/chair-readiness?date=2026-09-04'))[1]]
    for (const answer of lists) expect(answer.chairs.map((c: any) => c.code)).toEqual(sorted)
    const id = (await chairs(t)).find((c) => c.code === 'Ghế 3').id
    expect(chairOf(t, await book(t, '2026-09-07', '09:00', id))).toBe(id)
  })

  it('refuses no name, one too long, and one a chair already has', async () => {
    const t = api()
    for (const name of ['   ', 'x'.repeat(41)]) {
      const [status, { error }] = await t.post('/chairs', { name })
      expect([status, error.field]).toEqual([400, 'name'])
    }
    const [status, { error }] = await t.post('/chairs', { name: 'ghe 2' })
    expect([status, error.code, error.field]).toEqual([409, 'CHAIR_NAME_TAKEN', 'name'])
  })

  it('the name of a removed chair brings that chair back', async () => {
    const t = api()
    await t.del('/chairs/ch-02')
    expect((await t.post('/chairs', { name: 'ghế 2' }))[1].id).toBe('ch-02')
    expect(chair(t, 'ch-02')).toEqual({ code: 'ghế 2', status: 'Available' })
  })
})

describe('POST /chairs/:id', () => {
  it('gives another name, and everything booked in it follows', async () => {
    const t = api()
    expect((await t.post('/chairs/ch-01', { name: 'Phòng VIP' }))[0]).toBe(200)
    expect(await names(t)).toEqual(['Ghế 2', 'Ghế chỉnh nha', 'Phòng phẫu thuật', 'Phòng VIP', 'Phòng X-quang'])
    expect((await t.get('/desk/calendar?date=2026-09-05'))[1].appointments[0]).toMatchObject({ id: 'ap-04', chair: 'Phòng VIP' })
    // Its own name, typed another way, is not somebody else's.
    expect((await t.post('/chairs/ch-01', { name: 'PHÒNG VIP' }))[0]).toBe(200)
  })

  it('refuses the name of another chair, and a chair that is not there', async () => {
    const t = api()
    expect((await t.post('/chairs/ch-02', { name: 'GHẾ 1' }))[1].error).toMatchObject({ code: 'CHAIR_NAME_TAKEN', field: 'name' })
    await t.del('/chairs/ch-02')
    for (const id of ['ch-02', 'nope']) expect((await t.post(`/chairs/${id}`, { name: 'Ghế 9' }))[0]).toBe(404)
  })

  it('takes the name of a removed chair, which stays told apart in old visits', async () => {
    const t = api()
    await t.del('/chairs/ch-02')
    expect((await t.post('/chairs/ch-05', { name: 'Ghế 2' }))[0]).toBe(200)
    expect([chair(t, 'ch-05').code, chair(t, 'ch-02').code]).toEqual(['Ghế 2', 'Ghế 2 (đã xoá)'])
  })

  it('rolls back: the removed chair keeps its name when the new one cannot be written', async () => {
    const t = api()
    await t.del('/chairs/ch-02')
    t.db.sqlite.exec("CREATE TEMP TRIGGER break_name BEFORE UPDATE ON chair WHEN NEW.id = 'ch-05' BEGIN SELECT RAISE(ABORT, 'forced'); END")
    expect((await t.post('/chairs/ch-05', { name: 'Ghế 2' }))[0]).toBe(500)
    expect([chair(t, 'ch-05').code, chair(t, 'ch-02').code]).toEqual(['Phòng X-quang', 'Ghế 2'])
  })
})

describe('DELETE /chairs/:id', () => {
  it('CHAIR_OCCUPIED while a patient is in it, and removed once they are out', async () => {
    const t = api()
    const [status, { error }] = await t.del('/chairs/ch-01')
    expect([status, error.code]).toEqual([409, 'CHAIR_OCCUPIED'])
    expect(chair(t, 'ch-01').status).toBe('Available')
    expect((await t.post('/visits/v-05/leave-chair'))[0]).toBe(200)
    expect((await t.del('/chairs/ch-01'))[0]).toBe(200)
  })

  it('leaves the bookings to come without a chair, each with its line of history', async () => {
    const t = api()
    const [today, later] = [await book(t, '2026-09-04', '17:30'), await book(t, '2026-09-08', '09:00')]
    const cancelled = await book(t, '2026-09-09', '09:00')
    await t.post(`/appointments/${cancelled}/cancel`, { reason: 'x', expectedScheduledAt: '2026-09-09 09:00:00', expectedChairId: 'ch-02' })
    expect((await t.get('/chairs/ch-02/bookings'))[1]).toEqual({ today: 1, later: 1 })

    expect((await t.del('/chairs/ch-02'))[1]).toEqual({ id: 'ch-02', moved: 2 })
    expect([chairOf(t, today), chairOf(t, later), chairOf(t, cancelled)]).toEqual([null, null, 'ch-02'])
    expect(t.row('SELECT scheduled_at, status, doctor_id FROM appointment WHERE id = ?', later)).toEqual({ scheduled_at: '2026-09-08 09:00:00', status: 'Scheduled', doctor_id: 'st-doc01' })
    expect((await t.get(`/appointments/${later}/changes`))[1].changes).toEqual([
      expect.objectContaining({ changeType: 'ChairChanged', previousChairCode: 'Ghế 2', newChairCode: null, chairReleased: true }),
    ])
  })

  it('a patient waiting for it sits somewhere else; the removed chair cannot be booked or sat in', async () => {
    const t = api()
    const appointmentId = await book(t, '2026-09-04', '17:30')
    const [, { id }] = await t.post('/visits', { personId: 'u-pat01', appointmentId, reason: 'Check-up', doneBy: 'u-rec01' })
    expect((await t.get('/chairs/ch-02/bookings'))[1]).toEqual({ today: 1, later: 0 })
    await t.del('/chairs/ch-02')
    expect(t.row('SELECT status, chair_id FROM visit WHERE id = ?', id)).toEqual({ status: 'Waiting', chair_id: null })
    for (const chairId of ['ch-02', 'ch-04']) {
      expect((await t.post(`/visits/${id}/seat`, { chairId }))[1].error).toMatchObject({ code: 'CHAIR_NOT_AVAILABLE', field: 'chairId' })
    }
    expect((await t.post('/appointments', { personId: 'u-pat02', doctorId: 'st-doc01', chairId: 'ch-02', date: '2026-09-07', time: '09:00', durationMinutes: 30, type: 'Consultation' }))[1].error.code).toBe('CHAIR_NOT_AVAILABLE')
    expect((await t.post(`/visits/${id}/seat`, { chairId: 'ch-03' }))[0]).toBe(200)
  })

  it('is gone from every list, but a past day still shows who was in it', async () => {
    const t = api()
    await t.del('/chairs/ch-02')
    expect(await names(t)).not.toContain('Ghế 2')
    expect((await t.get('/desk/today'))[1].chairs.map((c: any) => c.id)).not.toContain('ch-02')
    expect(await chairs(t, '2026-09-02')).toContainEqual({ id: 'ch-02', code: 'Ghế 2', status: 'Retired' })
    for (const [status] of [await t.del('/chairs/ch-02'), await t.get('/chairs/ch-02/bookings')]) expect(status).toBe(404)
  })

  it('rolls back: a booking that cannot be let go keeps the chair, and so does every other', async () => {
    const t = api()
    const id = await book(t, '2026-09-08', '09:00')
    t.breakWritesTo('chair', 'UPDATE')
    expect((await t.del('/chairs/ch-02'))[0]).toBe(500)
    expect([chairOf(t, id), chair(t, 'ch-02').status]).toEqual(['ch-02', 'Available'])
    expect((await t.get(`/appointments/${id}/changes`))[1].changes).toEqual([])
  })
})
