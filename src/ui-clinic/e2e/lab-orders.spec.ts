import { expect, test, type Page } from '@playwright/test'

/**
 * Work at an outside labo, from the plan it belongs to. The dev DB persists, so
 * each test makes a patient, a plan and a labo of its own.
 */
const AS = { 'X-Acting-User': 'u-mgr01' }
const newStamp = () => String(Date.now()).slice(-7)

async function post(page: Page, path: string, data: object = {}): Promise<{ id: string }> {
  const answer = await page.request.post(`/api/clinic${path}`, { headers: AS, data })
  expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
  return (await answer.json()) as { id: string }
}
/** The same price for each. */
const priced = (items: readonly (string | undefined)[], priceVnd: number) => items.map((procedureId) => ({ procedureId, priceVnd }))
const crown = (toothCode: string) => ({ serviceCategoryId: 'sv000296', teeth: [{ toothCode }] })

/** A patient with a crown on 11 and one on 12 in an open plan. */
async function planWithCrowns(page: Page): Promise<{ planId: string; personId: string; patient: string; items: string[]; stamp: string }> {
  const stamp = newStamp()
  const patient = `Khách labo ${stamp}`
  const { id: personId } = await post(page, '/patients', { fullName: patient, phone: `09${stamp}1` })
  const { id: planId } = await post(page, '/plans', { personId, doctorId: 'st-doc04', title: `Răng sứ ${stamp}` })
  const items = [(await post(page, `/plans/${planId}/procedures`, crown('11'))).id, (await post(page, `/plans/${planId}/procedures`, crown('12'))).id]
  await post(page, `/plans/${planId}/acceptances`, { procedureIds: items, doneBy: personId })
  return { planId, personId, patient, items, stamp }
}
const clinicDay = (days: number): string => new Date(Date.now() + 7 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10)
const typed = (days: number): string => clinicDay(days).split('-').reverse().join('/')
const dialog = (page: Page) => page.getByRole('dialog')
const setDay = async (page: Page, label: string, days: number) => {
  const box = dialog(page).getByLabel(label)
  await box.click()
  await box.fill(typed(days))
  await box.press('Enter')
}

