import { expect, test } from '@playwright/test'

const patientUrl = `http://localhost:${process.env.KPX_PATIENT_PORT ?? '5174'}`
const patientName = 'Nguyễn Thị Lan Anh'

test('doctor submits a special plan → patient sees pending → manager approves → patient sees active', async ({ page, browser }) => {
  test.setTimeout(120_000)
  const title = `Portal approval ${String(Date.now())}`

  await page.goto('/plans?person=u-pat02')
  await page.evaluate(() => localStorage.setItem('kpx.actingUser', 'u-doc04'))
  await page.reload()
  await page.getByRole('textbox', { name: 'New plan title' }).fill(title)
  await page.getByRole('combobox', { name: 'Lead doctor' }).click()
  await page.locator('.ant-select-item-option', { hasText: 'Lâm Thị Quỳnh' }).click()
  await page.getByRole('button', { name: 'Open plan' }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()

  await page.getByRole('combobox', { name: 'Service', exact: true }).fill('Orthodontic')
  await page.keyboard.press('Enter')
  await page.getByRole('combobox', { name: 'Material', exact: true }).click()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Propose procedure' }).click()
  await expect(page.getByRole('row', { name: /Orthodontic Braces/ })).toBeVisible()

  await page.getByLabel('Clinical justification (required for special procedures)').fill('Class II malocclusion; records support fixed appliance treatment.')
  await page.getByRole('button', { name: 'Submit for manager approval' }).click()
  await expect(page.getByText('Plan status updated: PendingApproval')).toBeVisible()
  await page.screenshot({ path: '../../Design/proof/s4/clinic-plan-pending.png', fullPage: true })

  const patient = await browser.newPage()
  await patient.goto(`${patientUrl}/portal`)
  await patient.evaluate(() => localStorage.setItem('kpx.patient.language', 'en'))
  await patient.reload()
  await patient.getByRole('combobox', { name: 'Patient', exact: true }).click()
  await patient.locator('.ant-select-item-option', { hasText: patientName }).click()
  await patient.getByRole('button', { name: 'Mock sign-in' }).click()
  const pendingCard = patient.getByTestId('treatment-plan').filter({ hasText: title })
  await expect(pendingCard).toContainText('Pending approval')
  await expect(pendingCard.getByTestId('plan-approval')).toContainText('Pending')

  await page.evaluate(() => localStorage.setItem('kpx.actingUser', 'u-mgr01'))
  await page.reload()
  await page.getByLabel('Manager review note').fill('Approved after reviewing the orthodontic records.')
  await page.getByRole('button', { name: 'Approve plan' }).click()
  await expect(page.getByText('Plan status updated: Active')).toBeVisible()
  await page.screenshot({ path: '../../Design/proof/s4/clinic-plan-active.png', fullPage: true })

  await patient.reload()
  const activeCard = patient.getByTestId('treatment-plan').filter({ hasText: title })
  await expect(activeCard).toContainText('Active')
  await expect(activeCard.getByTestId('plan-approval')).toContainText('Approved')
  await expect(activeCard.getByTestId('plan-approval')).toContainText('Approved after reviewing the orthodontic records.')
  await expect(activeCard.getByTestId('plan-approval')).toContainText('Nguyễn Thị Hương')
  await patient.screenshot({ path: '../../Design/proof/p2/patient-plan-active.png', fullPage: true })
})
