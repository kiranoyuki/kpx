import { expect, test, type Page } from '@playwright/test'

/**
 * Booking by pressing an empty time on Lịch hẹn. The dev DB persists, so each
 * run takes a week of its own, far ahead: on Tuesday Trần Văn Minh works the
 * morning and Lâm Thị Quỳnh from nine to six; on Sunday nobody does.
 */
const dayAhead = (weekday: number): string => {
  const d = new Date('2030-01-06T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + (Math.floor(Date.now() / 1000) % 3000) * 7 + weekday)
  return d.toISOString().slice(0, 10)
}
const dialog = (page: Page) => page.getByRole('dialog')
const field = (page: Page, name: string) => dialog(page).getByLabel(name, { exact: true })
/** A choice, by the name it is sent under: its label carries a stamp or "optional" as well. */
const chosen = (page: Page, name: 'chairId' | 'doctorId') => dialog(page).locator('.ant-form-item').filter({ has: page.locator(`#${name}`) })
const empty = (page: Page, time: string, chair: string) => page.getByRole('button', { name: `Book ${time}, ${chair}`, exact: true })

async function choose(page: Page, label: string, option: string): Promise<void> {
  await field(page, label).click()
  await page.keyboard.type(option)
  await page.keyboard.press('Enter')
}

test('pressing an empty time books that time, whoever is chosen after', async ({ page }) => {
  const date = dayAhead(2)
  await page.goto(`/calendar?date=${date}`)
  await empty(page, '14:15', 'Ghế 2').click()

  await expect(dialog(page)).toContainText(', 14:15, Ghế 2.')
  await expect(field(page, 'Date')).toHaveValue(date.split('-').reverse().join('/'))
  await expect(field(page, 'Time')).toHaveValue('14:15')
  await expect(field(page, 'Minutes')).toHaveValue('60')
  await expect(chosen(page, 'doctorId')).toContainText('Lâm Thị Quỳnh')

  // Both of these used to move the booking to the nearest free slot.
  await choose(page, 'Patient', 'Hoàng Văn Tuấn')
  await chosen(page, 'doctorId').getByRole('combobox').click()
  await page.locator('.ant-select-item-option').getByText('Trần Văn Minh').click()
  await field(page, 'What for').fill('Fit the crown')
  await page.waitForLoadState('networkidle')
  await expect(field(page, 'Time')).toHaveValue('14:15')
  await expect(chosen(page, 'chairId')).toContainText('Ghế 2')

  await dialog(page).getByRole('button', { name: 'Book', exact: true }).click()
  await expect(dialog(page)).toBeHidden()
  await expect(page.locator('.k-ev')).toContainText(['14:15 60 min'])
  await expect(empty(page, '14:30', 'Ghế 2')).toHaveCount(0)

  // Half an hour is left before that booking.
  await empty(page, '13:45', 'Ghế 2').click()
  await expect(field(page, 'Minutes')).toHaveValue('30')
})

test('with nobody working the doctor is asked for; the past and a chair under repair cannot be pressed', async ({ page }) => {
  await page.goto(`/calendar?date=${dayAhead(0)}`)
  await empty(page, '09:00', 'Ghế 1').click()
  await expect(dialog(page)).toContainText('No doctor is working and free at 09:00.')
  await choose(page, 'Patient', 'Hoàng Văn Tuấn')
  await field(page, 'What for').fill('Check-up')
  await dialog(page).getByRole('button', { name: 'Book', exact: true }).click()
  await expect(chosen(page, 'doctorId')).toContainText('This cannot be blank.')
  await dialog(page).getByRole('button', { name: 'Close', exact: true }).last().click()
  await expect(page.getByRole('button', { name: /^Book \d\d:\d\d, Ghế chỉnh nha$/ })).toHaveCount(0)

  await page.goto('/calendar?date=2026-09-01')
  await expect(page.getByText('Ghế 1', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Book \d\d:\d\d/ })).toHaveCount(0)
})
