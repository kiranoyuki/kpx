import { expect, test } from '@playwright/test'

import type { Page } from '@playwright/test'

/**
 * Dịch vụ điều trị: the manager records every step, and the patient's
 * first yes starts the plan (`decisions.md`, 2026-12-23). Each run opens its own plan, because the dev
 * DB persists.
 */

const dialog = (page: Page) => page.getByRole('dialog')
const button = (page: Page, name: string) => page.getByRole('main').getByRole('button', { name, exact: true })
const here = (page: Page) => page.getByTestId('plan-track').locator('[aria-current=step]')

async function choose(page: Page, label: string, option: string): Promise<void> {
  await dialog(page).getByLabel(label, { exact: true }).click()
  await page.keyboard.type(option)
  await page.keyboard.press('Enter')
}

async function save(page: Page, name: string): Promise<void> {
  await dialog(page).getByRole('button', { name, exact: true }).click()
  await expect(dialog(page)).toBeHidden()
}

async function newPlan(page: Page, patient: string, title: string, services: readonly string[]): Promise<void> {
  await page.goto('/plans')
  await button(page, 'New plan').click()
  await choose(page, 'Patient', patient)
  await dialog(page).getByLabel('Plan name').fill(title)
  await save(page, 'Create plan')
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
  // None of these is on a tooth: they are added on the record all the same.
  await page.getByRole('main').locator('.k-empty').getByRole('link', { name: 'Clinical record' }).click()
  for (const service of services) {
    await button(page, 'Add item').click()
    await dialog(page).getByRole('searchbox', { name: 'Find a service' }).fill(service)
    await page.keyboard.press('Enter')
    await save(page, 'Add to plan')
  }
  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  for (const service of services) await expect(page.getByTestId('plan-item').filter({ hasText: service })).toBeVisible()
  await expect(page.getByTestId('plan-item')).toHaveCount(services.length)
}

test('one plan from the first item to completed: the patient agreeing is what starts it', async ({ page }) => {
  await newPlan(page, 'Phạm Thị Ngọc', `Hygiene ${String(Date.now())}`, ['DV00049', 'Consultation'])
  // The latest is on top: the consultation, then the cleaning.
  const item = page.getByTestId('plan-item')
  await expect(here(page)).toContainText('Awaiting patient')
  await expect(page.getByTestId('plan-track').locator('li')).toHaveCount(3)

  await button(page, 'Patient agrees to all 2').click()
  await save(page, 'Record agreement')
  await expect(here(page)).toContainText('In treatment')
  await expect(button(page, 'Complete the plan')).toBeDisabled()

  await item.first().getByRole('button', { name: 'Do now' }).click()
  await save(page, 'Start')
  await item.first().getByRole('button', { name: 'Record result' }).click()
  await dialog(page).getByLabel('What was done').fill('Examined; cleaning next.')
  await save(page, 'Save and finish the item')
  await expect(item.first()).toContainText('Done')

  await item.nth(1).getByRole('button', { name: 'Delete' }).click()
  await dialog(page).getByRole('button', { name: 'Other', exact: true }).click()
  await dialog(page).getByLabel('Say why').fill('Cleaned elsewhere last month')
  await save(page, 'Delete')
  await expect(item).toHaveCount(1)

  await button(page, 'Create invoice').click()
  await save(page, 'Create invoice')
  await button(page, 'Collect').click()
  await save(page, 'Collect')
  await expect(page.getByTestId('invoice-row')).toContainText('Settled')

  await button(page, 'Complete the plan').click()
  await save(page, 'Complete')
  await expect(here(page)).toContainText('Completed')
  // Finished work is never deleted.
  await expect(item).toHaveCount(1)
  await expect(button(page, 'Delete')).toHaveCount(0)
})

test('a refused item is offered again, and a cancelled plan says why', async ({ page }) => {
  await newPlan(page, 'Nguyễn Thị Lan Anh', `Second thoughts ${String(Date.now())}`, ['DV00049'])
  const item = page.getByTestId('plan-item')

  await item.getByRole('button', { name: 'Patient declines' }).click()
  await dialog(page).getByLabel("Patient's reason").fill('Wants to think')
  await save(page, 'Record refusal')
  await item.getByRole('button', { name: 'Propose again' }).click()
  await save(page, 'Propose again')
  await expect(item.getByRole('button', { name: 'Patient agrees' })).toBeVisible()

  await button(page, 'Cancel plan').click()
  await dialog(page).getByLabel('Reason').fill('Moved to another city')
  await save(page, 'Cancel plan')
  await expect(page.getByRole('main')).toContainText('Moved to another city')
  await expect(page.getByTestId('plan-track')).toHaveCount(0)
})

test('removing an invoiced item takes it off the invoice, and says so first', async ({ page }) => {
  const headers = { 'X-Acting-User': 'u-mgr01' }
  const post = async (path: string, data: object) => (await (await page.request.post(`/api/clinic${path}`, { headers: { ...headers, 'Idempotency-Key': `${path}-e2e` }, data })).json()) as { id: string }
  const plan = await post('/plans', { personId: 'u-pat02', doctorId: 'st-doc04', title: `Up front ${String(Date.now())}`, paymentMode: 'Upfront' })
  const procedureIds: string[] = []
  for (const serviceCategoryId of ['sc-01', 'sc-02']) procedureIds.push((await post(`/plans/${plan.id}/procedures`, { serviceCategoryId })).id)
  await post(`/plans/${plan.id}/acceptances`, { procedureIds })

  await page.goto(`/plans/${plan.id}`)
  await button(page, 'Create invoice').click()
  await save(page, 'Create invoice')
  await expect(page.getByTestId('invoice-row')).toContainText('770.000')
  await button(page, 'Collect').click()
  await save(page, 'Collect')

  await page.getByTestId('plan-item').filter({ hasText: 'Scaling' }).getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByTestId('removal')).toContainText('To give back to the patient: 550.000')
  await dialog(page).getByRole('button', { name: 'The patient changed their mind' }).click()
  await save(page, 'Delete')
  await expect(page.getByTestId('invoice-row')).toContainText('220.000')
  await expect(page.getByTestId('invoice-row')).toContainText('-550.000')

  // The button at the end of the row is not cut off by the edge of its table.
  const refund = await button(page, 'Refund').boundingBox()
  const table = await page.locator('.k-scroll').filter({ has: page.getByTestId('invoice-row') }).boundingBox()
  expect((refund?.x ?? Infinity) + (refund?.width ?? 0)).toBeLessThanOrEqual((table?.x ?? 0) + (table?.width ?? 0))
  await button(page, 'Refund').click()
  await save(page, 'Refund')
  await expect(page.getByTestId('invoice-row')).toContainText('Settled')
})
