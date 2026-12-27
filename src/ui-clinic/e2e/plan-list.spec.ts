import { expect, test, type Page } from '@playwright/test'

/**
 * Finding a plan on Dịch vụ điều trị: one search over names, phones and
 * treatments, and ten plans on a page. Each run makes its own patient, because
 * the dev DB persists.
 */

const AS = { 'X-Acting-User': 'u-mgr01' }
const rows = (page: Page) => page.getByTestId('plan-row')
const box = (page: Page) => page.getByRole('searchbox', { name: 'Search patient name, phone or treatment' })
const tab = (page: Page, name: string) => page.locator('.k-tabs').getByRole('button', { name: new RegExp(`^${name}`) })

async function post(page: Page, path: string, data: object): Promise<{ id: string }> {
  const answer = await page.request.post(`/api/clinic${path}`, { headers: AS, data })
  expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
  return (await answer.json()) as { id: string }
}

test('a plan is found by its patient, phone or treatment, page by page, and Back returns to the same list', async ({ page }) => {
  const stamp = String(Date.now()).slice(-8)
  const name = `Lường Thuý ${stamp}`
  const phone = `08${stamp}`
  const { id: personId } = await post(page, '/patients', { fullName: name, phone })
  const plans: string[] = []
  for (let i = 1; i <= 12; i += 1) plans.push((await post(page, '/plans', { personId, doctorId: 'st-doc01', title: `Visit ${stamp} no. ${String(i)}` })).id)
  await post(page, `/plans/${plans[0] ?? ''}/procedures`, { serviceCategoryId: 'sc-02' })
  await post(page, `/plans/${plans[1] ?? ''}/cancel`, { reason: 'Written twice' })

  await page.goto('/plans')
  await expect(rows(page)).toHaveCount(10)
  // The list is for finding a plan. None is opened from here.
  await expect(page.getByRole('button', { name: 'New plan' })).toHaveCount(0)
  await tab(page, 'In treatment').click()
  await box(page).fill(`luong thuy ${stamp}`)
  // Nothing in this tab, and the row of tabs says where it is.
  await expect(page.getByRole('main')).toContainText(`No plan here matches “luong thuy ${stamp}”.`)
  await page.getByRole('button', { name: /^See 11 in / }).click()

  await expect(page.getByTestId('plan-range')).toHaveText('1–10 of 11 plans')
  await expect(rows(page).first().locator('b')).toHaveText(name)
  await page.getByRole('navigation', { name: 'Pages' }).getByTitle('2', { exact: true }).click()
  await expect(page.getByTestId('plan-range')).toHaveText('11–11 of 11 plans')
  await expect(rows(page)).toHaveCount(1)

  await rows(page).getByRole('link', { name: /^Visit/ }).click()
  await expect(page.getByRole('heading', { name: /^Visit/, level: 1 })).toBeVisible()
  await page.goBack()
  await expect(page.getByTestId('plan-range')).toHaveText('11–11 of 11 plans')
  await expect(box(page)).toHaveValue(`luong thuy ${stamp}`)

  // A new search starts on page 1, wherever the last one was.
  await box(page).fill(`+84 8${stamp}`)
  await expect(page.getByTestId('plan-range')).toHaveText('1–10 of 11 plans')
  await box(page).fill(`${stamp} no. 1`)
  await expect(page.getByTestId('plan-range')).toHaveText('1–4 of 4 plans')

  await page.goto(`/plans?q=${encodeURIComponent('cao voi rang')}`)
  await expect(rows(page).filter({ hasText: name })).toContainText('Has service: Scaling & Polishing')
  await rows(page).filter({ hasText: name }).getByRole('link', { name }).click()
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
  // On the patient's own page the plan leads, and the name is not repeated.
  await expect(rows(page).first().locator('b')).toHaveText(/^Visit/)
})
