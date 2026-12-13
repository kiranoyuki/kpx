import { expect, test } from '@playwright/test'

import type { Page, Request } from '@playwright/test'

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

/**
 * Fills the form and books. AntD submits on Enter in the time picker when its
 * panel has already closed, depending on timing — so the click only happens
 * if that Enter did not already send the booking.
 */
async function fillAndBook(page: Page, values: Parameters<typeof fillBookingForm>[1]): Promise<void> {
  let sent = false
  const onRequest = (request: Request) => {
    if (request.method() === 'POST' && request.url().includes('/api/clinic/appointments')) sent = true
  }
  page.on('request', onRequest)
  await fillBookingForm(page, values)
  // the form validates asynchronously before an Enter submission goes out
  await page.waitForTimeout(1_000)
  page.off('request', onRequest)
  if (!sent) await page.getByRole('button', { name: 'Book appointment' }).click()
}

test('book into a free chair appears on the day sheet; an overlap is refused on the time field', async ({
  page,
}) => {
  await page.goto('/appointments')

  // Arm the wait before filling: Enter in the time picker can submit the form
  // itself, and a response that lands before the wait is armed is missed.
  const booked = page.waitForResponse(
    (response) =>
      response.url().includes('/api/clinic/appointments') && response.status() === 201,
  )
  await fillAndBook(page, {
    patient: 'Hoàng Văn Tuấn',
    doctor: 'Trần Văn Minh',
    chair: 'Ghế 1',
    date: slotDate,
    time: '09:00',
  })
  await booked

  await expect(page.getByText(/Booked .*09:00 with Trần Văn Minh in Ghế 1/)).toBeVisible()

  const sheetRow = page.getByRole('row', { name: /Hoàng Văn Tuấn/ })
  await expect(sheetRow).toBeVisible()
  await expect(sheetRow).toContainText('Ghế 1')
  await expect(sheetRow).toContainText('Trần Văn Minh')
  await expect(sheetRow).toContainText('09:00')

  // Same chair, overlapping time, different doctor (so the refusal is the
  // chair's, not the doctor's).
  const refused = page.waitForResponse(
    (response) =>
      response.url().includes('/api/clinic/appointments') && response.status() === 409,
  )
  await fillAndBook(page, {
    patient: 'Nguyễn Thị Lan Anh',
    doctor: 'Lâm Thị Quỳnh',
    chair: 'Ghế 1',
    date: slotDate,
    time: '09:15',
  })
  const response = await refused
  const body = (await response.json()) as { error: { code: string; field?: string } }
  expect(body.error).toMatchObject({ code: 'CHAIR_DOUBLE_BOOKED', field: 'time' })

  await expect(page.getByText(/chair double-booked/)).toBeVisible()
})
