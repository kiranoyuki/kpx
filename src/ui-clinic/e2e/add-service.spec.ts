import { expect, test, type Page } from '@playwright/test'

/**
 * Adding to a plan, on its clinical record: teeth and one of the clinic's
 * services for them, or a service for a jaw, the whole mouth or so many pieces.
 * Each test makes its own patient, because the dev DB persists.
 */

const AS = { 'X-Acting-User': 'u-mgr01' }
const form = (page: Page) => page.getByTestId('add-service')
const dialog = (page: Page) => page.getByRole('dialog')
const items = (page: Page) => page.getByTestId('plan-item')
const find = (page: Page) => form(page).getByRole('searchbox', { name: 'Find a service' })
const list = (page: Page) => form(page).getByRole('group', { name: 'Service', exact: true })
const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Parts of the plan' }).getByRole('link', { name })

async function post(page: Page, path: string, data: object): Promise<{ id: string }> {
  const answer = await page.request.post(`/api/clinic${path}`, { headers: AS, data })
  expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
  return (await answer.json()) as { id: string }
}

/** The clinical record in a new patient's plan, with these conditions on it. */
async function openRecord(page: Page, findings: object[] = []): Promise<void> {
  const stamp = String(Date.now()).slice(-8)
  const { id } = await post(page, '/patients', { fullName: `Chart ${stamp}`, phone: `08${stamp}` })
  if (findings.length > 0) await post(page, `/patients/${id}/findings`, { findings })
  const plan = await post(page, '/plans', { personId: id, doctorId: 'st-doc01', title: 'From the record', paymentMode: 'PerSession' })
  await page.goto(`/plans/${plan.id}/record`)
}

/** For no tooth yet: the button beside "Exam". */
async function open(page: Page): Promise<void> {
  await page.getByRole('main').getByRole('button', { name: 'Add item', exact: true }).click()
  await expect(form(page)).toBeVisible()
}

/** Chosen again, a tooth is let go. */
async function choose(page: Page, ...codes: string[]): Promise<void> {
  for (const code of codes) {
    await form(page).getByRole('combobox', { name: 'Tooth' }).click()
    await page.keyboard.type(code)
    await page.keyboard.press('Enter')
  }
  await page.keyboard.press('Tab')
}

async function add(page: Page, name = 'Add to plan'): Promise<void> {
  await dialog(page).getByRole('button', { name, exact: true }).click()
  await expect(dialog(page)).toBeHidden()
}

