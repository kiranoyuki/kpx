import { expect, test, type Page } from '@playwright/test'

/**
 * "Đang ở phòng khám" on the lists of plans and of patients. Each run brings in
 * its own two patients and lets them go again, because the dev DB persists.
 */

const AS = { 'X-Acting-User': 'u-mgr01' }

async function post(page: Page, path: string, data: object = {}): Promise<{ id: string }> {
  const answer = await page.request.post(`/api/clinic${path}`, { headers: AS, data })
  expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
  return (await answer.json()) as { id: string }
}

async function seat(page: Page, visitId: string): Promise<void> {
  const today = (await (await page.request.get('/api/clinic/desk/today', { headers: AS })).json()) as { chairs: Array<{ id: string; available: boolean; occupied: boolean }> }
  await post(page, `/visits/${visitId}/seat`, { chairId: today.chairs.find((c) => c.available && !c.occupied)?.id })
}
async function finish(page: Page, visitId: string): Promise<void> {
  await post(page, `/visits/${visitId}/leave-chair`)
  await post(page, `/visits/${visitId}/finish`)
}

test('both lists show who is in the clinic, until the visit is finished', async ({ page }) => {
  const stamp = String(Date.now()).slice(-8)
  const withPlan = `Đang Điều Trị ${stamp}`
  const newcomer = `Mới Đến ${stamp}`
  const { id: planned } = await post(page, '/patients', { fullName: withPlan, phone: `07${stamp}` })
  const { id: unplanned } = await post(page, '/patients', { fullName: newcomer, phone: `03${stamp}` })
  await post(page, '/plans', { personId: planned, doctorId: 'st-doc01', title: `Fillings ${stamp}` })
  const { id: visit } = await post(page, '/visits', { personId: planned, reason: 'Filling' })
  const { id: firstVisit } = await post(page, '/visits', { personId: unplanned, reason: 'Toothache' })

  const only = page.getByRole('button', { name: /^In the clinic \d+$/ })
  const everyone = page.getByRole('button', { name: 'Everyone', exact: true })
  const plan = page.getByTestId('plan-row').filter({ hasText: withPlan })
  const patient = (name: string) => page.getByTestId('patient-row').filter({ hasText: name })

  await page.goto('/plans')
  await expect(everyone).toHaveAttribute('aria-pressed', 'true')
  await only.click()
  await expect(page.getByTestId('here-without-plan').filter({ hasText: newcomer })).toContainText('Waiting')
  await page.getByRole('searchbox').fill(stamp)
  await expect(plan).toContainText('Waiting')
  await plan.getByRole('link', { name: `Fillings ${stamp}` }).click()
  await expect(page.getByRole('heading', { name: `Fillings ${stamp}`, level: 1 })).toBeVisible()
  await page.goBack()
  await expect(only).toHaveAttribute('aria-pressed', 'true')
  await expect(plan).toHaveCount(1)

  // A new patient has no plan to be found by: the way in is their record.
  await page.getByRole('searchbox').fill('')
  await page.getByTestId('here-without-plan').filter({ hasText: newcomer }).getByRole('link', { name: 'Clinical record' }).click()
  await expect(page).toHaveURL(new RegExp(`/patients/${unplanned}/record`))

  // The list of patients opens on who is here, also when it is pressed again.
  await seat(page, visit)
  await page.goto('/patients')
  await expect(only).toHaveAttribute('aria-pressed', 'true')
  await everyone.click()
  await expect(everyone).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Patients' }).click()
  await expect(only).toHaveAttribute('aria-pressed', 'true')
  await expect(patient(withPlan)).toContainText('In the chair')
  await expect(patient(newcomer)).toContainText('Waiting')
  await patient(newcomer).getByRole('link', { name: newcomer }).click()
  await expect(page.getByRole('heading', { name: newcomer, level: 1 })).toBeVisible()
  await page.goBack()
  await expect(only).toHaveAttribute('aria-pressed', 'true')

  await finish(page, visit)
  await page.reload()
  await expect(patient(newcomer)).toHaveCount(1)
  await expect(patient(withPlan)).toHaveCount(0)

  // Someone who has left is still found from here, and is never offered to be registered again.
  await page.getByRole('searchbox').fill(`07${stamp}`)
  await expect(page.getByText('Not in the clinic now. Found among all patients: 1.')).toBeVisible()
  await expect(page.getByText('No patient found.')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show everyone' }).click()
  await expect(everyone).toHaveAttribute('aria-pressed', 'true')
  await expect(patient(withPlan)).toHaveCount(1)
  await expect(patient(withPlan)).not.toContainText('In the chair')

  await seat(page, firstVisit)
  await finish(page, firstVisit)
})

for (const role of ['Manager', 'Doctor']) {
  test(`${role}: patients opens on who is here, also from a patient's page, and "Everyone" shows the others`, async ({ page }) => {
    await page.addInitScript((r) => { sessionStorage.setItem('kpx.viewRole', r) }, role)
    await page.goto('/patients')
    await expect(page.getByRole('button', { name: /^In the clinic \d+$/ })).toHaveAttribute('aria-pressed', 'true')

    await page.goto('/patients/u-pat02')
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Patients/ }).click()
    await expect(page.getByRole('heading', { name: 'Patients', level: 1 })).toBeVisible()
    await page.getByRole('button', { name: 'Everyone', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Everyone', exact: true })).toHaveAttribute('aria-pressed', 'true')
  })
}
