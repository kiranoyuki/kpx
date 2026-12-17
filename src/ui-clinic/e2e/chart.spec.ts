import { expect, test } from '@playwright/test'

import type { Locator, Page } from '@playwright/test'

/**
 * S5's demo gate in the browser (AT03: "Mở kế hoạch hiện hành; cùng bác sĩ
 * đối chiếu hạng mục, răng/vị trí và phim liên quan").
 *
 * The dev API serves the persistent seeded `db/kpx.db`, so tests that write
 * follow their own rows by the ids and sequence numbers the API returns —
 * earlier runs' rows never get in the way.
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

test('the chart opens on the patient: 52 teeth, findings, planned work and the record', async ({ page }) => {
  await page.goto('/chart?person=u-pat03&tooth=36')

  // the first visit to /chart in a run compiles the page in the dev server
  const chart = page.getByRole('group', { name: 'Tooth chart' })
  await expect(chart).toBeVisible({ timeout: 20_000 })
  await expect(chart.getByRole('button', { name: /^Tooth \d\d$/ })).toHaveCount(52)
  await expect(page.getByText('v-06 · Checkout')).toBeVisible()

  // 36: the deep caries, with the root canal and the crown planned on it
  await expect(chart.getByRole('button', { name: 'Tooth 36' })).toHaveAttribute('data-planned', 'true')
  const tooth = card(page, 'Tooth 36')
  await expect(tooth).toContainText('Caries MOD')
  await expect(tooth).toContainText('Root Canal Therapy MOD')

  // the finding entered in error is off the chart but kept on the record
  await expect(chart.getByRole('button', { name: 'Tooth 34' })).toHaveAttribute('data-layer', 'none')
  await expect(card(page, 'Findings on record').getByRole('row', { name: /tc-10/ })).toContainText('EnteredInError')
})

test('chart a caries on 37; a mistaken finding is marked, not removed', async ({ page }) => {
  await page.goto(CHART_URL)
  const findingCard = card(page, 'Chart a finding')
  // the first visit to /chart in a run compiles the page in the dev server
  await expect(findingCard.getByRole('combobox', { name: 'Finding tooth' })).toBeVisible({ timeout: 20_000 })

  await choose(page, 'Condition', 'Caries')
  await findingCard.getByRole('textbox', { name: 'Finding surfaces' }).fill('b')
  const charted = page.waitForResponse((r) => r.url().endsWith('/api/clinic/patients/u-pat03/findings') && r.status() === 201)
  await findingCard.getByRole('button', { name: 'Chart finding' }).click()
  const { findings } = (await (await charted).json()) as { findings: Array<{ id: string }> }
  const caries = findings[0]?.id ?? ''
  // the UI shows an API id by its first 8 characters
  await expect(page.getByText(`Charted Caries on 37 B (${caries.slice(0, 8)})`)).toBeVisible()
  // Worded when shown: the toggle rewords the notice, the condition included.
  await page.getByTestId('language-switcher').getByText('Tiếng Việt').click()
  await expect(page.getByText(`Đã ghi nhận Sâu răng trên răng 37 B (${caries.slice(0, 8)})`)).toBeVisible()
  await page.getByTestId('language-switcher').getByText('English').click()
  await expect(page.getByText(`Charted Caries on 37 B (${caries.slice(0, 8)})`)).toBeVisible()
  await expect(card(page, 'Tooth 37')).toContainText('Caries B')

  // A fracture charted on the wrong tooth is marked as a mistake.
  await page.getByRole('button', { name: 'Tooth 38' }).click()
  await choose(page, 'Condition', 'Fracture')
  const mistaken = page.waitForResponse((r) => r.url().endsWith('/findings') && r.status() === 201)
  await findingCard.getByRole('button', { name: 'Chart finding' }).click()
  const mistake = ((await (await mistaken).json()) as { findings: Array<{ id: string }> }).findings[0]?.id ?? ''
  await page.getByRole('button', { name: `Entered in error ${mistake}` }).click()
  await expect(page.getByText(`${mistake.slice(0, 8)} marked as entered in error`)).toBeVisible()

  const record = card(page, 'Findings on record').getByRole('row', { name: new RegExp(mistake.slice(0, 8)) })
  await expect(record).toContainText('EnteredInError')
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

/** Proposes a composite filling on the approved plan (S4's page); returns its id and sequence. */
async function proposeFilling(page: Page): Promise<{ id: string; sequence: number }> {
  await page.goto(PLAN_URL)
  await choose(page, 'Service', 'Composite Filling')
  await choose(page, 'Material', 'Standard composite')
  const proposed = page.waitForResponse((r) => r.url().endsWith('/api/clinic/plans/tp-03/procedures') && r.status() === 201)
  await page.getByRole('button', { name: 'Propose procedure' }).click()
  return (await (await proposed).json()) as { id: string; sequence: number }
}