test('several teeth become one item each, and the window says what a tooth already has', async ({ page }) => {
  await openRecord(page)
  await open(page)
  await choose(page, '46', '47', '48', '48')
  await expect(dialog(page)).toContainText('Add an item for 2 teeth')
  await expect(dialog(page).getByRole('button', { name: 'Add to plan' })).toBeDisabled()

  // Found by its words in any order, without accents.
  await find(page).fill('xoang i lon composite')
  await list(page).getByRole('button', { name: /DV00063/ }).click()
  await expect(form(page).locator('output')).toContainText('Each tooth is an item of its own.')
  await add(page, 'Add 2 items')

  await open(page)
  await expect(form(page)).not.toContainText('Already in the plan')
  await choose(page, '46')
  await expect(form(page)).toContainText(/Already in the plan: .*#46/)
  await dialog(page).getByRole('button', { name: 'Close', exact: true }).last().click()
  await expect(dialog(page)).toBeHidden()

  await tab(page, 'Plan').click()
  await expect(items(page)).toHaveCount(2)
  await expect(items(page).filter({ hasText: '#46' })).toContainText('DV00063')
  await expect(items(page).filter({ hasText: '#47' })).toContainText('DV00063')
})

test('a service on a jaw says which one, and one in pieces how many; each gives way to a tooth', async ({ page }) => {
  await openRecord(page)
  await open(page)
  await form(page).getByRole('button', { name: /^Dentures/ }).click()
  await list(page).getByRole('button', { name: /DV00133/ }).click()
  await expect(form(page).locator('output')).toContainText('Choose where.')
  const place = form(page).getByRole('group', { name: 'Where' })
  await place.getByRole('button', { name: 'lower jaw' }).click()
  await place.getByRole('button', { name: 'upper jaw' }).click()
  await add(page, 'Add 2 items')

  await open(page)
  await find(page).fill('dv00260')
  await page.keyboard.press('Enter')
  await form(page).getByLabel('Quantity').fill('2')
  await choose(page, '11')
  await expect(form(page).getByTestId('chosen-service')).toHaveCount(0)
  await choose(page, '11')
  await find(page).fill('dv00260')
  await page.keyboard.press('Enter')
  await add(page)

  await tab(page, 'Plan').click()
  await expect(items(page)).toHaveCount(3)
  await expect(items(page).filter({ hasText: 'lower jaw' })).toHaveCount(1)
  await expect(items(page).filter({ hasText: 'upper jaw' })).toHaveCount(1)
  await expect(items(page).first()).toContainText('In thêm phim, 2 pieces')
})

test('a bridge is one item, with the missing tooth as its pontic', async ({ page }) => {
  await openRecord(page, [{ toothCode: '25', conditionType: 'Extracted' }])
  await open(page)
  await choose(page, '24', '25', '26')
  await find(page).fill('dv00169')
  await page.keyboard.press('Enter')
  const roles = form(page).getByRole('group', { name: 'Abutment or pontic' })
  await expect(roles.getByRole('button')).toHaveText(['24 abutment', '25 pontic', '26 abutment'])
  await roles.getByRole('button', { name: /^26/ }).click()
  await expect(roles.getByRole('button', { name: '26 pontic' })).toBeVisible()
  await add(page)
  await tab(page, 'Plan').click()
  await expect(items(page)).toContainText('#24 abutment, 25 pontic, 26 pontic')
})

test('what suits the condition comes first, and one scaling is for every tooth with tartar or plaque', async ({ page }) => {
  await openRecord(page, [
    { toothCode: '16', surfaces: 'O', conditionType: 'Caries' }, { toothCode: '16', conditionType: 'Calculus' }, { toothCode: '16', conditionType: 'Plaque' }, { toothCode: '31', conditionType: 'Calculus' },
  ])
  const waiting = tab(page, 'Clinical record').locator('.k-count')
  await expect(waiting).toHaveText('4')
  await page.getByTestId('record-row').filter({ hasText: 'Răng sâu O' }).getByRole('button', { name: 'Add to plan' }).click()
  await expect(form(page).getByRole('button', { name: /^Suggested/ })).toHaveAttribute('aria-pressed', 'true')
  await list(page).getByRole('button', { name: /xoang I(?!I|V)/ }).first().click()
  await add(page)
  await expect(waiting).toHaveText('3')

  await open(page)
  await form(page).getByRole('button', { name: /^Scaling, gums/ }).click()
  await list(page).getByRole('button', { name: /DV00049/ }).click()
  await add(page)
  await expect(waiting).toHaveCount(0)
  await tab(page, 'Plan').click()
  await expect(items(page)).toHaveCount(2)
  await expect(items(page).first()).toContainText('For teeth 16, 31')
})

test('a service can be added to any condition on the record, and shows on its row', async ({ page }) => {
  await openRecord(page, [
    { toothCode: '47', surfaces: 'MO', conditionType: 'Filling' }, { toothCode: '46', conditionType: 'Missing' }, { toothCode: '24', conditionType: 'Crack', status: 'Monitoring' },
    { toothCode: '21', conditionType: 'Spaced' }, { toothCode: '36', surfaces: 'O', conditionType: 'Caries' },
  ])
  const waiting = tab(page, 'Clinical record').locator('.k-count')
  const row = (condition: string) => page.getByTestId('record-row').filter({ hasText: condition })
  const press = (condition: string) => row(condition).getByRole('button', { name: 'Add to plan' }).click()
  const group = form(page).locator('.k-svcgroups [aria-pressed="true"]')
  const close = async () => { await page.keyboard.press('Escape'); await expect(dialog(page)).toBeHidden() }
  await expect(page.getByTestId('record-row').getByRole('button', { name: 'Add to plan' })).toHaveCount(5)
  await expect(waiting).toHaveText('1')
  await expect(page.getByTestId('record-row').getByText('Not in any plan')).toHaveCount(1)

  // A filling that is fine: what is planned there is on its row at once, and it never counted as waiting.
  await press('Miếng trám MO')
  await expect(dialog(page)).toContainText('Add an item for tooth 47')
  await expect(group).toContainText('Fillings')
  await list(page).getByRole('button', { name: /DV00063/ }).click()
  await add(page)
  await expect(row('Miếng trám MO')).toContainText('Awaiting patient')
  await expect(row('Miếng trám MO').getByRole('button', { name: 'Add to plan' })).toHaveCount(0)
  await expect(waiting).toHaveText('1')

  await press('Mất răng')
  await expect(group).toContainText('Implant')
  await close()
  await press('Răng thưa')
  await expect(dialog(page)).toContainText('Add an item for tooth 21')
  await close()

  // One only watched: done, the work closes that line.
  await press('Nứt răng')
  await find(page).fill('dv00167')
  await page.keyboard.press('Enter')
  await add(page)
  await expect(row('Nứt răng')).toContainText('Watching')
  await expect(row('Nứt răng')).toContainText('Awaiting patient')
  await page.getByRole('group', { name: 'Tooth chart' }).getByRole('button', { name: /^Tooth 24/ }).first().click()
  const panel = page.locator('[data-tooth="24"]')
  const save = async (name: string) => { await dialog(page).locator('.ant-modal-footer').getByRole('button', { name }).click(); await expect(dialog(page)).toBeHidden() }
  await panel.getByRole('button', { name: 'Patient agrees' }).click()
  await save('Record agreement')
  await panel.getByRole('button', { name: 'Do now' }).click()
  await save('Start')
  await panel.getByRole('button', { name: 'Record result' }).click()
  await dialog(page).getByLabel('What was done').fill('Crown placed.')
  await save('Save and finish the item')
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(row('Nứt răng')).toContainText('Treated')
  await expect(row('Nứt răng').getByRole('button', { name: 'Add to plan' })).toHaveCount(0)
  // What it left says who made it, and has no button either.
  const crown = page.getByTestId('record-row').filter({ hasText: /^24\s*Mão sứ/ })
  await expect(crown).toContainText('Done')
  await expect(crown.getByRole('button', { name: 'Add to plan' })).toHaveCount(0)
})
