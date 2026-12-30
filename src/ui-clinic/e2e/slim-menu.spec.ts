import { expect, test, type Page } from '@playwright/test'

/** The menu: a strip of icons that opens over the page, and a bar at the bottom on a phone. */

const menu = (page: Page) => page.locator('.k-side')
const place = (page: Page, name: RegExp) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name })
const wide = (page: Page) => menu(page).evaluate((e) => Math.round(e.getBoundingClientRect().width))

test('the menu opens under the pointer without moving the page, and closes once a place is chosen', async ({ page }) => {
  await page.goto('/')
  const heading = page.getByRole('heading', { name: 'Today', level: 1 })
  await expect(heading).toBeVisible()
  const before = await heading.boundingBox()
  expect(await wide(page)).toBeLessThan(80)

  await menu(page).hover()
  await expect.poll(() => wide(page)).toBeGreaterThan(200)
  expect(await heading.boundingBox()).toEqual(before)

  await place(page, /^Patients/).click()
  await expect(page).toHaveURL(/\/patients$/)
  await expect.poll(() => wide(page)).toBeLessThan(80)
})

test('the menu opens for the keyboard too', async ({ page }) => {
  await page.goto('/')
  await place(page, /^Treatment|^Services/).first().focus()
  await page.keyboard.press('Tab')
  await expect.poll(() => wide(page)).toBeGreaterThan(200)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/patients$/)
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('the first places are at the bottom, the others and the account behind a button each', async ({ page }) => {
    await page.goto('/')
    await expect(place(page, /^Appointments/)).toBeInViewport()
    await expect(place(page, /^Stock/)).toBeHidden()
    await page.getByRole('button', { name: 'More', exact: true }).click()
    await place(page, /^Stock/).click()
    await expect(page.getByRole('heading', { name: 'Stock', level: 1 })).toBeVisible()
    await expect(place(page, /^Price/)).toBeHidden()
    expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390)

    const signOut = page.getByRole('button', { name: 'Sign out' })
    await expect(signOut).toBeHidden()
    await page.getByRole('button', { name: 'Role and language' }).click()
    await expect(signOut).toBeVisible()
  })
})
