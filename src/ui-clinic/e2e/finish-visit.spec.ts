import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * "Kết thúc" on Hôm nay, as the receptionist (`decisions.md`, 2026-12-26):
 * nobody goes home with work that is on no invoice unless somebody says why.
 * Each run has its own patient, because the dev DB persists.
 */

async function post<T = { id: string }>(request: APIRequestContext, path: string, data: object = {}): Promise<T> {
  const response = await request.post(`/api/clinic${path}`, { headers: { 'X-Acting-User': 'u-mgr01' }, data })
  expect(response.ok(), `${path} → ${await response.text()}`).toBe(true)
  return (await response.json()) as T
}

/** A patient at the desk with one agreed check-up; `record` writes it down as done. */
async function atTheDesk(request: APIRequestContext, name: string) {
  const person = await post(request, '/patients', { fullName: name, phone: `07${String(Date.now()).slice(-8)}` })
  const visit = await post(request, '/visits', { personId: person.id, reason: 'Check-up' })
  const plan = await post(request, '/plans', { personId: person.id, doctorId: 'st-doc04', title: `Check-up ${name}`, paymentMode: 'PerSession' })
  const item = await post(request, `/plans/${plan.id}/procedures`, { serviceCategoryId: 'sc-01' })
  await post(request, `/plans/${plan.id}/acceptances`, { procedureIds: [item.id] })
  // Straight from the chair to the desk; the chair is free again at once.
  const { chairs } = (await (await request.get('/api/clinic/desk/today', { headers: { 'X-Acting-User': 'u-mgr01' } })).json()) as { chairs: Array<{ id: string; available: boolean; occupied: boolean }> }
  await post(request, `/visits/${visit.id}/seat`, { chairId: chairs.find((c) => c.available && !c.occupied)?.id })
  await post(request, `/visits/${visit.id}/leave-chair`)
  return { record: () => post(request, `/procedures/${item.id}/session-records`) }
}

const dialog = (page: Page) => page.getByRole('dialog')

async function asReceptionist(page: Page, patient: string) {
  await page.addInitScript(() => sessionStorage.setItem('kpx.viewRole', 'Receptionist'))
  await page.goto('/')
  return page.getByTestId('visit-card').filter({ hasText: patient })
}

test('finishing offers the invoice first, then goes through', async ({ page, request }) => {
  const patient = `Lập Hoá Đơn ${String(Date.now())}`
  await (await atTheDesk(request, patient)).record()
  const card = await asReceptionist(page, patient)

  await card.getByRole('button', { name: 'Finish' }).click()
  await expect(dialog(page)).toContainText('Not invoiced yet: Consultation')
  await dialog(page).getByRole('button', { name: 'Finish without an invoice' }).click()
  await expect(dialog(page).getByText('This cannot be blank.')).toBeVisible()

  await dialog(page).getByRole('button', { name: 'Create invoice' }).click()
  await expect(dialog(page)).toContainText('220.000')
  await dialog(page).getByRole('button', { name: 'Create invoice' }).click()
  await card.getByRole('button', { name: 'Collect' }).click()
  await dialog(page).getByRole('button', { name: 'Collect' }).click()
  await expect(card).toContainText('Paid in full')

  await card.getByRole('button', { name: 'Finish' }).click()
  await dialog(page).getByRole('button', { name: 'Finish', exact: true }).click()
  await expect(card).toHaveCount(0)
})

test('nothing written down is not "paid in full"; work the doctor adds meanwhile is asked about', async ({ page, request }) => {
  const patient = `Chưa Ghi ${String(Date.now())}`
  const { record } = await atTheDesk(request, patient)
  const card = await asReceptionist(page, patient)
  await expect(card).toContainText('No treatment recorded yet')
  await expect(card).not.toContainText('Paid in full')

  await card.getByRole('button', { name: 'Finish' }).click()
  await expect(dialog(page)).toContainText('Ask the doctor before the patient leaves.')
  await record()
  await dialog(page).getByRole('button', { name: 'Finish', exact: true }).click()
  await expect(dialog(page)).toContainText('Work done on this visit is not invoiced yet')
  // The same dialog now asks why, and the card behind it has caught up.
  await expect(card).toContainText('Not invoiced yet')
  await dialog(page).getByLabel('Why there is no invoice yet').fill('Pays at the next visit')
  // After a refusal antd keeps its spinner in the button at zero width, and in the button's name.
  await dialog(page).getByRole('button', { name: /Finish$/ }).click()
  await expect(card).toHaveCount(0)

  await page.goto('/follow-ups')
  await expect(page.getByRole('main')).toContainText(patient)
})
