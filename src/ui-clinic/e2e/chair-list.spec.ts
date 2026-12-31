import { expect, test, type Page } from '@playwright/test'

/**
 * The clinic's chairs, changed in "Các ghế hôm nay": added under the last one, renamed
 * and removed in their own row. The dev DB persists, so each run uses names of its own
 * and takes its chairs away again: other specs count on the seeded ones.
 */
const block = (page: Page) => page.locator('.k-chairs')
const chair = (page: Page, name: string) => block(page).getByTitle(`Rename or remove ${name}`, { exact: true })
const box = (page: Page) => block(page).getByRole('textbox', { name: 'Name of the chair' })
const chairs = (page: Page) => block(page).getByTestId('chair-today').locator('b:first-child').allTextContents()

async function removeChair(page: Page, name: string): Promise<void> {
  await chair(page, name).click()
  await block(page).getByRole('button', { name: 'Remove chair' }).click()
  await block(page).getByRole('group').getByRole('button', { name: 'Remove chair' }).click()
  await expect(chair(page, name)).toHaveCount(0)
}

test('chairs are added one after the other, renamed and removed, and stay in the order of their names', async ({ page }) => {
  const run = String(Date.now()).slice(-6)
  const [two, ten, vip] = [`Ghế T${run} 2`, `Ghế T${run} 10`, `Phòng T${run}`] as const
  await page.goto('/')
  await block(page).getByRole('button', { name: 'Add a chair' }).click()
  await expect(box(page)).toBeFocused()
  for (const name of [ten, two]) {
    await page.keyboard.type(name)
    await page.keyboard.press('Enter')
    await expect(chair(page, name)).toBeVisible()
    await expect(box(page)).toBeFocused()
    await expect(box(page)).toHaveValue('')
  }
  await box(page).fill(two.toLowerCase())
  await page.keyboard.press('Enter')
  await expect(block(page).getByRole('alert')).toHaveText('There is already a chair with this name.')
  await page.keyboard.press('Escape')
  const listed = await chairs(page)
  expect(listed.indexOf(ten)).toBe(listed.indexOf(two) + 1)

  await chair(page, ten).click()
  await box(page).fill(vip)
  await page.keyboard.press('Enter')
  await expect(chair(page, vip)).toBeFocused()

  // The new chairs can be booked at once.
  await page.goto('/calendar?date=2031-03-04')
  await expect(page.getByRole('button', { name: `Book 09:00, ${vip}`, exact: true })).toHaveCount(1)

  await page.goto('/')
  for (const name of [two, vip]) await removeChair(page, name)
  await page.goto('/calendar?date=2031-03-04')
  await expect(page.getByText('Ghế 1', { exact: true })).toBeVisible()
  await expect(page.getByText(vip, { exact: true })).toHaveCount(0)
})

test('a removed chair leaves its booking on the same time, waiting for another chair', async ({ page }) => {
  const run = String(Date.now()).slice(-6)
  const name = `Ghế B${run}`
  await page.goto('/')
  await block(page).getByRole('button', { name: 'Add a chair' }).click()
  await box(page).fill(name)
  await page.keyboard.press('Enter')
  await expect(chair(page, name)).toBeVisible()
  const date = new Date(Date.UTC(2032, 0, 1 + (Number(run) % 5000))).toISOString().slice(0, 10)
  const booked = await page.evaluate(async ({ name, date, notes }) => {
    const headers = { 'Content-Type': 'application/json', 'X-Acting-User': 'u-mgr01' }
    const { chairs } = (await (await fetch('/api/clinic/desk/today', { headers })).json()) as { chairs: Array<{ id: string; code: string }> }
    const chairId = chairs.find((c) => c.code === name)?.id
    return (await fetch('/api/clinic/appointments', { method: 'POST', headers, body: JSON.stringify({ personId: 'u-pat01', doctorId: 'st-doc01', chairId, date, time: '09:00', durationMinutes: 60, type: 'Consultation', notes }) })).status
  }, { name, date, notes: `Visit ${run}` })
  expect(booked).toBe(201)

  await chair(page, name).click()
  await block(page).getByRole('button', { name: 'Remove chair' }).click()
  await expect(block(page).getByRole('group')).toContainText('Appointments: 1 (1 on other days). They keep their day and time and move to “No chair yet”.')
  await block(page).getByRole('group').getByRole('button', { name: 'Remove chair' }).click()
  await expect(page.getByText(`${name} removed. Appointments without a chair now: 1.`)).toBeVisible()

  await page.goto(`/calendar?date=${date}`)
  await expect(page.locator('.k-cal .k-top').last()).toHaveText('No chair yet')
  await page.locator('.k-cal .k-ev', { hasText: `Visit ${run}` }).click()
  await expect(page.getByRole('dialog')).toContainText('09:00–10:00, No chair yet')
})
