import { expect, test, type Page } from '@playwright/test'

/**
 * "Thu tiền" beside the teeth (`decisions.md`, 2026-12-31): the finished work is
 * invoiced and paid with one press. Each test registers its own patient, because
 * the dev DB persists.
 */

const AS = { 'X-Acting-User': 'u-mgr01' }
const slip = (page: Page) => page.getByTestId('pay-slip')
const works = (page: Page) => page.getByTestId('work')
const take = (page: Page) => slip(page).getByRole('button', { name: /^Collect/ })

async function post<T = { id: string }>(page: Page, path: string, data: object): Promise<T> {
  const answer = await page.request.post(`/api/clinic${path}`, { headers: { ...AS, 'Idempotency-Key': crypto.randomUUID() }, data })
  expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
  return (await answer.json()) as T
}

interface Case { id: string; planId: string; talk: string; root: string }
/** A consultation of 200.000 đ that is finished, and a root canal of two sessions, 3.500.000 đ, agreed to. */
async function patient(page: Page): Promise<Case> {
  const stamp = String(Date.now()).slice(-8)
  const { id } = await post(page, '/patients', { fullName: `Pays ${stamp}`, phone: `06${stamp}` })
  const plan = await post(page, '/plans', { personId: id, doctorId: 'st-doc01', title: 'Root canal', paymentMode: 'PerSession' })
  const talk = await post(page, `/plans/${plan.id}/procedures`, { serviceCategoryId: 'sc-01' })
  const root = await post(page, `/plans/${plan.id}/procedures`, { serviceCategoryId: 'sc-05', plannedSessions: 2, teeth: [{ toothCode: '25' }] })
  await post(page, `/plans/${plan.id}/acceptances`, { procedureIds: [talk.id, root.id] })
  await finish(page, talk.id)
  return { id, planId: plan.id, talk: talk.id, root: root.id }
}
const finish = (page: Page, procedureId: string) => post(page, `/procedures/${procedureId}/session-records`, { progressNote: 'Done.', performedBy: 'st-doc01' })
const openPage = async (page: Page, id: string) => { await page.goto(`/patients/${id}/record`); await expect(slip(page)).toBeVisible() }

test('finished work is invoiced and paid with one press, and its row says so', async ({ page }) => {
  const { id } = await patient(page)
  await openPage(page, id)
  await expect(page.getByRole('link', { name: 'Treatment 1', exact: true })).toBeVisible()
  await expect(slip(page)).toContainText('1 services not finished3.500.000 đ')
  await take(page).click()
  await expect(slip(page).getByRole('status')).toContainText('Collected 200.000 đ, cash')
  await expect(slip(page).getByRole('status')).toContainText(/Invoice \w+-\d+/)
  await expect(slip(page)).toContainText('Nothing left to collect today.')
  await expect(works(page).filter({ hasText: 'Consultation' })).toContainText('Paid')
  await expect(page.getByTestId('figures')).toContainText('Collected200.000 đ')

  // The invoice is listed, closed until it is asked for.
  await expect(page.getByTestId('invoice-row')).toBeHidden()
  await page.getByText('Invoices made').click()
  await expect(page.getByTestId('invoice-row')).toContainText('Settled')
})

test('a part is paid now by transfer, and the rest another day together with the next session', async ({ page }) => {
  const { id, root } = await patient(page)
  await finish(page, root)
  await openPage(page, id)
  await expect(slip(page).getByTestId('due')).toHaveText('1.950.000 đ')
  await expect(slip(page).getByRole('listitem').filter({ hasText: 'session 1/2' })).toContainText('1.750.000 đ')
  const amount = slip(page).getByLabel('Amount received')
  await amount.fill('2000000')
  await expect(slip(page).getByRole('alert')).toHaveText('More than there is to collect.')
  await expect(take(page)).toBeDisabled()
  await amount.fill('1000000')
  await expect(slip(page)).toContainText('Leaves 950.000 đ owed.')
  await slip(page).getByRole('button', { name: 'Transfer' }).click()
  await expect(amount).toHaveValue('1.950.000')
  await amount.fill('1000000')
  await slip(page).getByLabel('Transaction reference').fill('FT-001')
  await take(page).click()
  await expect(slip(page).getByRole('status')).toContainText('Collected 1.000.000 đ, transfer')
  await expect(slip(page).getByRole('status')).toContainText('Still owed: 950.000 đ')
  await expect(works(page).filter({ hasText: '1/2 sessions' })).toContainText('Not fully paid')

  // What is owed is paid only when it is ticked.
  await finish(page, root)
  await page.reload()
  await expect(slip(page).getByTestId('due')).toHaveText('1.750.000 đ')
  await slip(page).getByRole('checkbox', { name: /Still owed from/ }).check()
  await expect(slip(page).getByTestId('due')).toHaveText('2.700.000 đ')
  await take(page).click()
  await expect(slip(page).getByRole('status')).toContainText('Collected 2.700.000 đ')
  await expect(slip(page).getByRole('checkbox')).toHaveCount(0)
  await expect(page.getByTestId('figures')).toContainText('Owes0 đ')
})

