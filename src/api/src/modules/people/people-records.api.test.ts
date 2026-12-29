/** The staff list and the health record. */

import { describe, expect, it } from 'vitest'

import { useManagerApi } from '../../../test/helpers/manager.js'

const api = useManagerApi()
const LAN = { fullName: 'Vũ Ngọc Lan', phone: '0909 111 222', role: 'Assistant', employmentStatus: 'Active', wage: { type: 'Hourly', rateVnd: 60_000 } }
const HUY = { fullName: 'Lê Quang Huy', phone: '0909 333 444', role: 'Doctor', employmentStatus: 'Intern', joinDate: '2026-08-03', email: 'huy@kpx.vn', specialty: 'Nội nha', licenseNumber: 'VN-DDS-9001' }

describe('POST /staff', () => {
  it('adds a name to record work for, who still cannot sign in', async () => {
    const t = api()
    const [status, made] = await t.post('/staff', LAN)
    expect(status).toBe(201)
    expect((await t.get('/desk/people'))[1].people).toContainEqual({ staffId: made.id, userId: made.userId, name: 'Vũ Ngọc Lan', role: 'Assistant', working: true })
    expect((await t.inject({ method: 'GET', url: '/api/clinic/desk/today', as: made.userId })).statusCode).toBe(403)
  })

  it('keeps the job details, and the first wage starts with the job', async () => {
    const t = api()
    const [status, made] = await t.post('/staff', { ...HUY, wage: { type: 'Monthly', rateVnd: 30_000_000 } })
    expect(status).toBe(201)
    expect((await t.get(`/desk/staff/${made.id}`))[1]).toMatchObject({
      fullName: 'Lê Quang Huy', email: 'huy@kpx.vn', joinDate: '2026-08-03', endDate: null, specialty: 'Nội nha', licenseNumber: 'VN-DDS-9001',
    })
    expect(t.row('SELECT effective_from FROM wage_rate WHERE staff_id = ?', made.id)).toEqual({ effective_from: '2026-08-03' })
  })

  it('EMAIL_TAKEN on the email: a patient or another staff member has it', async () => {
    const t = api()
    for (const email of ['tuan.hoang@gmail.com', 'bs.minh@kpx.vn']) {
      const [status, { error }] = await t.post('/staff', { ...HUY, email })
      expect([status, error.code, error.field]).toEqual([409, 'EMAIL_TAKEN', 'email'])
    }
    // Their own is not somebody else's.
    expect((await t.post('/staff/st-doc01', { fullName: 'Trần Văn Minh', phone: '0901234502', email: 'bs.minh@kpx.vn' }))[0]).toBe(200)
  })

  it('a specialty belongs to a doctor; one recorded as something else by mistake loses nothing', async () => {
    const t = api()
    const said = () => t.row("SELECT specialty, license_number FROM staff_profile WHERE id = 'st-doc04'")
    const before = said()
    await t.post('/staff/st-doc04', { fullName: 'Lâm Thị Quỳnh', phone: '0901234508', role: 'Assistant', specialty: 'x' })
    expect(said()).toEqual(before)
    await t.post('/staff/st-doc04', { fullName: 'Lâm Thị Quỳnh', phone: '0901234508', role: 'Doctor', specialty: 'Chỉnh nha' })
    expect(said()).toEqual({ specialty: 'Chỉnh nha', license_number: null })
  })

  it('STAFF_END_BEFORE_JOIN on the first day: it cannot come after the last', async () => {
    const [status, { error }] = await api().post('/staff/st-doc03', { fullName: 'Ngô Bảo Châu', phone: '0901234507', joinDate: '2026-07-01' })
    expect([status, error.code, error.field]).toEqual([422, 'STAFF_END_BEFORE_JOIN', 'joinDate'])
  })

  it('Quản lý can change their own details, and stays Quản lý and working', async () => {
    const t = api()
    expect((await t.post('/staff/st-mgr01', { fullName: 'Nguyễn Thu Hương', phone: '0900 000 001', role: 'Doctor', employmentStatus: 'Departed' }))[0]).toBe(200)
    expect((await t.get('/desk/staff/st-mgr01'))[1]).toMatchObject({ fullName: 'Nguyễn Thu Hương', phone: '0900 000 001', role: 'Manager', employmentStatus: 'Active', joinDate: '2024-06-01' })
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

  it('rolls back: a wage that cannot be written leaves nobody added', async () => {
    const t = api()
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
