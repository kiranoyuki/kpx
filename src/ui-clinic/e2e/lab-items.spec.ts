import { expect, test, type Page } from '@playwright/test'

/** The labo's items for each service of an order. The dev DB persists: each test makes a labo, a patient and a plan of its own. */
const AS = { 'X-Acting-User': 'u-mgr01' }
async function post(page: Page, path: string, data: object = {}): Promise<{ id: string }> {
  const answer = await page.request.post(`/api/clinic${path}`, { headers: AS, data })
  expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
  return (await answer.json()) as { id: string }
}
const clinicDay = (days: number): string => new Date(Date.now() + 7 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10)
const dialog = (page: Page) => page.getByRole('dialog')

/** A labo with a list, and an open plan with a crown on 11 and one on 12. */
async function ready(page: Page) {
  const stamp = String(Date.now()).slice(-7)
  const lab = `Labo ${stamp}`
  const { id: labId } = await post(page, '/labs', { name: lab })
  for (const [name, unit, priceVnd] of [['Khung liên kết', 'khung', 450_000], ['Attach đơn', 'attach', 250_000]] as const) await post(page, `/labs/${labId}/products`, { name, unit, priceVnd })
  const { id: personId } = await post(page, '/patients', { fullName: `Khách hàng ${stamp}`, phone: `09${stamp}7` })
  const { id: planId } = await post(page, '/plans', { personId, doctorId: 'st-doc04', title: `Răng sứ ${stamp}` })
  const items: string[] = []
  for (const toothCode of ['11', '12']) items.push((await post(page, `/plans/${planId}/procedures`, { serviceCategoryId: 'sv000296', teeth: [{ toothCode }] })).id)
  await post(page, `/plans/${planId}/acceptances`, { procedureIds: items, doneBy: personId })
  return { lab, labId, planId, items }
}
async function choose(page: Page, line: number, name: string) {
  const list = page.locator('.ant-select-dropdown:visible')
  // The one before is still closing for a moment.
  await expect(list).toHaveCount(0)
  await dialog(page).getByTestId('lab-item').nth(line).getByRole('combobox').click()
  await expect(list).not.toHaveClass(/slide/)
  await list.locator('.ant-select-item-option').filter({ hasText: name }).click()
}
async function openSend(page: Page, lab: string, tooth: RegExp) {
  await page.getByRole('button', { name: 'Send to a lab' }).click()
  await dialog(page).getByRole('combobox', { name: 'Lab', exact: true }).fill(lab)
  await page.keyboard.press('Enter')
  await dialog(page).getByRole('checkbox', { name: tooth }).check()
}
async function save(page: Page, button: string) {
  await dialog(page).getByRole('button', { name: button }).click()
  await expect(dialog(page)).toHaveCount(0)
}
async function dueIn(page: Page, days: number) {
  const box = dialog(page).getByLabel('The lab delivers on')
  await box.click()
  await box.fill(clinicDay(days).split('-').reverse().join('/'))
  await box.press('Enter')
}

