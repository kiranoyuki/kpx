import { expect, test, type Page } from '@playwright/test'

/** "Bảng giá labo": each labo's own list. The dev DB persists, so each test makes its labos. */
const AS = { 'X-Acting-User': 'u-mgr01' }
const newStamp = () => String(Date.now()).slice(-7)
async function post(page: Page, path: string, data: object = {}): Promise<{ id: string }> {
  const answer = await page.request.post(`/api/clinic${path}`, { headers: AS, data })
  expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
  return (await answer.json()) as { id: string }
}
const dialog = (page: Page) => page.getByRole('dialog')
const lines = (page: Page) => page.getByTestId('lab-product')
const type = async (page: Page, words: { Item?: string; Unit?: string; Price?: string; Note?: string }) => {
  for (const [box, value] of Object.entries(words)) await page.getByTestId('lab-product-edit').getByLabel(box, { exact: true }).fill(value)
}

test('a labo is added, its items typed one after another, changed where they stand, deleted and brought back', async ({ page }) => {
  const lab = `Labo ${newStamp()}`
  await page.goto('/labo')
  await page.getByRole('navigation', { name: 'Parts of this page' }).getByRole('link', { name: 'Lab price lists' }).click()
  await page.getByRole('button', { name: '+ Add a lab' }).click()
  await dialog(page).getByLabel('Name of the lab').fill(lab)
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  // It is the one shown, and has nothing yet.
  await expect(page.getByRole('heading', { name: lab })).toBeVisible()
  await expect(page.getByRole('main')).toContainText(`${lab} has no items yet.`)

  await page.getByRole('button', { name: '+ Add an item' }).click()
  await type(page, { Item: 'Răng sứ Titan', Unit: 'răng', Price: '240000', Note: 'Hợp kim Titan' })
  await page.keyboard.press('Enter')
  await expect(lines(page)).toHaveText([/Răng sứ Titan.*răng.*240.000 đ.*Hợp kim Titan/])
  // The next one is open already, with the cursor in it.
  await expect(page.getByTestId('lab-product-edit').getByLabel('Item', { exact: true })).toBeFocused()
  await type(page, { Item: 'rang su titan' })
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert').filter({ hasText: 'already has an item with this name' })).toBeVisible()
  await type(page, { Item: 'Attach đơn', Unit: 'attach' })
  await page.keyboard.press('Enter')
  await expect(lines(page)).toHaveCount(2)
  await expect(lines(page).nth(1)).toContainText('Not written')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('lab-product-edit')).toHaveCount(0)

  // Pressing a line opens it at its price; pressing another saves it first.
  await lines(page).nth(1).click()
  await type(page, { Price: '250000' })
  await lines(page).first().click()
  await expect(lines(page)).toHaveText([/Attach đơn.*250.000 đ/])
  await type(page, { Price: '245000' })
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(lines(page).first()).toContainText('245.000 đ')

  await lines(page).first().hover()
  await page.getByRole('button', { name: 'Delete Răng sứ Titan' }).click()
  await expect(lines(page)).toHaveCount(1)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(lines(page)).toHaveText([/Răng sứ Titan.*245.000 đ/, /Attach đơn/])
  await page.reload()
  await expect(lines(page)).toHaveCount(2)
})

