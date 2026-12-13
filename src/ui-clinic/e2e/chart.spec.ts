import { expect, test } from '@playwright/test'

import type { Locator, Page } from '@playwright/test'

/**
 * S5's demo gate in the browser (AT03): chart a caries on 37, plan a filling
 * against that same finding and tooth, and — once the patient has agreed —
 * start and complete the session at the chair. Plus rule 16 refused on the
 * surfaces field and rule 20 refused on the procedure field.
 *
 * The dev API serves the persistent seeded `db/kpx.db`, so each run charts a
 * fresh finding and proposes a fresh procedure, and follows both by the ids
 * and sequence the API returns — earlier runs' rows never get in the way.
 */

const CHART_URL = '/chart?person=u-pat03&tooth=37'
const PLAN_URL = '/plans?person=u-pat03&plan=tp-03'

async function choose(page: Page, label: string, option: string): Promise<void> {
  await page.getByRole('combobox', { name: label }).click()
  // AntD virtualises options; type to filter and confirm with the keyboard.
  await page.keyboard.type(option)
  await page.keyboard.press('Enter')
}

function card(page: Page, title: string): Locator {
  return page.locator('.ant-card').filter({ has: page.locator('.ant-card-head-title', { hasText: title }) })
}

test('chart a finding → plan the filling on it → start and complete the session', async ({ page }) => {
  // The doctor proposes a filling on the approved plan (S4's page).
  await page.goto(PLAN_URL)
  await choose(page, 'Service', 'Composite Filling')
  await choose(page, 'Material', 'Standard composite')
  const proposed = page.waitForResponse((r) => r.url().endsWith('/api/clinic/plans/tp-03/procedures') && r.status() === 201)
  await page.getByRole('button', { name: 'Propose procedure' }).click()
  const { sequence } = (await (await proposed).json()) as { sequence: number }

  // Chart the caries on 37.
  await page.goto(CHART_URL)
  const findingCard = card(page, 'Chart a finding')
  // the first visit to /chart in a run compiles the page in the dev server
  await expect(findingCard.getByRole('combobox', { name: 'Finding tooth' })).toBeVisible({ timeout: 20_000 })
  await choose(page, 'Condition', 'Caries')
  await findingCard.getByRole('textbox', { name: 'Finding surfaces' }).fill('B')
  const charted = page.waitForResponse((r) => r.url().endsWith('/api/clinic/patients/u-pat03/findings') && r.status() === 201)
  await findingCard.getByRole('button', { name: 'Chart finding' }).click()
  const { findings } = (await (await charted).json()) as { findings: Array<{ id: string }> }
  const findingId = findings[0]?.id ?? ''
  // the UI shows an API id by its first 8 characters
  const shownId = findingId.slice(0, 8)
  await expect(page.getByText(`Charted Caries on 37 B (${shownId})`)).toBeVisible()

  // Plan the filling against that finding, on that tooth.
  const linkCard = card(page, 'Plan work against a tooth')
  await choose(page, 'Link procedure', `#${String(sequence)} Composite`)
  await linkCard.getByRole('textbox', { name: 'Link surfaces' }).fill('B')
  await choose(page, 'Treats finding', shownId)
  const linked = page.waitForResponse((r) => r.url().includes('/teeth') && r.status() === 201)
  await linkCard.getByRole('button', { name: 'Link to tooth' }).click()
  await linked
  await expect(page.getByRole('button', { name: 'Tooth 37' })).toHaveAttribute('data-planned', 'true')

  // Rule 20: no session while the patient has not agreed.
  await choose(page, 'Session procedure', `#${String(sequence)} Composite`)
  const refused = page.waitForResponse((r) => r.url().includes('/sessions') && r.status() === 422)
  await page.getByRole('button', { name: 'Start session' }).click()
  expect(((await (await refused).json()) as { error: { code: string } }).error.code).toBe('SESSION_NEEDS_ACCEPTED')
  await expect(page.getByText('cannot open a session on a procedure that is not at least Accepted')).toBeVisible()

  // The patient accepts at the desk.
  await page.goto(PLAN_URL)
  const planRow = page.getByRole('row').filter({ has: page.getByRole('cell', { name: String(sequence), exact: true }) })
  await planRow.getByRole('button', { name: 'Accept Composite Filling' }).click()
  const accepted = page.waitForResponse((r) => r.url().includes('/decisions') && r.status() === 201)
  await page.getByRole('button', { name: 'Record decision' }).click()
  await accepted

  // At the chair: start, then the doctor confirms the work done.
  await page.goto(CHART_URL)
  await choose(page, 'Session procedure', `#${String(sequence)} Composite`)
  const started = page.waitForResponse((r) => r.url().includes('/sessions') && r.status() === 201)
  await page.getByRole('button', { name: 'Start session' }).click()
  await started
  await expect(page.getByText('Session 1 started on visit v-06 — procedure is InProgress')).toBeVisible()

  const sessions = card(page, 'Sessions at the chair')
  const sessionRow = sessions.getByRole('row').filter({ has: page.getByRole('cell', { name: String(sequence), exact: true }) })
  await sessionRow.getByRole('button', { name: 'Complete session 1 of Composite Filling' }).click()
  await page.getByRole('textbox', { name: 'Progress note' }).fill('Buccal composite on 37, shade A2.')
  const completed = page.waitForResponse((r) => r.url().includes('/complete') && r.status() === 200)
  await page.getByRole('button', { name: 'Confirm work done' }).click()
  await completed

  await expect(sessionRow).toContainText('Completed')
  await expect(sessionRow).toContainText('S1 done · v-06')
  await expect(page.getByText('Session 1 completed (1 of 1) — procedure is Completed')).toBeVisible()
})

test('16 — surfaces in the wrong order are refused on the surfaces field', async ({ page }) => {
  await page.goto(CHART_URL)
  const findingCard = card(page, 'Chart a finding')
  // the first visit to /chart in a run compiles the page in the dev server
  await expect(findingCard.getByRole('combobox', { name: 'Finding tooth' })).toBeVisible({ timeout: 20_000 })
  await choose(page, 'Condition', 'Caries')
  await findingCard.getByRole('textbox', { name: 'Finding surfaces' }).fill('DOM')

  const refused = page.waitForResponse((r) => r.url().endsWith('/findings') && r.status() === 422)
  await findingCard.getByRole('button', { name: 'Chart finding' }).click()
  const body = (await (await refused).json()) as { error: { code: string; field?: string } }
  expect(body.error).toMatchObject({ code: 'FINDING_SURFACES_INVALID', field: 'findings.0.surfaces' })

  await expect(findingCard.getByText("surfaces are not a canonical subset of this tooth's valid surfaces")).toBeVisible()
})
