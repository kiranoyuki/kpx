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
    expect((await t.post('/staff/st-mgr01', { fullName: 'Nguyễn Thu Hương', phone: '0900 000 001', role: 'Doctor', employmentStatus: 'OnLeave' }))[0]).toBe(200)
    expect((await t.get('/desk/staff/st-mgr01'))[1]).toMatchObject({ fullName: 'Nguyễn Thu Hương', phone: '0900 000 001', role: 'Manager', employmentStatus: 'Active', joinDate: '2024-06-01' })
  })

  it('rolls back: a wage that cannot be written leaves nobody added', async () => {
    const t = api()
    t.breakWritesTo('wage_rate')
    expect((await t.post('/staff', LAN))[0]).toBe(500)
    expect(t.row("SELECT count(*) AS n FROM app_user WHERE full_name = 'Vũ Ngọc Lan'").n).toBe(0)
  })
})

describe('POST /staff/:id/hours', () => {
  const MONDAY = [{ weekday: 1, from: '08:00', until: '12:00' }, { weekday: 1, from: '13:00', until: '17:00' }]
  const rows = (t: ReturnType<typeof api>, id: string) => t.rows('SELECT id, day_of_week, date, start_time, end_time, note FROM doctor_schedule WHERE doctor_id = ? ORDER BY id', id)

  it('puts a new doctor on the calendar, and their next free slot is in those hours', async () => {
    const t = api()
    const [, made] = await t.post('/staff', { ...HUY, employmentStatus: 'Active' })
    const [, patient] = await t.post('/patients', { fullName: 'Khách Mới', phone: '0909 555 666' })
    // 2026-09-07 is a Monday.
    const slot = () => t.get(`/desk/free-slot?doctorId=${made.id}&durationMinutes=60&personId=${patient.id}`)
    expect((await slot())[1].date).toBe('2026-09-05')
    expect((await t.post(`/staff/${made.id}/hours`, { hours: MONDAY }))[0]).toBe(200)
    expect((await slot())[1]).toMatchObject({ date: '2026-09-07', time: '08:00' })
    expect((await t.get('/desk/calendar?date=2026-09-07'))[1].roster.filter((r: { doctorId: string }) => r.doctorId === made.id)).toHaveLength(2)
    expect((await t.get(`/desk/staff/${made.id}`))[1].hours).toEqual(MONDAY)
  })

  it('keeps the one-off days, and the rows that did not change', async () => {
    const t = api()
    const before = rows(t, 'st-doc01')
    const [, page] = await t.get('/desk/staff/st-doc01')
    expect(page.hours).toHaveLength(4)
    await t.post('/staff/st-doc01/hours', { hours: page.hours })
    expect(rows(t, 'st-doc01')).toEqual(before)
    await t.post('/staff/st-doc01/hours', { hours: MONDAY })
    expect(rows(t, 'st-doc01')).toEqual(before.filter((r) => r.day_of_week === 1 || r.date !== null))
    await t.post('/staff/st-doc01/hours', { hours: [] })
    expect(rows(t, 'st-doc01')).toEqual(before.filter((r) => r.date !== null))
  })

  it('refuses an end before its start, two stretches that overlap, and anyone who is not a doctor', async () => {
    const t = api()
    const refused = async (id: string, hours: object[]) => {
      const [status, { error }] = await t.post(`/staff/${id}/hours`, { hours })
      return [status, error.code, error.field]
    }
    expect(await refused('st-doc04', [{ weekday: 1, from: '12:00', until: '12:00' }])).toEqual([422, 'SCHEDULE_END_BEFORE_START', 'hours'])
    expect(await refused('st-doc04', [{ weekday: 1, from: '08:00', until: '12:00' }, { weekday: 1, from: '11:00', until: '15:00' }])).toEqual([422, 'SCHEDULE_OVERLAP', 'hours'])
    expect(await refused('st-rec01', MONDAY)).toEqual([422, 'SCHEDULE_DOCTORS_ONLY', undefined])
  })

  it('rolls back: the old week stays when the new one cannot be written', async () => {
    const t = api()
    const before = rows(t, 'st-doc04')
    t.breakWritesTo('doctor_schedule')
    expect((await t.post('/staff/st-doc04/hours', { hours: MONDAY }))[0]).toBeGreaterThanOrEqual(400)
    expect(rows(t, 'st-doc04')).toEqual(before)
  })
})

