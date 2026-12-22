import { expect, test } from '@playwright/test'

import type { APIRequestContext } from '@playwright/test'

/**
 * S10 (slice-plan demo): collect before the chair, item by item. A new
 * walk-in with an up-front plan — a consultation and a scale & polish,
 * accepted, billed and issued (770.000 ₫ with VAT) — is set up through the
 * API, since the dev DB persists between runs. The desk then takes a deposit,
 * applies it to one item, and collects the rest before the chair; the visit's
 * balance drops by exactly what was collected.
 */
const DESK = { 'X-Acting-User': 'u-mgr01' }
const stamp = String(Date.now()).slice(-7)

async function post<T>(request: APIRequestContext, url: string, data: unknown, key?: string): Promise<T> {
  const response = await request.post(`/api/clinic${url}`, { headers: key === undefined ? DESK : { ...DESK, 'Idempotency-Key': key }, data })
  expect(response.ok(), `${url} → ${String(response.status())} ${await response.text()}`).toBe(true)
  return (await response.json()) as T
}

async function issuedUpfrontVisit(request: APIRequestContext): Promise<string> {
  const person = await post<{ id: string }>(request, '/patients', { fullName: `Thu Trước ${stamp}`, phone: `05${stamp}7` })
  const visit = await post<{ id: string }>(request, '/visits', { personId: person.id, reason: 'Hygiene, paid before the chair' })
  const plan = await post<{ id: string }>(request, '/plans', { personId: person.id, doctorId: 'st-doc04', title: `Hygiene ${stamp}`, paymentMode: 'Upfront' })
  const invoiceLines: string[] = []
  for (const service of ['sc-01', 'sc-02']) {
    const procedure = await post<{ id: string }>(request, `/plans/${plan.id}/procedures`, { serviceCategoryId: service })
    await post(request, `/procedures/${procedure.id}/decisions`, { fromStatus: 'Proposed', toStatus: 'Accepted' })
    invoiceLines.push(procedure.id)
  }
  const invoice = await post<{ id: string }>(request, `/plans/${plan.id}/invoices`, {})
  for (const procedureId of invoiceLines) await post(request, `/invoices/${invoice.id}/lines`, { procedureId })
  await post(request, `/invoices/${invoice.id}/issue`, { discountVnd: 0 }, `e2e-issue-${invoice.id}`)
  return visit.id
}

test('collect before the chair: a deposit applied to one item, the rest collected; the visit balance drops by exactly that', async ({ page, request }) => {
  const visitId = await issuedUpfrontVisit(request)
  const balance = async () =>
    ((await (await request.get(`/api/clinic/visits/${visitId}/due`, { headers: DESK })).json()) as { visitBalanceVnd: number }).visitBalanceVnd

  await page.goto(`/collect/${visitId}`)
  await expect(page.getByRole('heading', { name: /^Collect — Thu Trước/ })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByLabel('Due now')).toContainText('770.000 ₫')

  const deposits = page.locator('.ant-card').filter({ has: page.getByRole('heading', { name: 'Deposits' }) })
  await deposits.getByLabel('Amount').fill('300000')
  await deposits.getByRole('button', { name: 'Take a deposit' }).click()
  await expect(page.getByText('Took a deposit of 300.000 ₫.')).toBeVisible()
  await deposits.getByRole('button', { name: 'Apply' }).click()
  const dialog = page.getByRole('dialog', { name: 'Apply the deposit to an item' })
  await dialog.getByRole('combobox', { name: 'Item' }).click()
  // By keyboard: the options move while the menu opens, so a click can land on the wrong one.
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(dialog.getByText(/^Scaling & Polishing/).last()).toBeVisible()
  await dialog.getByLabel('Amount').fill('300000')
  await dialog.getByRole('button', { name: 'Apply' }).click()
  await expect(page.getByText('Applied 300.000 ₫.')).toBeVisible()
  await expect(page.getByLabel('Due now')).toContainText('470.000 ₫')

  const before = await balance()
  await page.getByRole('button', { name: 'Collect', exact: true }).click()
  await expect(page.getByText(/^Collected 470\.000 ₫ before the chair — receipt .*, invoice Paid\.$/)).toBeVisible()
  await expect(page.getByText('Nothing is owed.')).toBeVisible()
  expect(before - (await balance())).toBe(470_000)
})
