import { expect, test, type Page } from '@playwright/test'

/**
 * Bảng giá: the manager types what services cost and saves many at once. The dev
 * DB persists, so each run types prices of its own, on services no other spec uses.
 */
const run = 100 + (Date.now() % 800)
const price = (n: number) => (run + n) * 1000
const dotted = (vnd: number) => vnd.toLocaleString('vi-VN')

const box = (page: Page, code: string) => page.getByRole('textbox', { name: new RegExp(`^Price of ${code} `) })
const row = (page: Page, code: string) => page.getByTestId('price-row').filter({ hasText: code })
const choose = async (page: Page, select: string, option: string) => {
  await page.getByRole('combobox', { name: select }).click()
  const list = page.locator('.ant-select-dropdown:visible')
  // While the list is opening, Playwright scrolls the page and presses where the option no longer is.
  await expect(list).not.toHaveClass(/slide/)
  await list.locator('.ant-select-item-option').getByText(option, { exact: true }).click()
}

test('type prices down the column, save them together, and give one a new price later that is taken back', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Price list' }).click()
  await page.getByRole('button', { name: /^Vôi răng, nha chu/ }).click()

  await box(page, 'DV00058').click()
  await page.keyboard.type(String(price(0)))
  await page.keyboard.press('Enter')
  await expect(box(page, 'DV00059')).toBeFocused()
  await page.keyboard.type('800')
  await expect(row(page, 'DV00059')).toContainText('Is a zero missing?')
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type(String(price(1)))
  await expect(box(page, 'DV00059')).toHaveValue(dotted(price(1)))
  await expect(row(page, 'DV00059')).toContainText(dotted(Math.round(price(1) / 11)))
  // What is typed stays while another service is looked for.
  await page.getByRole('searchbox').fill('dv00060')
  await expect(page.getByTestId('price-row')).toHaveCount(1)
  await page.getByRole('button', { name: 'Save 2 prices' }).click()
  await expect(page.getByText('2 prices saved.')).toBeVisible()

  await page.reload()
  await expect(box(page, 'DV00058')).toHaveValue(dotted(price(0)))
  await expect(box(page, 'DV00059')).toHaveValue(dotted(price(1)))

  await box(page, 'DV00058').fill(String(price(5)))
  await expect(row(page, 'DV00058')).toContainText(`Now ${dotted(price(0))}`)
  await choose(page, 'They count from', 'Another day')
  await page.getByRole('button', { name: 'Save 1 prices' }).click()
  await expect(row(page, 'DV00058')).toContainText(new RegExp(`${dotted(price(5)).replace('.', '\\.')} from 01/`))
  await expect(box(page, 'DV00058')).toHaveValue(dotted(price(0)))

  await row(page, 'DV00058').getByRole('button', { name: 'History' }).click()
  const history = page.getByRole('dialog')
  await expect(history.getByRole('listitem').first()).toContainText('Coming')
  await history.getByRole('button', { name: 'Take it back' }).click()
  await expect(history.getByRole('listitem').first()).toContainText('Taken back')
  await expect(history.getByRole('button', { name: 'Take it back' })).toHaveCount(0)
  await history.getByRole('button', { name: 'Close' }).last().click()
  await expect(row(page, 'DV00058')).not.toContainText(' from 01/')
})

test('prices not saved are not left behind by accident', async ({ page }) => {
  await page.goto('/prices')
  await box(page, 'DV00060').fill(String(price(2)))
  const asks = page.getByRole('dialog')

  await page.getByRole('link', { name: 'Staff' }).click()
  await expect(asks).toContainText('1 prices are not saved')
  await asks.getByRole('button', { name: 'Stay' }).click()
  await expect(box(page, 'DV00060')).toHaveValue(dotted(price(2)))

  await choose(page, 'Viewing as', 'Doctor')
  await asks.getByRole('button', { name: 'Stay' }).click()
  await expect(page.getByRole('link', { name: 'Price list' })).toBeVisible()

  await page.getByRole('link', { name: 'Staff' }).click()
  await asks.getByRole('button', { name: 'Save and leave' }).click()
  await expect(page.getByRole('heading', { name: 'Staff', level: 1 })).toBeVisible()
  await page.getByRole('link', { name: 'Price list' }).click()
  await expect(box(page, 'DV00060')).toHaveValue(dotted(price(2)))

  await box(page, 'DV00060').fill('1')
  await page.getByRole('link', { name: 'Staff' }).click()
  await asks.getByRole('button', { name: 'Discard and leave' }).click()
  await page.getByRole('link', { name: 'Price list' }).click()
  await expect(box(page, 'DV00060')).toHaveValue(dotted(price(2)))
})

test('only the manager has the page', async ({ page }) => {
  for (const [role, home] of [['Doctor', 'Patients'], ['Receptionist', 'Today']] as const) {
    await page.goto('/')
    // The dropdown moves with the menu until everything in it has loaded.
    await page.waitForLoadState('networkidle')
    await choose(page, 'Viewing as', role)
    await expect(page.getByRole('link', { name: 'Price list' })).toHaveCount(0)
    await page.goto('/prices')
    await expect(page.getByRole('heading', { name: home, level: 1 })).toBeVisible()
  }
})
