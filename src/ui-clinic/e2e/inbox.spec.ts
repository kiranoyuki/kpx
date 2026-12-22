import { expect, test } from '@playwright/test'

import type { Page } from '@playwright/test'

/**
 * S16 (slice-plan E2E): a booking leaves the reminder it owes, recorded and
 * not delivered, where the desk can see it; a page reaches the manager's
 * inbox — the one with a login — and is read once. The booking is made through the API on a
 * far-future day picked per run, because the dev DB persists between runs.
 */

function runDay(): string {
  const day = new Date('2031-01-01T00:00:00Z')
  day.setUTCDate(day.getUTCDate() + (Math.floor(Date.now() / 60000) % 20000))
  return day.toISOString().slice(0, 10)
}

const unread = async (page: Page) => Number((await page.getByTestId('inbox-unread').textContent())?.match(/(\d+) unread/)?.[1])

test('book → the reminder is owed to the patient; page the manager → read once', async ({ page, request }) => {
  const stamp = String(Date.now()).slice(-7)
  const date = runDay()
  const booked = await request.post('/api/clinic/appointments', {
    headers: { 'X-Acting-User': 'u-mgr01' },
    data: { personId: 'u-pat01', doctorId: 'st-doc04', chairId: null, date, time: '15:00', durationMinutes: 30, type: 'Consultation' },
  })
  expect(booked.status()).toBe(201)

  // The desk: the reminder the booking owes is listed for the patient, from the clinic.
  await page.goto('/inbox')
  await page.getByRole('tab', { name: 'Owed to patients' }).click()
  const reminder = page.getByTestId('patient-notice').filter({ hasText: `Appointment on ${date} at 15:00` })
  await expect(reminder).toContainText('Hoàng Văn Tuấn', { timeout: 20_000 })
  await expect(reminder).toContainText('the clinic')

  // The desk pages the doctor: recorded in the doctor's name, like any other entry.
  await page.getByRole('button', { name: 'Page someone' }).click()
  await page.getByRole('combobox', { name: 'To' }).fill('Lâm Thị')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toContainText('Lâm Thị Quỳnh — Doctor')
  await page.getByRole('textbox', { name: 'Subject' }).fill(`Chair 2 ${stamp}`)
  await page.getByRole('textbox', { name: 'Message' }).fill('Your patient is seated.')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText('Sent to Lâm Thị Quỳnh. It is in their inbox.')).toBeVisible()

  // One the receptionist asked to pass on to the manager: it is unread, and reading it once takes it off the count.
  const paged = await request.post('/api/clinic/notifications', {
    headers: { 'X-Acting-User': 'u-mgr01' }, data: { doneBy: 'u-rec01', recipientId: 'u-mgr01', type: 'Page', title: `Desk ${stamp}`, body: 'A patient is asking for you.' },
  })
  expect(paged.status()).toBe(201)
  await page.goto('/inbox')
  const entry = page.getByTestId('inbox-entry').filter({ hasText: `Desk ${stamp}` })
  await expect(entry).toContainText('from Phạm Thu Hà', { timeout: 20_000 })
  await expect(page.getByTestId('inbox-badge')).toBeVisible()
  const before = await unread(page)
  await entry.getByRole('button', { name: `Mark read: Desk ${stamp}` }).click()
  await expect(entry).toContainText('Read')
  await expect(entry.getByRole('button')).toHaveCount(0)
  await expect(page.getByTestId('inbox-unread')).toContainText(`${before - 1} unread`)
})
