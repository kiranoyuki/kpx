import { expect, test, type Page } from '@playwright/test'

/**
 * Adding to a plan: choose teeth on its chart and one of the clinic's services
 * for them, or a service for a jaw, the whole mouth or so many pieces. Each
 * test makes its own patient, because the dev DB persists.
 */

const AS = { 'X-Acting-User': 'u-mgr01' }
const form = (page: Page) => page.getByTestId('add-items')
const items = (page: Page) => page.getByTestId('plan-item')
const tooth = (page: Page, code: string) => page.getByRole('group', { name: 'Tooth chart' }).getByRole('button', { name: new RegExp(`^Tooth ${code}`) })
const find = (page: Page) => form(page).getByRole('searchbox', { name: 'Find a service' })
const list = (page: Page) => form(page).getByRole('group', { name: 'Service', exact: true })

async function post(page: Page, path: string, data: object): Promise<{ id: string }> {
  const answer = await page.request.post(`/api/clinic${path}`, { headers: AS, data })
  expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
  return (await answer.json()) as { id: string }
}

/** A new patient with a plan open on the screen, and these conditions on record. */
async function openPlan(page: Page, findings: object[] = []): Promise<void> {
  const stamp = String(Date.now()).slice(-8)
  const { id } = await post(page, '/patients', { fullName: `Chart ${stamp}`, phone: `08${stamp}` })
  if (findings.length > 0) await post(page, `/patients/${id}/findings`, { findings })
  const plan = await post(page, '/plans', { personId: id, doctorId: 'st-doc01', title: 'From the chart', paymentMode: 'PerSession' })
  await page.goto(`/plans/${plan.id}`)
  await expect(tooth(page, '36')).toBeVisible()
}

test('several teeth become one item each, and stay chosen for the next service', async ({ page }) => {
  await openPlan(page)
  await tooth(page, '46').click()
  await tooth(page, '47').click()
  await tooth(page, '48').click()
  await tooth(page, '48').click()
  await expect(form(page)).toContainText('2 teeth: 47, 46')
  await expect(form(page).getByRole('button', { name: 'Add to plan' })).toBeDisabled()

  // Found by its words in any order, without accents.
  await find(page).fill('xoang i lon composite')
  await list(page).getByRole('button', { name: /DV00063/ }).click()
  await expect(form(page).locator('output')).toContainText('Each tooth is an item of its own.')
  await form(page).getByRole('button', { name: 'Add 2 items' }).click()

  await expect(items(page)).toHaveCount(2)
  await expect(items(page).filter({ hasText: '#46' })).toContainText('DV00063')
  await expect(items(page).filter({ hasText: '#47' })).toContainText('DV00063')
  await expect(tooth(page, '46')).toHaveAccessibleName('Tooth 46, in this plan')
  await expect(form(page)).toContainText('2 teeth: 47, 46')
  await expect(form(page)).toContainText('Already in the plan')
  await expect(find(page)).toHaveValue('')
})

test('a service on a jaw says which one, and one in pieces how many; each gives way to a tooth', async ({ page }) => {
  await openPlan(page)
  await form(page).getByRole('button', { name: /^Dentures/ }).click()
  await list(page).getByRole('button', { name: /DV00133/ }).click()
  await expect(form(page).locator('output')).toContainText('Choose where.')
  const place = form(page).getByRole('group', { name: 'Where' })
  await place.getByRole('button', { name: 'lower jaw' }).click()
  await place.getByRole('button', { name: 'upper jaw' }).click()
  await form(page).getByRole('button', { name: 'Add 2 items' }).click()
  await expect(items(page).filter({ hasText: 'lower jaw' })).toHaveCount(1)
  await expect(items(page).filter({ hasText: 'upper jaw' })).toHaveCount(1)

  await find(page).fill('dv00260')
  await page.keyboard.press('Enter')
  await form(page).getByLabel('Quantity').fill('2')
  await tooth(page, '11').click()
  await expect(form(page).getByTestId('chosen-service')).toHaveCount(0)
  await form(page).getByRole('button', { name: 'Clear the teeth' }).click()
  await find(page).fill('dv00260')
  await page.keyboard.press('Enter')
  await form(page).getByRole('button', { name: 'Add to plan' }).click()
  await expect(items(page)).toHaveCount(3)
  await expect(items(page).first()).toContainText('In thêm phim, 2 pieces')
})

