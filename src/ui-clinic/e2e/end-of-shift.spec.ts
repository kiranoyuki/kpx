import { expect, test } from '@playwright/test'

/**
 * S12 (slice-plan demo): the end-of-shift sweep. A new walk-in with a wait
 * that has no expected time is set up through the API (the dev DB persists
 * between runs); the sweep shows it under open waits, flagged "no time set",
 * alongside the seed's lab wait and its open calls — each row with an owner.
 */
const DESK = { 'X-Acting-User': 'u-mgr01' }
const stamp = String(Date.now()).slice(-7)
const patient = `Cuối Ca ${stamp}`

test('four piles, each row with an owner and the next due time; a wait with no time is flagged', async ({ page, request }) => {
  const person = await (await request.post('/api/clinic/patients', { headers: DESK, data: { fullName: patient, phone: `08${stamp}1` } })).json() as { id: string }
  const visit = await (await request.post('/api/clinic/visits', { headers: DESK, data: { personId: person.id, reason: 'Check-up' } })).json() as { id: string }
  const wait = await request.post(`/api/clinic/visits/${visit.id}/waits`, { headers: DESK, data: { reason: 'MissingSupplies', ownerId: 'u-ast01', blocksChair: true } })
  expect(wait.status()).toBe(201)

  await page.goto('/end-of-shift')
  const pile = (name: string) => page.locator('.ant-card').filter({ has: page.locator('.ant-card-head', { hasText: name }) })
  await expect(page.getByRole('heading', { name: 'End of shift' })).toBeVisible()

  const row = pile('Open waits').getByRole('row', { name: new RegExp(patient) })
  await expect(row).toContainText('Missing supplies')
  await expect(row).toContainText('Đỗ Văn Nam')
  await expect(row).toContainText('no time set')

  await expect(pile('Lab work outstanding').getByRole('row', { name: /Lý Văn Hùng/ }).first()).toContainText('Lab not back')
  await expect(pile('Open calls').getByRole('row', { name: /Phạm Thị Ngọc/ })).toContainText('Crown quote — tooth 36')
  await expect(pile('Unconfirmed payments').getByRole('row', { name: /Nguyễn Thị Lan Anh/ })).toContainText('Phạm Thu Hà')

  await row.getByRole('button', { name: 'Reception' }).click()
  await expect(page).toHaveURL(/\/reception$/)
})
