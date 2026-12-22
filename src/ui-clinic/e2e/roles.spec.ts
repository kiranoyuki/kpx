import { expect, test } from '@playwright/test'

/**
 * One login (`decisions.md`, 2026-12-22): the manager. The other roles are
 * names on the record, so an entry is made for a doctor, and nobody has to
 * become one to make it.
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
  await expect(page.getByRole('link', { name: 'Patient' })).toBeVisible()
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await page.getByRole('button', { name: 'Clinic manager' }).click()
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
