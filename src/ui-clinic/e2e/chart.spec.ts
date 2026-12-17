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
