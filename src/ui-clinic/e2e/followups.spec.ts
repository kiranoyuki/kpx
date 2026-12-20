import { expect, test } from '@playwright/test'

/**
 * S12 (slice-plan E2E): attempt → reschedule → complete with an outcome. A
 * new patient and a manual after-care task are set up through the API, since
 * the dev DB persists between runs. The desk opens the task from the queue,
 * records a no-answer with the next time, is refused completing while that
 * next attempt is scheduled (rule 123), reaches the patient, and completes.
 */
const DESK = { 'X-Acting-User': 'u-rec01' }
const stamp = String(Date.now()).slice(-7)
const patient = `Gọi Lại ${stamp}`

test('a no-answer schedules the next try; 123 holds the task open until the patient is reached; then it completes', async ({ page, request }) => {
  const person = await (await request.post('/api/clinic/patients', { headers: DESK, data: { fullName: patient, phone: `07${stamp}9` } })).json() as { id: string }
  const made = await request.post('/api/clinic/follow-up-tasks', {
    headers: DESK,
    data: { personId: person.id, taskType: 'AfterCareCall', title: 'After-care call', ownerId: 'u-rec01', dueDate: '2099-01-05', dueTime: '09:00' },
  })
  expect(made.status()).toBe(201)

  await page.addInitScript(() => localStorage.setItem('kpx.actingUser', 'u-rec01'))
  await page.goto('/follow-ups')
  await page.getByRole('row', { name: new RegExp(patient) }).getByRole('button', { name: 'Open' }).click()
  const drawer = page.getByRole('dialog', { name: `After-care call — ${patient}` })

  await drawer.getByRole('button', { name: 'Record attempt' }).click()
  await expect(drawer.getByText('Say when to try again').first()).toBeVisible()
  await drawer.getByLabel('Next attempt — date').fill('2099-01-06')
  await drawer.getByLabel('Next attempt — date').press('Enter')
  await drawer.getByLabel('Next attempt — time').fill('09:00')
  await drawer.getByLabel('Next attempt — time').press('Enter')
  await drawer.getByRole('button', { name: 'Record attempt' }).click()
  await expect(drawer.getByText('Attempt recorded.')).toBeVisible()
  await expect(drawer.getByText('try again 2099-01-06 09:00')).toBeVisible()

  await drawer.getByLabel('Outcome / Why cancel').fill('Healing well')
  await drawer.getByRole('button', { name: 'Complete' }).click()
  await expect(drawer.getByText(/^FOLLOW_UP_NEXT_ATTEMPT_PENDING/)).toBeVisible()

  await drawer.getByRole('combobox', { name: 'Outcome' }).click()
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option-content').getByText('Reached', { exact: true }).click()
  await drawer.getByLabel('What was agreed').fill('No pain; healing well.')
  await drawer.getByRole('button', { name: 'Record attempt' }).click()
  await expect(drawer.getByText('Attempt recorded.')).toBeVisible()

  await drawer.getByLabel('Outcome / Why cancel').fill('Healing well; no review needed.')
  await drawer.getByRole('button', { name: 'Complete' }).click()
  await expect(drawer.getByText('Task completed.')).toBeVisible()
  await expect(drawer.getByText('Outcome: Healing well; no review needed.')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('row', { name: new RegExp(patient) })).toHaveCount(0)
})
