import { expect, test } from '@playwright/test'

import type { Page } from '@playwright/test'

/**
 * S18's demo gate (slice plan, S18): a timesheet whose total disagrees
 * with its times is refused on the total; corrected, it is listed. Staff have
 * no login (`decisions.md`, 2026-12-22), so the manager enters hours as
 * shifts; clocking in and out stays covered by the API's tests. The dev DB
 * persists between runs, so each run takes its own slot.
 */

async function pick(page: Page, label: string, value: string) {
  await page.getByRole('dialog').getByLabel(label).fill(value)
  await page.keyboard.press('Enter')
}

const pad = (n: number) => String(n).padStart(2, '0')
const hhmm = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`

test('a timesheet whose total disagrees is refused on the total; entered right it is listed, and can be corrected', async ({ page }) => {
  const now = new Date()
  const day = `2026-07-${pad(1 + (Math.floor(now.getTime() / 3_600_000) % 28))}`
  const start = 6 * 60 + now.getMinutes() * 15
  const [from, to] = [hhmm(start), hhmm(start + 10)]

  await page.goto('/attendance')
  await expect(page.getByText('You are on a monthly wage, so you do not clock in.')).toBeVisible()
  await page.getByLabel('Month').fill('2026-07')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Log a shift' }).click()
  await pick(page, 'Date', day)
  await pick(page, 'Clock in', from)
  await pick(page, 'Clock out', to)
  await page.getByRole('dialog').getByLabel('Total on the sheet (minutes)').fill('15')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog').getByText('the total minutes do not match the clock-in and clock-out times')).toBeVisible()

  await page.getByRole('dialog').getByLabel('Total on the sheet (minutes)').fill('10')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText(`Logged ${day} ${from}–${to} for Đỗ Văn Nam.`)).toBeVisible()
  await expect(page.getByRole('row', { name: new RegExp(`${day} ${from} ${to} 10 min`) })).toBeVisible()

  await page.getByRole('button', { name: `Correct the shift of ${day} ${from}` }).click()
  await pick(page, 'Clock out', hhmm(start + 12))
  await page.getByRole('dialog').getByLabel('Reason').fill('Left two minutes later.')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText(`Corrected the shift of ${day}.`)).toBeVisible()
  await expect(page.getByRole('row', { name: new RegExp(`${day} ${from} ${hhmm(start + 12)} 12 min`) })).toBeVisible()
})
