import { expect, test } from '@playwright/test'

/**
 * S15's demo gate in the browser: receive a lot, then at the chair draw
 * material for a started procedure — the wrong lot is refused (FEFO, rule
 * 39), and the FEFO draw moves the stock and shows on the procedure.
 *
 * The dev DB persists between runs, so each run receives its own suture lots
 * (lot numbers carry a stamp) with expiries far in the future, and asserts
 * on what moved rather than on absolute levels. Suture 4-0 silk is used by
 * no other spec. `pr-07` (u-pat03's root canal on 36) is Scheduled: started.
 */

const AS = { 'X-Acting-User': 'u-mgr01' }
const stamp = String(Date.now()).slice(-7)

test('receive a lot; at the chair the wrong lot is refused, the FEFO draw moves stock and shows on the procedure', async ({ page, request }) => {
  const suture = async () => {
    const stock = await (await request.get('/api/clinic/inventory', { headers: AS })).json() as { items: Array<{ id: string; onHand: number }> }
    return stock.items.find((i) => i.id === 'it-suture')?.onHand ?? -1
  }
  // A later lot, so the one received below is not the newest and FEFO has an older lot to insist on.
  const later = await request.post('/api/clinic/inventory-items/it-suture/batches', {
    headers: AS, data: { lotNumber: `SU-L${stamp}`, expiryDate: '2099-06-30', quantity: 5, unitCostVnd: 85000 },
  })
  expect(later.status()).toBe(201)

  // Stock: the low-stock alert, then receive a lot through the form.
  await page.goto('/inventory')
  await expect(page.getByTestId('low-stock')).toContainText('Zirconia blank 98mm: 0 disc left', { timeout: 20_000 })
  await page.getByRole('button', { name: 'Receive Suture 4-0 silk' }).click()
  const receive = page.getByRole('dialog')
  await receive.getByLabel('Lot number').fill(`SU-E${stamp}`)
  await receive.getByLabel('Expiry date').fill('2098-01-31')
  await receive.getByLabel('Expiry date').press('Enter')
  await receive.getByLabel('Quantity (pack)').fill('4')
  await receive.getByLabel('Unit cost (₫)').fill('85000')
  await receive.getByRole('button', { name: 'Receive' }).click()
  await expect(page.getByText(new RegExp(`^Received lot SU-E${stamp} of Suture 4-0 silk: \\d+ pack on hand\\.$`))).toBeVisible()
  const before = await suture()

  // At the chair: the later lot is refused while an older one has stock.
  await page.goto('/chart?person=u-pat03')
  await page.getByRole('button', { name: 'Materials for Root Canal Therapy' }).click({ timeout: 20_000 })
  const draw = page.getByRole('dialog', { name: /Materials — Root Canal Therapy/ })
  await draw.getByLabel('Item').click()
  await page.keyboard.type('Suture')
  await page.keyboard.press('Enter')
  // The options move while the menu opens, so a click can land on the wrong lot: check, and choose again.
  await expect(async () => {
    await draw.getByLabel('Lot').click()
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option', { hasText: `SU-L${stamp}` }).click({ timeout: 2_000 })
    await expect(draw.locator('.ant-select').filter({ hasText: `SU-L${stamp}` })).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 15_000 })
  await draw.getByRole('button', { name: 'Draw' }).click()
  await expect(draw.getByText('an older unexpired lot still has stock: FEFO requires opening that one first')).toBeVisible()
  expect(await suture()).toBe(before)

  // No lot chosen: FEFO picks, the stock drops by one, and the procedure lists it.
  await draw.locator('.ant-select').filter({ hasText: `SU-L${stamp}` }).hover()
  await draw.locator('.ant-select-clear').click()
  await draw.getByRole('button', { name: 'Draw' }).click()
  await expect(draw.getByText(/^Drew 1 pack Suture 4-0 silk from lot \S+\.$/)).toBeVisible()
  await expect(draw.getByTestId('material').filter({ hasText: 'Suture 4-0 silk' }).first()).toContainText('by Nguyễn Thị Hương')
  expect(await suture()).toBe(before - 1)
})
