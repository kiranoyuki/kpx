import { expect, test } from '@playwright/test'

/**
 * S14's "every detail screen shows who did what": the actor columns already
 * on the rows reach the screens by name — whoever actually did it, never
 * whoever is signed in now. The task is recorded for the assistant through the
 * API (the dev DB persists); the rest are seed rows (`1209`, `0409`).
 */

test('who checked in, who decided, who took the deposit, who opened the task', async ({ page, request }) => {
  const stamp = String(Date.now()).slice(-7)
  const made = await request.post('/api/clinic/follow-up-tasks', {
    headers: { 'X-Acting-User': 'u-mgr01' },
    data: { personId: 'u-pat01', taskType: 'AfterCareCall', title: `Socket check ${stamp}`, ownerId: 'u-rec01', dueDate: '2099-01-05', dueTime: '09:00', doneBy: 'u-ast01' },
  })
  expect(made.status()).toBe(201)

  // Reception: the seed's walk-in was checked in by the receptionist, not the manager looking at it.
  await page.goto('/reception')
  const row = page.getByRole('row', { name: /Phạm Thị Ngọc/ })
  await expect(row.getByTestId('actor')).toHaveText('◦ Checked in by Phạm Thu Hà', { timeout: 20_000 })

  // The plan's history: each decision on the implant names whose it was — the doctor proposed, the desk took the yes.
  await page.goto('/plans/tp-01')
  await page.getByRole('button', { name: /^Show all \d+ entries$/ }).click()
  const entries = page.getByTestId('ledger-entry')
  await expect(entries.filter({ hasText: 'Proposed Dental Implant, Osstem' })).toContainText('Trần Văn Minh')
  await expect(entries.filter({ hasText: 'Agreed to Dental Implant, Osstem' })).toContainText('Phạm Thu Hà')

  // Collect: the deposit names who received it.
  await page.goto('/collect/v-06')
  await expect(page.getByRole('row', { name: /Root canal and crown/ }).getByTestId('actor').first()).toHaveText('◦ Phạm Thu Hà')

  // Follow-ups: the task names the assistant who opened it, not its owner.
  await page.goto('/follow-ups')
  await page.getByRole('row', { name: new RegExp(`Socket check ${stamp}`) }).getByRole('button', { name: 'Open' }).click()
  await expect(page.getByRole('dialog').getByTestId('actor').first()).toContainText('Opened by Đỗ Văn Nam')
})
