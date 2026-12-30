import { expect, test, type Page } from '@playwright/test'

/**
 * The tabs of a patient's page (`decisions.md`, 2026-12-28), on the seed's
 * Hoàng Văn Tuấn. Other specs book this patient too, on days that depend on the
 * clock, so which booking comes first is not known here: the seed's own is.
 */

const PATIENT = '/patients/u-pat01'
const tabs = (page: Page) => page.getByRole('navigation', { name: 'Parts of the patient page' }).getByRole('link')
const open = (page: Page, name: string) => tabs(page).filter({ hasText: name }).click()
const main = (page: Page) => page.getByRole('main')

test('every part has its tab and its address, and the browser’s Back goes from tab to tab', async ({ page }) => {
  await page.goto(PATIENT)
  await expect(tabs(page)).toHaveText(['Overview', 'Medical history', /^Teeth/, 'Services', 'Treatment history', /^Payments/, 'Pictures', /^Lab/, 'Appointments', 'Entries'])
  await expect(tabs(page).first()).toHaveAttribute('aria-current', 'page')
  // The first tab still has everything the page had.
  for (const name of ['Treatment plans', 'Clinical record', 'Invoices', 'Medical history', 'Appointments', 'Recent entries']) await expect(main(page).getByRole('heading', { name, exact: true })).toBeVisible()
  await expect(page.getByTestId('figures')).toContainText('Value of services34.900.000 đ')
  await expect(page.getByTestId('figures')).toContainText('Deposit held5.000.000 đ')

  for (const [name, address, heading] of [
    ['Medical history', 'health', 'Medical history'], ['Teeth', 'record', 'Tooth chart'], ['Services', 'services', 'Treatment plans'], ['Treatment history', 'sessions', 'Sessions done'],
    ['Payments', 'payments', 'Invoices'], ['Pictures', 'pictures', 'Pictures'], ['Lab', 'labo', /^Lab/], ['Appointments', 'appointments', 'Appointments'], ['Entries', 'entries', 'Everything recorded'],
  ] as const) {
    await open(page, name)
    await expect(page).toHaveURL(new RegExp(`${PATIENT}/${address}$`))
    await expect(main(page).getByRole('heading', typeof heading === 'string' ? { name: heading, exact: true } : { name: heading })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Hoàng Văn Tuấn', level: 1 })).toBeVisible()
  }
  await page.goBack()
  await expect(page).toHaveURL(new RegExp(`${PATIENT}/appointments$`))
  await expect(page.getByTestId('appointment-row').filter({ hasText: '25/08' }).filter({ hasText: 'Trần Văn Minh' }).first()).toBeVisible()

  await page.goto(`${PATIENT}/nothing-here`)
  await expect(page).toHaveURL(new RegExp(`${PATIENT}$`))
})

test('booking and a second plan start on their own tabs, not at the top of the page', async ({ page }) => {
  const book = main(page).getByRole('button', { name: 'Book', exact: true })
  const plan = main(page).getByRole('button', { name: 'New plan', exact: true })
  await page.goto(PATIENT)
  await expect(page.getByTestId('finding').first()).toBeVisible()
  await expect(book).toHaveCount(0)
  await expect(plan).toHaveCount(0)

  await open(page, 'Services')
  // Closed until its row is pressed, or its arrow.
  const arrow = page.getByRole('button', { name: 'Items of Lower right molar implant — #46' })
  await expect(arrow).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByTestId('service')).toHaveCount(0)
  await arrow.press('Enter')
  await expect(arrow).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByTestId('service').filter({ hasText: 'Dental Implant' })).toContainText('25.000.000 đ')
  await expect(page.getByTestId('service').getByRole('button', { name: 'Delete' })).toHaveCount(0)
  await page.getByTestId('plan-row').filter({ has: arrow }).getByRole('cell').nth(1).click()
  await expect(page.getByTestId('service')).toHaveCount(0)
  await plan.click()
  await expect(page.getByRole('dialog').getByLabel('Plan name')).toBeVisible()
  await page.keyboard.press('Escape')

  await open(page, 'Appointments')
  await book.click()
  await expect(page.getByRole('dialog')).toContainText('Hoàng Văn Tuấn')
})

