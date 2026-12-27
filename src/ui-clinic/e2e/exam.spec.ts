import { expect, test, type Page } from '@playwright/test'

/**
 * "Khám răng": choose a condition, press every tooth that has it, save once.
 * Each test registers its own patient, because the dev DB persists.
 */

const AS = { 'X-Acting-User': 'u-mgr01' }
const chart = (page: Page) => page.getByRole('group', { name: 'Tooth chart' })
const tooth = (page: Page, code: string) => chart(page).getByRole('button', { name: new RegExp(`^Tooth ${code}(?!.* surface$)`) })
const surface = (page: Page, code: string, name: string) => chart(page).getByRole('button', { name: `Tooth ${code}, ${name} surface`, exact: true })
const lines = (page: Page) => page.getByTestId('exam-line')

async function choose(page: Page, name: string): Promise<void> {
  await page.getByRole('searchbox', { name: 'Find a condition' }).fill(name)
  await page.getByRole('group', { name: 'Condition', exact: true }).getByRole('button', { name: new RegExp(`${name}$`) }).click()
}

/** A new patient's record inside a plan, with these conditions on it already. */
async function openRecord(page: Page, findings: object[] = []): Promise<string> {
  const post = async (path: string, data: object) => {
    const answer = await page.request.post(`/api/clinic${path}`, { headers: AS, data })
    expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
    return (await answer.json()) as { id: string }
  }
  const stamp = String(Date.now()).slice(-8)
  const { id } = await post('/patients', { fullName: `Exam ${stamp}`, phone: `07${stamp}` })
  if (findings.length > 0) await post(`/patients/${id}/findings`, { findings })
  const plan = await post('/plans', { personId: id, doctorId: 'st-doc01', title: 'First look', paymentMode: 'PerSession' })
  await page.goto(`/plans/${plan.id}/record`)
  await expect(tooth(page, '26')).toBeVisible()
  return plan.id
}

test('one pass over the mouth is saved once', async ({ page }) => {
  await openRecord(page)
  await page.getByRole('button', { name: 'Exam', exact: true }).click()

  // Nothing chosen yet: pressing a tooth says what to do, and marks nothing.
  await tooth(page, '31').click()
  await expect(page.getByText('Choose a condition first.')).toBeVisible()
  await expect(lines(page)).toHaveCount(0)

  await choose(page, 'Lung lay')
  for (const code of ['31', '41', '42']) await tooth(page, code).click()
  await tooth(page, '42').click()
  await expect(lines(page)).toHaveCount(2)

  // Decay goes on a surface; S3 is one press more on the same line.
  await choose(page, 'Răng sâu')
  await surface(page, '26', 'occlusal').click()
  await surface(page, '26', 'mesial').click()
  await choose(page, 'Sâu răng S3')
  await tooth(page, '26').click()
  await expect(lines(page)).toHaveCount(3)
  await expect(lines(page).first()).toContainText('26')
  await expect(lines(page).first()).toContainText('Sâu răng S3 MO')
  await lines(page).first().getByRole('textbox', { name: 'Note, tooth 26' }).fill('Cold hurts')
  await lines(page).nth(1).getByRole('checkbox', { name: 'Only watch, tooth 41' }).check()

  // Read the other way round.
  await page.getByRole('button', { name: 'By condition' }).click()
  await expect(page.getByTestId('by-condition').filter({ hasText: 'Lung lay' })).toContainText('41')

  await page.getByRole('button', { name: 'Save to record (conditions: 3, teeth: 3)' }).click()
  await expect(tooth(page, '26')).toHaveAccessibleName('Tooth 26, Sâu răng S3 MO')
  await expect(tooth(page, '31')).toHaveAccessibleName('Tooth 31, Lung lay')
  await expect(tooth(page, '42')).toHaveAccessibleName('Tooth 42')
  await expect(page.getByText('Exam: 3 conditions, teeth: 3')).toHaveCount(1)
})

test('what is not saved waits while another page is looked at, and is not dropped without asking', async ({ page }) => {
  const planId = await openRecord(page)
  await page.getByRole('button', { name: 'Exam', exact: true }).click()
  await choose(page, 'Mất răng')
  await tooth(page, '36').click()

  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/plans/${planId}$`))
  await page.getByRole('link', { name: 'Clinical record' }).click()
  await expect(lines(page)).toHaveCount(1)

  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.locator('.ant-modal-confirm-title')).toHaveText('Leave without saving? Conditions not saved: 1')
  await page.getByRole('button', { name: 'Go on with the exam' }).click()
  await expect(lines(page)).toHaveCount(1)
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: 'Leave', exact: true }).click()
  await expect(lines(page)).toHaveCount(0)
  await expect(tooth(page, '36')).toHaveAccessibleName('Tooth 36')
})

test('an exam not saved stays with its own patient', async ({ page }) => {
  const other = await openRecord(page)
  await openRecord(page)
  await page.getByRole('button', { name: 'Exam', exact: true }).click()
  await choose(page, 'Mất răng')
  await tooth(page, '36').click()
  await expect(lines(page)).toHaveCount(1)

  // Straight to the other patient's record, without the page being loaded again.
  await page.evaluate(`history.pushState({}, '', '/plans/${other}/record'); dispatchEvent(new PopStateEvent('popstate'))`)
  await expect(page.getByRole('button', { name: 'Exam', exact: true })).toBeVisible()
  await expect(lines(page)).toHaveCount(0)
  await expect(tooth(page, '36')).toHaveAccessibleName('Tooth 36')
  await page.goBack()
  await expect(lines(page)).toHaveCount(1)
})

test('a condition found again adds to the line that is there', async ({ page }) => {
  await openRecord(page, [{ toothCode: '16', surfaces: 'O', conditionType: 'Caries' }])
  await page.getByRole('button', { name: 'Exam', exact: true }).click()
  await choose(page, 'Sâu răng S2')
  await surface(page, '16', 'distal').click()
  // The chart shows the one line it will be, before it is saved and after.
  await expect(tooth(page, '16')).toHaveAccessibleName('Tooth 16, Sâu răng S2 OD')
  await page.getByRole('button', { name: 'Save to record (conditions: 1, teeth: 1)' }).click()
  await expect(page.getByRole('button', { name: 'Exam', exact: true })).toBeVisible()
  await expect(tooth(page, '16')).toHaveAccessibleName('Tooth 16, Sâu răng S2 OD')
})
