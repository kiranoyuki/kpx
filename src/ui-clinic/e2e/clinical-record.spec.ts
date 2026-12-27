import { expect, test, type Page } from '@playwright/test'

/**
 * The clinical record inside a treatment plan: a condition on a tooth becomes
 * an item, and doing the item changes the tooth, all without leaving the plan.
 * Each test registers its own patient, because the dev DB persists.
 */

const AS = { 'X-Acting-User': 'u-mgr01' }
const dialog = (page: Page) => page.getByRole('dialog')
const main = (page: Page) => page.getByRole('main')
const tooth = (page: Page, code: string) => page.getByRole('group', { name: 'Tooth chart' }).getByRole('button', { name: new RegExp(`^Tooth ${code}`) })

async function save(page: Page, name: string): Promise<void> {
  await dialog(page).getByRole('button', { name, exact: true }).click()
  await expect(dialog(page)).toBeHidden()
}

async function post<T = { id: string }>(page: Page, path: string, data: object): Promise<T> {
  const answer = await page.request.post(`/api/clinic${path}`, { headers: AS, data })
  expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
  return (await answer.json()) as T
}

async function patient(page: Page): Promise<string> {
  const stamp = String(Date.now()).slice(-8)
  return (await post(page, '/patients', { fullName: `Record ${stamp}`, phone: `09${stamp}` })).id
}

async function runningPlan(page: Page, personId: string): Promise<string> {
  const plan = await post(page, '/plans', { personId, doctorId: 'st-doc01', title: 'Checked teeth', paymentMode: 'PerSession' })
  const item = await post(page, `/plans/${plan.id}/procedures`, { serviceCategoryId: 'sc-01' })
  await post(page, `/plans/${plan.id}/acceptances`, { procedureIds: [item.id] })
  return plan.id
}

test('a condition recorded in the plan becomes an item, and doing it changes the tooth', async ({ page }) => {
  const planId = await runningPlan(page, await patient(page))
  await page.goto(`/plans/${planId}`)
  await page.getByRole('link', { name: 'Clinical record' }).click()

  // Record it: the surfaces are pressed, not typed.
  await tooth(page, '26').click()
  await expect(page).toHaveURL(new RegExp(`/plans/${planId}/record/26$`))
  // Found without its accents.
  await page.getByRole('searchbox', { name: 'Find a condition' }).fill('sau rang s2')
  await main(page).getByRole('button', { name: /Sâu răng S2$/ }).click()
  await main(page).getByRole('button', { name: 'Tooth 26, occlusal surface' }).click()
  await main(page).getByRole('button', { name: 'Tooth 26, mesial surface' }).click()
  await page.locator('.k-armed .ant-segmented-item', { hasText: '1' }).click()
  await page.getByRole('button', { name: 'Save to record (conditions: 1, teeth: 1)' }).click()
  await expect(page.getByTestId('exam-line')).toHaveCount(0)
  await expect(tooth(page, '26')).toHaveAccessibleName('Tooth 26, Sâu răng S2 MO, class 1')

  // The plan says it is not covered, and still leads back to the tooth's record.
  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await expect(page.getByTestId('unplanned')).toContainText('1 recorded condition is not in the plan yet')
  await expect(page.getByTestId('unplanned-row')).toHaveText(/^26Sâu răng S2 MO, class 1/)
  await main(page).getByRole('button', { name: 'Choose tooth 26' }).click()
  await page.getByRole('link', { name: 'See the record' }).click()

  // Into the plan without leaving the record: fillings for that cavity come first.
  const panel = page.getByTestId('tooth-panel')
  await expect(panel.getByRole('button', { name: 'Add item' })).toHaveCount(0) // one button to one window
  await panel.getByRole('button', { name: 'Add to plan' }).click()
  await expect(dialog(page)).toContainText('Add an item for tooth 26')
  await expect(page.getByTestId('new-plan')).toHaveCount(0)
  await expect(dialog(page).getByRole('button', { name: /^Suggested/ })).toHaveAttribute('aria-pressed', 'true')
  await dialog(page).getByRole('button', { name: /xoang II Lớn DV00065/ }).click()
  await save(page, 'Add to plan')
  await expect(page).toHaveURL(new RegExp(`/plans/${planId}/record/26$`))
  await expect(tooth(page, '26')).toHaveAccessibleName('Tooth 26, Sâu răng S2 MO, class 1, in this plan')
  await expect(panel.getByRole('button', { name: 'Add item' })).toBeVisible()

  // Worked from the record.
  await panel.getByRole('button', { name: 'Patient agrees' }).click()
  await save(page, 'Record agreement')
  await panel.getByRole('button', { name: 'Do now' }).click()
  await save(page, 'Start')
  await panel.getByRole('button', { name: 'Record result' }).click()
  await dialog(page).getByLabel('What was done').fill('Shade A2.')
  await save(page, 'Save and finish the item')

  await expect(tooth(page, '26')).toHaveAccessibleName('Tooth 26, Đã trám ở PK MO, in this plan')
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.getByTestId('record-row').filter({ hasText: 'Sâu răng S2 MO' })).toContainText('Treated')
  const session = page.getByTestId('session-done')
  await expect(session).toContainText('bằng Composite xoang II Lớn, #26')
  await expect(session).toContainText('Shade A2.')

  // Its note is corrected, and what it used is recorded beside it.
  await session.getByRole('button', { name: 'Edit note' }).click()
  await dialog(page).getByLabel('What was done').fill('Shade A3.')
  await dialog(page).getByLabel('Why it changes').fill('Misread')
  await save(page, 'Save new note')
  await expect(session).toContainText('Shade A3. Corrected')
  await session.getByRole('button', { name: 'Record material' }).click()
  await dialog(page).getByLabel('Material').click()
  await page.keyboard.type('Lidocaine')
  await page.keyboard.press('Enter')
  await save(page, 'Record material')
  await expect(session).toContainText(/Materials: 1 .*Lidocaine/)
  await expect(page.getByTestId('record-entry').first()).toContainText('Corrected: Điều trị sâu ngà răng phục hồi bằng Composite xoang II Lớn, #26')
})

