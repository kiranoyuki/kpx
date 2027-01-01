import { expect, test, type Page } from '@playwright/test'

/**
 * "Mức lương" in the list of "Nhân sự": what is agreed with each person, set
 * and changed without opening their page. Each run adds its own person.
 */

const AS = { headers: { 'X-Acting-User': 'u-mgr01' } }
const dialog = (page: Page) => page.getByRole('dialog')
const row = (page: Page, name: string) => page.getByTestId('staff-row').filter({ hasText: name })

const add = async (page: Page, stamp: string): Promise<{ id: string; name: string }> => {
  const name = `Bác Sĩ Lương ${stamp}`
  const made = await page.request.post('/api/clinic/staff', { ...AS, data: { fullName: name, phone: `03${stamp}`, role: 'Doctor', employmentStatus: 'Active', joinDate: '2026-01-05' } })
  expect(made.ok(), await made.text()).toBe(true)
  return { id: ((await made.json()) as { id: string }).id, name }
}

test('a wage is set from the list, changed, given a later one, and taken away with 0', async ({ page }) => {
  const { name } = await add(page, String(Date.now()).slice(-8))
  const mine = row(page, name)
  await page.goto('/staff')

  // Nothing agreed yet: the button says so, and the window starts empty.
  await mine.getByRole('button', { name: `Set the wage ${name}` }).click()
  await expect(dialog(page)).toContainText(`Set the wage: ${name}`)
  await expect(dialog(page).getByLabel('Wage (đ)')).toHaveValue('')
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(dialog(page)).toContainText('This cannot be blank.')
  await dialog(page).getByLabel('Wage (đ)').fill('20000000')
  await dialog(page).getByRole('button', { name: 'Save' }).click()

  // The list and the estimate beside it follow at once.
  const wage = mine.getByRole('button', { name: `Change the wage ${name}` })
  await expect(wage).toHaveText('20.000.000 đ / month')
  await expect(mine.getByRole('cell').nth(6)).toHaveText('20.000.000 đ')

  // One that starts later stands under the one in force.
  await wage.click()
  await expect(dialog(page)).toContainText('Now 20.000.000 đ per month')
  await dialog(page).getByLabel('Wage (đ)').fill('25000000')
  await dialog(page).getByLabel('Starts on').fill('01/01/2099')
  await dialog(page).getByLabel('Starts on').press('Tab')
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(mine).toContainText('From 01/01/2099: 25.000.000 đ')
  await expect(wage).toHaveText('20.000.000 đ / month')

  // 0 takes it away: none is set, and the later one still comes.
  await wage.click()
  await dialog(page).getByLabel('Wage (đ)').fill('0')
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(mine.getByRole('button', { name: `Set the wage ${name}` })).toBeVisible()
  await expect(mine.getByRole('cell').nth(6)).toHaveText('0 đ')
  await expect(mine).toContainText('From 01/01/2099: 25.000.000 đ')
})

test('someone who has left keeps their wage in the list, and it cannot be changed there', async ({ page }) => {
  const { id, name } = await add(page, String(Date.now()).slice(-8))
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
  expect((await page.request.post(`/api/clinic/staff/${id}/wage`, { ...AS, data: { type: 'Monthly', rateVnd: 18_000_000, from: today } })).ok()).toBe(true)
  expect((await page.request.post(`/api/clinic/staff/${id}/leave`, { ...AS, data: { lastDay: today } })).ok()).toBe(true)
  await page.goto('/staff?show=left')
  await expect(row(page, name)).toContainText('18.000.000 đ / month')
  await expect(row(page, name).getByRole('button', { name: /wage/ })).toHaveCount(0)
})

test('on a phone the wage is a line of the card', async ({ page }) => {
  const { name } = await add(page, String(Date.now()).slice(-8))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/staff')
  await row(page, name).getByRole('button', { name: `Set the wage ${name}` }).click()
  await expect(dialog(page)).toContainText(`Set the wage: ${name}`)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
})
