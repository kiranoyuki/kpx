import { expect, test } from '@playwright/test'

import type { Page } from '@playwright/test'

/**
 * S3's demo gate in the browser: reschedule frees the old chair slot,
 * cancel shows Cancelled on the day sheet, and a late arrival promising a
 * new time without the recorded capacity check is refused with its code.
 * Slots are far-future and picked per run (the dev DB persists). The
 * "old slot is free" rebookings go through the API from the page itself —
 * the UI assertion is the day-sheet row, and re-typing the booking form
 * after modal round-trips is the flaky part (see S2 spec's select note).
 */
const slotDate = (() => {
  // Per-second unique day: a shorter cycle collides with this suite's own
  // earlier partial runs in the persistent dev DB (409, never 201).
  const base = new Date('2027-01-01T00:00:00Z')
  base.setUTCDate(base.getUTCDate() + (Math.floor(Date.now() / 1000) % 200000))
  return base.toISOString().slice(0, 10)
})()

async function bookViaApi(page: Page, personId: string, time: string): Promise<number> {
  return page.evaluate(
    async ({ personId, date, time }) => {
      const response = await fetch('/api/clinic/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Acting-User': 'u-rec01' },
        body: JSON.stringify({
          personId, doctorId: 'st-doc01', chairId: 'ch-01',
          date, time, durationMinutes: 30, type: 'Consultation',
        }),
      })
      return response.status
    },
    { personId, date: slotDate, time },
  )
}

test('reschedule frees the old chair, cancel frees the slot, late arrival needs the capacity check', async ({
  page,
}) => {
  await page.goto('/appointments')
  // Wait for the day sheet to be on the page, not for the network to go idle:
  // Vite's HMR websocket keeps `networkidle` from being a reliable signal.
  await expect(page.getByRole('heading', { name: 'Day sheet' })).toBeVisible()

  // Setup booking via the API (S2's spec owns the booking-form gate); every
  // S3 action below is driven through the day-sheet UI.
  expect(await bookViaApi(page, 'u-pat01', '09:00')).toBe(201)
  await page.getByLabel('Day sheet date').fill(slotDate)
  await page.keyboard.press('Enter')

  const row = page.getByRole('row', { name: /Hoàng Văn Tuấn/ })
  await expect(row).toContainText('09:00')

  // Reschedule 09:00 -> 11:00 from the row action.
  await row.getByRole('button', { name: 'Reschedule' }).click()
  const modal = page.getByRole('dialog')
  await expect(modal).toBeVisible()
  await modal.getByPlaceholder('Select time').fill('11:00')
  await page.keyboard.press('Enter')
  const moved = page.waitForResponse(
    (r) => r.url().includes('/reschedule') && r.status() === 200,
  )
  await modal.getByRole('button', { name: 'Record change' }).click()
  await moved
  await expect(page.getByText(/old chair released/)).toBeVisible()
  // Worded when shown: the toggle rewords the notice, the change's name included.
  await page.getByTestId('language-switcher').getByText('Tiếng Việt').click()
  await expect(page.getByText(/Đã ghi nhận “Dời lịch” cho .* ghế cũ đã được giải phóng/)).toBeVisible()
  await page.getByTestId('language-switcher').getByText('English').click()
  await expect(page.getByText(/“Reschedule” recorded for .* old chair released/)).toBeVisible()
  await expect(row).toContainText('11:00')

  // The old 09:00 slot in Ghế 1 is free again.
  expect(await bookViaApi(page, 'u-pat02', '09:00')).toBe(201)
  await page.reload() // the API booking happened outside the UI's cache
  await expect(page.getByRole('heading', { name: 'Day sheet' })).toBeVisible()
  await page.getByLabel('Day sheet date').fill(slotDate)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('row', { name: /Nguyễn Thị Lan Anh/ })).toContainText('09:00')

  // Late arrival promising a new time without the capacity check: refused.
  await page.getByRole('row', { name: /Hoàng Văn Tuấn/ })
    .getByRole('button', { name: 'Late arrival' }).click()
  await expect(modal).toBeVisible()
  await modal.getByPlaceholder('Select time').fill('11:20')
  await page.keyboard.press('Enter')
  const refused = page.waitForResponse(
    (r) => r.url().includes('/late-arrival') && r.status() === 409,
  )
  await modal.getByRole('button', { name: 'Record change' }).click()
  const refusal = await refused
  const body = (await refusal.json()) as { error: { code: string; field?: string } }
  expect(body.error).toMatchObject({
    code: 'APPOINTMENT_CAPACITY_NOT_CHECKED',
    field: 'capacityChecked',
  })
  await expect(modal.getByText(/APPOINTMENT_CAPACITY_NOT_CHECKED/)).toBeVisible()
  await modal.getByRole('button', { name: 'Cancel' }).click()

  // Cancel frees the slot: status shows Cancelled on the day sheet, and the
  // same chair/time books again.
  await page.getByRole('row', { name: /Nguyễn Thị Lan Anh/ })
    .getByRole('button', { name: 'Cancel' }).click()
  await expect(modal).toBeVisible()
  await modal.getByPlaceholder('Reason').fill('Patient asked to cancel')
  const cancelled = page.waitForResponse(
    (r) => r.url().includes('/cancel') && r.status() === 200,
  )
  await modal.getByRole('button', { name: 'Record change' }).click()
  await cancelled
  await expect(
    page.getByRole('row', { name: /Nguyễn Thị Lan Anh/ }),
  ).toContainText('Cancelled')
  expect(await bookViaApi(page, 'u-pat03', '09:00')).toBe(201)
})
