import { expect, test, type Page } from '@playwright/test'

/**
 * The panel beside the chart: the tooth being examined drawn large, and its ring to press.
 * On a patient's page it stands in the place of the payment (`decisions.md`, 2026-12-31).
 */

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

interface Patient { id: string; planId: string }
/** A patient with a finished consultation that is not paid yet. */
async function patient(page: Page): Promise<Patient> {
  const post = async (path: string, data: object) => {
    const answer = await page.request.post(`/api/clinic${path}`, { headers: AS, data })
    expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
    return (await answer.json()) as { id: string }
  }
  const stamp = String(Date.now()).slice(-8)
  const { id } = await post('/patients', { fullName: `Beside ${stamp}`, phone: `07${stamp}` })
  const plan = await post('/plans', { personId: id, doctorId: 'st-doc01', title: 'First look', paymentMode: 'PerSession' })
  const talk = await post(`/plans/${plan.id}/procedures`, { serviceCategoryId: 'sc-01' })
  await post(`/plans/${plan.id}/acceptances`, { procedureIds: [talk.id] })
  await post(`/procedures/${talk.id}/session-records`, { progressNote: 'Done.', performedBy: 'st-doc01' })
  await page.goto(`/patients/${id}/record`)
  await expect(page.getByTestId('pay-slip')).toBeVisible()
  return { id, planId: plan.id }
}
const tooth = (page: Page, code: string) => chart(page).getByRole('button', { name: new RegExp(`^Tooth ${code}(?!.* surface$)`) })
const lines = (page: Page) => page.getByTestId('exam-line')
async function choose(page: Page, name: string): Promise<void> {
  await page.getByRole('searchbox', { name: 'Find a condition' }).fill(name)
  await page.getByRole('group', { name: 'Condition', exact: true }).getByRole('button', { name: new RegExp(`${name}$`) }).click()
}

test('one tooth is examined beside the list, and saved it gives its place back to the payment', async ({ page }) => {
  const { id } = await patient(page)
  await tooth(page, '46').click()
  await expect(page).toHaveURL(new RegExp(`/patients/${id}/record/46$`))
  await expect(page.getByTestId('pay-slip')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Take payment 200.000 đ' })).toBeVisible()
  await expect(page.getByTestId('record-row')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()

  await choose(page, 'Răng sâu')
  await page.locator('.k-atooth').getByRole('checkbox', { name: 'Tooth 46, occlusal surface', exact: true }).click()
  await lines(page).getByRole('textbox', { name: 'Note, tooth 46' }).fill('Cold hurts')
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeInViewport()
  await page.getByRole('button', { name: 'Save', exact: true }).click()

  await expect(page.getByTestId('pay-slip')).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`/patients/${id}/record$`))
  const row = page.getByTestId('record-row').filter({ hasText: 'Răng sâu O' })
  await expect(row).toContainText('Cold hurts')
  await expect(row.getByRole('button', { name: 'Add a service', exact: true })).toBeVisible()

  // What is on record is corrected from the same panel.
  const onTooth = page.getByTestId('tooth-row').filter({ has: row })
  await onTooth.getByRole('button', { name: '46', exact: true }).click()
  await expect(onTooth).toHaveClass(/k-here/)
  await page.getByTestId('recorded-line').getByRole('button', { name: 'Mistake' }).click()
  await page.getByRole('dialog').locator('.ant-modal-footer').getByRole('button').last().click()
  await expect(page.getByTestId('recorded-line')).toHaveCount(0)
})

test('going on to another tooth keeps what is not saved, and nothing is dropped without asking', async ({ page }) => {
  await patient(page)
  await tooth(page, '46').click()
  await choose(page, 'Lung lay')
  await tooth(page, '36').click()
  await expect(heading(page, '36')).toBeVisible()
  await expect(lines(page)).toHaveCount(0)
  await expect(page.getByRole('main')).toContainText('Not saved yet on other teeth: 46.')
  await choose(page, 'Lung lay')

  // Also on the way to the payment.
  await page.getByRole('button', { name: 'Take payment 200.000 đ' }).click()
  await expect(page.locator('.ant-modal-confirm-title')).toHaveText('Leave without saving? Conditions not saved: 2')
  await page.getByRole('button', { name: 'Go on with the exam' }).click()
  await page.getByRole('button', { name: 'Save all (2)' }).click()
  await expect(page.getByTestId('pay-slip')).toBeVisible()
  await expect(page.getByTestId('record-row').filter({ hasText: 'Lung lay' })).toHaveCount(2)
})

test('from one tooth to several, in an exam of its own that stays open', async ({ page }) => {
  await patient(page)
  await tooth(page, '46').click()
  await choose(page, 'Lung lay')
  await page.getByRole('button', { name: 'Record on several teeth' }).click()
  await expect(page.getByTestId('marked-tooth')).toHaveCount(1)
  await choose(page, 'Vôi răng')
  for (const code of ['31', '41']) await tooth(page, code).click()
  await expect(lines(page)).toHaveCount(3)
  // A tooth pressed there stays there.
  await page.getByRole('button', { name: 'Save all (3)' }).click()
  await expect(page.getByRole('button', { name: 'All saved' })).toBeDisabled()
  await tooth(page, '26').click()
  await expect(page.getByTestId('marked-tooth')).toHaveCount(4)
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.getByTestId('pay-slip')).toBeVisible()
  // The two with tartar are not put together.
  await expect(page.getByTestId('tooth-row')).toHaveCount(4)
})

test('a save that takes its time does not bring anybody back from where they went', async ({ page }) => {
  const { id } = await patient(page)
  const slowly = async (code: string) => {
    await tooth(page, code).click()
    await choose(page, 'Lung lay')
    let answer = () => {}
    const held = new Promise<void>((resolve) => { answer = resolve })
    await page.route('**/findings', async (route) => { await held; await route.continue() }, { times: 1 })
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    return answer
  }
  let answer = await slowly('46')
  await tooth(page, '36').click()
  answer()
  await expect(page.getByTestId('record-row').filter({ hasText: 'Lung lay' })).toHaveCount(1)
  await expect(page.getByText('Tooth 46 saved.')).toBeVisible()
  await expect(heading(page, '36')).toBeVisible()

  answer = await slowly('26')
  await page.getByRole('link', { name: /^Appointments/ }).last().click()
  await expect(page).toHaveURL(new RegExp(`/patients/${id}/appointments$`))
  const done = page.waitForResponse('**/findings')
  answer()
  await done
  await page.waitForLoadState('networkidle')
  await expect(page).toHaveURL(new RegExp(`/patients/${id}/appointments$`))
})