test('with two open plans the chart marks the teeth of both, and a service goes into the one chosen', async ({ page, request }) => {
  const post = async (path: string, data: object) => {
    const answer = await request.post(`/api/clinic${path}`, { headers: { 'X-Acting-User': 'u-mgr01' }, data })
    expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
    return (await answer.json()) as { id: string }
  }
  const stamp = String(Date.now()).slice(-8)
  const patient = await post('/patients', { fullName: `Two plans ${stamp}`, phone: `08${stamp}` })
  const first = await post('/plans', { personId: patient.id, doctorId: 'st-doc01', title: 'The first plan', paymentMode: 'PerSession' })
  await post(`/plans/${first.id}/procedures`, { serviceCategoryId: 'sc-03', materialOptionId: 'mo-fill-std', teeth: [{ toothCode: '26', surfaces: 'O' }] })
  await post('/plans', { personId: patient.id, doctorId: 'st-doc04', title: 'The second plan', paymentMode: 'PerSession' })
  await page.goto(`/patients/${patient.id}/record`)
  await expect(page.getByRole('button', { name: 'Tooth 26, has a service' })).toBeVisible()
  await expect(page.getByTestId('record-plan')).toHaveCount(2)

  const dialog = page.getByRole('dialog')
  const into = dialog.getByRole('combobox', { name: /^Into a plan of record/ })
  const choose = async (name: string) => {
    await into.click()
    const list = page.locator('.ant-select-dropdown:visible')
    // Pressed while it still slides open, a line may not take.
    await expect(list).not.toHaveClass(/ant-slide-up/)
    await list.locator('.ant-select-item-option', { hasText: name }).click()
  }
  const add = async () => {
    await dialog.getByRole('searchbox', { name: 'Find a service' }).fill('Consultation')
    await page.keyboard.press('Enter')
    await dialog.getByRole('button', { name: 'Add to plan' }).click()
    await expect(dialog).toBeHidden()
  }
  const plan = (name: string) => page.getByTestId('record-plan').filter({ hasText: name })
  // The doctor proposing it is the chosen plan's.
  await main(page).getByRole('button', { name: 'Add item' }).click()
  await choose('The first plan')
  await dialog.getByRole('searchbox', { name: 'Find a service' }).fill('Consultation')
  await page.keyboard.press('Enter')
  await expect(dialog.getByTestId('chosen-service')).toContainText('Trần Văn Minh')
  await choose('The second plan')
  await expect(dialog.getByTestId('chosen-service')).toContainText('Lâm Thị Quỳnh')
  await add()
  await expect(plan('The second plan')).toContainText('Items: 1')

  // Or into a new one beside them, made when it is saved.
  await main(page).getByRole('button', { name: 'Add item' }).click()
  await choose('New plan: ')
  await expect(dialog.getByTestId('new-plan')).toBeVisible()
  await add()
  await expect(page.getByTestId('record-plan')).toHaveCount(3)
  await expect(plan('The first plan')).toContainText('Items: 1')
})

test('finished work without an invoice is counted on Payments and listed there', async ({ page, request }) => {
  const post = async (path: string, data: object) => {
    const answer = await request.post(`/api/clinic${path}`, { headers: { 'X-Acting-User': 'u-mgr01' }, data })
    expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
    return (await answer.json()) as { id: string }
  }
  const stamp = String(Date.now()).slice(-8)
  const patient = await post('/patients', { fullName: `Tabs ${stamp}`, phone: `09${stamp}` })
  await page.goto(`/patients/${patient.id}`)
  await expect(tabs(page).filter({ hasText: 'Payments' })).toHaveText('Payments')

  const plan = await post('/plans', { personId: patient.id, doctorId: 'st-doc01', title: 'Only a consultation', paymentMode: 'PerSession' })
  const service = await post(`/plans/${plan.id}/procedures`, { serviceCategoryId: 'sc-01' })
  await post(`/plans/${plan.id}/acceptances`, { procedureIds: [service.id] })
  const session = await post(`/procedures/${service.id}/sessions`, { performedBy: 'st-doc01' })
  await post(`/sessions/${session.id}/complete`, { progressNote: 'Examined and advised.' })
  await page.reload()
  await expect(tabs(page).filter({ hasText: 'Payments' })).toHaveText('Payments 1')
  await open(page, 'Payments')
  await expect(main(page).getByRole('heading', { name: 'Not invoiced yet', exact: true })).toBeVisible()
  await open(page, 'Treatment history')
  await expect(main(page)).toContainText('Examined and advised.')
})

test('the doctor has no Payments tab, and its address leads back to the first', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('kpx.viewRole', 'Doctor'))
  await page.goto(`${PATIENT}/payments`)
  await expect(page).toHaveURL(new RegExp(`${PATIENT}$`))
  await expect(tabs(page)).toHaveCount(9)
  for (const name of ['Overview', 'Services', 'Treatment history', 'Pictures', 'Lab', 'Entries']) {
    await open(page, name)
    if (name === 'Services') {
      await page.getByRole('button', { name: 'Items of Lower right molar implant — #46' }).click()
      await expect(page.getByTestId('service').filter({ hasText: 'Dental Implant' })).toBeVisible()
    }
    await page.waitForLoadState('networkidle')
    await expect(main(page)).not.toContainText(/\d\s?đ(?![\p{L}])/u)
  }
})
