import { expect, test } from '@playwright/test'

import type { APIRequestContext, Locator, Page } from '@playwright/test'

/**
 * S6's demo gate in the browser: completed work becomes an invoice.
 *
 * The dev API serves the persistent seeded `db/kpx.db`, so each run makes its
 * own plan for Phạm Thị Ngọc and its own consultation, through the planning
 * and clinical APIs that S4 and S5 built. Earlier runs' rows never get in the
 * way.
 */

const DESK = { 'X-Acting-User': 'u-rec01' }

function card(page: Page, title: string | RegExp): Locator {
  return page.locator('.ant-card').filter({ has: page.locator('.ant-card-head-title', { hasText: title }) })
}

async function call<T>(request: APIRequestContext, url: string, data: unknown): Promise<T> {
  const response = await request.post(url, { headers: DESK, data })
  expect(response.ok(), `${url} → ${String(response.status())} ${await response.text()}`).toBe(true)
  return (await response.json()) as T
}

/** A new plan with one consultation, accepted and done at the chair. Returns the plan id and title. */
async function consultationDone(request: APIRequestContext, tag: string): Promise<{ planId: string; title: string }> {
  const title = `Billing check ${tag}`
  const plan = await call<{ id: string }>(request, '/api/clinic/plans', {
    personId: 'u-pat03',
    doctorId: 'st-doc01',
    title,
    paymentMode: 'PerSession',
  })
  const procedure = await call<{ id: string }>(request, `/api/clinic/plans/${plan.id}/procedures`, { serviceCategoryId: 'sc-01' })
  await call(request, `/api/clinic/procedures/${procedure.id}/decisions`, { fromStatus: 'Proposed', toStatus: 'Accepted' })
  const session = await call<{ id: string }>(request, `/api/clinic/procedures/${procedure.id}/sessions`, { performedBy: 'st-doc01' })
  await call(request, `/api/clinic/sessions/${session.id}/complete`, { progressNote: 'Examined and advised.' })
  return { planId: plan.id, title }
}

test('a completed consultation goes onto a draft invoice, priced with VAT, and comes off again', async ({ page, request }) => {
  const { planId } = await consultationDone(request, String(Date.now()))

  await page.goto(`/billing?person=u-pat03&plan=${planId}`)
  const ready = card(page, 'Completed work to bill')
  // the first visit to /billing in a run compiles the page in the dev server
  await expect(ready).toBeVisible({ timeout: 20_000 })
  const consultation = ready.getByRole('row', { name: /Consultation/ })
  await expect(consultation).toContainText('200.000 ₫')
  await expect(consultation).toContainText('220.000 ₫')

  await page.getByRole('button', { name: 'Open draft invoice' }).click()
  await expect(page.getByText('Draft invoice opened')).toBeVisible()

  await consultation.getByRole('button', { name: 'Add Consultation' }).click()
  const draft = card(page, 'Draft invoice')
  await expect(draft.getByRole('row', { name: /Consultation/ })).toContainText('10% · 20.000 ₫')
  await expect(draft.getByLabel('Invoice totals')).toContainText('Total220.000 ₫')
  await expect(ready).toContainText('Nothing waiting to be billed')

  // A wrong line comes off a draft, and the work is offered again.
  await draft.getByRole('button', { name: 'Remove Consultation' }).click()
  await expect(draft).toContainText('No lines yet')
  await expect(draft.getByLabel('Invoice totals')).toContainText('Total0 ₫')
  await expect(ready.getByRole('row', { name: /Consultation/ })).toBeVisible()
})

test('issue a draft: an ended voucher is explained, then issuing stamps a legal number and freezes the lines', async ({
  page,
  request,
}) => {
  const { planId } = await consultationDone(request, `issue ${String(Date.now())}`)

  await page.goto(`/billing?person=u-pat03&plan=${planId}`)
  await expect(card(page, 'Completed work to bill')).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Open draft invoice' }).click()
  await card(page, 'Completed work to bill').getByRole('button', { name: 'Add Consultation' }).click()

  // A plan with no approved discount and no voucher: nothing is taken off.
  const issuing = page.getByRole('region', { name: 'Issue invoice' })
  await expect(issuing.getByLabel('Totals if issued now')).toContainText('None')
  await expect(issuing.getByLabel('Totals if issued now')).toContainText('Total to pay220.000 ₫')

  // TET2026 ended in February 2026: the voucher is explained, and Issue waits.
  await issuing.getByLabel('Voucher code').fill('TET2026')
  await issuing.getByRole('button', { name: 'Apply' }).click()
  await expect(issuing).toContainText('TET2026: This voucher cannot be used today')
  await expect(issuing.getByRole('button', { name: 'Issue invoice' })).toBeDisabled()

  await issuing.getByLabel('Voucher code').fill('')
  await issuing.getByRole('button', { name: 'Apply' }).click()
  await issuing.getByRole('button', { name: 'Issue invoice' }).click()
  await page.getByRole('button', { name: 'Issue', exact: true }).click()

  await expect(page.getByText(/^Issued 1C\d{2}TAA-\d{7} — total 220\.000 ₫$/)).toBeVisible()
  const issued = card(page, /^Invoice 1C\d{2}TAA-\d{7}/)
  await expect(issued).toContainText('Issued')
  await expect(issued.getByRole('button', { name: /Remove/ })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Issue invoice' })).toHaveCount(0)
})

test('pay an issued invoice in two parts: PartiallyPaid, then Paid in full', async ({ page, request }) => {
  const { planId } = await consultationDone(request, `pay ${String(Date.now())}`)
  // The bill so far, through the API: a draft with the consultation, issued with no discount.
  const draft = await call<{ id: string }>(request, `/api/clinic/plans/${planId}/invoices`, {})
  const billing = await (await request.get(`/api/clinic/plans/${planId}/billing`, { headers: DESK })).json() as {
    billable: Array<{ sessionId: string }>
  }
  await call(request, `/api/clinic/invoices/${draft.id}/lines`, { sessionId: billing.billable[0]?.sessionId })
  const issued = await request.post(`/api/clinic/invoices/${draft.id}/issue`, {
    headers: { ...DESK, 'Idempotency-Key': `e2e-${planId}` },
    data: { discountVnd: 0 },
  })
  expect(issued.ok()).toBe(true)

  await page.goto(`/billing?person=u-pat03&plan=${planId}&invoice=${draft.id}`)
  const payments = page.getByRole('region', { name: 'Payments' })
  await expect(payments.getByLabel('Balance')).toContainText('Balance due220.000 ₫', { timeout: 20_000 })

  await payments.getByLabel('Amount').fill('100000')
  await payments.getByRole('button', { name: 'Record payment' }).click()
  await expect(page.getByText('Recorded 100.000 ₫ by cash — invoice PartiallyPaid')).toBeVisible()
  await expect(payments.getByLabel('Balance')).toContainText('Balance due120.000 ₫')

  // The amount now starts at what is left.
  await payments.getByLabel('Method').click()
  await page.getByTitle('Bank transfer').click()
  await payments.getByLabel('Reference').fill('VCB-E2E')
  await payments.getByRole('button', { name: 'Record payment' }).click()
  await expect(page.getByText('Recorded 120.000 ₫ by bank transfer — invoice Paid')).toBeVisible()
  await expect(payments).toContainText('Paid in full')
  await expect(payments.getByRole('row', { name: /VCB-E2E/ })).toContainText('120.000 ₫')
  await expect(payments.getByRole('button', { name: 'Record payment' })).toHaveCount(0)
})
