import { expect, test } from '@playwright/test'

/**
 * S7's demo gate in the browser (TT02): a walk-in who is not registered yet
 * gets a name and phone at the desk, is put on the queue, and appears on the
 * board exactly once. Opening a second visit for the same person is refused
 * with its code and changes nothing on the board.
 *
 * The dev DB persists between runs, so the walk-in is a new person each run.
 */
const stamp = String(Date.now()).slice(-7)
const walkIn = { name: `Khách Vãng Lai ${stamp}`, phone: `09${stamp}1` }

test('a walk-in goes onto the reception queue exactly once', async ({ page }) => {
  await page.goto('/reception')
  await expect(page.getByRole('heading', { name: 'Reception queue' })).toBeVisible()

  // Not registered yet: name and phone at the desk, chosen in the form.
  await page.getByLabel('Full name').fill(walkIn.name)
  await page.getByLabel('Phone', { exact: true }).fill(walkIn.phone)
  await page.getByRole('button', { name: 'Register' }).click()
  await expect(page.getByText(`Registered ${walkIn.name}; chosen below.`)).toBeVisible()

  await page.getByLabel('Reason for the visit').fill('Toothache, lower left')
  await page.getByLabel('Waiting area').fill('Ghế chờ A')
  await page.getByRole('button', { name: 'Put on the queue' }).click()
  await expect(page.getByText(new RegExp(`${walkIn.name} is on the queue, number \\d+\\.`))).toBeVisible()

  const rows = page.getByRole('row', { name: new RegExp(walkIn.name) })
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('WalkIn')
  await expect(rows).toContainText('Ghế chờ A')

  // The same person again: refused with the code, and still one row.
  await page.getByRole('combobox', { name: 'Patient' }).click()
  await page.keyboard.type(walkIn.phone)
  await page.keyboard.press('Enter')
  await page.getByLabel('Reason for the visit').fill('Asked again')
  await page.getByRole('button', { name: 'Put on the queue' }).click()
  await expect(page.getByText(/VISIT_ALREADY_OPEN/)).toBeVisible()
  await expect(rows).toHaveCount(1)
})

/**
 * S7.3 (slice-plan E2E): a walk-in waits on the lab; the board names the
 * reason, the owner and the expected time; clearing it empties the cell.
 * The walk-in is set up through the API from the page (the test above owns
 * the open-visit form).
 */
test('a lab wait with an owner shows on the queue row, then clears', async ({ page }) => {
  const person = { name: `Chờ Labo ${stamp}`, phone: `08${stamp}2` }
  await page.goto('/reception')
  await expect(page.getByRole('heading', { name: 'Reception queue' })).toBeVisible()
  const status = await page.evaluate(async ({ fullName, phone }) => {
    const headers = { 'Content-Type': 'application/json', 'X-Acting-User': 'u-mgr01' }
    const patient = (await (await fetch('/api/clinic/patients', { method: 'POST', headers, body: JSON.stringify({ fullName, phone }) })).json()) as { id: string }
    const visit = await fetch('/api/clinic/visits', {
      method: 'POST', headers, body: JSON.stringify({ personId: patient.id, reason: 'Denture reline' }),
    })
    return visit.status
  }, { fullName: person.name, phone: person.phone })
  expect(status).toBe(201)
  await page.reload()

  const row = page.getByRole('row', { name: new RegExp(person.name) })
  await row.getByRole('button', { name: 'Record a wait' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('combobox', { name: 'Reason' }).click()
  await page.keyboard.type('LabNotBack')
  await page.keyboard.press('Enter')
  await dialog.getByLabel('Detail').fill('Reline at the lab')
  await dialog.getByRole('combobox', { name: 'Who owns the fix' }).click()
  await page.keyboard.type('Đỗ Văn Nam')
  await page.keyboard.press('Enter')
  await dialog.getByPlaceholder('Select time').fill('23:45')
  await page.keyboard.press('Enter')
  await dialog.getByRole('button', { name: 'Record wait' }).click()

  await expect(page.getByText(`LabNotBack recorded for ${person.name}, owned by Đỗ Văn Nam.`)).toBeVisible()
  await expect(row).toContainText('LabNotBack')
  await expect(row).toContainText('owner Đỗ Văn Nam · expected 23:45')

  await row.getByRole('button', { name: 'Resolve' }).click()
  await page.getByRole('dialog').getByLabel('What happened').fill('Back from the lab, fitted')
  await page.getByRole('dialog').getByRole('button', { name: 'Clear wait' }).click()
  await expect(page.getByText(`“LabNotBack” cleared for ${person.name}.`)).toBeVisible()
  await expect(row).not.toContainText('LabNotBack')
})

/**
 * S7.4, rule 133: a patient who has arrived on their appointment is in the
 * clinic; cancelling that appointment from the day sheet is refused with its
 * code. The booking, the patient and the visit are set up through the API on
 * a far-future day picked per run (the dev DB persists).
 */
test('133 — cancelling an appointment whose visit is still open is refused on the day sheet', async ({ page }) => {
  const day = new Date('2028-01-01T00:00:00Z')
  day.setUTCDate(day.getUTCDate() + (Math.floor(Date.now() / 1000) % 200000))
  const date = day.toISOString().slice(0, 10)
  const person = { name: `Đã Đến ${stamp}`, phone: `07${stamp}3` }

  await page.goto('/appointments')
  await expect(page.getByRole('heading', { name: 'Day sheet' })).toBeVisible()
  const statuses = await page.evaluate(async ({ fullName, phone, date }) => {
    const headers = { 'Content-Type': 'application/json', 'X-Acting-User': 'u-mgr01' }
    const post = (url: string, body: object) => fetch(url, { method: 'POST', headers, body: JSON.stringify(body) })
    const patient = (await (await post('/api/clinic/patients', { fullName, phone })).json()) as { id: string }
    const booked = await post('/api/clinic/appointments', {
      personId: patient.id, doctorId: 'st-doc01', chairId: null, date, time: '09:00', durationMinutes: 30, type: 'Consultation',
    })
    const { id } = (await booked.json()) as { id: string }
    const visit = await post('/api/clinic/visits', { personId: patient.id, appointmentId: id, reason: 'Consult' })
    return [booked.status, visit.status]
  }, { fullName: person.name, phone: person.phone, date })
  expect(statuses).toEqual([201, 201])

  await page.getByLabel('Day sheet date').fill(date)
  await page.keyboard.press('Enter')
  const row = page.getByRole('row', { name: new RegExp(person.name) })
  await row.getByRole('button', { name: 'Cancel' }).click()
  const modal = page.getByRole('dialog')
  await modal.getByPlaceholder('Reason').fill('Patient asked to cancel')
  await modal.getByRole('button', { name: 'Record change' }).click()

  await expect(modal.getByText(/APPOINTMENT_CLOSED_VISIT_OPEN/)).toBeVisible()
  await modal.getByRole('button', { name: 'Cancel' }).click()
  await expect(row).toContainText('Scheduled')
})
