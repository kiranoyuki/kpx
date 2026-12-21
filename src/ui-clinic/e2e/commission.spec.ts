import { expect, test } from '@playwright/test'

import type { APIRequestContext } from '@playwright/test'

/**
 * S19's demo gate (slice plan, S19): complete a session → an entry appears for
 * the staff who worked it. Here the value is bound when the invoice is issued,
 * so the run completes a consultation and issues its invoice through the API
 * (as the billing spec does), then the accountant finds Dr Minh's 15% on the
 * Commission page and the session settled into the month's pay run.
 *
 * The dev API reads the real clock and its DB persists, so the month's pay run
 * may already be open from an earlier run: then the new entry has joined it as
 * it was written. Either way the line ends up "In pay run".
 */

const DESK = { 'X-Acting-User': 'u-rec01' }

async function call<T>(request: APIRequestContext, url: string, data: unknown, headers: Record<string, string> = {}): Promise<T> {
  const response = await request.post(url, { headers: { ...DESK, ...headers }, data })
  expect(response.ok(), `${url} → ${String(response.status())} ${await response.text()}`).toBe(true)
  return (await response.json()) as T
}

/** A new consultation by Dr Minh, completed and on an issued invoice. Returns its session id. */
async function consultationBilled(request: APIRequestContext): Promise<string> {
  const plan = await call<{ id: string }>(request, '/api/clinic/plans', { personId: 'u-pat03', doctorId: 'st-doc01', title: `Commission check ${String(Date.now())}`, paymentMode: 'PerSession' })
  const procedure = await call<{ id: string }>(request, `/api/clinic/plans/${plan.id}/procedures`, { serviceCategoryId: 'sc-01' })
  await call(request, `/api/clinic/procedures/${procedure.id}/decisions`, { fromStatus: 'Proposed', toStatus: 'Accepted' })
  const session = await call<{ id: string }>(request, `/api/clinic/procedures/${procedure.id}/sessions`, { performedBy: 'st-doc01' })
  await call(request, `/api/clinic/sessions/${session.id}/complete`, { progressNote: 'Examined and advised.' })
  const draft = await call<{ id: string }>(request, `/api/clinic/plans/${plan.id}/invoices`, {})
  await call(request, `/api/clinic/invoices/${draft.id}/lines`, { sessionId: session.id })
  await call(request, `/api/clinic/invoices/${draft.id}/issue`, { discountVnd: 0 }, { 'Idempotency-Key': `e2e-commission-${plan.id}` })
  return session.id
}

test('a completed, invoiced consultation earns Dr Minh 15%, and it settles into the month’s pay run', async ({ page, request }) => {
  const sessionId = await consultationBilled(request)

  await page.goto('/')
  await page.evaluate(() => { localStorage.setItem('kpx.actingUser', 'u-acc01'); localStorage.setItem('kpx.language', 'en') })
  await page.goto('/commission')
  await page.getByLabel('Staff member').click()
  await page.getByTitle('Trần Văn Minh').click()

  const line = page.getByRole('row', { name: new RegExp(sessionId) })
  // the first visit to /commission in a run compiles the page in the dev server
  await expect(line).toBeVisible({ timeout: 20_000 })
  await expect(line).toContainText('Consultation')
  await expect(line).toContainText('15%')
  await expect(line).toContainText('Role standard')
  await expect(line).toContainText('200.000 ₫')
  await expect(line).toContainText('30.000 ₫')

  const openRun = page.getByRole('button', { name: /^Open the pay run for/ })
  if (await openRun.isVisible()) {
    await expect(line).toContainText('Pending')
    await openRun.click()
    await expect(page.getByText(/^Pay run opened: \d+ entries settled\.$/)).toBeVisible()
  }
  await expect(page.getByTestId('pay-run')).toContainText('Draft')
  await expect(line).toContainText('In pay run')
})

test('the commission page is the payroll side’s: a doctor does not reach it', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => { localStorage.setItem('kpx.actingUser', 'u-doc01'); localStorage.setItem('kpx.language', 'en') })
  await page.goto('/commission')
  await expect(page.getByRole('menu').getByRole('menuitem', { name: 'Commission' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Commission' })).toHaveCount(0)
})
