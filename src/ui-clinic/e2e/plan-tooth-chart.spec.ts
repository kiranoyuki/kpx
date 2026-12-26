import { expect, test, type Page } from '@playwright/test'

/**
 * Adding to a plan from its tooth chart: choose teeth, or a service that is not
 * for one, and fill in the form underneath. Each test makes its own patient,
 * because the dev DB persists.
 */

const AS = { 'X-Acting-User': 'u-mgr01' }
const form = (page: Page) => page.getByTestId('add-items')
const items = (page: Page) => page.getByTestId('plan-item')
const tooth = (page: Page, code: string) => page.getByRole('group', { name: 'Tooth chart' }).getByRole('button', { name: new RegExp(`^Tooth ${code}`) })
const surface = (page: Page, code: string, name: RegExp) => page.getByRole('group', { name: `Surfaces of tooth ${code}` }).getByRole('checkbox', { name })

async function post(page: Page, path: string, data: object): Promise<{ id: string }> {
  const answer = await page.request.post(`/api/clinic${path}`, { headers: AS, data })
  expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
  return (await answer.json()) as { id: string }
}

/** A new patient with a plan open on the screen, and these conditions on record. */
async function openPlan(page: Page, findings: object[] = []): Promise<void> {
  const stamp = String(Date.now()).slice(-8)
  const { id } = await post(page, '/patients', { fullName: `Chart ${stamp}`, phone: `08${stamp}` })
  if (findings.length > 0) await post(page, `/patients/${id}/findings`, { findings })
  const plan = await post(page, '/plans', { personId: id, doctorId: 'st-doc01', title: 'From the chart', paymentMode: 'PerSession' })
  await page.goto(`/plans/${plan.id}`)
  await expect(tooth(page, '36')).toBeVisible()
}

test('several teeth become one item each, and a filling needs a surface on every one', async ({ page }) => {
  await openPlan(page)
  await expect(form(page)).toHaveCount(0)

  await tooth(page, '46').click()
  await tooth(page, '47').click()
  await tooth(page, '48').click()
  await tooth(page, '48').click()
  await expect(form(page)).toContainText('2 teeth: 46, 47')
  await form(page).getByRole('button', { name: /^Composite Filling/ }).click()

  await surface(page, '46', /Occlusal/).check()
  await expect(form(page).locator('output')).toContainText('at least one surface on each tooth')
  await expect(form(page).getByRole('button', { name: 'Add 2 items' })).toBeDisabled()
  await surface(page, '47', /Mesial/).check()
  await surface(page, '47', /Occlusal/).check()
  await expect(form(page).locator('output')).toContainText('2.400.000')
  await form(page).getByRole('button', { name: 'Add 2 items' }).click()

  await expect(items(page)).toHaveCount(2)
  await expect(items(page).first()).toContainText('#46')
  await expect(items(page).nth(1)).toContainText('#47')
  await expect(form(page)).toHaveCount(0)
  await expect(tooth(page, '46')).toHaveAccessibleName('Tooth 46, in this plan')
})

test('a service that is not for a tooth is one press away, and gives way to a tooth', async ({ page }) => {
  await openPlan(page)
  const loose = page.getByRole('group', { name: 'Services not for a tooth' })
  const consultation = loose.getByRole('button', { name: /^Consultation/ })

  await consultation.click()
  await expect(form(page)).toContainText('Not tied to any tooth.')
  await consultation.click()
  await expect(form(page)).toHaveCount(0)

  await consultation.click()
  await tooth(page, '11').click()
  await expect(consultation).toHaveAttribute('aria-pressed', 'false')
  await expect(form(page)).toContainText('Choose a service.')
  await form(page).getByRole('button', { name: 'Clear' }).click()

  await consultation.click()
  await form(page).getByRole('button', { name: 'Add to plan' }).click()
  await expect(items(page)).toHaveCount(1)
  await expect(items(page)).toContainText('Consultation')
})

test('a condition recorded from the plan fills the form in, and the reminder chooses its tooth', async ({ page }) => {
  await openPlan(page, [{ toothCode: '16', surfaces: 'O', conditionType: 'Caries' }])

  // The reminder leads to the tooth on this page, already filled in.
  await page.getByTestId('unplanned').getByRole('button', { name: 'Choose tooth 16' }).click()
  await expect(form(page).getByRole('button', { name: /^Composite Filling/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(surface(page, '16', /Occlusal/)).toBeChecked()
  await form(page).getByRole('button', { name: 'Add to plan' }).click()
  await expect(items(page)).toHaveCount(1)
  await expect(page.getByTestId('unplanned')).toHaveCount(0)

  // Nothing is on 25 yet; recording it is enough.
  await tooth(page, '25').click()
  await form(page).getByRole('button', { name: 'Record condition' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /Gãy răng$/ }).click()
  await dialog.getByRole('button', { name: 'Save to record' }).click()
  await expect(dialog).toBeHidden()
  await expect(form(page).getByRole('button', { name: /Crown/ })).toHaveAttribute('aria-pressed', 'true')
  await form(page).getByRole('button', { name: 'Add to plan' }).click()
  await expect(items(page)).toHaveCount(2)
  await expect(page.getByTestId('unplanned')).toHaveCount(0)
})

test('one condition goes on several teeth at once, and found again it adds to its line', async ({ page }) => {
  await openPlan(page, [{ toothCode: '46', surfaces: 'O', conditionType: 'Caries' }])
  await tooth(page, '46').click()
  await tooth(page, '47').click()
  await form(page).getByRole('button', { name: 'Record condition' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Record a condition on 2 teeth: 46, 47')

  // Enter takes the closest match.
  await dialog.getByRole('searchbox', { name: 'Find a condition' }).fill('rang sau')
  await page.keyboard.press('Enter')
  await dialog.getByRole('checkbox', { name: 'Tooth 46, distal surface' }).check()
  await dialog.getByRole('checkbox', { name: 'Tooth 47, mesial surface' }).check()
  await dialog.getByRole('button', { name: 'Save and record another' }).click()
  await expect(tooth(page, '47')).toHaveAccessibleName('Tooth 47, Răng sâu M')
  await expect(tooth(page, '46')).toHaveAccessibleName('Tooth 46, Răng sâu OD')

  await dialog.getByRole('searchbox', { name: 'Find a condition' }).fill('lung lay')
  await page.keyboard.press('Enter')
  await dialog.getByRole('button', { name: 'Save to record' }).click()
  await expect(dialog).toBeHidden()
  await expect(tooth(page, '46')).toHaveAccessibleName(/^Tooth 46, (?=.*Răng sâu OD)(?=.*Lung lay)/)
})
