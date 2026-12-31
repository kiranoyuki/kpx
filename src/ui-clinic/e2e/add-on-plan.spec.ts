import { expect, test, type Page } from '@playwright/test'

/**
 * A service is added under the plan's services too, and with a tooth chosen
 * every service can still be found; the page is headed by the patient's name
 * (`decisions.md`, 2026-12-31).
 */

const AS = { 'X-Acting-User': 'u-mgr01' }
const dialog = (page: Page) => page.getByRole('dialog')
const items = (page: Page) => page.getByTestId('plan-item')
const add = (page: Page) => page.getByRole('main').getByRole('button', { name: 'Add item', exact: true })

async function post<T = { id: string }>(page: Page, path: string, data: object): Promise<T> {
  const answer = await page.request.post(`/api/clinic${path}`, { headers: AS, data })
  expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
  return (await answer.json()) as T
}

async function openPlan(page: Page): Promise<{ personId: string; planId: string }> {
  const stamp = String(Date.now()).slice(-8)
  const { id: personId } = await post(page, '/patients', { fullName: `On the plan ${stamp}`, phone: `07${stamp}` })
  const { id: planId } = await post(page, '/plans', { personId, doctorId: 'st-doc01', title: 'Two services', paymentMode: 'PerSession' })
  await post(page, `/plans/${planId}/procedures`, { serviceCategoryId: 'sc-01' })
  await page.goto(`/plans/${planId}`)
  await expect(items(page)).toHaveCount(1)
  return { personId, planId }
}

test('a service is added under the last one, and the plan stays on the screen', async ({ page }) => {
  const { planId } = await openPlan(page)
  await add(page).click()
  await dialog(page).getByRole('searchbox', { name: 'Find a service' }).fill('dv00053')
  await page.keyboard.press('Enter')
  await dialog(page).getByRole('button', { name: 'Add to plan', exact: true }).click()
  await expect(dialog(page)).toBeHidden()
  await expect(page).toHaveURL(new RegExp(`/plans/${planId}$`))
  await expect(items(page)).toHaveCount(2)
  await expect(items(page).filter({ hasText: 'DV00053' })).toHaveCount(1)
})

test('with a tooth chosen, what is not for it is listed after what is, and found by typing', async ({ page }) => {
  await openPlan(page)
  await add(page).click()
  await dialog(page).getByRole('combobox', { name: 'Tooth' }).click()
  await page.keyboard.type('16')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(dialog(page)).toContainText('Add an item for tooth 16')
  await expect(dialog(page).getByRole('checkbox')).toHaveCount(0)

  const list = dialog(page).getByRole('group', { name: 'Service', exact: true }).getByRole('button')
  await dialog(page).getByRole('button', { name: /^X-quang/ }).click()
  await expect(list.first()).toContainText('DV00257')
  await expect(list.filter({ hasText: 'DV00258' })).toHaveCount(1)
  await dialog(page).getByRole('searchbox', { name: 'Find a service' }).fill('dv00258')
  await expect(list).toHaveCount(1)
  await page.keyboard.press('Enter')
  await dialog(page).getByRole('button', { name: 'Add to plan', exact: true }).click()
  await expect(items(page).filter({ hasText: 'DV00258' })).toHaveCount(1)
})

test('a closed plan has nothing to add with, and the labo box says why nothing can be sent under its list', async ({ page }) => {
  const { personId } = await openPlan(page)
  await expect(add(page)).toBeVisible()
  await page.getByRole('button', { name: 'Cancel plan' }).click()
  await dialog(page).getByLabel('Reason').fill('Moved away')
  await dialog(page).locator('.ant-modal-footer').getByRole('button', { name: 'Cancel plan' }).click()
  await expect(dialog(page)).toBeHidden()
  await expect(add(page)).toHaveCount(0)

  await page.goto(`/patients/${personId}/labo`)
  const why = page.getByRole('main').getByText('No plan is open to send more.')
  const none = page.getByRole('main').getByText('Nothing has been sent to a lab.')
  await expect(why).toBeVisible()
  const [above, below] = [await none.boundingBox(), await why.boundingBox()]
  expect(below?.y ?? 0).toBeGreaterThan(above?.y ?? Infinity)
})

test("a plan's page is headed by the patient, whose name leads to their page; neither page points back to its list", async ({ page }) => {
  const { personId } = await openPlan(page)
  const main = page.getByRole('main')
  const name = main.getByRole('link', { name: /^On the plan \d+$/ })
  const [above, title] = [await name.boundingBox(), await main.getByRole('heading', { name: 'Two services', level: 1 }).boundingBox()]
  expect(above?.y ?? Infinity).toBeLessThan(title?.y ?? 0)
  await expect(main.getByRole('link', { name: 'All plans' })).toHaveCount(0)
  await name.click()
  await expect(page).toHaveURL(new RegExp(`/patients/${personId}$`))
  await expect(main.getByRole('heading', { name: /^On the plan/, level: 1 })).toBeVisible()
  await expect(main.getByRole('link', { name: 'All patients' })).toHaveCount(0)
})
