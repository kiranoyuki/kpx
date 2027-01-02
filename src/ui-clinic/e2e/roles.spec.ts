import { expect, test, type Page } from '@playwright/test'

/**
 * One login (`decisions.md`, 2026-12-22): the manager. The other roles are
 * names on the record, so an entry is made for a doctor, and nobody has to
 * become one to make it. The role dropdown (2026-12-25) only hides screens.
 */

test('whatever an older version stored, every request is the manager’s; signing out leaves two ways in', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kpx.actingUser', 'u-ast01'))
  const actors = new Set<string | undefined>()
  page.on('request', (r) => { if (r.url().includes('/api/clinic/')) actors.add(r.headers()['x-acting-user']) })

  await page.goto('/cashier')
  await expect(page.getByRole('heading', { name: 'Cashier', level: 1 })).toBeVisible()
  await page.waitForLoadState('networkidle')
  expect([...actors]).toEqual(['u-mgr01'])

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('link', { name: 'I am a patient' })).toBeVisible()
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await page.getByRole('button', { name: 'Enter the clinic' }).click()
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
})

test('the record book keeps both names: who did the work, and that the manager entered it', async ({ page, request }) => {
  const title = `Role check ${String(Date.now())}`
  const headers = { 'X-Acting-User': 'u-mgr01' }
  const forDoctor = await request.post('/api/clinic/plans', { headers, data: { personId: 'u-pat02', doctorId: 'st-doc04', title, paymentMode: 'PerSession', doneBy: 'u-doc04' } })
  expect(forDoctor.status()).toBe(201)
  // Nobody named is an entry like any other: a role never stops one.
  const forNobody = await request.post('/api/clinic/plans', { headers, data: { personId: 'u-pat02', doctorId: 'st-doc04', title: `${title} B`, paymentMode: 'PerSession' } })
  expect(forNobody.status()).toBe(201)

  const { id } = (await forDoctor.json()) as { id: string }
  await page.goto(`/plans/${id}`)
  await expect(page.getByTestId('ledger-entry')).toContainText('Lâm Thị Quỳnh')
  await page.goto(`/plans/${((await forNobody.json()) as { id: string }).id}`)
  await expect(page.getByTestId('ledger-entry')).toContainText('Nguyễn Thị Hương')
})

async function viewAs(page: Page, role: string): Promise<void> {
  await page.getByRole('combobox', { name: 'Viewing as' }).click()
  await page.locator('.ant-select-item-option').getByText(role, { exact: true }).click()
}
const MONEY = /\d\s?đ(?![\p{L}])/u
const places = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('link')

test('the receptionist sees Today and Appointments, and opens a patient and their invoices from a card', async ({ page }) => {
  await page.goto('/')
  await viewAs(page, 'Receptionist')
  await expect(places(page)).toHaveText([/^Today/, /^Appointments/, /^Lab/])

  await page.getByTestId('visit-card').getByRole('link', { name: 'Phạm Thị Ngọc' }).click()
  await expect(page.getByRole('heading', { name: 'Phạm Thị Ngọc', level: 1 })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Invoices' })).toBeVisible()
  // The list of patients is hidden from this role: the menu leads back to Today.
  await places(page).filter({ hasText: 'Today' }).click()
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible()

  await page.goto('/patients')
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible()
})

test('the doctor sees five places, and nowhere what a patient pays or owes', async ({ page }) => {
  await page.goto('/cashier')
  await viewAs(page, 'Doctor')
  await expect(page.getByRole('heading', { name: 'Patients', level: 1 })).toBeVisible()
  await expect(places(page)).toHaveText([/^Patients/, /^Appointments/, /^Lab/, /^Record book/, /^Health questions/])

  for (const path of ['/plans/tp-02/record', '/patients', '/patients/u-pat02', '/patients/u-pat03', '/calendar', '/questions']) {
    await page.goto(path)
    await expect(page.locator('.k-main h1')).toBeVisible()
    await page.waitForLoadState('networkidle')
    await expect(page.locator('.k-main')).not.toContainText(MONEY)
    await expect(page.getByRole('heading', { name: 'Invoices' })).toHaveCount(0)
  }

  // The record book says what a labo asks, and nothing that was paid, given back or held.
  await page.goto('/ledger')
  await expect(page.getByTestId('ledger-entry').first()).toBeVisible()
  await expect(page.getByTestId('ledger-entry').filter({ hasText: /Collected|Refunded|deposit/ })).toHaveCount(0)

  // What a service costs they do see (2027-01-02), on a plan and while adding one; not what the plan comes to.
  await page.goto('/plans/tp-01')
  await expect(page.getByTestId('plan-item').getByText(MONEY).first()).toBeVisible()
  await expect(page.locator('.k-main')).not.toContainText('Plan value')
  await expect(page.getByRole('heading', { name: 'Invoices' })).toHaveCount(0)
  await page.goto('/plans/tp-03/record/46')
  await page.locator('[data-tooth="46"]').getByRole('button', { name: /^Add/ }).first().click()
  const form = page.getByTestId('add-service')
  await form.getByRole('searchbox', { name: 'Find a service' }).fill('dv00065')
  await page.keyboard.press('Enter')
  await expect(form.getByTestId('chosen-service')).toContainText('xoang II')
  await expect(form.getByRole('button', { name: 'Add to plan' })).toBeEnabled()
  await page.keyboard.press('Escape')
  await page.goto('/plans/tp-03/record')
  await page.locator('.k-main').getByRole('button', { name: 'Add item', exact: true }).click()
  await form.getByRole('searchbox', { name: 'Find a service' }).fill('kham')
  await page.keyboard.press('Enter')
  await expect(form.getByTestId('chosen-service')).toContainText('Consultation')
  await expect(form).toContainText(MONEY)
})

test('the doctor opens a plan from the patient, and the way back is Patients', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('kpx.viewRole', 'Doctor'))
  // The list is hidden, by its address too.
  await page.goto('/plans')
  await expect(page).toHaveURL(/\/patients$/)

  await page.getByTestId('patient-row').locator('a[href="/plans/tp-02"]').click()
  await expect(page).toHaveURL(/\/plans\/tp-02$/)
  await expect(page.getByTestId('plan-track')).toBeVisible()
  await places(page).filter({ hasText: 'Patients' }).click()
  await expect(page.getByRole('heading', { name: 'Patients', level: 1 })).toBeVisible()
})