test("another labo's list is copied and taken back; a long one is searched without accents", async ({ page }) => {
  const stamp = newStamp()
  const [{ id: from }, { id: to }] = [await post(page, '/labs', { name: `Labo A ${stamp}` }), await post(page, '/labs', { name: `Labo B ${stamp}` })]
  for (const name of ['Sứ Titan', 'Sứ Zirconia', 'Hàm khung', 'Khung liên kết', 'Attach đơn', 'Attach đôi', 'Ron Attach', 'Răng Justy', 'Khay cá nhân']) await post(page, `/labs/${from}/products`, { name, unit: 'cái', priceVnd: 50_000 })
  await post(page, `/labs/${to}/products`, { name: 'hàm khung', priceVnd: 1_000 })

  await page.goto(`/labo/prices?lab=${to}`)
  const copy = async () => {
    await page.getByRole('button', { name: 'Copy from another lab' }).click()
    await dialog(page).getByRole('combobox', { name: 'Copy from' }).fill(`Labo A ${stamp}`)
    await page.keyboard.press('Enter')
    await dialog(page).getByRole('button', { name: 'Copy', exact: true }).click()
  }
  await copy()
  await expect(page.locator('.ant-message')).toContainText('Items copied: 8.')
  await expect(lines(page)).toHaveCount(9)
  await expect(lines(page).first()).toContainText('1.000 đ')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(lines(page)).toHaveCount(1)
  await copy()
  await expect(lines(page)).toHaveCount(9)
  await page.getByRole('searchbox', { name: 'Find an item' }).fill('attach do')
  await expect(lines(page)).toHaveText([/Attach đơn/, /Attach đôi/])
  await page.getByRole('searchbox', { name: 'Find an item' }).fill('xyz')
  await expect(page.getByRole('main')).toContainText('No items match.')
})

test('a labo is deleted once its orders are finished, and can be brought back', async ({ page }) => {
  const stamp = newStamp()
  const lab = `Labo ${stamp}`
  const { id: labId } = await post(page, '/labs', { name: lab })
  await post(page, `/labs/${labId}/products`, { name: 'Sứ Titan', priceVnd: 240_000 })
  const { id: personId } = await post(page, '/patients', { fullName: `Khách ${stamp}`, phone: `09${stamp}1` })
  const { id: planId } = await post(page, '/plans', { personId, doctorId: 'st-doc04', title: `Răng sứ ${stamp}` })
  const { id: item } = await post(page, `/plans/${planId}/procedures`, { serviceCategoryId: 'sv000296', teeth: [{ toothCode: '11' }] })
  await post(page, `/plans/${planId}/acceptances`, { procedureIds: [item], doneBy: personId })
  const { id } = await post(page, '/lab-orders', { planId, procedureIds: [item], labId, sentOn: '2025-03-31', dueOn: '2025-04-04', prices: [{ procedureId: item, priceVnd: 240_000 }] })

  await page.goto(`/labo/prices?lab=${labId}`)
  await page.getByRole('button', { name: 'Delete lab' }).click()
  await expect(dialog(page)).toContainText('It still has 1 orders to finish.')
  await dialog(page).getByRole('button', { name: 'Close' }).click()
  await post(page, `/lab-orders/${id}/cancel`, { reason: 'Ghi nhầm' })
  await page.reload()
  await page.getByRole('button', { name: 'Delete lab' }).click()
  await expect(dialog(page)).toContainText('Items: 1.')
  await dialog(page).getByRole('button', { name: 'Delete lab' }).click()
  const labs = page.getByRole('group', { name: 'Labs' })
  await expect(labs.getByRole('button', { name: lab })).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(labs.getByRole('button', { name: lab })).toBeVisible()
})

test('the manager and the doctor write the lists; the receptionist does not have them', async ({ page }) => {
  await page.goto('/labo/prices')
  await page.evaluate(() => sessionStorage.setItem('kpx.viewRole', 'Doctor'))
  await page.reload()
  await expect(page.getByRole('navigation', { name: 'Parts of this page' }).getByRole('link')).toHaveText(['Lab orders', 'Lab price lists'])
  await expect(page.getByRole('button', { name: '+ Add a lab' })).toBeVisible()
  await page.evaluate(() => sessionStorage.setItem('kpx.viewRole', 'Receptionist'))
  await page.reload()
  await expect(page).toHaveURL(/\/labo$/)
  await expect(page.getByRole('navigation', { name: 'Parts of this page' }).getByRole('link')).toHaveText(['Lab orders', 'Labs and costs'])
})
