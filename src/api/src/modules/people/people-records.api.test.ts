/** The staff list and the health record. */

import { describe, expect, it } from 'vitest'

import { useManagerApi } from '../../../test/helpers/manager.js'

const api = useManagerApi()
const LAN = { fullName: 'Vũ Ngọc Lan', phone: '0909 111 222', role: 'Assistant', employmentStatus: 'Active', wage: { type: 'Hourly', rateVnd: 60_000 } }

describe('POST /staff', () => {
  it('adds a name to record work for, who still cannot sign in', async () => {
    const t = api()
    const [status, made] = await t.post('/staff', LAN)
    expect(status).toBe(201)
    expect((await t.get('/desk/people'))[1].people).toContainEqual({ staffId: made.id, userId: made.userId, name: 'Vũ Ngọc Lan', role: 'Assistant', working: true })
    expect((await t.inject({ method: 'GET', url: '/api/clinic/desk/today', as: made.userId })).statusCode).toBe(403)
  })

  it('a new wage is a new row; the same wage writes nothing', async () => {
    const t = api()
    const wages = () => t.rows("SELECT wage_type, rate FROM wage_rate WHERE staff_id = 'st-doc04' ORDER BY effective_from")
    const [, was] = await t.get('/desk/staff/st-doc04')
    const same = { fullName: was.fullName, phone: was.phone, role: 'Doctor', employmentStatus: 'Active', wage: { type: was.wage.type, rateVnd: was.wage.rateVnd } }
    const before = wages()
    expect((await t.post('/staff/st-doc04', same))[0]).toBe(200)
    expect(wages()).toEqual(before)
    await t.post('/staff/st-doc04', { ...same, wage: { ...same.wage, rateVnd: 31_000_000 } })
    expect(wages()).toEqual([...before, { wage_type: was.wage.type, rate: 31_000_000 }])
  })

  it('rolls back: a wage that cannot be written leaves nobody added; the manager stays the manager', async () => {
    const t = api()
    await t.post('/staff/st-mgr01', { fullName: 'Nguyễn Thị Hương', phone: '0900 000 001', role: 'Doctor', employmentStatus: 'Active' })
    expect(t.row("SELECT role FROM app_user WHERE id = 'u-mgr01'")).toEqual({ role: 'Manager' })
    t.breakWritesTo('wage_rate')
    expect((await t.post('/staff', LAN))[0]).toBe(500)
    expect(t.row("SELECT count(*) AS n FROM app_user WHERE full_name = 'Vũ Ngọc Lan'").n).toBe(0)
  })
})

describe('POST /patients/:id/health', () => {
  it('is read on the patient page; the trail keeps what it said before', async () => {
    const t = api()
    expect((await t.post('/patients/u-pat03/health', { allergies: 'Latex', doneBy: 'u-doc01' }))[0]).toBe(200)
    expect((await t.get('/desk/patients/u-pat03'))[1]).toMatchObject({ allergies: 'Latex', conditions: null })
    expect(t.row("SELECT recorded_by, after_summary FROM clinical_entry_log WHERE entity_type = 'HealthRecord' ORDER BY rowid DESC LIMIT 1"))
      .toMatchObject({ recorded_by: 'u-doc01', after_summary: expect.stringContaining('Latex') })
  })

  it('rolls back: no trail row, no change', async () => {
    const t = api()
    const before = (await t.get('/desk/patients/u-pat03'))[1].allergies
    t.breakWritesTo('clinical_entry_log')
    expect((await t.post('/patients/u-pat03/health', { allergies: 'Latex' }))[0]).toBe(500)
    expect((await t.get('/desk/patients/u-pat03'))[1].allergies).toBe(before)
  })
})
