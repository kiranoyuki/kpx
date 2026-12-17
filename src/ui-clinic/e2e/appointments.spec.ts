import { expect, test } from '@playwright/test'

import type { Page } from '@playwright/test'

/**
 * S2's demo gate in the browser: book a consult into a free chair and see it
 * on the day sheet; book an overlap in the same chair and see the 409
 * `CHAIR_DOUBLE_BOOKED` refusal on the time field.
 *
 * The dev API serves the seeded `db/kpx.db`, which persists between runs, so
 * the slot is a far-future date picked per run — rerunning the suite must not
 * collide with its own previous booking.
 */
const slotDate = (() => {
  const base = new Date('2027-01-01T00:00:00Z')
  base.setUTCDate(base.getUTCDate() + (Date.now() % 3000))
  return base.toISOString().slice(0, 10)
})()

async function choose(page: Page, label: string, option: string): Promise<void> {
  await page.getByRole('combobox', { name: label }).click()
  // AntD virtualises the option list (only the first few options are in the
  // DOM, and clicking a virtualised option stalls), so type to filter and
  // confirm with the keyboard — the smoke spec's mock-switcher approach.
  await page.keyboard.type(option)
  await page.keyboard.press('Enter')
}

async function fillBookingForm(
  page: Page,
  values: { patient: string; doctor: string; chair: string; date: string; time: string },
): Promise<void> {
  await choose(page, 'Patient', values.patient)
  await choose(page, 'Doctor', values.doctor)
  await choose(page, 'Chair', values.chair)
  // First 'Select date' input on the page is the booking form's; the day
  // sheet's own picker (the same placeholder) is further down.
  await page.getByPlaceholder('Select date').first().fill(values.date)
  await page.keyboard.press('Enter')
  await page.getByPlaceholder('Select time').fill(values.time)
  await page.keyboard.press('Enter')
}

test('book into a free chair appears on the day sheet; an overlap is refused on the time field', async ({
  page,
}) => {
  await page.goto('/appointments')

  await fillBookingForm(page, {
    patient: 'Hoàng Văn Tuấn',
    doctor: 'Trần Văn Minh',
    chair: 'Ghế 1',
    date: slotDate,
    time: '09:00',
  })

  await page.getByRole('button', { name: 'Book appointment' }).click()

  // Wait on the UI, not on the network event: `waitForResponse` has proven
  // flaky on CI for this spec — the POST returns 201 but the promise never
  // resolves. The alert and the day sheet row are the user-visible contract.
  await expect(page.getByText(/Booked .*09:00 with Trần Văn Minh in Ghế 1/)).toBeVisible()
  // The notice is worded when shown, so it follows the language toggle.
  await page.getByTestId('language-switcher').getByText('Tiếng Việt').click()
  await expect(page.getByText(/Đã đặt .*09:00 với Trần Văn Minh tại Ghế 1/)).toBeVisible()
  await page.getByTestId('language-switcher').getByText('English').click()
  await expect(page.getByText(/Booked .*09:00 with Trần Văn Minh in Ghế 1/)).toBeVisible()

  const sheetRow = page.getByRole('row', { name: /Hoàng Văn Tuấn/ })
  await expect(sheetRow).toBeVisible()
  await expect(sheetRow).toContainText('Ghế 1')
  await expect(sheetRow).toContainText('Trần Văn Minh')
  await expect(sheetRow).toContainText('09:00')

  // Same chair, overlapping time, different doctor (so the refusal is the
  // chair's, not the doctor's).
  await fillBookingForm(page, {
    patient: 'Nguyễn Thị Lan Anh',
    doctor: 'Lâm Thị Quỳnh',
    chair: 'Ghế 1',
    date: slotDate,
    time: '09:15',
  })

  await page.getByRole('button', { name: 'Book appointment' }).click()

  // The refusal is asserted from what the desk actually sees: the clash lands
  // on the time field and the message names the chair.
  await expect(page.getByText(/chair double-booked/)).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Time' })).toHaveAttribute('aria-invalid', 'true')
})
