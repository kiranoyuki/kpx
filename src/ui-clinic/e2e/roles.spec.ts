import { expect, test } from '@playwright/test'

import type { Page } from '@playwright/test'

/**
 * S14's demo gate in the browser: the mock-user switcher is role-aware. The
 * navigation is drawn from `GET /api/clinic/me`, so switching person changes
 * what is offered, and a page the role does not reach says so instead of
 * filling with 403s. The manager sees everything (decisions ruling 1); the
 * receptionist reaches the clinical record, where S13's trail records them.
 */

const nav = (page: Page) => page.getByRole('menu')

async function actAs(page: Page, name: string): Promise<void> {
  const switcher = page.getByTestId('mock-user-switcher')
  await switcher.getByRole('combobox').click()
  // Six seed staff fit in AntD's virtual list, so every option is rendered.
  await page.locator('.ant-select-item-option', { hasText: name }).click()
  await expect(switcher).toContainText(name)
}

test('switch role: the nav follows the role, and a page outside it is refused', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kpx.actingUser', localStorage.getItem('kpx.actingUser') ?? 'u-mgr01'))
  await page.goto('/')

  // The manager reaches every part of the clinic.
  await expect(nav(page).getByRole('menuitem', { name: 'Billing' })).toBeVisible()
  await expect(nav(page).getByRole('menuitem')).toHaveCount(15)

  // The assistant: chairs and the clinical record, but no billing.
  await actAs(page, 'Đỗ Văn Nam')
  await expect(nav(page).getByRole('menuitem', { name: 'Billing' })).toHaveCount(0)
  await expect(nav(page).getByRole('menuitem', { name: 'Chairs' })).toBeVisible()
  await expect(nav(page).getByRole('menuitem', { name: 'Clinical record' })).toBeVisible()

  // A bookmark to billing is refused plainly; the page makes no API call that would come back 403.
  const refused: string[] = []
  page.on('response', (r) => {
    if (r.url().includes('/api/') && r.status() === 403) refused.push(r.url())
  })
  await page.goto('/billing')
  await expect(page.getByText('Not part of your role')).toBeVisible()
  await expect(page.getByText('As Assistant you do not work in this part of the clinic.')).toBeVisible()
  expect(refused).toEqual([])

  // The accountant: billing and follow-ups, not the day sheet or the chairs.
  await actAs(page, 'Vũ Thị Lan')
  await expect(nav(page).getByRole('menuitem', { name: 'Billing' })).toBeVisible()
  await expect(nav(page).getByRole('menuitem', { name: 'Appointments' })).toHaveCount(0)
  await expect(nav(page).getByRole('menuitem', { name: 'Chairs' })).toHaveCount(0)
  await expect(page.getByText('Not part of your role')).toHaveCount(0)
})

test('the receptionist reaches the clinical record, and the trail is theirs to read', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kpx.actingUser', 'u-rec01'))
  await page.goto('/chart?person=u-pat03')
  await expect(nav(page).getByRole('menuitem', { name: 'Clinical record' })).toBeVisible()
  await expect(nav(page).getByRole('menuitem', { name: 'Billing' })).toBeVisible()
  // the first visit to /chart in a run compiles the page in the dev server
  await page.getByRole('button', { name: 'Clinical trail' }).click({ timeout: 20_000 })
  await expect(page.getByRole('dialog').getByTestId('trail-entry').first()).toBeVisible()
  await expect(page.getByRole('dialog')).toContainText('Phạm Thu Hà · Receptionist')
})
