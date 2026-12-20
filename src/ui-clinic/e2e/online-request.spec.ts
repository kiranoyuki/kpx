import { expect, test } from '@playwright/test'

import type { Page } from '@playwright/test'

/**
 * S17's demo gate across both apps (checklist step P6): someone asks for an
 * appointment on the patient app → it waits in the clinic's queue → reception
 * books it through the normal booking rules → the requester's reference now
 * reads Booked. Each run uses its own phone and day, because the dev DB
 * persists between runs and a second open request for the same phone and
 * window would be refused (rule 139).
 */

const patientUrl = `http://localhost:${process.env.KPX_PATIENT_PORT ?? '5174'}`

/** A day 10–79 days ahead, by run, so reruns don't meet their own bookings. */
function runDay(): Date {
  const day = new Date()
  day.setDate(day.getDate() + 10 + (Math.floor(Date.now() / 60000) % 70))
  return day
}
const iso = (d: Date) => `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const ddmmyyyy = (d: Date) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear())}`

async function inEnglish(page: Page, url: string) {
  await page.goto(url)
  await page.evaluate(() => localStorage.setItem('kpx.patient.language', 'en'))
  await page.goto(url)
}

test('ask on the patient app → book at the desk → the reference reads Booked', async ({ page, browser }) => {
  const stamp = String(Date.now()).slice(-7)
  const name = `Trương Gia Hân ${stamp}`
  const day = runDay()

  // The patient app: a request, with no sign-in.
  await inEnglish(page, `${patientUrl}/book`)
  await page.getByLabel('Full name').fill(name)
  await page.getByLabel('Phone').fill(`090${stamp}`)
  await page.getByLabel('Preferred day').fill(ddmmyyyy(day))
  await page.getByLabel('Preferred day').press('Enter')
  await page.getByLabel('Time of day').click()
  await page.locator('.ant-select-item-option', { hasText: 'Afternoon' }).click()
  await page.getByRole('button', { name: 'Send request' }).click()
  const reference = ((await page.getByTestId('reference').textContent({ timeout: 20_000 })) ?? '').match(/[0-9A-Z]{4}-[0-9A-Z]{4}/)?.[0] ?? ''
  expect(reference).not.toBe('')

  // The clinic: reception sees it waiting, and books it.
  const desk = await browser.newPage()
  await desk.goto('/')
  await desk.evaluate(() => localStorage.setItem('kpx.actingUser', 'u-rec01'))
  await desk.goto('/requests')
  const row = desk.getByRole('row', { name: new RegExp(name) })
  await expect(row).toContainText(reference, { timeout: 20_000 })
  await expect(row).toContainText(`${iso(day)}, afternoon`)
  await row.getByRole('button', { name: `Book ${name}` }).click()
  const dialog = desk.getByRole('dialog')
  await dialog.getByRole('combobox', { name: 'Doctor' }).fill('Lâm')
  await desk.keyboard.press('Enter')
  await dialog.getByRole('button', { name: 'Book appointment' }).click()
  await expect(desk.getByText(`Booked ${name} for ${iso(day)} 14:00.`)).toBeVisible()
  await expect(desk.getByRole('row', { name: new RegExp(name) })).toHaveCount(0)

  // Back on the patient app: the reference tells the new status, and nothing else.
  await inEnglish(page, `${patientUrl}/check`)
  await page.getByLabel('Reference').fill(reference.toLowerCase())
  await page.getByRole('button', { name: 'Check' }).click()
  await expect(page.getByTestId('request-status')).toContainText('Booked. The clinic will be in touch to confirm the time.')
})