/** Charts caries on 37 B from the chart page; returns the finding id. */
async function chartCaries37(page: Page): Promise<string> {
  await page.goto(CHART_URL)
  const findingCard = card(page, 'Chart a finding')
  // the first visit to /chart in a run compiles the page in the dev server
  await expect(findingCard.getByRole('combobox', { name: 'Finding tooth' })).toBeVisible({ timeout: 20_000 })
  await choose(page, 'Condition', 'Caries')
  await findingCard.getByRole('textbox', { name: 'Finding surfaces' }).fill('B')
  const charted = page.waitForResponse((r) => r.url().endsWith('/api/clinic/patients/u-pat03/findings') && r.status() === 201)
  await findingCard.getByRole('button', { name: 'Chart finding' }).click()
  return ((await (await charted).json()) as { findings: Array<{ id: string }> }).findings[0]?.id ?? ''
}

test('plan the filling against the caries on 37; 18 — never on another tooth; a wrong tooth is unlinked', async ({ page }) => {
  const { sequence } = await proposeFilling(page)
  const caries = await chartCaries37(page)
  const linkCard = card(page, 'Plan work against a tooth')

  // A link on the wrong tooth can be undone while the work is still planned.
  await choose(page, 'Link procedure', `#${String(sequence)} Composite`)
  await page.getByRole('button', { name: 'Tooth 38' }).click()
  const mistake = page.waitForResponse((r) => r.url().includes('/teeth') && r.status() === 201)
  await linkCard.getByRole('button', { name: 'Link to tooth' }).click()
  const wrong = ((await (await mistake).json()) as { id: string }).id
  await expect(page.getByRole('button', { name: 'Tooth 38' })).toHaveAttribute('data-planned', 'true')
  const unlinked = page.waitForResponse((r) => r.request().method() === 'DELETE' && r.status() === 200)
  await card(page, 'Tooth 38').getByRole('button', { name: `Unlink ${wrong}` }).click()
  await unlinked
  await expect(page.getByRole('button', { name: 'Tooth 38' })).toHaveAttribute('data-planned', 'false')
  await expect(card(page, 'Tooth 38')).toContainText('No work linked to this tooth')

  // Treats finding offers only the chosen tooth's findings; switching the tooth
  // afterwards leaves rule 18 to catch it.
  await choose(page, 'Link procedure', `#${String(sequence)} Composite`)
  await page.getByRole('button', { name: 'Tooth 37' }).click()
  await choose(page, 'Treats finding', caries.slice(0, 8))
  await choose(page, 'Link tooth', '47')
  const refused = page.waitForResponse((r) => r.url().includes('/teeth') && r.status() === 422)
  await linkCard.getByRole('button', { name: 'Link to tooth' }).click()
  expect(((await (await refused).json()) as { error: { code: string } }).error.code).toBe('FINDING_OTHER_TOOTH')
  await expect(linkCard.getByText('that finding is on a different tooth')).toBeVisible()

  // Clicking 37 on the chart puts it in the form.
  await page.getByRole('button', { name: 'Tooth 37' }).click()
  await linkCard.getByRole('textbox', { name: 'Link surfaces' }).fill('B')
  const linked = page.waitForResponse((r) => r.url().includes('/teeth') && r.status() === 201)
  await linkCard.getByRole('button', { name: 'Link to tooth' }).click()
  await linked
  await expect(page.getByRole('button', { name: 'Tooth 37' })).toHaveAttribute('data-planned', 'true')
  await expect(card(page, 'Tooth 37')).toContainText(`treats ${caries.slice(0, 8)}`)
})

test('20 — no session until the patient accepts; then start and complete it at the chair', async ({ page }) => {
  const { id, sequence } = await proposeFilling(page)
  const filling = `#${String(sequence)} Composite`

  await page.goto(CHART_URL)
  // the first visit to /chart in a run compiles the page in the dev server
  await expect(page.getByRole('combobox', { name: 'Session procedure' })).toBeVisible({ timeout: 20_000 })
  await choose(page, 'Session procedure', filling)
  const refused = page.waitForResponse((r) => r.url().includes('/sessions') && r.status() === 422)
  await page.getByRole('button', { name: 'Start session' }).click()
  expect(((await (await refused).json()) as { error: { code: string } }).error.code).toBe('SESSION_NEEDS_ACCEPTED')
  await expect(page.getByText('cannot open a session on a procedure that is not at least Accepted')).toBeVisible()

  // The patient accepts at the desk. The Plans page has no decision controls
  // yet (S4g shipped the page shell and propose form), so the desk's decision
  // goes through the planning API it would call.
  const accepted = await page.request.post(`/api/clinic/procedures/${id}/decisions`, {
    headers: { 'X-Acting-User': 'u-rec01' },
    data: { fromStatus: 'Proposed', toStatus: 'Accepted' },
  })
  expect(accepted.status()).toBe(201)

  // At the chair: start, then the doctor confirms the work done.
  await page.goto(CHART_URL)
  await choose(page, 'Session procedure', filling)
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
