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
  await dialog(page).getByLabel(/^Cost/).fill('1600000')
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

test('the doctor sends and receives without seeing what it costs', async ({ page }) => {
  const { planId, items, stamp } = await planWithCrowns(page)
  await post(page, '/lab-orders', { planId, procedureIds: items, labName: `Labo ${stamp}`, sentOn: clinicDay(-2), dueOn: clinicDay(3), costVnd: 1_234_000 })
  await page.addInitScript(() => sessionStorage.setItem('kpx.viewRole', 'Doctor'))
  await page.goto(`/plans/${planId}`)
  await expect(page.getByTestId('lab-order')).toContainText('At the lab')
  await expect(page.getByRole('main')).not.toContainText('1.234.000')
  await page.getByTestId('lab-order').getByRole('button', { name: 'Received' }).click()
  await expect(dialog(page).getByLabel('Received on')).toBeVisible()
  await expect(dialog(page).getByLabel(/^Cost/)).toHaveCount(0)
})

test('it goes back as often as it takes: free after a try-in, maybe not for our own mistake; then it is fitted, and can still be put right or cancelled', async ({ page }) => {
  const { planId, items, stamp } = await planWithCrowns(page)
  const { id } = await post(page, '/lab-orders', { planId, procedureIds: items, labName: `Labo ${stamp}`, sentOn: clinicDay(-9), dueOn: clinicDay(-5), costVnd: 1_600_000 })
  await post(page, `/lab-orders/${id}/receive`, { returnedOn: clinicDay(-5) })
  await page.goto(`/plans/${planId}`)
  const order = page.getByTestId('lab-order')
  const labo = page.locator('section', { has: page.getByRole('heading', { name: /^Lab \d/ }) })

  await order.getByRole('button', { name: 'Send again' }).click()
  await dialog(page).getByRole('radio', { name: /Tried in/ }).check()
  await expect(dialog(page).getByLabel(/^Extra cost/)).toHaveCount(0)
  await dialog(page).getByRole('radio', { name: /The clinic's mistake/ }).check()
  await dialog(page).getByLabel(/^Extra cost/).fill('500000')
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
  await dialog(page).getByLabel(/^Cost of trip 2/).fill('400000')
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
  const { id } = await post(page, '/lab-orders', { planId, procedureIds: [first], labName: lab, sentOn: clinicDay(-9), dueOn: clinicDay(6), costVnd: 900_000 })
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
