import { expect, test, type Page } from '@playwright/test'

/**
 * "Điều trị" on a patient's page (`decisions.md`, 2026-12-31): a tooth, what is
 * wrong with it and its services on one row, and one press for what is usual.
 * Each test registers its own patient, because the dev DB persists.
 */

const AS = { 'X-Acting-User': 'u-mgr01' }
const main = (page: Page) => page.getByRole('main')
const dialog = (page: Page) => page.getByRole('dialog')
const rows = (page: Page) => page.getByTestId('record-row')
const row = (page: Page, code: string) => rows(page).filter({ has: page.getByRole('button', { name: code, exact: true }) })
const button = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name, exact: true })

async function post<T = { id: string }>(page: Page, path: string, data: object): Promise<T> {
  const answer = await page.request.post(`/api/clinic${path}`, { headers: AS, data })
  expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
  return (await answer.json()) as T
}
const read = async <T>(page: Page, path: string): Promise<T> => (await (await page.request.get(`/api/clinic${path}`, { headers: AS })).json()) as T

async function patient(page: Page, findings: object[]): Promise<string> {
  const stamp = String(Date.now()).slice(-8)
  const { id } = await post(page, '/patients', { fullName: `Treat ${stamp}`, phone: `09${stamp}` })
  await post(page, `/patients/${id}/findings`, { doneBy: 'u-doc04', findings })
  await page.goto(`/patients/${id}/record`)
  await expect(rows(page).first()).toBeVisible()
  return id
}
const decay = (toothCode: string, surfaces: string) => ({ toothCode, surfaces, conditionType: 'Caries' })

test('two fillings: each added with one press, then agreed to and done together', async ({ page }) => {
  const id = await patient(page, [decay('46', 'MO'), decay('36', 'O')])
  // What suits that cavity is offered first, and the plan is made with it, led by who found it.
  await row(page, '46').getByRole('button', { name: /Composite xoang II Nhỏ/ }).click()
  await expect(row(page, '46')).toContainText('Awaiting patient')
  await expect(page.getByText('Service added.')).toBeVisible()
  await row(page, '36').getByRole('button', { name: /Composite xoang I Nhỏ/ }).click()
  await expect(row(page, '36')).toContainText('Awaiting patient')
  const { plans } = await read<{ plans: Array<{ id: string; doctorName: string }> }>(page, `/patients/${id}/plans`)
  expect(plans.map((p) => p.doctorName)).toEqual(['Lâm Thị Quỳnh'])

  await button(page, 'Patient agrees to all 2').click()
  await button(page, 'Mark all 2 as done').click()
  const form = page.getByTestId('done-form')
  await expect(form.getByRole('textbox', { name: 'What was done, 46' })).toHaveValue(/Composite xoang II Nhỏ, tooth 46 MO$/)
  await form.getByRole('textbox', { name: 'What was done, 36' }).fill('Shade A2.')
  await form.getByRole('button', { name: 'Save all 2' }).click()
  await expect(form).toBeHidden()

  // Still on their rows, and the teeth are as they are now.
  await expect(row(page, '46')).toContainText('Đã trám ở PK MO')
  await expect(row(page, '36')).toContainText('Done')
  await expect(row(page, '36')).toContainText('Shade A2.')
  await expect(rows(page)).toHaveCount(2)
  await expect(page.getByRole('button', { name: /^Tooth 36, Đã trám ở PK O/ })).toBeVisible()
})

