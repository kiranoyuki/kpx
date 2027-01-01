import { expect, test } from '@playwright/test'

const patientUrl = `http://localhost:${process.env.KPX_PATIENT_PORT ?? '5174'}`
const headers = { 'X-Acting-User': 'u-mgr01' }

/** The patient side stays separate and read-only: it follows what the manager records. */
test('a special service: the patient reads why on their own site, and their yes starts the plan', async ({ page, browser }) => {
  const title = `Portal plan ${String(Date.now())}`
  const plan = (await (await page.request.post('/api/clinic/plans', { headers, data: { personId: 'u-pat02', doctorId: 'st-doc04', title, paymentMode: 'PerSession', doneBy: 'u-doc04' } })).json()) as { id: string }

  await page.goto(`/plans/${plan.id}/record`)
  const main = page.getByRole('main')
  const dialog = page.getByRole('dialog')
  await main.getByRole('button', { name: 'Add item', exact: true }).click()
  await dialog.getByRole('searchbox', { name: 'Find a service' }).fill('dv00208')
  await page.keyboard.press('Enter')
  // It may stay empty: written, the patient reads it.
  await expect(dialog.getByRole('button', { name: 'Add to plan' })).toBeEnabled()
  await dialog.getByLabel("Doctor's clinical justification for the special service").fill('Class II malocclusion; records support a fixed appliance.')
  await dialog.getByRole('button', { name: 'Add to plan' }).click()
  await expect(dialog).toBeHidden()
  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await expect(page.getByTestId('plan-item')).toContainText('Special')

  const patient = await browser.newPage()
  await patient.goto(`${patientUrl}/portal`)
  await patient.evaluate(() => localStorage.setItem('kpx.patient.language', 'en'))
  await patient.reload()
  await patient.getByRole('combobox', { name: 'Patient', exact: true }).click()
  await patient.locator('.ant-select-item-option', { hasText: 'Nguyễn Thị Lan Anh' }).click()
  await patient.getByRole('button', { name: 'Mock sign-in' }).click()
  const card = patient.getByTestId('treatment-plan').filter({ hasText: title })
  await expect(card).toContainText('Awaiting your decision')
  await expect(card.getByTestId('plan-special')).toContainText('records support a fixed appliance')

  await main.getByRole('button', { name: 'Patient agrees', exact: true }).click()
  await dialog.getByRole('button', { name: 'Record agreement' }).click()
  await expect(dialog).toBeHidden()

  await patient.reload()
  await expect(card).toContainText('In treatment')
})