test('the invoice can be made alone, and paid later out of a deposit', async ({ page }) => {
  const { id } = await patient(page)
  await post(page, `/patients/${id}/deposits`, { amountVnd: 150_000, method: 'Cash' })
  await openPage(page, id)
  await slip(page).getByRole('button', { name: 'Only make the invoice, collect later' }).click()
  await expect(slip(page).getByRole('status')).toContainText('Invoice made, not paid yet')
  await expect(slip(page)).toContainText('Tick what the patient pays now.')
  await slip(page).getByRole('checkbox', { name: /Still owed from/ }).check()
  await slip(page).getByRole('button', { name: 'From the deposit' }).click()
  await expect(slip(page).getByLabel('Amount received')).toHaveValue('150.000')
  await take(page).click()
  await expect(slip(page).getByRole('status')).toContainText('Still owed: 50.000 đ')
  await expect(page.getByTestId('figures')).toContainText('Deposit held0 đ')
})

test('an amount that changed on another screen is not taken: the new one is shown first', async ({ page }) => {
  const { id, planId, root } = await patient(page)
  await openPage(page, id)
  await expect(slip(page).getByTestId('due')).toHaveText('200.000 đ')
  // Still opening, the page would read the new amount by itself.
  await expect(works(page)).toHaveCount(2)
  await page.waitForLoadState('networkidle')
  await finish(page, root)
  await take(page).click()
  await expect(slip(page).getByRole('alert')).toContainText('The new amount is shown now.')
  await expect(slip(page).getByTestId('due')).toHaveText('1.950.000 đ')
  await expect(slip(page).getByLabel('Amount received')).toHaveValue('1.950.000')

  // A discount is given in its own window, and comes off at once.
  await slip(page).getByRole('button', { name: 'Discount', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('spinbutton').fill('10')
  await dialog.getByLabel('Reason').fill('Family')
  await dialog.locator('.ant-modal-footer').getByRole('button').last().click()
  await expect(dialog).toBeHidden()
  await expect(slip(page)).toContainText('Discount 10%−195.000 đ')
  await take(page).click()
  await expect(slip(page).getByRole('status')).toContainText('Collected 1.755.000 đ')
  const { plans } = (await (await page.request.get(`/api/clinic/patients/${id}/plans`, { headers: AS })).json()) as { plans: Array<{ id: string }> }
  expect(plans.map((p) => p.id)).toEqual([planId])
})

test('an answer lost on the way does not take the money twice', async ({ page }) => {
  const { id } = await patient(page)
  await openPage(page, id)
  // It arrives and is saved; only the answer is lost.
  await page.route('**/settlements', async (route) => { await route.fetch(); await route.abort() }, { times: 1 })
  await take(page).click()
  await expect(slip(page).getByRole('alert')).toBeVisible()
  await expect(slip(page).getByRole('checkbox')).toHaveCount(0)
  await expect(take(page)).toHaveCount(0)
  await expect(page.getByTestId('figures')).toContainText('Collected200.000 đ')
})

test('work that somebody else invoiced first is refused in sight, and what was paid before does not stand in for it', async ({ page }) => {
  const { id, planId } = await patient(page)
  await openPage(page, id)
  await take(page).click()
  await expect(slip(page).getByRole('status')).toContainText('Collected 200.000 đ')
  await page.getByRole('button', { name: 'Finish session 1/2' }).click()
  await page.getByTestId('done-form').getByRole('button', { name: 'Save' }).click()
  await expect(slip(page).getByTestId('due')).toHaveText('1.750.000 đ')
  await page.waitForLoadState('networkidle')

  await post(page, `/plans/${planId}/bill`, {})
  await take(page).click()
  await expect(slip(page).getByRole('alert')).toContainText('The new amount is shown now.')
  await expect(slip(page).getByRole('status')).toHaveCount(0)
  // It is owed on their invoice now, and paid when it is ticked.
  await slip(page).getByRole('checkbox').click()
  await take(page).click()
  await expect(slip(page).getByRole('status')).toContainText('Collected 1.750.000 đ')
  await expect(slip(page).getByRole('alert')).toHaveCount(0)
})

test('a doctor sees what waits for payment, and no amount', async ({ page }) => {
  const { id } = await patient(page)
  await page.addInitScript(() => sessionStorage.setItem('kpx.viewRole', 'Doctor'))
  await page.goto(`/patients/${id}/record`)
  const desk = page.getByTestId('at-desk')
  await expect(desk).toContainText('Finished and waiting for payment: 1')
  await expect(desk).toContainText('Consultation')
  await expect(works(page)).toHaveCount(2)
  await expect(page.getByRole('main')).not.toContainText(/\d\s?đ(?![\p{L}])/u)
  await expect(slip(page)).toHaveCount(0)
  await expect(page.getByText('Invoices made')).toHaveCount(0)
})