test('a service just added is taken off again, or deleted with one press for the reason', async ({ page }) => {
  await patient(page, [decay('46', 'MO')])
  const offer = row(page, '46').getByRole('button', { name: /Composite xoang II Nhỏ/ })
  await offer.click()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(row(page, '46')).toContainText('Not in any plan')

  await offer.click()
  await row(page, '46').getByRole('button', { name: /^More for/ }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await row(page, '46').getByRole('button', { name: 'Added by mistake' }).click()
  await expect(row(page, '46')).toContainText('Not in any plan')
  await expect(page.getByTestId('work')).toHaveCount(0)
})

test('any service is found by typing, changed for another, and one that needs more opens its window', async ({ page }) => {
  await patient(page, [{ toothCode: '25', conditionType: 'Pulpitis' }])
  const find = page.getByRole('searchbox', { name: 'Find a service' })
  await row(page, '25').getByRole('button', { name: 'Another service…' }).click()
  await expect(find).toBeFocused()
  await find.fill('DV00097')
  await page.keyboard.press('Enter')
  await expect(row(page, '25')).toContainText('DV00097')

  // Changed: the old one is deleted, and the next is chosen on the same row.
  await row(page, '25').getByRole('button', { name: /^More for/ }).click()
  await page.getByRole('menuitem', { name: 'Change the service' }).click()
  await dialog(page).locator('.ant-modal-footer').getByRole('button', { name: 'Delete' }).click()
  await expect(find).toBeFocused()
  await find.fill('DV00154')
  await row(page, '25').getByRole('group', { name: 'Services for 25' }).getByRole('button').first().click()
  await expect(dialog(page).getByTestId('chosen-service')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(row(page, '25')).toContainText('Not in any plan')
})

test('one scaling is one row for every tooth that needs it', async ({ page }) => {
  await patient(page, [{ toothCode: '31', conditionType: 'Calculus' }, { toothCode: '41', conditionType: 'Calculus' }])
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page)).toContainText('2 teeth')
  await rows(page).getByRole('button', { name: /^Lấy vôi răng/ }).first().click()
  await expect(rows(page)).toContainText('Awaiting patient')
  await expect(rows(page)).toHaveCount(1)
})

test('a session is done with its number, and what was refused stays with the reason', async ({ page }) => {
  const id = await patient(page, [{ toothCode: '25', conditionType: 'Pulpitis' }])
  const plan = await post(page, '/plans', { personId: id, doctorId: 'st-doc01', title: 'Root canal', paymentMode: 'PerSession' })
  const item = await post(page, `/plans/${plan.id}/procedures`, { serviceCategoryId: 'sc-05', plannedSessions: 2, teeth: [{ toothCode: '25' }] })
  await post(page, `/plans/${plan.id}/acceptances`, { procedureIds: [item.id] })
  await page.reload()
  await row(page, '25').getByRole('button', { name: 'Finish session 1/2' }).click()
  const form = page.getByTestId('done-form')
  await page.route('**/session-records', (route) => route.abort())
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(form.getByRole('alert')).toBeVisible()
  await page.unroute('**/session-records')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(form).toBeHidden()
  await expect(row(page, '25')).toContainText('1/2 sessions')
  await expect(row(page, '25').getByRole('button', { name: 'Finish session 2/2' })).toBeVisible()
})

/** A plan led by this doctor with these services, agreed to. */
async function agreed(page: Page, personId: string, doctorId: string, items: object[]): Promise<string[]> {
  const plan = await post(page, '/plans', { personId, doctorId, title: `With ${doctorId}`, paymentMode: 'PerSession' })
  const ids: string[] = []
  for (const item of items) ids.push((await post(page, `/plans/${plan.id}/procedures`, item)).id)
  await post(page, `/plans/${plan.id}/acceptances`, { procedureIds: ids })
  return ids
}
const canal = (toothCode: string) => ({ serviceCategoryId: 'sc-05', plannedSessions: 2, teeth: [{ toothCode }] })
const whoDid = async (page: Page, personId: string, item: string | undefined) => {
  const chart = await read<{ procedures: Array<{ id: string; sessions: Array<{ performedBy: string; assistantName: string | null }> }> }>(page, `/patients/${personId}/chart`)
  return chart.procedures.find((p) => p.id === item)?.sessions.map((s) => [s.performedBy, s.assistantName])
}

