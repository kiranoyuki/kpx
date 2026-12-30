import { expect, test, type Page } from '@playwright/test'

/** The panel beside the chart: the tooth being examined drawn large, and its ring to press. */

const AS = { 'X-Acting-User': 'u-mgr01' }
const chart = (page: Page) => page.getByRole('group', { name: 'Tooth chart' })
const heading = (page: Page, code: string) => page.getByRole('heading', { name: `Tooth ${code}`, exact: true })

test('the chart stays as wide when the exam opens, and the large ring marks a surface', async ({ page }) => {
  const stamp = String(Date.now()).slice(-8)
  const made = await page.request.post('/api/clinic/patients', { headers: AS, data: { fullName: `Panel ${stamp}`, phone: `07${stamp}` } })
  expect(made.ok()).toBe(true)
  const { id } = (await made.json()) as { id: string }
  await page.goto(`/patients/${id}/record`)
  await expect(chart(page)).toBeVisible()
  const before = await chart(page).boundingBox()

  await chart(page).getByRole('button', { name: /^Tooth 36/ }).click()
  await expect(heading(page, '36')).toBeVisible()
  const after = await chart(page).boundingBox()
  expect([after?.x, after?.width]).toEqual([before?.x, before?.width])

  // Decay waits for its surface: pressed on the panel, it is on the chart too.
  await page.getByRole('searchbox', { name: 'Find a condition' }).fill('Răng sâu')
  await page.getByRole('group', { name: 'Condition', exact: true }).getByRole('button', { name: /Răng sâu$/ }).click()
  const panel = page.locator('.k-atooth')
  await panel.getByRole('checkbox', { name: 'Tooth 36, occlusal surface', exact: true }).click()
  await expect(page.getByTestId('exam-line')).toContainText('Răng sâu O')
  await expect(chart(page).getByRole('button', { name: 'Tooth 36, Răng sâu O', exact: true })).toBeVisible()

  // On a phone the tooth being examined comes before the chart.
  await page.setViewportSize({ width: 390, height: 844 })
  expect((await heading(page, '36').boundingBox())?.y ?? 0).toBeLessThan((await chart(page).boundingBox())?.y ?? 0)
  expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390)
})
