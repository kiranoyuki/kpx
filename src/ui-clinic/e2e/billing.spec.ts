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

  // The same preview in Vietnamese, then back.
  await page.getByTestId('language-switcher').getByText('Tiếng Việt').click()
  const phatHanh = page.getByRole('region', { name: 'Phát hành hoá đơn' })
  await expect(phatHanh.getByLabel('Tổng tiền nếu phát hành ngay')).toContainText('Tổng phải trả220.000 ₫')
  await expect(phatHanh.getByRole('button', { name: 'Phát hành hoá đơn' })).toBeVisible()
  await page.getByTestId('language-switcher').getByText('English').click()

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

/** A new plan's consultation on an issued invoice (220.000 ₫), through the API. Returns the plan and invoice ids. */
async function issuedConsultation(request: APIRequestContext, tag: string): Promise<{ planId: string; invoiceId: string }> {
  const { planId } = await consultationDone(request, tag)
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
  return { planId, invoiceId: draft.id }
}

test('pay an issued invoice in two parts: PartiallyPaid, then Paid in full', async ({ page, request }) => {
  const { planId, invoiceId } = await issuedConsultation(request, `pay ${String(Date.now())}`)

  await page.goto(`/billing?person=u-pat03&plan=${planId}&invoice=${invoiceId}`)
  const payments = page.getByRole('region', { name: 'Payments' })
  await expect(payments.getByLabel('Balance')).toContainText('Balance due220.000 ₫', { timeout: 20_000 })

  await payments.getByLabel('Amount').fill('100000')
  await payments.getByRole('button', { name: 'Record payment' }).click()
  await expect(page.getByText('Recorded 100.000 ₫ by cash — invoice PartiallyPaid')).toBeVisible()
  await expect(payments.getByLabel('Balance')).toContainText('Balance due120.000 ₫')

  // The notice is worded when shown, so it follows the toggle; so does the panel.
  await page.getByTestId('language-switcher').getByText('Tiếng Việt').click()
  await expect(page.getByText('Đã ghi nhận 100.000 ₫ bằng tiền mặt — hoá đơn Đã trả một phần')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Thanh toán' }).getByLabel('Số dư')).toContainText('Còn phải trả120.000 ₫')
  await page.getByTestId('language-switcher').getByText('English').click()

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

test('credit a paid line: the patient is owed the money back, then refunded once', async ({ page, request }) => {
  const { planId, invoiceId } = await issuedConsultation(request, `credit ${String(Date.now())}`)
  const paid = await request.post(`/api/clinic/invoices/${invoiceId}/payments`, {
    headers: { ...DESK, 'Idempotency-Key': `e2e-pay-${planId}` },
    data: { amountVnd: 220_000, method: 'Cash', timing: 'PostChair' },
  })
  expect(paid.ok()).toBe(true)

  await page.goto(`/billing?person=u-pat03&plan=${planId}&invoice=${invoiceId}`)
  const payments = page.getByRole('region', { name: 'Payments' })
  await expect(payments).toContainText('Paid in full', { timeout: 20_000 })

  await page.getByRole('button', { name: /^Credit Consultation/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Credit this line?' })
  await expect(dialog).toContainText('a credit of 220.000 ₫')
  await dialog.getByLabel('Reason for the credit').fill('Seen by mistake')
  await dialog.getByRole('button', { name: 'Credit line' }).click()
  await expect(page.getByText(/^Credited Consultation.* — 220\.000 ₫ now owed to the patient$/)).toBeVisible()

  // The issued line stays; a credit line reverses it, and it cannot be credited again.
  const lines = page.getByRole('table').filter({ hasText: 'Unit price' })
  await expect(lines.getByRole('row', { name: /Seen by mistake/ })).toContainText('-220.000 ₫')
  await expect(lines.getByText('credited')).toBeVisible()
  await expect(payments.getByLabel('Balance')).toContainText('Owed to patient220.000 ₫')

  // In Vietnamese: the credited line, what is owed, and the refund form.
  await page.getByTestId('language-switcher').getByText('Tiếng Việt').click()
  await expect(page.getByText(/^Đã ghi giảm Consultation.* — phòng khám còn nợ bệnh nhân 220\.000 ₫$/)).toBeVisible()
  const thanhToan = page.getByRole('region', { name: 'Thanh toán' })
  await expect(thanhToan.getByLabel('Số dư')).toContainText('Còn nợ bệnh nhân220.000 ₫')
  await expect(thanhToan.getByRole('button', { name: 'Hoàn tiền' })).toBeVisible()
  await page.getByTestId('language-switcher').getByText('English').click()

  await payments.getByLabel('Reference').fill('VCB-REFUND-E2E')
  await payments.getByRole('button', { name: 'Refund' }).click()
  await expect(page.getByText('Refunded 220.000 ₫ by bank transfer — invoice Paid')).toBeVisible()
  await expect(payments.getByRole('row', { name: /VCB-REFUND-E2E/ })).toContainText('-220.000 ₫')
  await expect(payments.getByRole('button', { name: 'Refund' })).toHaveCount(0)
})

test('the Billing page in Vietnamese: labels, invoice status and totals; English again on switching back', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('language-switcher').getByText('Tiếng Việt').click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi')
  await page.getByRole('link', { name: 'Hoá đơn' }).click()
  await expect(page.getByRole('heading', { name: 'Hoá đơn', level: 3 })).toBeVisible()

  // Read-only against the seed: inv-05, part paid.
  await page.goto('/billing?person=u-pat03&plan=tp-03&invoice=inv-05')
  await expect(page.getByRole('row', { name: /1C26TAA-0000005/ }).first()).toContainText('Đã trả một phần', { timeout: 20_000 })
  await expect(page.getByRole('columnheader', { name: 'Đơn giá' })).toBeVisible()
  await expect(page.getByLabel('Tổng hoá đơn')).toContainText('Tạm tính')

  await page.getByTestId('language-switcher').getByText('English').click()
  await expect(page.getByRole('row', { name: /1C26TAA-0000005/ }).first()).toContainText('PartiallyPaid')
  await expect(page.getByLabel('Invoice totals')).toContainText('Subtotal')
})
