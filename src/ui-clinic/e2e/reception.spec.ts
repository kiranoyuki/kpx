import { expect, test } from '@playwright/test'

/**
 * S7's demo gate in the browser (TT02): a walk-in who is not registered yet
 * gets a name and phone at the desk, is put on the queue, and appears on the
 * board exactly once. Opening a second visit for the same person is refused
 * with its code and changes nothing on the board.
 *
 * The dev DB persists between runs, so the walk-in is a new person each run.
 */
const stamp = String(Date.now()).slice(-7)
const walkIn = { name: `Khách Vãng Lai ${stamp}`, phone: `09${stamp}1` }

test('a walk-in goes onto the reception queue exactly once', async ({ page }) => {
  await page.goto('/reception')
  await expect(page.getByRole('heading', { name: 'Reception queue' })).toBeVisible()

  // Not registered yet: name and phone at the desk, chosen in the form.
  await page.getByLabel('Full name').fill(walkIn.name)
  await page.getByLabel('Phone', { exact: true }).fill(walkIn.phone)
  await page.getByRole('button', { name: 'Register' }).click()
  await expect(page.getByText(`Registered ${walkIn.name}; chosen below.`)).toBeVisible()

  await page.getByLabel('Reason for the visit').fill('Toothache, lower left')
  await page.getByLabel('Waiting area').fill('Ghế chờ A')
  await page.getByRole('button', { name: 'Put on the queue' }).click()
  await expect(page.getByText(new RegExp(`${walkIn.name} is on the queue, number \\d+\\.`))).toBeVisible()

  const rows = page.getByRole('row', { name: new RegExp(walkIn.name) })
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('WalkIn')
  await expect(rows).toContainText('Ghế chờ A')

  // The same person again: refused with the code, and still one row.
  await page.getByRole('combobox', { name: 'Patient' }).click()
  await page.keyboard.type(walkIn.phone)
  await page.keyboard.press('Enter')
  await page.getByLabel('Reason for the visit').fill('Asked again')
  await page.getByRole('button', { name: 'Put on the queue' }).click()
  await expect(page.getByText(/VISIT_ALREADY_OPEN/)).toBeVisible()
  await expect(rows).toHaveCount(1)
})
