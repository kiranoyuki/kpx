import { expect, test } from '@playwright/test'

import type { APIRequestContext } from '@playwright/test'

/**
 * S11 (slice-plan E2E): the whole end of the visit. A new walk-in with a
 * consultation billed up front (220.000 ₫ with VAT) is set up and seated
 * through the API, since the dev DB persists between runs. The assistant
 * sends her back to the desk from the Chairs page; the desk opens checkout,
 * is refused while the ticket waits (rule 95) and while money is owed (rule
 * 96), takes the patient, collects after the chair, and closes.
 */
const stamp = String(Date.now()).slice(-7)
const patient = `Ra Về ${stamp}`

async function post<T>(request: APIRequestContext, url: string, data: unknown, as = 'u-rec01', key?: string): Promise<T> {
  const headers = { 'X-Acting-User': as, ...(key === undefined ? {} : { 'Idempotency-Key': key }) }
  const response = await request.post(`/api/clinic${url}`, { headers, data })
  expect(response.ok(), `${url} → ${String(response.status())} ${await response.text()}`).toBe(true)
  return (await response.json()) as T
}

async function billedPatientInTheChair(request: APIRequestContext): Promise<string> {
  const person = await post<{ id: string }>(request, '/patients', { fullName: patient, phone: `06${stamp}8` })
  const visit = await post<{ id: string }>(request, '/visits', { personId: person.id, reason: 'Consultation' })
  const plan = await post<{ id: string }>(request, '/plans', { personId: person.id, doctorId: 'st-doc04', title: `Consult ${stamp}`, paymentMode: 'Upfront' })
  const procedure = await post<{ id: string }>(request, `/plans/${plan.id}/procedures`, { serviceCategoryId: 'sc-01' })
  await post(request, `/procedures/${procedure.id}/decisions`, { fromStatus: 'Proposed', toStatus: 'Accepted' })
  const invoice = await post<{ id: string }>(request, `/plans/${plan.id}/invoices`, {})
  await post(request, `/invoices/${invoice.id}/lines`, { procedureId: procedure.id })
  await post(request, `/invoices/${invoice.id}/issue`, { discountVnd: 0 }, 'u-rec01', `e2e-issue-${invoice.id}`)
  const ticket = await post<{ id: string }>(request, `/visits/${visit.id}/send-to-chair`, {})
  await post(request, `/handovers/${ticket.id}/accept`, {}, 'u-ast01')
  return visit.id
}

test('the chair hands back, the desk accepts, collects after the chair, and closes; 95 and 96 refuse on the way', async ({ page, request }) => {
  const visitId = await billedPatientInTheChair(request)

  await page.addInitScript(() => localStorage.setItem('kpx.actingUser', localStorage.getItem('kpx.actingUser') ?? 'u-ast01'))
  await page.goto('/chairs')
  const row = page.getByRole('row', { name: new RegExp(patient) })
  await row.getByRole('button', { name: 'Send to desk' }).click()
  const dialog = page.getByRole('dialog', { name: `Send ${patient} back to the desk` })
  await dialog.getByLabel('Work done').fill('Consultation; plan explained.')
  await dialog.getByLabel('Next visit (optional)').fill('Book the cleaning.')
  await dialog.getByRole('button', { name: 'Send to desk' }).click()
  await expect(page.getByText(`${patient} has left the chair; the desk has the ticket.`)).toBeVisible()

  await page.evaluate(() => localStorage.setItem('kpx.actingUser', 'u-rec01'))
  await page.goto('/reception')
  await page.getByRole('row', { name: new RegExp(patient) }).getByRole('button', { name: 'Checkout' }).click()
  await expect(page).toHaveURL(new RegExp(`/checkout/${visitId}$`))
  await expect(page.getByRole('heading', { name: `Checkout — ${patient}` })).toBeVisible()
  await expect(page.getByText('Consultation; plan explained.')).toBeVisible()
  await expect(page.getByText('Not ready to close yet')).toBeVisible()

  const close = page.getByRole('button', { name: 'Close the visit' })
  await close.click()
  await expect(page.getByText(/^VISIT_CLOSE_BLOCKED/)).toBeVisible()

  await page.getByRole('button', { name: 'Take the patient' }).click()
  await expect(page.getByText(`You took over ${patient} from the chair.`)).toBeVisible()
  await close.click()
  await expect(page.getByText(/^VISIT_CLOSE_BALANCE/)).toBeVisible()

  await page.getByRole('button', { name: 'Collect', exact: true }).click()
  await expect(page.getByText(/^Collected 220\.000 ₫ after the chair/)).toBeVisible()
  await expect(page.getByText('Nothing blocks closing.')).toBeVisible()

  await close.click()
  await expect(page.getByText(`${patient} has left. The visit is closed.`)).toBeVisible()
  await expect(page.getByText('This visit is closed.')).toBeVisible()
})