describe('leaving, coming back and deleting', () => {
  const code = ([status, body]: [number, { error?: { code: string; field?: string } }]) => [status, body.error?.code, body.error?.field]
  const working = async (t: ReturnType<typeof api>, id: string) => (await t.get('/desk/people'))[1].people.find((p: { staffId: string }) => p.staffId === id)?.working

  it('someone leaves with appointments still booked, and is offered for work again once back', async () => {
    const t = api()
    expect((await t.get('/desk/staff/st-doc04'))[1].booked).toEqual([{ id: 'ap-04', date: '2026-09-05', time: '16:00', patient: expect.any(String) }])
    expect((await t.post('/staff/st-doc04/leave', { lastDay: '2026-09-04' }))[0]).toBe(200)
    expect((await t.get('/desk/staff/st-doc04'))[1]).toMatchObject({ employmentStatus: 'Departed', endDate: '2026-09-04', booked: [{ id: 'ap-04' }] })
    expect(await working(t, 'st-doc04')).toBe(false)

    // Changing their details does not bring them back.
    await t.post('/staff/st-doc04', { fullName: 'Lâm Thị Quỳnh', phone: '0901234508', employmentStatus: 'Active' })
    expect(await working(t, 'st-doc04')).toBe(false)

    expect((await t.post('/staff/st-doc04/return', { employmentStatus: 'Intern' }))[0]).toBe(200)
    expect((await t.get('/desk/staff/st-doc04'))[1]).toMatchObject({ employmentStatus: 'Intern', endDate: null })
    expect(code(await t.post('/staff/st-doc04/return', { employmentStatus: 'Active' }))).toEqual([409, 'STAFF_HAS_NOT_LEFT', undefined])
  })

  it('the last day is today or before, and not before the first; Quản lý stays', async () => {
    const t = api()
    expect(code(await t.post('/staff/st-doc04/leave', { lastDay: '2026-09-05' }))).toEqual([422, 'STAFF_LAST_DAY_AHEAD', 'lastDay'])
    expect(code(await t.post('/staff/st-doc04/leave', { lastDay: '2025-02-28' }))).toEqual([422, 'STAFF_END_BEFORE_JOIN', 'lastDay'])
    expect(code(await t.post('/staff/st-mgr01/leave', { lastDay: '2026-09-04' }))).toEqual([422, 'MANAGER_STAYS', undefined])
    expect(code(await t.del('/staff/st-mgr01'))).toEqual([422, 'MANAGER_STAYS', undefined])
  })

  it('deletes a name added by mistake, wage and all; their number and email are free again', async () => {
    const t = api()
    const again = { ...HUY, wage: { type: 'Monthly', rateVnd: 30_000_000 } }
    const [, made] = await t.post('/staff', again)
    expect((await t.get(`/desk/staff/${made.id}`))[1].canDelete).toBe(true)
    expect((await t.del(`/staff/${made.id}`))[0]).toBe(200)
    expect((await t.get(`/desk/staff/${made.id}`))[0]).toBe(404)
    expect(t.row('SELECT count(*) AS n FROM wage_rate WHERE staff_id = ?', made.id)).toEqual({ n: 0 })
    expect((await t.post('/staff', again))[0]).toBe(201)
  })

  it('STAFF_HAS_RECORDS: one shift, one payslip or one booking is enough to stay', async () => {
    const t = api()
    // Everyone in the seed has something, also the doctor who left.
    for (const id of ['st-doc01', 'st-doc02', 'st-doc03', 'st-doc04', 'st-ast01', 'st-rec01', 'st-acc01']) {
      expect([id, ...code(await t.del(`/staff/${id}`))]).toEqual([id, 409, 'STAFF_HAS_RECORDS', undefined])
    }
    const [, lan] = await t.post('/staff', LAN)
    await t.post('/attendance', { staffId: lan.id, date: '2026-09-04', clockIn: '08:00', clockOut: '12:00' })
    expect((await t.get(`/desk/staff/${lan.id}`))[1].canDelete).toBe(false)
    expect(code(await t.del(`/staff/${lan.id}`))).toEqual([409, 'STAFF_HAS_RECORDS', undefined])
    expect(t.row('SELECT count(*) AS n FROM attendance_log WHERE staff_id = ?', lan.id)).toEqual({ n: 1 })
  })
})