test('several items for one service, one of them new to the list; the next time they are filled in, at the price of that day', async ({ page }) => {
  const { lab, labId, planId } = await ready(page)
  await page.goto(`/plans/${planId}`)
  await openSend(page, lab, /#11/)
  await choose(page, 0, 'Khung liên kết')
  await dialog(page).getByRole('button', { name: '+ Add an item' }).click()
  await choose(page, 1, 'Attach đơn')
  await dialog(page).getByRole('spinbutton', { name: /^How many: .*Attach đơn/ }).fill('2')
  await dialog(page).getByRole('button', { name: '+ Add an item' }).click()
  await choose(page, 2, 'Something else, not on the price list…')
  await dialog(page).getByRole('textbox', { name: /^Name of the item/ }).fill('Ron Attach')
  await dialog(page).getByRole('spinbutton', { name: /^Lab price: .*Ron Attach/ }).fill('80000')
  await dialog(page).getByRole('checkbox', { name: `Add to the price list of ${lab}` }).check()
  await expect(dialog(page)).toContainText('1.030.000 đ')
  await dueIn(page, 5)
  await save(page, 'Record as sent')

  const order = page.getByTestId('lab-order')
  await expect(order).toContainText('Cost 1.030.000 đ')
  await expect(order).toContainText('Attach đơn, 2 attach × 250.000 đ')
  await expect(page.getByTestId('lab-items')).toHaveText('Lab items: Khung liên kết, 2 Attach đơn, Ron Attach')

  // Its price goes up; what was sent already stays as it was.
  const { labs } = (await (await page.request.get('/api/clinic/labs/products', { headers: AS })).json()) as { labs: Array<{ id: string; products: Array<{ id: string; name: string; unit: string | null }> }> }
  const list = labs.find((l) => l.id === labId)?.products ?? []
  expect(list.map((p) => p.name)).toEqual(['Khung liên kết', 'Attach đơn', 'Ron Attach'])
  await post(page, `/lab-products/${list[1]?.id ?? ''}`, { name: 'Attach đơn', unit: 'attach', priceVnd: 300_000 })
  await page.reload()
  await expect(order).toContainText('Cost 1.030.000 đ')
  await openSend(page, lab, /#12/)
  await expect(dialog(page)).toContainText('As last time, sent')
  await expect(dialog(page).getByRole('spinbutton', { name: /^Lab price: .*Attach đơn/ }).first()).toHaveValue('300.000')
  await expect(dialog(page)).toContainText('1.130.000 đ')
})

test('items are put right on an order, and the record book says so; a doctor does it too', async ({ page }) => {
  const { lab, labId, planId, items: [first] } = await ready(page)
  await post(page, '/lab-orders', { planId, procedureIds: [first], labId, sentOn: clinicDay(-1), dueOn: clinicDay(5), prices: [{ procedureId: first, item: 'Khung liên kết', unit: 'khung', units: 1, priceVnd: 400_000 }] })
  await page.addInitScript(() => sessionStorage.setItem('kpx.viewRole', 'Doctor'))
  await page.goto(`/plans/${planId}`)
  const order = page.getByTestId('lab-order')
  await order.getByRole('button', { name: /^Change the order/ }).click()
  // What was agreed then, not today's price.
  await expect(dialog(page).getByRole('spinbutton', { name: /^Lab price: / })).toHaveValue('400.000')
  await choose(page, 0, 'Attach đơn')
  await dialog(page).getByRole('spinbutton', { name: /^How many: / }).fill('2')
  await save(page, 'Save')
  await expect(order).toContainText('Cost 500.000 đ')
  await expect(page.getByTestId('ledger-entry').filter({ hasText: 'Lab items are now 2 Attach đơn' })).toHaveCount(1)
  await expect(page.getByTestId('ledger-entry').filter({ hasText: 'Lab cost is 500.000 đ' })).toHaveCount(1)

  // Without any item, a price is missing, and "Received" asks for both.
  await order.getByRole('button', { name: /^Change the order/ }).click()
  await dialog(page).getByRole('button', { name: /^Take off: / }).click()
  await save(page, 'Save')
  await expect(order).toContainText('1 without a price')
  await order.getByRole('button', { name: 'Received' }).click()
  await choose(page, 0, 'Khung liên kết')
  await save(page, 'Record as received')
  await expect(order).toContainText('Cost 450.000 đ')
  await expect(order).toContainText(lab)
})

test('another labo keeps the items it has too; the reception is not asked to change the list', async ({ page }) => {
  const { lab, planId } = await ready(page)
  const { id: otherId } = await post(page, '/labs', { name: `Khác ${lab}` })
  await post(page, `/labs/${otherId}/products`, { name: 'Attach đơn', unit: 'attach', priceVnd: 275_000 })
  await page.addInitScript(() => sessionStorage.setItem('kpx.viewRole', 'Receptionist'))
  await page.goto(`/plans/${planId}`)
  await openSend(page, lab, /#11/)
  await choose(page, 0, 'Khung liên kết')
  await dialog(page).getByRole('button', { name: '+ Add an item' }).click()
  await choose(page, 1, 'Attach đơn')
  await expect(dialog(page)).toContainText('700.000 đ')
  await dialog(page).getByRole('combobox', { name: 'Lab', exact: true }).fill(`Khác ${lab}`)
  await page.keyboard.press('Enter')
  await expect(dialog(page).getByTestId('lab-item')).toHaveCount(1)
  await expect(dialog(page).getByRole('spinbutton', { name: /^Lab price: .*Attach đơn/ })).toHaveValue('275.000')
  await choose(page, 0, 'Something else, not on the price list…')
  await dialog(page).getByRole('textbox', { name: /^Name of the item/ }).fill('Ron Attach')
  await expect(dialog(page).getByRole('checkbox', { name: /price list/ })).toHaveCount(0)
})
