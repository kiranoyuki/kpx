import { expect, test, type Page } from '@playwright/test'

/**
 * "Sửa": a condition written on the wrong tooth is corrected, what it said
 * before stays readable, and the plan asks about the work planned for it.
 * Each test registers its own patient, because the dev DB persists.
 */

const AS = { 'X-Acting-User': 'u-mgr01' }
const dialog = (page: Page) => page.getByRole('dialog')
/** The rows of the tooth being examined. */
const panel = (page: Page) => page.locator('[data-tooth].k-on')
const tooth = (page: Page, code: string) => page.getByRole('group', { name: 'Tooth chart' }).getByRole('button', { name: new RegExp(`^Tooth ${code}`) })
const items = (page: Page) => page.getByTestId('plan-item')
const check = (page: Page) => page.getByTestId('item-check')

async function post<T = { id: string }>(page: Page, path: string, data: object): Promise<T> {
  const answer = await page.request.post(`/api/clinic${path}`, { headers: AS, data })
  expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
  return (await answer.json()) as T
}

/** Decay on 16, with a filling planned for it that the patient agreed to. */
async function planned(page: Page): Promise<string> {
  const stamp = String(Date.now()).slice(-8)
  const { id } = await post(page, '/patients', { fullName: `Correct ${stamp}`, phone: `03${stamp}` })
  const { findings } = await post<{ findings: Array<{ id: string }> }>(page, `/patients/${id}/findings`, { findings: [{ toothCode: '16', surfaces: 'O', conditionType: 'Caries' }] })
  const plan = await post(page, '/plans', { personId: id, doctorId: 'st-doc01', title: 'Fillings', paymentMode: 'PerSession' })
  const item = await post(page, `/plans/${plan.id}/procedures`, { serviceCategoryId: 'sc-03', materialOptionId: 'mo-fill-std', teeth: [{ toothCode: '16', surfaces: 'O', addressesConditionId: findings[0]?.id }] })
  await post(page, `/plans/${plan.id}/acceptances`, { procedureIds: [item.id] })
  return plan.id
}

test('the wrong tooth is corrected, and the filling planned for it moves along', async ({ page }) => {
  const planId = await planned(page)
  await page.goto(`/plans/${planId}/record/16`)
  await panel(page).getByRole('button', { name: 'Correct', exact: true }).click()

  // Nothing to save until something differs.
  await expect(dialog(page)).toContainText('Recorded as: Răng sâu O.')
  await expect(dialog(page).locator('.k-condlist [aria-pressed="true"]')).toBeInViewport()
  await expect(dialog(page).getByRole('button', { name: 'Save to record' })).toBeDisabled()
  await dialog(page).getByRole('combobox', { name: 'Tooth' }).click()
  await page.keyboard.type('17')
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toContainText('The plan has Composite Filling')
  await dialog(page).getByRole('button', { name: 'Save to record' }).click()
  await expect(dialog(page)).toBeHidden()

  // The record is on 17 now, and says what it said before.
  await expect(page).toHaveURL(/\/record\/17$/)
  await expect(tooth(page, '16')).not.toHaveAccessibleName(/Răng sâu/)
  await expect(panel(page)).toContainText('Răng sâu O')
  await expect(panel(page).getByRole('link', { name: 'Check the service' })).toBeVisible()
  await expect(panel(page).getByTestId('earlier')).toContainText('corrected from: tooth 16, Răng sâu O')
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.getByTestId('record-entry').first()).toContainText('Corrected: tooth 17, Răng sâu O. Before: tooth 16, Răng sâu O')

  // The plan asks, and the patient is asked again about the other tooth.
  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Clinical record' }).locator('.k-count')).toHaveCount(0)
  await expect(check(page)).toContainText('corrected from tooth 16, Răng sâu O to tooth 17, Răng sâu O')
  await expect(check(page).getByRole('button', { name: 'Still suits' })).toHaveCount(0)
  await check(page).getByRole('button', { name: 'Move to tooth 17' }).click()
  await dialog(page).getByRole('button', { name: 'Move to tooth 17' }).click()
  await expect(dialog(page)).toBeHidden()
  await expect(check(page)).toHaveCount(0)
  await expect(items(page).filter({ hasText: '#17' }).getByRole('button', { name: 'Patient agrees' })).toBeVisible()
  await expect(items(page)).toHaveCount(1)
})

test('a filling can still suit, or give way to another service', async ({ page }) => {
  const planId = await planned(page)
  const correct = async (change: () => Promise<void>) => {
    await page.goto(`/plans/${planId}/record/16`)
    await panel(page).getByRole('button', { name: 'Correct', exact: true }).click()
    await change()
    await dialog(page).getByRole('button', { name: 'Save to record' }).click()
    await expect(dialog(page)).toBeHidden()
    await page.goto(`/plans/${planId}`)
    await expect(items(page)).toHaveCount(1)
  }

  // Only a note: nothing to ask about.
  await correct(() => dialog(page).getByLabel('Note').fill('Cold hurts'))
  await expect(check(page)).toHaveCount(0)

  await correct(() => dialog(page).getByRole('checkbox', { name: 'Tooth 16, distal surface' }).check())
  await expect(check(page).getByRole('button', { name: 'Do surfaces OD' })).toBeVisible()
  await check(page).getByRole('button', { name: 'Still suits' }).click()
  await expect(check(page)).toHaveCount(0)

  await correct(() => dialog(page).getByRole('button', { name: /Gãy răng$/ }).click())
  await check(page).getByRole('button', { name: 'Change the service' }).click()
  await expect(dialog(page).getByRole('button', { name: 'Another service instead' })).toHaveAttribute('aria-pressed', 'true')
  await dialog(page).getByRole('button', { name: 'Other', exact: true }).click()
  await dialog(page).getByLabel('Say why').fill('Broken, not decayed')
  await dialog(page).locator('.ant-modal-footer .ant-btn-dangerous').click()

  // The window for another one opens on the record, once.
  await expect(page).toHaveURL(new RegExp(`/plans/${planId}/record/16$`))
  await expect(dialog(page)).toContainText('Add an item for tooth 16')
  const form = page.getByTestId('add-service')
  await expect(form).toContainText('Gãy răng')
  await expect(form.getByRole('button', { name: /^Suggested/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(form.getByRole('group', { name: 'Service', exact: true }).getByRole('button').first()).toContainText('Phục hồi thân răng')
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeHidden()
  await page.reload()
  await expect(panel(page)).toContainText('Gãy răng')
  await expect(dialog(page)).toHaveCount(0)
})