test('a bridge is one item, with the missing tooth as its pontic', async ({ page }) => {
  await openPlan(page, [{ toothCode: '25', conditionType: 'Extracted' }])
  for (const code of ['24', '25', '26']) await tooth(page, code).click()
  await find(page).fill('dv00169')
  await page.keyboard.press('Enter')
  const roles = form(page).getByRole('group', { name: 'Abutment or pontic' })
  await expect(roles.getByRole('button')).toHaveText(['24 abutment', '25 pontic', '26 abutment'])
  await roles.getByRole('button', { name: /^26/ }).click()
  await expect(roles.getByRole('button', { name: '26 pontic' })).toBeVisible()
  await form(page).getByRole('button', { name: 'Add to plan' }).click()
  await expect(items(page)).toContainText('#24 abutment, 25 pontic, 26 pontic')
})

test('one scaling is for every tooth with tartar or plaque', async ({ page }) => {
  await openPlan(page, [{ toothCode: '16', conditionType: 'Calculus' }, { toothCode: '16', conditionType: 'Plaque' }, { toothCode: '31', conditionType: 'Calculus' }])
  await expect(page.getByTestId('unplanned')).toContainText('3 recorded conditions are not in any plan yet.')
  await form(page).getByRole('button', { name: /^Scaling, gums/ }).click()
  await list(page).getByRole('button', { name: /DV00049/ }).click()
  await form(page).getByRole('button', { name: 'Add to plan' }).click()
  await expect(items(page)).toHaveCount(1)
  await expect(items(page)).toContainText('For teeth 16, 31')
  await expect(page.getByTestId('unplanned')).toHaveCount(0)
})

test('what suits the recorded condition comes first, and the reminder chooses its tooth', async ({ page }) => {
  await openPlan(page, [{ toothCode: '16', surfaces: 'O', conditionType: 'Caries' }])
  await page.getByTestId('unplanned').getByRole('button', { name: 'Choose tooth 16' }).click()
  await expect(form(page).getByRole('button', { name: /^Suggested/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(list(page).getByRole('button')).toHaveCount(6)
  await expect(list(page).getByRole('button', { name: /xoang I(?!I|V)/ })).toHaveCount(6)
  await list(page).getByRole('button').first().click()
  await form(page).getByRole('button', { name: 'Add to plan' }).click()
  await expect(items(page)).toHaveCount(1)
  await expect(page.getByTestId('unplanned')).toHaveCount(0)

  // Nothing is on 25 yet; recording it is enough.
  await form(page).getByRole('button', { name: 'Clear the teeth' }).click()
  await tooth(page, '25').click()
  await expect(form(page).getByRole('button', { name: /^Suggested/ })).toHaveCount(0)
  await form(page).getByRole('button', { name: 'Record condition' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /Gãy răng$/ }).click()
  await dialog.getByRole('button', { name: 'Save to record' }).click()
  await expect(dialog).toBeHidden()
  await expect(form(page).getByRole('button', { name: /^Suggested/ })).toHaveAttribute('aria-pressed', 'true')
  await list(page).getByRole('button', { name: /^Phục hồi thân răng/ }).first().click()
  await form(page).getByRole('button', { name: 'Add to plan' }).click()
  await expect(items(page)).toHaveCount(2)
  await expect(page.getByTestId('unplanned')).toHaveCount(0)
})

test('one condition goes on several teeth at once, and found again it adds to its line', async ({ page }) => {
  await openPlan(page, [{ toothCode: '46', surfaces: 'O', conditionType: 'Caries' }])
  await tooth(page, '46').click()
  await tooth(page, '47').click()
  await form(page).getByRole('button', { name: 'Record condition' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Record a condition on 2 teeth: 47, 46')

  // Enter takes the closest match.
  await dialog.getByRole('searchbox', { name: 'Find a condition' }).fill('rang sau')
  await page.keyboard.press('Enter')
  await dialog.getByRole('checkbox', { name: 'Tooth 46, distal surface' }).check()
  await dialog.getByRole('checkbox', { name: 'Tooth 47, mesial surface' }).check()
  await dialog.getByRole('button', { name: 'Save and record another' }).click()
  await expect(tooth(page, '47')).toHaveAccessibleName('Tooth 47, Răng sâu M')
  await expect(tooth(page, '46')).toHaveAccessibleName('Tooth 46, Răng sâu OD')

  await dialog.getByRole('searchbox', { name: 'Find a condition' }).fill('lung lay')
  await page.keyboard.press('Enter')
  await dialog.getByRole('button', { name: 'Save to record' }).click()
  await expect(dialog).toBeHidden()
  await expect(tooth(page, '46')).toHaveAccessibleName(/^Tooth 46, (?=.*Răng sâu OD)(?=.*Lung lay)/)
})
