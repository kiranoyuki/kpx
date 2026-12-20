import { expect, test } from '@playwright/test'

import type { APIRequestContext, Locator, Page } from '@playwright/test'

/**
 * S13's demo gate in the browser (decisions ruling 2: "a receptionist may log
 * or update clinical data, with a trail"). The receptionist transcribes a
 * doctor's dictated note at the chair; the record names the typist, the
 * trail drawer shows who typed what and why, and a correction keeps the
 * earlier note.
 *
 * The dev API serves the persistent seeded `db/kpx.db`, so each run makes its
 * own procedure and its own correction text, and follows them by the ids and
 * sequence numbers the API returns.
 */

const RECEPTIONIST = { 'X-Acting-User': 'u-rec01' }

function card(page: Page, title: string): Locator {
  return page.locator('.ant-card').filter({ has: page.locator('.ant-card-head-title', { hasText: title }) })
}

/** A filling Dr Minh has opened at the chair, agreed and started through the API. */
async function openFilling(request: APIRequestContext): Promise<number> {
  const proposed = await request.post('/api/clinic/plans/tp-03/procedures', {
    headers: RECEPTIONIST,
    data: { serviceCategoryId: 'sc-03', materialOptionId: 'mo-fill-std' },
  })
  const { id, sequence } = (await proposed.json()) as { id: string; sequence: number }
  await request.post(`/api/clinic/procedures/${id}/decisions`, { headers: RECEPTIONIST, data: { fromStatus: 'Proposed', toStatus: 'Accepted' } })
  const started = await request.post(`/api/clinic/procedures/${id}/sessions`, { headers: RECEPTIONIST, data: { performedBy: 'st-doc01' } })
  expect(started.status()).toBe(201)
  return sequence
}

const sessionRow = (page: Page, sequence: number) =>
  card(page, 'Sessions at the chair')
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: String(sequence), exact: true }) })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kpx.actingUser', 'u-rec01'))
})

test("transcribe: the desk types Dr Minh's note; the record and the trail name the typist", async ({ page }) => {
  const sequence = await openFilling(page.request)
  await page.goto('/chart?person=u-pat03')
  // the first visit to /chart in a run compiles the page in the dev server
  await expect(card(page, 'Sessions at the chair')).toBeVisible({ timeout: 20_000 })

  const row = sessionRow(page, sequence)
  await row.getByRole('button', { name: 'Complete session 1 of Composite Filling' }).click()
  const dialog = page.getByRole('dialog')
  // The treating doctor is shown, the typist is the signed-in receptionist, and dictation defaults to the doctor.
  await expect(dialog).toContainText('Treating doctorTrần Văn Minh')
  await expect(dialog).toContainText('Typed byPhạm Thu Hà')
  await expect(dialog.getByText('Trần Văn Minh', { exact: true }).last()).toBeVisible()
  await dialog.getByRole('textbox', { name: 'Progress note' }).fill('Occlusal composite on 37, shade A2.')
  const completed = page.waitForResponse((r) => r.url().includes('/complete') && r.status() === 200)
  await dialog.getByRole('button', { name: 'Confirm work done' }).click()
  await completed

  await expect(row.getByTestId('entered-by')).toHaveText('Entered by Phạm Thu Hà · Receptionist')

  await page.getByRole('button', { name: 'Clinical trail' }).click()
  const latest = page.getByRole('dialog').getByTestId('trail-entry').first()
  await expect(latest).toContainText("Completed session 1. Note transcribed from Trần Văn Minh's dictation.")
  await expect(latest).toContainText('Now: Occlusal composite on 37, shade A2.')
  await expect(latest).toContainText('Phạm Thu Hà · Receptionist')
})

test('correct a note with a reason; the trail keeps the earlier note and the doctor stays', async ({ page }) => {
  const sequence = await openFilling(page.request)
  await page.goto('/chart?person=u-pat03')
  await expect(card(page, 'Sessions at the chair')).toBeVisible({ timeout: 20_000 })
  const row = sessionRow(page, sequence)
  await row.getByRole('button', { name: 'Complete session 1 of Composite Filling' }).click()
  await page.getByRole('dialog').getByRole('textbox', { name: 'Progress note' }).fill('Occlusal composite on 37, shade A2.')
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm work done' }).click()
  await expect(page.getByText('Session 1 completed (1 of 1)')).toBeVisible()

  await row.getByRole('button', { name: 'Correct session 1 of Composite Filling' }).click()
  const dialog = page.getByRole('dialog', { name: /Correct session 1/ })
  await expect(dialog).toContainText('Treating doctorTrần Văn Minh')
  await expect(dialog.getByRole('textbox', { name: 'Progress note' })).toHaveValue('Occlusal composite on 37, shade A2.')

  // A correction says why.
  await dialog.getByRole('textbox', { name: 'Progress note' }).fill('Occlusal composite on 37, shade A3.')
  await dialog.getByRole('button', { name: 'Save correction' }).click()
  await expect(dialog.getByText('Say why the record is being corrected')).toBeVisible()

  await dialog.getByRole('textbox', { name: 'Why it is being corrected' }).fill('Dr Minh read it back: the shade was A3.')
  const corrected = page.waitForResponse((r) => r.url().includes('/corrections') && r.status() === 200)
  await dialog.getByRole('button', { name: 'Save correction' }).click()
  await corrected
  await expect(page.getByText('Session 1 corrected — the trail keeps the earlier note')).toBeVisible()

  await page.getByRole('button', { name: 'Clinical trail' }).click()
  const latest = page.getByRole('dialog').getByTestId('trail-entry').first()
  await expect(latest).toContainText('Corrected the session 1 progress note.')
  await expect(latest).toContainText('Before: Occlusal composite on 37, shade A2.')
  await expect(latest).toContainText('Now: Occlusal composite on 37, shade A3.')
  await expect(latest).toContainText('Why: Dr Minh read it back: the shade was A3.')
})
