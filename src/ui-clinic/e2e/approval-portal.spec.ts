import { expect, test } from '@playwright/test'

const patientUrl = `http://localhost:${process.env.KPX_PATIENT_PORT ?? '5174'}`
const headers = { 'X-Acting-User': 'u-mgr01' }

/** The patient side stays separate and read-only: it follows what the manager records. */
test('a special plan held for approval, then started: the patient sees each status on their own site', async ({ page, browser }) => {
  const title = `Portal approval ${String(Date.now())}`
  const plan = (await (await page.request.post('/api/clinic/plans', { headers, data: { personId: 'u-pat02', doctorId: 'st-doc04', title, paymentMode: 'PerSession', doneBy: 'u-doc04' } })).json()) as { id: string }

  await page.goto(`/plans/${plan.id}`)
  const main = page.getByRole('main')
  const dialog = page.getByRole('dialog')
  await main.getByRole('button', { name: 'Add item' }).click()
  await dialog.getByLabel('Service', { exact: true }).click()
  await page.keyboard.type('Orthodontic')
  await page.keyboard.press('Enter')
  await dialog.getByRole('button', { name: 'Add to plan' }).click()
  await expect(page.getByTestId('plan-item')).toContainText('Special')

  await main.getByRole('button', { name: 'Hold for approval' }).click()
  await dialog.getByLabel("Doctor's clinical justification for the special service").fill('Class II malocclusion; records support a fixed appliance.')
  await dialog.getByRole('button', { name: 'Hold for approval' }).click()
  await expect(dialog).toBeHidden()

  const patient = await browser.newPage()
  await patient.goto(`${patientUrl}/portal`)
  await patient.evaluate(() => localStorage.setItem('kpx.patient.language', 'en'))
  await patient.reload()
  await patient.getByRole('combobox', { name: 'Patient', exact: true }).click()
  await patient.locator('.ant-select-item-option', { hasText: 'Nguyễn Thị Lan Anh' }).click()
  await patient.getByRole('button', { name: 'Mock sign-in' }).click()
  const card = patient.getByTestId('treatment-plan').filter({ hasText: title })
  await expect(card).toContainText('Pending approval')

  await main.getByRole('button', { name: 'Approve and start' }).click()
  await dialog.getByRole('textbox', { name: /^Note/ }).fill('Orthodontic records reviewed.')
  await dialog.getByRole('button', { name: 'Start treatment' }).click()
  await expect(dialog).toBeHidden()

  await patient.reload()
  await expect(card).toContainText('Active')
  await expect(card.getByTestId('plan-approval')).toContainText('Approved')
  await expect(card.getByTestId('plan-approval')).toContainText('Orthodontic records reviewed.')
})
