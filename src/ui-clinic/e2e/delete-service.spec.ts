import { expect, test, type Page } from '@playwright/test'

/**
 * The plan's own tab: services are decided on, worked and deleted there, and
 * another is added under the last (`decisions.md`, 2026-12-27 and 2026-12-31).
 */

const AS = { 'X-Acting-User': 'u-mgr01' }
const dialog = (page: Page) => page.getByRole('dialog')
const items = (page: Page) => page.getByTestId('plan-item')
const history = (page: Page) => page.getByTestId('ledger-entry')

async function post<T = { id: string }>(page: Page, path: string, data: object): Promise<T> {
  const answer = await page.request.post(`/api/clinic${path}`, { headers: AS, data })
  expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
  return (await answer.json()) as T
}

/** Decay on 16 with a filling for it, and a consultation, which is on no tooth. */
async function openPlan(page: Page): Promise<{ planId: string; name: string }> {
  const stamp = String(Date.now()).slice(-8)
  const name = `Delete ${stamp}`
  const { id } = await post(page, '/patients', { fullName: name, phone: `05${stamp}` })
  const { findings } = await post<{ findings: Array<{ id: string }> }>(page, `/patients/${id}/findings`, { findings: [{ toothCode: '16', surfaces: 'O', conditionType: 'Caries' }] })
  const plan = await post(page, '/plans', { personId: id, doctorId: 'st-doc01', title: 'Two services', paymentMode: 'PerSession' })
  await post(page, `/plans/${plan.id}/procedures`, { serviceCategoryId: 'sc-03', materialOptionId: 'mo-fill-std', teeth: [{ toothCode: '16', surfaces: 'O', addressesConditionIds: [findings[0]?.id] }] })
  await post(page, `/plans/${plan.id}/procedures`, { serviceCategoryId: 'sc-01' })
  await page.goto(`/plans/${plan.id}`)
  await expect(items(page)).toHaveCount(2)
  return { planId: plan.id, name }
}

test('a service is deleted with one press for the reason, and its tooth waits again on the record', async ({ page }) => {
  const { planId, name } = await openPlan(page)
  // One button adds, in a window: the chart and the clinic's list are not on the tab itself.
  await expect(page.getByRole('group', { name: 'Tooth chart' })).toHaveCount(0)
  await expect(page.getByRole('searchbox', { name: 'Find a service' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Add/ })).toHaveText(['+Add item'])

  const remove = (service: string) => items(page).filter({ hasText: service }).getByRole('button', { name: 'Delete' }).click()
  const ok = () => dialog(page).locator('.ant-modal-footer').getByRole('button', { name: 'Delete' }).click()
  await remove('Composite Filling')
  await expect(dialog(page)).toContainText('will say “Not in any plan” again: 16')
  await ok()
  await expect(dialog(page)).toContainText('This cannot be blank.')
  await dialog(page).getByRole('button', { name: 'Added by mistake' }).click()
  await expect(dialog(page)).not.toContainText('This cannot be blank.')
  await ok()
  await expect(dialog(page)).toBeHidden()
  await expect(items(page)).toHaveCount(1)
  await expect(items(page)).toContainText('Consultation')
  await expect(history(page).first()).toContainText('Deleted Composite Filling')
  await expect(history(page).first()).toContainText('Reason: Added by mistake')
  await expect(history(page).first()).toContainText('Trần Văn Minh')

  // The patient's change of mind is the patient's.
  await remove('Consultation')
  await expect(dialog(page)).not.toContainText('Not in any plan')
  await dialog(page).getByRole('button', { name: 'The patient changed their mind' }).click()
  await ok()
  await expect(dialog(page)).toBeHidden()
  await expect(history(page).first()).toContainText(name)

  // Empty, the tab says where services are added.
  await expect(page.getByRole('main')).toContainText(/No items yet\. Add on record \d\d\/\d{4}/)
  await page.getByRole('main').locator('.k-empty').getByRole('link', { name: /^Add on record/ }).click()
  await expect(page).toHaveURL(new RegExp(`/plans/${planId}/record$`))
  await expect(page.getByTestId('record-row')).toContainText('Not in any plan')
  await expect(page.getByTestId('record-row').getByRole('button', { name: 'Add to plan' })).toBeVisible()
  await page.goto(`/plans/${planId}/record/16`)
  await expect(page.locator('[data-tooth="16"]')).toContainText('Not in any plan')
})

test('a cancelled plan still shows the services it had, and the next service opens a new plan', async ({ page }) => {
  const { planId, name } = await openPlan(page)
  // Seen first, so that the page has the plan at hand as an open one.
  await page.getByRole('link', { name }).click()
  await expect(page.getByTestId('plan-row')).toHaveCount(1)
  await page.goBack()
  await post(page, `/plans/${planId}/acceptances`, { procedureIds: ((await (await page.request.get(`/api/clinic/plans/${planId}`, { headers: AS })).json()) as { procedures: Array<{ id: string }> }).procedures.map((i) => i.id) })
  await page.getByRole('button', { name: 'Cancel plan' }).click()
  await dialog(page).getByLabel('Reason').fill('Moved away')
  await dialog(page).locator('.ant-modal-footer').getByRole('button', { name: 'Cancel plan' }).click()
  await expect(dialog(page)).toBeHidden()
  await expect(items(page)).toHaveCount(2)
  await expect(items(page).first()).toContainText('Not done')
  await expect(page.getByRole('main').getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0)

  // The record is the patient's own now, with everything to add from: beside the condition, and on its tooth.
  await page.getByRole('link', { name: 'Clinical record' }).click()
  await expect(page).toHaveURL(/\/patients\/[^/]+\/record$/)
  await expect(page.getByTestId('record-plan')).toHaveText(/^Two services.*Cancelled$/)
  const row = page.getByTestId('record-row').filter({ hasText: 'Răng sâu O' })
  await expect(row.getByRole('button', { name: 'Add a service', exact: true })).toBeVisible()
  await page.goto(`/plans/${planId}/record/16`)
  await expect(page).toHaveURL(/\/patients\/[^/]+\/record\/16$/)
  await expect(page.getByRole('heading', { name: 'Tooth 16', exact: true })).toBeVisible()
  await row.getByRole('button', { name: 'Add a service', exact: true }).click()
  await row.getByRole('button', { name: 'Several teeth, sessions, or a note…' }).click()
  await expect(page.getByTestId('new-plan')).toBeVisible()
  await page.getByTestId('add-service').getByRole('group', { name: 'Service', exact: true }).getByRole('button').first().click()
  await dialog(page).getByRole('button', { name: 'Add to plan' }).click()
  await expect(dialog(page)).toBeHidden()
  await page.getByRole('button', { name: 'Close', exact: true }).click()

  // From then on the patient's record works in the new plan, also when come to from the old one.
  await expect(page.getByTestId('record-plan')).toHaveCount(2)
  const fresh = page.url()
  await page.goto(`/plans/${planId}`)
  await expect(items(page)).toHaveCount(2)
  await page.getByRole('link', { name: 'Clinical record' }).click()
  await expect(page).toHaveURL(fresh)
  await expect(row).toBeVisible()
  await expect(page.getByTestId('record-plan')).toHaveCount(2)
})
