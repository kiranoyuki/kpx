import { expect, test } from '@playwright/test'

import type { Page } from '@playwright/test'

/**
 * S8.1 (slice-plan E2E): the assistant marks a booked chair Blocked with what
 * is missing and who owns it, and reception sees it on the patient's queue
 * row; marking it Ready replaces the blocker.
 *
 * The booking, the patient and their visit are set up through the API on a
 * far-future day picked per run, because the dev DB persists between runs.
 */
const stamp = String(Date.now()).slice(-7)

function runDay(): string {
  const day = new Date('2029-01-01T00:00:00Z')
  day.setUTCDate(day.getUTCDate() + (Math.floor(Date.now() / 1000) % 200000))
  return day.toISOString().slice(0, 10)
}

async function bookAndArrive(page: Page, person: { name: string; phone: string }, date: string): Promise<number[]> {
  return page.evaluate(async ({ fullName, phone, date }) => {
    const headers = { 'Content-Type': 'application/json', 'X-Acting-User': 'u-rec01' }
    const post = (url: string, body: object) => fetch(url, { method: 'POST', headers, body: JSON.stringify(body) })
    const patient = (await (await post('/api/clinic/patients', { fullName, phone })).json()) as { id: string }
    const booked = await post('/api/clinic/appointments', {
      personId: patient.id, doctorId: 'st-doc01', chairId: 'ch-02', date, time: '10:00', durationMinutes: 30, type: 'Consultation',
    })
    const { id } = (await booked.json()) as { id: string }
    const visit = await post('/api/clinic/visits', { personId: patient.id, appointmentId: id, reason: 'Follow-up, fully paid' })
    return [booked.status, visit.status]
  }, { fullName: person.name, phone: person.phone, date })
}

test('a blocked chair shows on the reception queue row, then Ready replaces it', async ({ page }) => {
  const date = runDay()
  const person = { name: `Ghế Bận ${stamp}`, phone: `06${stamp}4` }
  await page.goto('/chairs')
  await expect(page.getByRole('heading', { name: 'Chair readiness' })).toBeVisible()
  expect(await bookAndArrive(page, person, date)).toEqual([201, 201])

  await page.getByLabel('Day', { exact: true }).fill(date)
  await page.keyboard.press('Enter')
  const row = page.getByRole('row', { name: new RegExp(person.name) })
  await expect(row).toContainText('Not checked')

  await row.getByRole('button', { name: 'Update' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByText('Blocked', { exact: true }).click()
  await dialog.getByLabel('What is blocking it').fill('Previous patient still in the chair')
  await dialog.getByRole('combobox', { name: 'Who owns the fix' }).click()
  await page.keyboard.type('Đỗ Văn Nam')
  await page.keyboard.press('Enter')
  await dialog.getByRole('button', { name: 'Save check' }).click()
  await expect(page.getByText(`${person.name}: chair is Blocked.`)).toBeVisible()
  await expect(row).toContainText('Previous patient still in the chair')

  await page.goto('/reception')
  const queueRow = page.getByRole('row', { name: new RegExp(person.name) })
  await expect(queueRow).toContainText('Chair Blocked')
  await expect(queueRow).toContainText('Previous patient still in the chair')
  await expect(queueRow).toContainText('owner Đỗ Văn Nam')

  await page.goto('/chairs')
  await page.getByLabel('Day', { exact: true }).fill(date)
  await page.keyboard.press('Enter')
  await row.getByRole('button', { name: 'Update' }).click()
  await dialog.getByText('Ready', { exact: true }).click()
  await dialog.getByRole('button', { name: 'Save check' }).click()
  await expect(page.getByText(`${person.name}: chair is Ready.`)).toBeVisible()

  await page.goto('/reception')
  await expect(queueRow).toContainText('Chair Ready')
  await expect(queueRow).not.toContainText('Previous patient still in the chair')
})