describe('POST /staff/:id/wage', () => {
  const wages = (t: ReturnType<typeof api>, id: string) => t.rows('SELECT wage_type, rate, effective_from, reason FROM wage_rate WHERE staff_id = ? ORDER BY effective_from', id)

  it('is a new row with its first day and reason; the same first day replaces it', async () => {
    const t = api()
    const before = wages(t, 'st-doc04')
    expect((await t.post('/staff/st-doc04/wage', { type: 'Monthly', rateVnd: 36_000_000, from: '2026-10-01', reason: 'Tăng lương hằng năm' }))[0]).toBe(200)
    await t.post('/staff/st-doc04/wage', { type: 'Monthly', rateVnd: 37_000_000, from: '2026-10-01', reason: 'Sửa lại' })
    expect(wages(t, 'st-doc04')).toEqual([...before, { wage_type: 'Monthly', rate: 37_000_000, effective_from: '2026-10-01', reason: 'Sửa lại' }])

    // Not in force until its day comes.
    const [, page] = await t.get('/desk/staff/st-doc04')
    expect(page.wages.map((w: { rateVnd: number; state: string }) => [w.rateVnd, w.state])).toEqual([[37_000_000, 'Next'], [32_000_000, 'Now']])
    expect([page.wage.rateVnd, page.wageOpenFrom]).toEqual([32_000_000, '2026-09-01'])
  })

  it('is in the staff list with the next one to start, and only the first of those', async () => {
    const t = api()
    const listed = async () => (await t.get('/desk/staff'))[1].staff.find((s: { id: string }) => s.id === 'st-doc04')
    expect((await listed()).nextWage).toBeNull()
    await t.post('/staff/st-doc04/wage', { type: 'Monthly', rateVnd: 38_000_000, from: '2026-12-01' })
    await t.post('/staff/st-doc04/wage', { type: 'Hourly', rateVnd: 200_000, from: '2026-10-01' })
    expect(await listed()).toMatchObject({ wage: { type: 'Monthly', rateVnd: 32_000_000 }, nextWage: { type: 'Hourly', rateVnd: 200_000, from: '2026-10-01' } })
  })

  it('can be 0, and then only commission is left of the pay; less than 0 is refused', async () => {
    const t = api()
    const before = wages(t, 'st-doc04')
    expect((await t.post('/staff/st-doc04/wage', { type: 'Monthly', rateVnd: 0, from: '2026-09-01' }))[0]).toBe(200)
    expect(wages(t, 'st-doc04')).toEqual([...before, { wage_type: 'Monthly', rate: 0, effective_from: '2026-09-01', reason: null }])
    const [, page] = await t.get('/desk/staff/st-doc04')
    expect([page.wage, page.baseVnd]).toEqual([{ type: 'Monthly', rateVnd: 0 }, 0])
    expect(page.payVnd).toBe(page.commissionVnd + page.adjustments.reduce((n: number, a: { amountVnd: number }) => n + a.amountVnd, 0))

    const [status, { error }] = await t.post('/staff/st-doc04/wage', { type: 'Monthly', rateVnd: -1, from: '2026-09-01' })
    expect([status, error.code, error.field]).toEqual([400, 'VALIDATION_FAILED', 'rateVnd'])
  })

  it('cannot start before the job, nor in a month whose pay is approved', async () => {
    const t = api()
    const [, made] = await t.post('/staff', HUY)
    const refused = async (id: string, from: string) => {
      const [status, { error }] = await t.post(`/staff/${id}/wage`, { type: 'Monthly', rateVnd: 1_000_000, from })
      return [status, error.code, error.field]
    }
    expect(await refused(made.id, '2026-08-02')).toEqual([422, 'WAGE_BEFORE_START', 'from'])
    expect(await refused('st-doc01', '2026-08-31')).toEqual([409, 'WAGE_MONTH_APPROVED', 'from'])
    expect((await t.post('/staff/st-doc01/wage', { type: 'Monthly', rateVnd: 41_000_000, from: '2026-09-01' }))[0]).toBe(200)
  })

  it('a monthly wage starts after the shifts recorded by the hour', async () => {
    const t = api()
    const monthly = (from: string) => t.post('/staff/st-ast01/wage', { type: 'Monthly', rateVnd: 9_000_000, from })
    const [status, { error }] = await monthly('2026-09-02')
    expect([status, error.code, error.field]).toEqual([409, 'WAGE_SHIFTS_RECORDED', 'from'])
    expect((await t.post('/staff/st-ast01/wage', { type: 'Hourly', rateVnd: 60_000, from: '2026-09-02' }))[0]).toBe(200)
    expect((await monthly('2026-09-04'))[0]).toBe(200)
  })

  it('a pay run in draft follows it at once, and rolls back with it', async () => {
    const t = api()
    const [status, run] = await t.post('/payroll/runs', { staffId: 'st-doc01', month: '2026-09' })
    expect(status).toBe(201)
    const base = () => t.row('SELECT base_pay FROM payroll_record WHERE id = ?', run.id).base_pay
    await t.post('/staff/st-doc01/wage', { type: 'Monthly', rateVnd: 42_000_000, from: '2026-09-15' })
    expect(base()).toBe(42_000_000)

    const before = wages(t, 'st-doc01')
    t.breakWritesTo('payroll_record', 'UPDATE')
    expect((await t.post('/staff/st-doc01/wage', { type: 'Monthly', rateVnd: 50_000_000, from: '2026-09-20' }))[0]).toBeGreaterThanOrEqual(400)
    expect(wages(t, 'st-doc01')).toEqual(before)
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
