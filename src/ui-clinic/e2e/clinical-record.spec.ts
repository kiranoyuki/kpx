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

  // Record it: the surfaces are ticked, not typed.
  await tooth(page, '26').click()
  await expect(page).toHaveURL(new RegExp(`/plans/${planId}/record/26$`))
  await main(page).getByRole('button', { name: 'Record condition' }).click()
  await dialog(page).getByLabel('Condition').click()
  // Found without its accents.
  await page.keyboard.type('rang sau')
  await page.keyboard.press('Enter')
  await dialog(page).getByRole('checkbox', { name: /Occlusal/ }).check()
  await dialog(page).getByRole('checkbox', { name: /Mesial/ }).check()
  await dialog(page).getByLabel('How deep the decay is').click()
  await page.keyboard.type('S2')
  await page.keyboard.press('Enter')
  await dialog(page).getByLabel('Class').click()
  await page.keyboard.type('1')
  await page.keyboard.press('Enter')
  await save(page, 'Save to record')
  await expect(tooth(page, '26')).toHaveAccessibleName('Tooth 26, Răng sâu S2 MO, class 1')

  // The plan says it is not covered, and still leads back to the tooth's record.
  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await expect(page.getByTestId('unplanned')).toContainText('Tooth 26, Răng sâu S2 MO, class 1. Not in any plan yet.')
  await main(page).getByRole('button', { name: 'Choose tooth 26' }).click()
  await page.getByRole('link', { name: 'See the record' }).click()

  // Into the plan, with the service, tooth and surfaces filled in, and priced.
  const panel = page.getByTestId('tooth-panel')
  await panel.getByRole('button', { name: 'Add to plan' }).click()
  await expect(dialog(page)).toContainText('Composite Filling')
  await expect(dialog(page)).toContainText('Add an item for tooth 26')
  await expect(dialog(page).getByRole('checkbox', { name: /Mesial/ })).toBeChecked()
  await expect(dialog(page).getByRole('checkbox', { name: /Occlusal/ })).toBeChecked()
  await expect(dialog(page).locator('output')).toContainText('(2 ×')
  await save(page, 'Add to plan')
  await expect(page.getByText('Not in any plan')).toHaveCount(0)
  await expect(tooth(page, '26')).toHaveAccessibleName('Tooth 26, Răng sâu S2 MO, class 1, in this plan')

  // Worked from the record.
  await panel.getByRole('button', { name: 'Patient agrees' }).click()
  await save(page, 'Record agreement')
  await panel.getByRole('button', { name: 'Do now' }).click()
  await save(page, 'Start')
  await panel.getByRole('button', { name: 'Record result' }).click()
  await dialog(page).getByLabel('What was done').fill('Shade A2.')
  await save(page, 'Save and finish the item')

  await expect(tooth(page, '26')).toHaveAccessibleName('Tooth 26, Miếng trám MO, in this plan')
  await expect(page.getByTestId('record-row').filter({ hasText: 'Răng sâu S2 MO' })).toContainText('Treated')
  const session = page.getByTestId('session-done')
  await expect(session).toContainText('Composite Filling, Standard composite, #26')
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
  await expect(page.getByTestId('record-entry').first()).toContainText('Corrected: Composite Filling, Standard composite, #26')
})

test('a mistake leaves the chart but stays on the record', async ({ page }) => {
  const personId = await patient(page)
  await post(page, `/patients/${personId}/findings`, { findings: [{ toothCode: '75', surfaces: 'O', conditionType: 'Caries' }] })
  await page.goto(`/plans/${await runningPlan(page, personId)}/record`)
  // A milk tooth with something on it is never hidden.
  await expect(tooth(page, '75')).toHaveAccessibleName('Tooth 75, Răng sâu O')

  await page.getByTestId('tooth-panel').getByRole('button', { name: 'Mistake' }).click()
  await dialog(page).getByLabel('What was wrong').fill('It was 74')
  await save(page, 'Mark as a mistake')
  await expect(page.getByTestId('record-row')).toHaveCount(0)
  await expect(page.getByTestId('record-entry').first()).toContainText('Reason: It was 74')
  await main(page).getByRole('button', { name: 'Show 1 marked as mistakes' }).click()
  await expect(page.getByTestId('record-row')).toContainText('Răng sâu O')
})

test('the patient page lists the record and opens it where it is worked on', async ({ page }) => {
  const personId = await patient(page)
  await post(page, `/patients/${personId}/findings`, { findings: [{ toothCode: '36', surfaces: 'O', conditionType: 'Caries' }] })

  // No open plan: the record has a page of its own, with nothing to add to.
  await page.goto(`/patients/${personId}`)
  await expect(page.getByTestId('finding')).toContainText('Not in any plan')
  await page.getByRole('link', { name: 'Open record' }).click()
  await expect(page).toHaveURL(new RegExp(`/patients/${personId}/record$`))
  await expect(tooth(page, '36')).toBeVisible()
  await expect(main(page).getByRole('button', { name: 'Add to plan' })).toHaveCount(0)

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
