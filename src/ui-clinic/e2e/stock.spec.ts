import { expect, test } from '@playwright/test'

/** Kho vật tư: the manager adds an item. The dev DB persists, so each run names its own. */
const stamp = String(Date.now()).slice(-7)

test('add an item with its first lot; the same name again is refused on the name; change it', async ({ page }) => {
  const name = `Nitrile gloves ${stamp}`
  await page.goto('/stock')
  const dialog = page.getByRole('dialog')
  const fill = async (typed: string) => {
    await page.getByRole('main').getByRole('button', { name: 'Add item' }).click()
    await dialog.getByLabel('Item name').fill(typed)
    await dialog.getByLabel(/^Unit \(/).fill('box')
    await dialog.getByLabel('Minimum to keep').fill('3')
  }

  await fill(name)
  await dialog.getByLabel(/^It is here already/).check()
  await dialog.getByLabel('Quantity').fill('12')
  await dialog.getByLabel('Expiry date').fill('31/01/2098')
  await dialog.getByLabel('Expiry date').press('Enter')
  await dialog.getByLabel('Lot number').fill(`G-${stamp}`)
  await dialog.getByLabel(/^Unit cost/).fill('95000')
  await dialog.getByRole('button', { name: 'Add item' }).click()
  await expect(dialog).toBeHidden()
  const row = page.getByTestId('stock-row').filter({ hasText: name })
  await expect(row).toContainText('12 box')
  await expect(row).toContainText(`G-${stamp}`)

  await fill(name.toUpperCase())
  await dialog.getByRole('button', { name: 'Add item' }).click()
  await expect(dialog.getByText('The stock list already has an item with this name.')).toBeVisible()
  await dialog.getByLabel('Item name').fill(`${name} L`)
  await dialog.getByRole('button', { name: 'Add item' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByTestId('stock-row').filter({ hasText: `${name} L` })).toContainText('Out of stock')

  // Changing the first one: the form opens on what it has, and the stock stays.
  await page.getByTestId('stock-row').filter({ hasText: `G-${stamp}` }).getByRole('button', { name: 'Edit' }).click()
  await expect(dialog.getByLabel('Item name')).toHaveValue(name)
  await expect(dialog.getByLabel('Minimum to keep')).toHaveValue('3')
  await dialog.getByLabel('Item name').fill(`Latex gloves ${stamp}`)
  await dialog.getByLabel('Minimum to keep').fill('20')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()
  const changed = page.getByTestId('stock-row').filter({ hasText: `Latex gloves ${stamp}` })
  await expect(changed).toContainText('12 box')
  await expect(changed).toContainText('Running low')
})
