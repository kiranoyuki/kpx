import { expect, test } from '@playwright/test'

/**
 * S8.5 (slice-plan demo): a mid-visit doctor change is a ticket. Dr Quỳnh is asked
 * to take over from Dr Minh; the request waits on the queue row until the
 * manager records that Dr Quỳnh has (`decisions.md`, 2026-12-22).
 *
 * The walk-in is set up through the API (the dev DB persists between runs).
 */
const stamp = String(Date.now()).slice(-7)

test('another doctor is asked to take over; the manager records that they did', async ({ page }) => {
  const person = { name: `Đổi Bác Sĩ ${stamp}`, phone: `04${stamp}6` }
  await page.goto('/reception')
  await expect(page.getByRole('heading', { name: 'Reception queue' })).toBeVisible()
  const status = await page.evaluate(async ({ fullName, phone }) => {
    const headers = { 'Content-Type': 'application/json', 'X-Acting-User': 'u-mgr01' }
    const post = (url: string, body: object) => fetch(url, { method: 'POST', headers, body: JSON.stringify(body) })
    const patient = (await (await post('/api/clinic/patients', { fullName, phone })).json()) as { id: string }
    return (await post('/api/clinic/visits', { personId: patient.id, reason: 'Filling, lower left' })).status
  }, { fullName: person.name, phone: person.phone })
  expect(status).toBe(201)
  await page.reload()

  const row = page.getByRole('row', { name: new RegExp(person.name) })
  await row.getByRole('button', { name: 'Hand over' }).click()
  const dialog = page.getByRole('dialog', { name: /Hand .* over/ })
  await dialog.getByRole('combobox', { name: 'Handing over' }).click()
  await page.keyboard.type('Trần Văn Minh')
  await page.keyboard.press('Enter')
  await dialog.getByRole('combobox', { name: 'Taking over' }).click()
  await page.keyboard.type('Lâm Thị Quỳnh')
  await page.keyboard.press('Enter')
  await dialog.getByLabel('Why').fill('Dr Minh called to an emergency')
  await dialog.getByRole('button', { name: 'Ask to take over' }).click()
  await expect(page.getByText(`Lâm Thị Quỳnh is asked to take over ${person.name}`, { exact: false })).toBeVisible()
  await expect(row).toContainText('Doctor change')

  await row.getByRole('button', { name: 'Accept' }).click()
  await expect(page.getByText(`Lâm Thị Quỳnh has taken over ${person.name}.`)).toBeVisible()
  await expect(row).not.toContainText('Doctor change')
})
