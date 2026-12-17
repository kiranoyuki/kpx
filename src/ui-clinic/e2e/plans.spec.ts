import { expect, test } from '@playwright/test'

/**
 * Treatment plans: opening a plan. Adds a Draft plan for u-pat02, whose plans
 * no other spec reads.
 */
test('open a plan; its notice follows the language toggle, status included', async ({ page }) => {
  await page.goto('/plans?person=u-pat02')
  await page.getByRole('textbox', { name: 'New plan title' }).fill('Scale and polish')
  await page.getByRole('combobox', { name: 'Lead doctor' }).click()
  await page.keyboard.press('Enter') // the first doctor
  await page.getByRole('button', { name: 'Open plan' }).click()
  await expect(page.getByText(/^Opened plan \S+ \(Draft\)$/)).toBeVisible()

  // Worded when shown, not when stored: the toggle rewords it in place.
  await page.getByTestId('language-switcher').getByText('Tiếng Việt').click()
  await expect(page.getByText(/^Đã mở kế hoạch \S+ \(Bản nháp\)$/)).toBeVisible()
  await page.getByTestId('language-switcher').getByText('English').click()
  await expect(page.getByText(/^Opened plan \S+ \(Draft\)$/)).toBeVisible()
})
