import { expect, test } from '@playwright/test'

import type { Page } from '@playwright/test'

/**
 * S20's demo gate (slice plan, S20): gather → approve → the totals match;
 * after approval the run is fixed, and a correction is an adjustment that
 * waits for a later run. The dev DB persists between runs and a person's pay
 * periods never overlap, so each run takes its own future month.
 */

async function as(page: Page, user: string) {
  await page.goto('/')
  await page.evaluate((u) => { localStorage.setItem('kpx.actingUser', u); localStorage.setItem('kpx.language', 'en') }, user)
  await page.goto('/payroll')
  // the first visit to /payroll in a run compiles the page in the dev server
  await expect(page.getByRole('heading', { name: 'Payroll' })).toBeVisible({ timeout: 20_000 })
}

async function month(page: Page, m: string) {
  await page.getByLabel('Month').fill(m)
  await page.keyboard.press('Enter')
}

const minute = Math.floor(Date.now() / 60_000)
const future = `${String(2031 + (Math.floor(minute / 12) % 60))}-${String((minute % 12) + 1).padStart(2, '0')}`

test('open a run, the manager approves the figures shown, and a later correction waits for the next run', async ({ page }) => {
  await as(page, 'u-mgr01')
  await month(page, future)
  await page.getByLabel('Staff member').first().click()
  await page.getByTitle('Lâm Thị Quỳnh').click()
  await page.getByRole('button', { name: 'Open pay run' }).click()
  await expect(page.getByText('Pay run opened for Lâm Thị Quỳnh.')).toBeVisible()

  const detail = page.getByTestId('pay-run-detail')
  await expect(detail).toContainText('Draft')
  await expect(detail).toContainText('32.000.000 ₫')
  const net = (await detail.getByTestId('net-pay').innerText()).trim()

  await detail.getByRole('button', { name: 'Approve these figures' }).click()
  await page.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(page.getByText(`Approved: net pay ${net}.`)).toBeVisible()
  await expect(detail).toContainText('Approved')
  await expect(detail.getByRole('button', { name: 'Re-gather' })).toHaveCount(0)
  const row = page.getByRole('row', { name: /Lâm Thị Quỳnh/ })
  await expect(row).toContainText('Approved')
  await expect(row).toContainText(net)

  // Approved means fixed: the correction is a new adjustment, paid by a later run.
  await page.getByRole('button', { name: 'Raise an adjustment' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Staff member').click()
  await page.getByTitle('Lâm Thị Quỳnh').last().click()
  await dialog.getByRole('radio', { name: 'Debit' }).check()
  await dialog.getByLabel('Amount (₫)').fill('100000')
  await dialog.getByLabel('Reason').fill('A day counted twice in the approved run.')
  await dialog.getByRole('button', { name: 'Raise' }).click()
  await expect(page.getByText(/^Adjustment raised; (the next pay run that covers today will pay it|it is in the open pay run)\.$/)).toBeVisible()
  await expect(row).toContainText(net)

  await detail.getByRole('button', { name: 'Mark as paid' }).click()
  await expect(page.getByText('Marked as paid.')).toBeVisible()
  await expect(row).toContainText('Paid')
})

test('the accountant prepares runs but does not approve them', async ({ page }) => {
  await as(page, 'u-acc01')
  await month(page, '2026-08')
  await page.getByRole('row', { name: /Đỗ Văn Nam/ }).click()
  const detail = page.getByTestId('pay-run-detail')
  await expect(detail).toContainText('Paid')
  await expect(detail).toContainText('63.5 h')
  await expect(detail).toContainText('3.252.500 ₫')
  await expect(detail.getByRole('button', { name: 'Approve these figures' })).toHaveCount(0)
})
