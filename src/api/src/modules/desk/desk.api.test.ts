/* eslint-disable @typescript-eslint/no-explicit-any -- a JSON answer; the assertions are its type */
/** The manager's screens, read from the seed at 2026-09-04 17:00 clinic time. */

import { describe, expect, it } from 'vitest'

import { useManagerApi } from '../../../test/helpers/manager.js'

const api = useManagerApi()

describe('desk reads', () => {
  it('today: the lanes, what each patient owes, and the to-do list', async () => {
    const [status, today] = await api().get('/desk/today')
    expect([status, today.today, today.now]).toEqual([200, '2026-09-04', '17:00'])
    expect(today.visits.map((v: any) => [v.id, v.lane])).toEqual(expect.arrayContaining([['v-08', 'Waiting'], ['v-05', 'InChair'], ['v-06', 'Checkout']]))
    expect(today.visits.find((v: any) => v.id === 'v-06')).toMatchObject({ owedVnd: 660_000, depositVnd: 300_000, invoice: { id: 'inv-05' } })
    expect(today.visits.find((v: any) => v.id === 'v-08').waits).toEqual([expect.objectContaining({ reason: 'LabNotBack' })])
    expect(today.chairs.find((c: any) => c.id === 'ch-01').occupied).toBe(true)
  })

  it('the patient list says who is here, as today does, until the visit is finished', async () => {
    const t = api()
    const here = async () => (await t.get('/desk/patients'))[1].patients.filter((p: any) => p.here !== null)
      .sort((a: any, b: any) => a.here.place - b.here.place).map((p: any) => [p.id, p.here.lane])
    expect(await here()).toEqual([['u-pat04', 'Waiting'], ['u-pat02', 'InChair'], ['u-pat03', 'Checkout']])
    const [, today] = await t.get('/desk/today')
    expect(new Map(await here())).toEqual(new Map(today.visits.map((v: any) => [v.personId, v.lane])))

    await t.post('/visits/v-06/finish')
    expect(await here()).toEqual([['u-pat04', 'Waiting'], ['u-pat02', 'InChair']])
  })

  it('the menu badges count the same things today lists', async () => {
    const t = api()
    const [, badges] = await t.get('/desk/badges')
    const [, today] = await t.get('/desk/today')
    expect(badges).toEqual({ pendingRequests: today.requests.length, lowStock: today.lowStock.length, lateLabOrders: 0 })
  })

  it('today\'s takings rise by what is collected', async () => {
    const t = api()
    const before = (await t.get('/desk/today'))[1].collectedVnd
    await t.post('/invoices/inv-05/collect', { amountVnd: 150_000, method: 'Cash' }, 'k')
    expect((await t.get('/desk/today'))[1].collectedVnd).toBe(before + 150_000)
  })

  it('the calendar: Monday to Sunday counted, and the day by chair', async () => {
    const [, day] = await api().get('/desk/calendar?date=2026-09-05')
    expect([day.week[0].date, day.week[6].date]).toEqual(['2026-08-31', '2026-09-06'])
    expect(day.week[5]).toEqual({ date: '2026-09-05', appointments: 1 })
    expect(day.appointments).toEqual([expect.objectContaining({ id: 'ap-04', time: '16:00', chairId: 'ch-01', doctorId: 'st-doc04' })])
    expect((await api().get('/desk/calendar?date=2026-02-30'))[0]).toBe(400)
  })

  it('the nearest free slot: rostered, unclashing, and bookable as offered', async () => {
    const t = api()
    const [status, slot] = await t.get('/desk/free-slot?doctorId=st-doc01&durationMinutes=60&personId=u-pat01')
    expect(status).toBe(200)
    expect(`${slot.date} ${slot.time}` > '2026-09-04 17:00').toBe(true)
    const [booked, appointment] = await t.post('/appointments', { personId: 'u-pat01', doctorId: 'st-doc01', durationMinutes: 60, ...slot })
    expect([booked, appointment.chairId]).toEqual([201, slot.chairId])
    const [, next] = await t.get('/desk/free-slot?doctorId=st-doc01&durationMinutes=60&personId=u-pat01')
    expect(`${next.date} ${next.time}` > `${slot.date} ${slot.time}`).toBe(true)
  })

  it('the cashier: what is owed, what is not invoiced, what is held', async () => {
    const t = api()
    await t.post('/procedures/pr-08/session-records')
    const [, c] = await t.get('/desk/cashier')
    expect(c.invoices.filter((i: any) => i.leftVnd > 0).map((i: any) => i.id)).toEqual(['inv-05'])
    expect(c.unbilled.map((u: any) => u.planId)).toEqual(['tp-03'])
    expect(c.deposits).toEqual(expect.arrayContaining([{ personId: 'u-pat03', patient: 'Phạm Thị Ngọc', remainingVnd: 300_000 }]))
  })

  it('patients: the list with debts, and one page with everything on it', async () => {
    const t = api()
    const [, { patients }] = await t.get('/desk/patients')
    expect(patients.find((p: any) => p.id === 'u-pat03')).toMatchObject({ owedVnd: 660_000 })
    const [, page] = await t.get('/desk/patients/u-pat03')
    expect(page).toMatchObject({ fullName: 'Phạm Thị Ngọc', owedVnd: 660_000, depositVnd: 300_000, inClinic: true })
    expect((await t.get('/desk/patients/u-nobody'))[0]).toBe(404)
  })

  it('staff: this month\'s commission is the sum of its entries', async () => {
    const t = api()
    const [, list] = await t.get('/desk/staff')
    expect(list.month).toBe('2026-09')
    const nam = list.staff.find((s: any) => s.id === 'st-ast01')
    const [, page] = await t.get('/desk/staff/st-ast01')
    expect(page.commission.reduce((n: number, c: any) => n + c.amountVnd, 0)).toBe(nam.commissionVnd)
    expect(nam.commissionVnd).toBe(320_000)
    expect(nam.payVnd).toBe(nam.baseVnd + 320_000 + page.adjustments.reduce((n: number, a: any) => n + a.amountVnd, 0))
  })
})