test('a mistake leaves the chart but stays on the record', async ({ page }) => {
  const personId = await patient(page)
  await post(page, `/patients/${personId}/findings`, { findings: [{ toothCode: '75', surfaces: 'O', conditionType: 'Caries' }] })
  await page.goto(`/plans/${await runningPlan(page, personId)}/record`)
  // A milk tooth with something on it is never hidden.
  await expect(tooth(page, '75')).toHaveAccessibleName('Tooth 75, Răng sâu O')

  await tooth(page, '75').click()
  await page.getByTestId('tooth-panel').getByRole('button', { name: 'Mistake' }).click()
  await dialog(page).getByLabel('What was wrong').fill('It was 74')
  await save(page, 'Mark as a mistake')
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.getByTestId('record-row')).toHaveCount(0)
  await expect(page.getByTestId('record-entry').first()).toContainText('Reason: It was 74')
  await main(page).getByRole('button', { name: 'Show 1 marked as mistakes' }).click()
  await expect(page.getByTestId('record-row')).toContainText('Răng sâu O')
})

test('the patient page lists the record and opens it where it is worked on', async ({ page }) => {
  const personId = await patient(page)
  await post(page, `/patients/${personId}/findings`, { findings: [{ toothCode: '36', surfaces: 'O', conditionType: 'Caries' }] })

  // No open plan: the record has a page of its own, and the first plan is made there.
  await page.goto(`/patients/${personId}`)
  await expect(page.getByRole('button', { name: 'Book', exact: true })).toBeVisible()
  await expect(page.getByTestId('finding')).toContainText('Not in any plan')
  await page.getByRole('link', { name: 'Open record' }).click()
  await expect(page).toHaveURL(new RegExp(`/patients/${personId}/record$`))
  await expect(tooth(page, '36')).toBeVisible()
  await expect(main(page).getByRole('button', { name: 'Add to plan' }).first()).toBeVisible()

  // With one, both the button and the tooth lead into it.
  const planId = await runningPlan(page, personId)
  await page.goto(`/patients/${personId}/record/36`)
  await expect(page).toHaveURL(new RegExp(`/plans/${planId}/record/36$`))
  await page.goto(`/patients/${personId}`)
  await expect(page.getByRole('link', { name: 'Open record' })).toHaveAttribute('href', `/plans/${planId}/record`)
  await page.getByRole('link', { name: '36', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/plans/${planId}/record/36$`))
  await expect(main(page).getByRole('button', { name: 'Add to plan' }).first()).toBeVisible()
})

test('the first service makes the plan, and the next ones join it', async ({ page }) => {
  const personId = await patient(page)
  await post(page, `/patients/${personId}/findings`, { doneBy: 'u-doc04', findings: [{ toothCode: '45', conditionType: 'RetainedRoot' }, { toothCode: '16', conditionType: 'Crack' }] })
  const newPlan = page.getByRole('button', { name: 'New plan' })

  // Nothing to open a plan with, and no plan's tabs, before there is one.
  await page.goto(`/patients/${personId}`)
  await expect(page.getByTestId('finding')).toHaveCount(2)
  await expect(newPlan).toHaveCount(0)
  await page.getByRole('link', { name: 'Open record' }).click()
  await expect(page.getByText('Adding the first item creates one.')).toBeVisible()
  await expect(newPlan).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Plan', exact: true })).toHaveCount(0)

  // Another tooth can join in the window; closing it saves nothing.
  const row = (code: string) => page.getByTestId('record-row').filter({ has: page.getByRole('button', { name: code, exact: true }) })
  await row('45').getByRole('button', { name: 'Add to plan' }).click()
  await dialog(page).getByRole('combobox', { name: 'Tooth' }).click()
  await page.keyboard.type('46')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(dialog(page)).toContainText('Add an item for 2 teeth')
  await dialog(page).getByRole('button', { name: 'Close', exact: true }).last().click()
  await expect(dialog(page)).toBeHidden()
  await expect(page).toHaveURL(new RegExp(`/patients/${personId}/record$`))

  // The plan is led by who found it, and needs a name.
  await row('45').getByRole('button', { name: 'Add to plan' }).click()
  await dialog(page).getByTestId('add-service').getByRole('button', { name: /DV\d+/ }).first().click()
  const plan = page.getByTestId('new-plan')
  await expect(plan).toContainText(/Treatment \d\d\/\d\d\/\d{4}, led by Lâm Thị Quỳnh, paid per session/)
  await plan.getByRole('button', { name: 'Change' }).click()
  await plan.getByLabel('Plan name').fill(' ')
  await expect(dialog(page).getByRole('button', { name: 'Add to plan' })).toBeDisabled()
  await plan.getByLabel('Plan name').fill('Two bad teeth')
  const scrolled = () => page.evaluate<number>('window.scrollY')
  const before = await scrolled()
  expect(before).toBeGreaterThan(100)
  await save(page, 'Add to plan')

  // The record is where it was, now inside the plan.
  await expect(page).toHaveURL(/\/plans\/[^/]+\/record$/)
  expect(Math.abs((await scrolled()) - before)).toBeLessThan(100)
  const url = page.url()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Two bad teeth')
  await expect(page.getByRole('link', { name: 'Plan', exact: true })).toBeVisible()
  await expect(row('45').getByRole('button', { name: 'Add to plan' })).toHaveCount(0)

  // A film treats nothing: the window says the condition stays, and it does.
  await row('16').getByRole('button', { name: 'Add to plan' }).click()
  await expect(plan).toHaveCount(0)
  await dialog(page).getByRole('checkbox', { name: /^Show services/ }).check()
  await dialog(page).getByRole('button', { name: /^X-rays/ }).click()
  await dialog(page).getByRole('group', { name: 'Service', exact: true }).getByRole('button').first().click()
  await expect(dialog(page)).toContainText('This service does not treat “')
  await save(page, 'Add to plan')
  await expect(row('16').getByRole('button', { name: 'Add to plan' })).toBeVisible()
  expect(page.url()).toBe(url)

  const { plans } = (await (await page.request.get(`/api/clinic/patients/${personId}/plans`, { headers: AS })).json()) as { plans: unknown[] }
  expect(plans).toHaveLength(1)
  await page.goto(`/patients/${personId}`)
  await expect(newPlan).toBeVisible()
})

test('the window is for the condition it was opened beside, and nothing takes it away', async ({ page }) => {
  const personId = await patient(page)
  // Both need a filling, each its own.
  await post(page, `/patients/${personId}/findings`, { doneBy: 'u-doc01', findings: [{ toothCode: '36', surfaces: 'O', conditionType: 'Caries' }] })
  await post(page, `/patients/${personId}/findings`, { doneBy: 'u-doc04', findings: [{ toothCode: '36', surfaces: 'B', conditionType: 'Chipped' }] })
  await page.goto(`/patients/${personId}/record`)
  const row = (condition: string) => page.getByTestId('record-row').filter({ hasText: condition })

  // Whoever found it leads the plan.
  await row('Răng sâu O').getByRole('button', { name: 'Add to plan' }).click()
  await expect(page.getByTestId('new-plan')).toContainText('led by Trần Văn Minh')
  await page.keyboard.press('Escape')
  await row('Mẻ răng B').getByRole('button', { name: 'Add to plan' }).click()
  await expect(page.getByTestId('new-plan')).toContainText('led by Lâm Thị Quỳnh')

  // Somebody opens a plan meanwhile: the window stays, and its service goes there.
  const { id } = await post(page, '/plans', { personId, doctorId: 'st-doc01', title: 'Opened meanwhile', paymentMode: 'PerSession' })
  const seen = page.waitForResponse(new RegExp(`/patients/${personId}/plans$`))
  await page.evaluate("window.dispatchEvent(new Event('visibilitychange'))")
  await seen
  await dialog(page).getByRole('group', { name: 'Service', exact: true }).getByRole('button').first().click()

  // Nor does it close while it saves.
  await page.route('**/procedure-batches', async (route) => { await page.keyboard.press('Escape'); await expect(dialog(page)).toBeVisible(); await route.continue() })
  await save(page, 'Add to plan')
  await expect(page).toHaveURL(new RegExp(`/plans/${id}/record$`))
  await expect(row('Mẻ răng B').getByRole('button', { name: 'Add to plan' })).toHaveCount(0)
  await expect(row('Răng sâu O').getByRole('button', { name: 'Add to plan' })).toBeVisible()
})