test('send two crowns to a labo from their plan; they are late until received', async ({ page }) => {
  const { planId, stamp } = await planWithCrowns(page)
  const lab = `Labo ${stamp}`
  await page.goto(`/plans/${planId}`)
  await page.getByRole('button', { name: 'Send to a lab' }).click()
  await setDay(page, 'Sent on', -9)
  await setDay(page, 'The lab delivers on', -4)
  await dialog(page).getByRole('checkbox', { name: /#11/ }).check()
  await dialog(page).getByRole('checkbox', { name: /#12/ }).check()
  await dialog(page).getByRole('combobox', { name: 'Lab' }).click()
  const labs = page.locator('.ant-select-dropdown:visible')
  await expect(labs).not.toHaveClass(/slide/)
  await labs.locator('.ant-select-item-option').getByText('Add a new lab…', { exact: true }).click()
  await dialog(page).getByLabel('Name of the new lab').fill(lab)
  await dialog(page).getByLabel(/^Shade/).fill('A2')
  await dialog(page).getByRole('spinbutton', { name: /^Lab price: .*#11/ }).fill('800000')
  await dialog(page).getByRole('button', { name: 'Same for #12' }).click()
  await expect(dialog(page)).toContainText('1.600.000 đ')
  await dialog(page).getByRole('button', { name: 'Record as sent' }).click()

  const order = page.getByTestId('lab-order')
  await expect(order).toContainText('#11, 12')
  await expect(order).toContainText('4 days late')
  await expect(order).toContainText('1.600.000 đ')
  await expect(page.getByTestId('ledger-entry').first()).toContainText(`Sent to ${lab}`)

  // Both are on their way: there is nothing left to choose.
  await page.getByRole('button', { name: 'Send to a lab' }).click()
  await expect(dialog(page).getByRole('checkbox', { name: /#11/ })).toBeDisabled()
  await expect(dialog(page)).toContainText(`Already on an order at ${lab}`)
  await dialog(page).getByRole('button', { name: 'Close' }).last().click()

  await order.getByRole('button', { name: 'Received' }).click()
  await dialog(page).getByRole('button', { name: 'Record as received' }).click()
  await expect(order).toContainText('Back, not fitted yet')
  await expect(order.getByRole('button', { name: 'Received' })).toHaveCount(0)
})

test('the doctor sees what the work costs, and receives it', async ({ page }) => {
  const { planId, items, stamp } = await planWithCrowns(page)
  await post(page, '/lab-orders', { planId, procedureIds: items, labName: `Labo ${stamp}`, sentOn: clinicDay(-2), dueOn: clinicDay(3), prices: priced(items, 1_234_000) })
  await page.addInitScript(() => sessionStorage.setItem('kpx.viewRole', 'Doctor'))
  await page.goto(`/plans/${planId}`)
  await expect(page.getByTestId('lab-order')).toContainText('At the lab')
  await expect(page.getByTestId('lab-order')).toContainText('Cost 2.468.000 đ')
  await page.getByTestId('lab-order').getByRole('button', { name: 'Received' }).click()
  await expect(dialog(page).getByLabel('Received on')).toBeVisible()
  // Every price is known: nothing is left to ask.
  await expect(dialog(page).getByRole('spinbutton')).toHaveCount(0)
})

test('it goes back as often as it takes: free after a try-in, maybe not for our own mistake; then it is fitted, and can still be put right or cancelled', async ({ page }) => {
  const { planId, items, stamp } = await planWithCrowns(page)
  const { id } = await post(page, '/lab-orders', { planId, procedureIds: items, labName: `Labo ${stamp}`, sentOn: clinicDay(-9), dueOn: clinicDay(-5), prices: priced(items, 800_000) })
  await post(page, `/lab-orders/${id}/receive`, { returnedOn: clinicDay(-5) })
  await page.goto(`/plans/${planId}`)
  const order = page.getByTestId('lab-order')
  const labo = page.locator('section', { has: page.getByRole('heading', { name: /^Lab \d/ }) })

  await order.getByRole('button', { name: 'Send again' }).click()
  await dialog(page).getByRole('radio', { name: /Tried in/ }).check()
  await expect(dialog(page).getByRole('spinbutton')).toHaveCount(0)
  await dialog(page).getByRole('radio', { name: /The clinic's mistake/ }).check()
  await dialog(page).getByRole('group', { name: 'Extra the lab asks' }).getByRole('spinbutton', { name: /#11/ }).fill('500000')
  await dialog(page).getByRole('spinbutton', { name: /#12/ }).fill('0')
  await dialog(page).getByLabel('What has to be done').fill('Shade A1 instead')
  // Enter takes the day; the dialog is still there to be saved.
  await setDay(page, 'Sent on', -4)
  await setDay(page, 'The lab delivers on', 3)
  await dialog(page).getByRole('button', { name: 'Record as sent again' }).click()
  await expect(order).toContainText("Redo, the clinic's mistake")
  await expect(order).toContainText('Cost 2.100.000 đ')

  await post(page, `/lab-orders/${id}/receive`, { returnedOn: clinicDay(-1) })
  await page.reload()
  await order.getByRole('button', { name: 'Fitted' }).click()
  await dialog(page).getByRole('button', { name: 'Record as fitted' }).click()
  await expect(order).toContainText(/Fitted \d\d\/\d\d/)
  await expect(order.getByRole('button', { name: 'Send again' })).toBeVisible()

  await order.getByRole('button', { name: /^Change the order/ }).click()
  await dialog(page).getByRole('group', { name: 'Extra the lab asks, trip 2' }).getByRole('spinbutton', { name: /#11/ }).fill('400000')
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(labo).toContainText('Total cost 2.000.000 đ')
  await expect(page.getByTestId('ledger-entry').first()).toContainText('Lab cost is 400.000 đ')

  await order.getByRole('button', { name: /^Change the order/ }).click()
  await dialog(page).getByRole('button', { name: 'Cancel the order' }).click()
  await dialog(page).getByLabel('Reason').fill('Wrong plan')
  await dialog(page).getByRole('button', { name: 'Cancel the order' }).click()
  await expect(order).toContainText('Cancelled because: Wrong plan')
  await expect(labo).toContainText('Total cost 0 đ')
  await expect(order.getByRole('button')).toHaveCount(0)
})

test('the page of every order: what is late first, found by name, with the visit that comes too soon, and sent from there', async ({ page }) => {
  const { planId, personId, patient, items: [first], stamp } = await planWithCrowns(page)
  const lab = `Labo ${stamp}`
  const { id } = await post(page, '/lab-orders', { planId, procedureIds: [first], labName: lab, sentOn: clinicDay(-9), dueOn: clinicDay(6), prices: priced([first], 900_000) })
  const slot = (await (await page.request.get(`/api/clinic/desk/free-slot?doctorId=st-doc04&durationMinutes=30&from=${clinicDay(3)}&personId=${personId}`, { headers: AS })).json()) as { date: string; time: string }
  await post(page, '/appointments', { personId, doctorId: 'st-doc04', durationMinutes: 30, date: slot.date, time: slot.time, notes: 'Gắn răng' })

  await page.goto('/')
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Lab/ }).click()
  await expect(page.getByRole('heading', { name: 'Lab', level: 1 })).toBeVisible()
  await page.getByRole('searchbox', { name: 'Find a patient or a service' }).fill(`khach labo ${stamp}`)
  const rows = page.getByTestId('lab-row')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText(patient)
  await expect(rows).toContainText(slot.date < clinicDay(7) ? 'Lab not delivered' : slot.time)
  await expect(page.locator('.k-labgroup')).toHaveText(['At the lab 1'])

  // The second crown, sent from here: whose, and their one open plan is found.
  await page.getByRole('main').getByRole('button', { name: 'Send to a lab' }).click()
  await dialog(page).getByRole('combobox', { name: 'Patient' }).fill(patient)
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toContainText(`Răng sứ ${stamp}`)
  await expect(dialog(page).getByRole('checkbox', { name: /#11/ })).toBeDisabled()
  await expect(dialog(page).getByRole('checkbox', { name: /#12/ })).toBeChecked()
  await dialog(page).getByRole('combobox', { name: 'Lab', exact: true }).fill(lab)
  await page.keyboard.press('Enter')
  await setDay(page, 'Sent on', -3)
  await setDay(page, 'The lab delivers on', -1)
  await dialog(page).getByRole('button', { name: 'Record as sent' }).click()
  await expect(rows).toHaveCount(2)
  await expect(page.locator('.k-labgroup')).toHaveText(['Late 1', 'At the lab 1'])
  await expect(rows.first()).toContainText('#12')
  await expect(rows.first()).toContainText('1 days late')
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Lab/ }).locator('b')).toBeVisible()

  // Cancelled, it is with those that are done.
  await post(page, `/lab-orders/${id}/cancel`, { reason: 'Ghi nhầm' })
  await page.getByRole('button', { name: /^Done/ }).click()
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('Cancelled because: Ghi nhầm')
  await rows.getByRole('link', { name: `Răng sứ ${stamp}` }).click()
  await expect(page.getByTestId('lab-order')).toHaveCount(2)
  await page.goBack()
  await expect(rows).toHaveCount(1)
})

test('each service has its price: the last one of that labo is filled in, a bridge has one for each tooth, and one not known yet is asked for when it comes back', async ({ page }) => {
  const { planId, personId, items, stamp } = await planWithCrowns(page)
  const lab = `Labo ${stamp}`
  await post(page, '/lab-orders', { planId, procedureIds: [items[0]], labName: lab, sentOn: clinicDay(-9), dueOn: clinicDay(6), prices: priced([items[0]], 800_000) })
  const bridge = { serviceCategoryId: 'dv00163', teeth: [{ toothCode: '24', role: 'Abutment' }, { toothCode: '25', role: 'Pontic' }, { toothCode: '26', role: 'Abutment' }] }
  const { id } = await post(page, `/plans/${planId}/procedures`, bridge)
  await post(page, `/plans/${planId}/acceptances`, { procedureIds: [id], doneBy: personId })
  await page.goto(`/plans/${planId}`)
  await page.getByRole('button', { name: 'Send to a lab' }).click()
  await dialog(page).getByRole('checkbox', { name: /#12/ }).check()
  await dialog(page).getByRole('checkbox', { name: /#24/ }).check()
  const crownPrice = dialog(page).getByRole('spinbutton', { name: /^Lab price: .*#12/ })
  await expect(dialog(page)).toContainText('Choose a lab to write its items and prices')
  await expect(crownPrice).toHaveCount(0)
  await dialog(page).getByRole('combobox', { name: 'Lab', exact: true }).fill(lab)
  await page.keyboard.press('Enter')
  await expect(crownPrice).toHaveValue('800.000')
  await expect(dialog(page)).toContainText(/As last time, sent \d\d\/\d\d/)
  await expect(dialog(page)).toContainText('1 without a price')
  await setDay(page, 'The lab delivers on', 4)
  await dialog(page).getByRole('button', { name: 'Record as sent' }).click()

  const order = page.getByTestId('lab-order').filter({ hasText: '#24' })
  await expect(order).toContainText('1 without a price')
  await order.getByRole('button', { name: 'Received' }).click()
  // Only the one that is missing, for the three teeth of the bridge.
  await expect(dialog(page).getByTestId('lab-item')).toHaveCount(1)
  await expect(dialog(page).getByRole('spinbutton', { name: /^How many: .*#24/ })).toHaveValue('3')
  await dialog(page).getByRole('spinbutton', { name: /^Lab price: .*#24/ }).fill('700000')
  await expect(dialog(page)).toContainText('2.100.000 đ')
  await dialog(page).getByRole('button', { name: 'Record as received' }).click()
  await expect(order).toContainText('Cost 2.900.000 đ')
  await expect(order).toContainText('3 teeth × 700.000 đ')
})

test('a patient with no open plan has nothing to send yet', async ({ page }) => {
  const stamp = newStamp()
  await post(page, '/patients', { fullName: `Khách mới ${stamp}`, phone: `09${stamp}2` })
  await page.goto('/labo')
  await page.getByRole('main').getByRole('button', { name: 'Send to a lab' }).click()
  await dialog(page).getByRole('combobox', { name: 'Patient' }).fill(`Khách mới ${stamp}`)
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toContainText('No plan is open.')
  await dialog(page).getByRole('button', { name: 'Record as sent' }).click()
  await expect(dialog(page)).toBeVisible()
})

test('what each labo costs, over any days, counted on the day the work was sent; and a labo is added and named again', async ({ page }) => {
  const { planId, patient, items: [first, second], stamp } = await planWithCrowns(page)
  const lab = `Labo ${stamp}`
  await page.goto('/labo')
  await page.getByRole('navigation', { name: 'Parts of this page' }).getByRole('link', { name: 'Labs and costs' }).click()
  await page.getByRole('button', { name: 'Add a lab' }).click()
  await dialog(page).getByLabel('Name of the lab').fill(lab)
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  const row = page.getByTestId('lab-costs').filter({ hasText: lab })
  await expect(row).toContainText('0 đ')

  const { labs } = (await (await page.request.get('/api/clinic/labs', { headers: AS })).json()) as { labs: Array<{ id: string; name: string }> }
  const labId = labs.find((l) => l.name === lab)?.id
  await post(page, '/lab-orders', { planId, procedureIds: [first], labId, sentOn: '2025-03-31', dueOn: '2025-04-04', prices: priced([first], 700_000) })
  await post(page, '/lab-orders', { planId, procedureIds: [second], labId, sentOn: '2025-04-01', dueOn: '2025-04-04' })
  // From one day to another: only the first was sent by then.
  await page.goto('/labo/costs?from=2025-03-01&to=2025-03-31')
  await expect(page.getByRole('main')).toContainText('Costs and redone work in 03/2025, by the day it was sent.')
  await expect(row).toContainText('700.000 đ')
  await expect(row).not.toContainText('without a price')
  const to = page.getByRole('textbox', { name: 'to', exact: true })
  await to.click()
  await to.fill('01/04/2025')
  await to.press('Enter')
  await expect(page).toHaveURL(/from=2025-03-01&to=2025-04-01/)
  await expect(row).toContainText('1 without a price')
  await page.getByRole('button', { name: `What was sent to ${lab}` }).click()
  await expect(page.locator('.k-under li').filter({ hasText: patient })).toHaveCount(2)

  await page.goto('/labo/costs?from=2025-04-02&to=2025-04-01')
  await expect(page.getByRole('main')).toContainText('The first day is after the last.')
  await page.getByRole('button', { name: 'This month' }).click()
  await expect(page.getByRole('button', { name: 'This month' })).toHaveAttribute('aria-pressed', 'true')
  await expect(row).toContainText('0 đ')
  await row.getByRole('button', { name: `Change ${lab}` }).click()
  await dialog(page).getByLabel('Name of the lab').fill(`${lab} mới`)
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(row).toContainText(`${lab} mới`)
})

test('the doctor has no way to what the labos cost', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('kpx.viewRole', 'Doctor'))
  await page.goto('/labo/costs')
  await expect(page).toHaveURL(/\/labo$/)
  await expect(page.getByRole('link', { name: 'Labs and costs' })).toHaveCount(0)
})

test("a patient's own work at the labos: on their tab, beside each service, and warned about before the plan is cancelled", async ({ page }) => {
  const { planId, personId, patient, stamp } = await planWithCrowns(page)
  const lab = `Labo ${stamp}`
  await page.goto(`/patients/${personId}/labo`)
  await expect(page.getByRole('main')).toContainText('Nothing has been sent to a lab.')
  // The patient is known and has one plan: only the work is asked for.
  await page.getByRole('main').getByRole('button', { name: 'Send to a lab' }).click()
  await expect(dialog(page)).toContainText(patient)
  await expect(dialog(page).getByRole('combobox', { name: 'Patient' })).toHaveCount(0)
  await dialog(page).getByRole('checkbox', { name: /#11/ }).check()
  await dialog(page).getByRole('combobox', { name: 'Lab' }).click()
  await expect(page.locator('.ant-select-dropdown:visible')).not.toHaveClass(/slide/)
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').getByText('Add a new lab…', { exact: true }).click()
  await dialog(page).getByLabel('Name of the new lab').fill(lab)
  await setDay(page, 'Sent on', -6)
  await setDay(page, 'The lab delivers on', -2)
  await dialog(page).getByRole('button', { name: 'Record as sent' }).click()

  const plan = page.getByRole('region', { name: `Răng sứ ${stamp}` })
  await expect(plan.getByTestId('lab-order')).toContainText('2 days late')
  const tab = page.getByRole('navigation', { name: 'Parts of the patient page' }).getByRole('link', { name: /^Lab/ })
  await expect(tab).toHaveText('Lab 1')

  await page.getByRole('navigation', { name: 'Parts of the patient page' }).getByRole('link', { name: /^Treatment( \d+)?$/ }).click()
  const beside = (code: string) => page.getByTestId('record-row').filter({ has: page.getByRole('button', { name: code, exact: true }) })
  await expect(beside('11')).toContainText(`At ${lab}, due`)
  await expect(beside('12')).not.toContainText(lab)

  // Finishing or cancelling the plan says what is still out, and goes on.
  await page.goto(`/plans/${planId}`)
  await expect(page.getByTestId('plan-item').filter({ hasText: '#11' })).toContainText(`At ${lab}, due`)
  await page.getByRole('button', { name: 'Cancel plan' }).click()
  await expect(dialog(page).getByTestId('lab-work-left')).toContainText(/Still at the lab: .*#11/)
  await dialog(page).getByLabel('Reason').fill('Bệnh nhân đổi ý')
  await dialog(page).getByRole('button', { name: 'Cancel plan' }).click()
  await expect(page.getByRole('main')).toContainText('Bệnh nhân đổi ý')

  await page.goto(`/patients/${personId}/labo`)
  await expect(page.getByRole('main')).toContainText('No plan is open to send more.')
  await plan.getByRole('button', { name: 'Received' }).click()
  await dialog(page).getByRole('button', { name: 'Record as received' }).click()
  await expect(plan.getByTestId('lab-order')).toContainText('Back, not fitted yet')
})

test('a visit that comes before its work says so everywhere, and Today says which labo to call', async ({ page }) => {
  const { planId, personId, patient, items, stamp } = await planWithCrowns(page)
  const lab = `Labo ${stamp}`
  const slot = (await (await page.request.get(`/api/clinic/desk/free-slot?doctorId=st-doc04&durationMinutes=30&from=${clinicDay(3)}&personId=${personId}`, { headers: AS })).json()) as { date: string; time: string }
  await post(page, '/appointments', { personId, doctorId: 'st-doc04', durationMinutes: 30, date: slot.date, time: slot.time, notes: `Gắn răng ${stamp}` })
  const comes = Math.round((Date.parse(slot.date) - Date.parse(clinicDay(0))) / 86_400_000)

  // Sending: due before the visit there is nothing to say, due that day it may be too late.
  await page.goto(`/plans/${planId}`)
  await page.getByRole('button', { name: 'Send to a lab' }).click()
  await setDay(page, 'The lab delivers on', comes - 1)
  await expect(dialog(page)).not.toContainText('may not be there in time')
  await setDay(page, 'The lab delivers on', comes)
  await expect(dialog(page).getByRole('status')).toContainText(`${slot.time}. Delivered on`)
  await dialog(page).getByRole('button', { name: 'Close' }).last().click()

  const { id } = await post(page, '/lab-orders', { planId, procedureIds: items, labName: lab, labPhone: `028${stamp}`, sentOn: clinicDay(-9), dueOn: clinicDay(-2) })
  await page.goto(`/patients/${personId}/appointments`)
  await expect(page.getByTestId('lab-missing')).toContainText(`Lab not delivered ${lab}, due`)
  await page.goto(`/calendar?date=${slot.date}`)
  const booked = page.getByRole('button', { name: patient })
  await expect(booked).toContainText('Awaiting lab')
  await booked.click()
  await expect(dialog(page).getByTestId('lab-missing')).toContainText(lab)

  await page.goto('/')
  const todo = page.getByTestId('todo').filter({ hasText: lab })
  await expect(todo).toContainText(`Call ${lab}, 028${stamp}: 2 days late`)
  await expect(todo).toContainText(patient)
  await todo.getByRole('button', { name: 'Received' }).click()
  await dialog(page).getByRole('button', { name: 'Record as received' }).click()
  await expect(todo).toHaveCount(0)

  // Back for the visit; sent again, it may be too late again.
  await page.goto(`/patients/${personId}/appointments`)
  await expect(page.getByTestId('appointment-row')).toContainText(`Back from ${lab}`)
  await expect(page.getByTestId('lab-missing')).toHaveCount(0)
  await page.goto(`/plans/${planId}`)
  await page.getByRole('button', { name: 'Send again' }).click()
  await setDay(page, 'The lab delivers on', comes + 1)
  await expect(dialog(page).getByRole('status')).toContainText('may not be there in time')
  await dialog(page).getByRole('button', { name: 'Close' }).last().click()
  await post(page, `/lab-orders/${id}/fit`, { fittedOn: clinicDay(0) })
})