test('done together, each service is written down for its own doctor, and nobody is said to have helped unasked', async ({ page }) => {
  const id = await patient(page, [{ toothCode: '25', conditionType: 'Pulpitis' }, { toothCode: '14', conditionType: 'Pulpitis' }])
  const [one] = await agreed(page, id, 'st-doc01', [canal('25')])
  const [two] = await agreed(page, id, 'st-doc04', [canal('14')])
  await page.reload()
  await button(page, 'Mark all 2 as done').click()
  await expect(page.getByTestId('done-form')).toContainText('Lâm Thị Quỳnh')
  await expect(page.getByTestId('done-form')).toContainText('Trần Văn Minh')
  await page.getByRole('button', { name: 'Save all 2' }).click()
  await expect(page.getByTestId('done-form')).toBeHidden()
  expect([await whoDid(page, id, one), await whoDid(page, id, two)]).toEqual([[['st-doc01', null]], [['st-doc04', null]]])
})

test('an assistant named by mistake is taken off when the work is saved', async ({ page }) => {
  const id = await patient(page, [{ toothCode: '25', conditionType: 'Pulpitis' }])
  const [item] = await agreed(page, id, 'st-doc01', [canal('25')])
  await post(page, `/procedures/${item ?? ''}/sessions`, { performedBy: 'st-doc01', assistantId: 'st-ast01' })
  await page.reload()
  await button(page, 'Finish session 1/2').click()
  const helper = page.getByTestId('done-form').locator('.k-who').nth(1)
  await helper.hover()
  await helper.locator('.ant-select-clear').click()
  await expect(helper).toContainText('Nobody')
  await page.getByTestId('done-form').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByTestId('done-form')).toBeHidden()
  expect(await whoDid(page, id, item)).toEqual([['st-doc01', null]])
})

test('what is typed stays while something else is saved, and the last one finished elsewhere leaves the list usable', async ({ page }) => {
  const id = await patient(page, [{ toothCode: '25', conditionType: 'Pulpitis' }, { toothCode: '14', conditionType: 'Pulpitis' }, decay('46', 'MO')])
  const [one, two] = await agreed(page, id, 'st-doc01', [canal('25'), { ...canal('14'), plannedSessions: 1 }])
  await page.reload()
  const note = page.getByRole('textbox', { name: 'What was done, 14' })
  await row(page, '14').getByRole('button', { name: 'Mark as done' }).click()
  await note.fill('Three canals.')
  await row(page, '46').locator('.k-offer').first().click()
  await expect(row(page, '46')).toContainText('Awaiting patient')
  await expect(note).toHaveValue('Three canals.')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(row(page, '46')).toContainText('Not in any plan')
  await expect(note).toHaveValue('Three canals.')

  // Another form in between, and the note is still there. Then somebody else finishes both.
  await button(page, 'Mark all 2 as done').click()
  await expect(note).toHaveValue('Three canals.')
  await page.waitForLoadState('networkidle')
  for (const item of [one, two]) await post(page, `/procedures/${item ?? ''}/session-records`, { progressNote: 'Done.', performedBy: 'st-doc01' })
  await post(page, `/procedures/${one ?? ''}/session-records`, { progressNote: 'Done.', performedBy: 'st-doc01' })
  await page.getByRole('button', { name: 'Save all 2' }).click()
  await expect(page.getByTestId('done-form')).toBeHidden()
  await expect(page.getByText(/has been saved already/)).toBeVisible()
  await expect(page.getByTestId('work').filter({ hasText: '2/2 sessions' })).toHaveCount(1)
  await expect(row(page, '46').locator('.k-offer').first()).toBeEnabled()
})

test('an answer lost on the way does not write a session down twice', async ({ page }) => {
  const id = await patient(page, [{ toothCode: '25', conditionType: 'Pulpitis' }])
  const [item] = await agreed(page, id, 'st-doc01', [canal('25')])
  await page.reload()
  await button(page, 'Finish session 1/2').click()
  const form = page.getByTestId('done-form')
  // It arrives and is saved; only the answer is lost.
  await page.route('**/session-records', async (route) => { await route.fetch(); await route.abort() }, { times: 1 })
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(form.getByRole('alert')).toBeVisible()
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(form.getByRole('alert')).toContainText('has been saved already')
  expect(await whoDid(page, id, item)).toHaveLength(1)
  await form.getByRole('button', { name: 'Close' }).click()
  await button(page, 'Finish session 2/2').click()
  await expect(form.getByRole('textbox')).toHaveValue(/session 2\/2$/)
})
