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
