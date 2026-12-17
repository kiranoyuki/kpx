import { expect, test } from '@playwright/test'

/**
 * `checklist.md` step 12 — one smoke test: load the app, see the nav.
 *
 * It deliberately goes one step further: the health widget must be green,
 * which is only true when the Vite proxy, the API, the database build and the
 * pragmas all work. That is the S0 demo gate in miniature.
 */
test('the clinic shell loads, the nav is real, and the API is healthy', async ({ page }) => {
  const health = page.waitForResponse(
    (response) => response.url().includes('/api/health') && response.status() === 200,
  )

  await page.goto('/')
  await health

  await expect(page.getByRole('menuitem', { name: 'Overview' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Health' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Settings' })).toBeVisible()

  const widget = page.getByTestId('health-status')
  await expect(widget).toHaveAttribute('data-state', 'ok')
  await expect(widget).toContainText('API healthy')

  await page.getByRole('menuitem', { name: 'Health' }).click()
  const detail = page.getByTestId('health-detail')
  await expect(detail).toContainText('foreignKeys')
  await expect(detail).toContainText('true')
  await expect(detail).toContainText('wal')
})

test('the mock user switcher sends X-Acting-User for the chosen seed staff member', async ({
  page,
}) => {
  await page.goto('/')

  const switcher = page.getByTestId('mock-user-switcher')
  await expect(switcher).toContainText('Nguyễn Thị Hương')

  await switcher.getByRole('combobox').click()

  const requestAsDoctor = page.waitForRequest(
    (request) =>
      request.url().includes('/api/health') &&
      request.headers()['x-acting-user'] === 'u-doc01',
  )

  // AntD renders its dropdown as a virtual list, so the option for the second
  // staff member may not be in the DOM yet. Keyboard selection does not care.
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')

  await requestAsDoctor
  await expect(switcher).toContainText('Trần Văn Minh')
  await expect(switcher).toHaveAttribute('data-acting-user', 'u-doc01')
})

test('the language toggle switches the shell to Vietnamese and survives a reload', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByTestId('health-status')).toHaveAttribute('data-state', 'ok')

  await page.getByTestId('language-switcher').getByText('Tiếng Việt').click()

  await expect(page.getByRole('menuitem', { name: 'Tổng quan' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible()
  await expect(page.getByTestId('health-status')).toContainText('API hoạt động tốt')
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi')

  await page.reload()
  await expect(page.getByRole('menuitem', { name: 'Kế hoạch điều trị' })).toBeVisible()

  await page.getByRole('menuitem', { name: 'Tình trạng hệ thống' }).click()
  await expect(page.getByRole('button', { name: 'Làm mới' })).toBeVisible()
  // The API's field names stay as the contract spells them.
  await expect(page.getByTestId('health-detail')).toContainText('foreignKeys')

  await page.getByTestId('language-switcher').getByText('English').click()
  await expect(page.getByRole('heading', { name: 'Health' })).toBeVisible()
})
