import { expect, test } from '@playwright/test'

import type { Page } from '@playwright/test'

/**
 * S18's demo gate (slice plan, S18): clock in → out → the shift is listed,
 * and a timesheet whose total disagrees with its times is refused on the
 * total. The dev API reads the real clock and a shift lasts at least a
 * minute, so the clock test waits one. The dev DB persists between runs, so
 * each run takes its own slot, and closes any shift a run before it left open.
 */

async function as(page: Page, user: string) {
  await page.goto('/')
  await page.evaluate((u) => { localStorage.setItem('kpx.actingUser', u); localStorage.setItem('kpx.language', 'en') }, user)
  await page.goto('/attendance')
}

async function pick(page: Page, label: string, value: string) {
  await page.getByRole('dialog').getByLabel(label).fill(value)
  await page.keyboard.press('Enter')
}

const pad = (n: number) => String(n).padStart(2, '0')
const hhmm = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`

test('a timesheet whose total disagrees is refused on the total; corrected, it is listed', async ({ page }) => {
  const now = new Date()
  const day = `2026-07-${pad(1 + (Math.floor(now.getTime() / 3_600_000) % 28))}`
  const start = 6 * 60 + now.getMinutes() * 15
  const [from, to] = [hhmm(start), hhmm(start + 10)]

  await as(page, 'u-acc01')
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
})

test('clock in → out → the shift is listed (after the accountant closes a shift left open)', async ({ page }) => {
  test.setTimeout(150_000)
  await as(page, 'u-ast01')
  const state = page.getByTestId('clock-state')
  const open = (await state.textContent())?.match(/since (\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2})/)
  if (open !== null && open !== undefined) {
    // A shift left open (the seed's at-11 on a fresh database): the accountant closes it a minute after it began.
    const [, date = '', h = '0', m = '0'] = open
    const began = Number(h) * 60 + Number(m)
    await as(page, 'u-acc01')
    await page.getByLabel('Month').fill(date.slice(0, 7))
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: `Correct the shift of ${date} ${hhmm(began)}` }).click()
    await pick(page, 'Clock out', hhmm(began + 1))
    await page.getByRole('dialog').getByLabel('Reason').fill('Forgot to clock out.')
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText(`Corrected the shift of ${date}.`)).toBeVisible()
    await as(page, 'u-ast01')
  }

  await expect(state).toHaveText('Not clocked in.')
  await page.getByRole('button', { name: 'Clock in' }).click()
  await expect(state).toContainText('Clocked in since')
  const since = (await state.textContent())?.match(/(\d{2}:\d{2})\.$/)?.[1] ?? ''
  await page.waitForTimeout(61_000)
  await page.getByRole('button', { name: 'Clock out' }).click()
  await expect(page.getByText(/^Clocked out at \d{2}:\d{2}: \d+ min\.$/)).toBeVisible()
  await expect(state).toHaveText('Not clocked in.')
  await expect(page.getByRole('row', { name: new RegExp(`^\\d{4}-\\d{2}-\\d{2} ${since} \\d{2}:\\d{2} \\d+ min`) }).first()).toBeVisible()
})
