import { expect, test } from '@playwright/test'

/**
 * `checklist.md` step 12 — load the app, see the nav. The badges and the day
 * only fill when the proxy, the API and the database build all work.
 */

const PLACES = ['Today', 'Treatment plans', 'Patients', 'Appointments', 'Lab', 'Cashier', 'Stock', 'Price list', 'Staff', 'Record book', 'Health questions']

test('every place in the navigation opens for the manager, and nothing is refused', async ({ page }) => {
  const refused: string[] = []
  page.on('response', (r) => { if (r.url().includes('/api/') && !r.ok()) refused.push(`${String(r.status())} ${r.url()}`) })

  await page.goto('/')
  const nav = page.getByRole('navigation', { name: 'Main' })
  await expect(nav.getByRole('link')).toHaveCount(PLACES.length)
  for (const place of PLACES) {
    await nav.getByRole('link', { name: new RegExp(`^${place}`) }).click()
    await expect(page.getByRole('heading', { name: place, level: 1 })).toBeVisible()
    await page.waitForLoadState('networkidle')
  }
  expect(refused).toEqual([])
  await expect(page.getByTestId('health-status')).toHaveCount(0)
})

test('the app opens in Vietnamese; the toggle switches the shell and survives a reload', async ({ browser }) => {
  // A browser that never chose a language, unlike the ones the other specs get.
  const page = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage()
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Hôm nay', level: 1 })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi')

  await page.getByTestId('language-switcher').getByText('English').click()
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('link', { name: 'Record book' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
})
