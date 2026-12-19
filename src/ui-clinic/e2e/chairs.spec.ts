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

/**
 * S8.4 (slice-plan E2E): readiness Ready → ToChair accepted → InChair. The
 * desk's first try is refused while the chair is not ready (rule 92); after
 * the assistant marks it Ready, reception sends the patient and the assistant
 * accepts them from the Chairs page.
 */
test('readiness Ready, then the handover is accepted and the patient is InChair', async ({ page }) => {
  const date = runDay()
  const person = { name: `Lên Ghế ${stamp}`, phone: `05${stamp}5` }
  await page.addInitScript(() => localStorage.setItem('kpx.actingUser', 'u-rec01'))
  await page.goto('/reception')
  await expect(page.getByRole('heading', { name: 'Reception queue' })).toBeVisible()
  expect(await bookAndArrive(page, person, date)).toEqual([201, 201])
  await page.reload()

  const queueRow = page.getByRole('row', { name: new RegExp(person.name) })
  await queueRow.getByRole('button', { name: 'Send to chair' }).click()
  await expect(page.getByText(/VISIT_CHAIR_NOT_READY/)).toBeVisible()

  // The assistant marks the chair Ready through the API, as the Chairs page would.
  const ready = await page.evaluate(async ({ fullName, date }) => {
    const headers = { 'Content-Type': 'application/json', 'X-Acting-User': 'u-ast01' }
    const board = (await (await fetch(`/api/clinic/chair-readiness?date=${date}`, { headers })).json()) as {
      appointments: Array<{ appointmentId: string; patient: string }>
    }
    const appt = board.appointments.find((a) => a.patient === fullName)
    const r = await fetch(`/api/clinic/appointments/${appt?.appointmentId ?? ''}/readiness`, {
      method: 'POST', headers, body: JSON.stringify({ chairId: 'ch-02', status: 'Ready' }),
    })
    return r.status
  }, { fullName: person.name, date })
  expect(ready).toBe(200)

  await queueRow.getByRole('button', { name: 'Send to chair' }).click()
  await expect(page.getByText(`${person.name} sent to the chair; an assistant will accept.`)).toBeVisible()
  await expect(queueRow).toContainText('ReadyForChair')

  await page.addInitScript(() => localStorage.setItem('kpx.actingUser', 'u-ast01'))
  await page.goto('/chairs')
  const ticket = page.getByRole('row', { name: new RegExp(person.name) }).filter({ hasText: 'Phạm Thu Hà' })
  await ticket.getByRole('button', { name: 'Accept patient' }).click()
  await expect(page.getByText(`${person.name} is in the chair.`)).toBeVisible()

  await page.goto('/reception')
  await expect(queueRow).toContainText('InChair')
})

test('at the chair: "add it now" with a quote shows on the visit; the deferred crown is refused on today\'s bill', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kpx.actingUser', 'u-doc01'))
  await page.goto('/chairs')
  await page.getByRole('row', { name: /Phạm Thị Ngọc/ }).getByRole('button', { name: 'Choices' }).click()
  const drawer = page.getByRole('dialog', { name: /Phạm Thị Ngọc's choice at the chair/ })
  const pick = async (label: string, text: string) => {
    await drawer.getByRole('combobox', { name: label }).click()
    await page.keyboard.type(text)
    await page.keyboard.press('Enter')
  }

  await drawer.locator('label', { hasText: 'Add it now' }).click()
  await pick('Which work', 'Root Canal')
  await drawer.getByLabel('Price quoted').fill('500000')
  await drawer.getByLabel('The patient agreed').check()
  await drawer.getByRole('button', { name: 'Record the choice' }).click()
  await expect(drawer.getByText('Recorded: Add it now.')).toBeVisible()
  await expect(drawer.getByRole('listitem').first()).toContainText('Root Canal Therapy')
  await expect(drawer.getByRole('listitem').first()).toContainText('500.000 ₫')

  await drawer.locator('label', { hasText: 'Another day' }).click()
  await pick('Which work', 'Porcelain Crown')
  await drawer.getByLabel('Price quoted').fill('4500000')
  await drawer.getByLabel('The patient agreed').check()
  await drawer.getByLabel('Note').fill('Crown after the root canal settles; book next month')
  await drawer.getByRole('button', { name: 'Record the choice' }).click()
  await expect(drawer.getByText('Recorded: Another day.')).toBeVisible()

  // Rule 108: today's invoice for her plan refuses the crown she put off.
  const refused = await page.evaluate(async () => {
    const headers = { 'Content-Type': 'application/json', 'X-Acting-User': 'u-acc01' }
    const billing = (await (await fetch('/api/clinic/plans/tp-03/billing', { headers })).json()) as {
      invoices: Array<{ id: string; status: string }>
    }
    const draft = billing.invoices.find((i) => i.status === 'Draft')
      ?? ((await (await fetch('/api/clinic/plans/tp-03/invoices', { method: 'POST', headers, body: '{}' })).json()) as { id: string })
    const r = await fetch(`/api/clinic/invoices/${draft.id}/lines`, { method: 'POST', headers, body: JSON.stringify({ procedureId: 'pr-08' }) })
    return { status: r.status, code: ((await r.json()) as { error: { code: string } }).error.code }
  })
  expect(refused).toEqual({ status: 409, code: 'CHOICE_FUTURE_WORK_BILLED_TODAY' })
})
