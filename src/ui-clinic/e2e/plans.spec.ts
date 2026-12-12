import { expect, test } from '@playwright/test'

import type { Locator, Page } from '@playwright/test'

/**
 * S4's demo gate in the browser (TT04): on the approved plan, propose a
 * procedure, record the patient's acceptance, see it on the append-only trail,
 * and read it on the desk quote with today's amount. Plus rule 13 refused on
 * the material field.
 *
 * The dev API serves the persistent seeded `db/kpx.db`, so each run proposes
 * a fresh procedure and follows it by the sequence number the API returns —
 * earlier runs' rows never get in the way.
 */

const PLAN_URL = '/plans?person=u-pat03&plan=tp-03'

async function choose(page: Page, label: string, option: string): Promise<void> {
  await page.getByRole('combobox', { name: label }).click()
  // AntD virtualises options; type to filter and confirm with the keyboard.
  await page.keyboard.type(option)
  await page.keyboard.press('Enter')
}

function card(page: Page, heading: string): Locator {
  return page.locator('.ant-card').filter({ has: page.getByRole('heading', { name: heading }) })
}

function rowWithSequence(scope: Locator, sequence: number): Locator {
  return scope
    .getByRole('row')
    .filter({ has: scope.page().getByRole('cell', { name: String(sequence), exact: true }) })
}

test('propose → accept → the trail and the desk quote show the item', async ({ page }) => {
  await page.goto(PLAN_URL)
  const planCard = card(page, 'Root canal and crown — #36')
  await expect(planCard.getByText('Approved · Active')).toBeVisible()

  // The doctor proposes a 2-session zirconia crown.
  await choose(page, 'Service', 'Porcelain Crown')
  await choose(page, 'Material', 'Zirconia')
  await page.getByRole('spinbutton', { name: 'Planned sessions' }).fill('2')
  const proposed = page.waitForResponse(
    (r) => r.url().endsWith('/api/clinic/plans/tp-03/procedures') && r.status() === 201,
  )
  await page.getByRole('button', { name: 'Propose procedure' }).click()
  const { sequence } = (await (await proposed).json()) as { sequence: number }

  const row = rowWithSequence(planCard, sequence)
  await expect(row).toContainText('Porcelain Crown — Zirconia')
  await expect(row).toContainText('Proposed')

  // The patient accepts it at the desk.
  await row.getByRole('button', { name: 'Accept Porcelain Crown' }).click()
  const accepted = page.waitForResponse((r) => r.url().includes('/decisions') && r.status() === 201)
  await page.getByRole('button', { name: 'Record decision' }).click()
  await accepted
  await expect(row).toContainText('Accepted')

  // The trail keeps both decisions, oldest first.
  await row.getByRole('button', { name: 'Trail Porcelain Crown' }).click()
  const drawer = page.locator('.ant-drawer')
  await expect(drawer.getByText('— → Proposed')).toBeVisible()
  await expect(drawer.getByText('Proposed → Accepted')).toBeVisible()
  await page.keyboard.press('Escape')

  // The quote shows it; ticking Today puts session 1 of 2 due now.
  const quote = card(page, 'Desk quote')
  const quoteRow = rowWithSequence(quote, sequence)
  await expect(quoteRow).toContainText('8.500.000 ₫')
  await quoteRow.getByRole('checkbox').check()
  await expect(quoteRow).toContainText('4.250.000 ₫')
  await expect(quote.getByText('Approved plan version (Active)')).toBeVisible()
})

test('13 — a crown with no material is refused on the material field', async ({ page }) => {
  await page.goto(PLAN_URL)

  await choose(page, 'Service', 'Porcelain Crown')
  const refused = page.waitForResponse(
    (r) => r.url().endsWith('/api/clinic/plans/tp-03/procedures') && r.status() === 422,
  )
  await page.getByRole('button', { name: 'Propose procedure' }).click()
  const body = (await (await refused).json()) as { error: { code: string; field?: string } }
  expect(body.error).toMatchObject({ code: 'PROC_MATERIAL_REQUIRED', field: 'materialOptionId' })

  await expect(page.getByText('this service requires a material choice')).toBeVisible()
})
