import { expect, test, type Page } from '@playwright/test'

/**
 * "Điều trị" on a patient's page (`decisions.md`, 2026-12-31 and 2027-01-01): every tooth on
 * its own, with a row for each thing wrong with it, its services, and one button to add one.
 * Each test registers its own patient, because the dev DB persists.
 */

const AS = { 'X-Acting-User': 'u-mgr01' }
const main = (page: Page) => page.getByRole('main')
const dialog = (page: Page) => page.getByRole('dialog')
const rows = (page: Page) => page.getByTestId('record-row')
/** A tooth, with all its rows. */
const row = (page: Page, code: string) => page.getByTestId('tooth-row').filter({ has: page.getByRole('button', { name: code, exact: true }) })
const button = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name, exact: true })
const addTo = (page: Page, code: string) => row(page, code).getByRole('button', { name: 'Add a service', exact: true })
/** The list open on a row. */
const offers = (page: Page) => page.getByTestId('find-service')
async function add(page: Page, code: string, service: RegExp) {
  await addTo(page, code).click()
  await offers(page).getByRole('button', { name: service }).first().click()
}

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

test('two fillings: each added from its row, then agreed to and done together', async ({ page }) => {
  const id = await patient(page, [decay('46', 'MO'), decay('36', 'O')])
  // The plan is made with the first one, led by who found it.
  await add(page, '46', /Composite xoang II Nhỏ/)
  await expect(row(page, '46')).toContainText('Awaiting patient')
  await expect(page.getByText('Service added.')).toBeVisible()
  await add(page, '36', /Composite xoang I Nhỏ/)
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

test('no service stands on a tooth before one is chosen, and none is said to suit it', async ({ page }) => {
  await patient(page, [decay('46', 'MO')])
  await expect(row(page, '46')).toContainText('Not in any plan')
  await expect(row(page, '46')).not.toContainText('Composite')
  await addTo(page, '46').click()
  // All of them, in the clinic's order, under no heading.
  const all = offers(page).locator('.k-offer')
  const { services } = await read<{ services: unknown[] }>(page, '/planning-options')
  await expect(all).toHaveCount(services.length)
  await expect(offers(page).getByRole('heading')).toHaveCount(0)

  await offers(page).getByRole('searchbox').fill('DV00065')
  await expect(all).toHaveCount(1)
  await offers(page).getByRole('searchbox').fill('no such thing')
  await expect(offers(page)).toContainText('No service matches.')
  await page.keyboard.press('Escape')
  await expect(addTo(page, '46')).toBeVisible()
})

test('of two conditions on one tooth, both keep their button when the first has its service', async ({ page }) => {
  await patient(page, [decay('46', 'MO'), { toothCode: '46', conditionType: 'Calculus' }])
  const on = (what: string) => rows(page).filter({ hasText: what }).getByRole('button', { name: 'Add a service', exact: true })
  await on('Răng sâu MO').click()
  await offers(page).getByRole('button', { name: /Composite xoang II Nhỏ/ }).first().click()
  await expect(page.getByTestId('work')).toHaveCount(1)
  for (const what of ['Răng sâu MO', 'Vôi răng']) await expect(on(what)).toBeVisible()
})

test('two conditions on one tooth each get a service of their own, and finishing one leaves the other', async ({ page }) => {
  await patient(page, [{ toothCode: '11', conditionType: 'Abrasion' }, { toothCode: '11', conditionType: 'Mobility' }])
  const on = (what: string) => rows(page).filter({ hasText: what })
  const choose = async (what: string, code: string) => {
    await on(what).getByRole('button', { name: 'Add a service', exact: true }).click()
    await offers(page).getByRole('searchbox').fill(code)
    await page.keyboard.press('Enter')
    await expect(on(what).getByTestId('work')).toContainText(code)
  }
  // A filling, chosen for the loose tooth: that is the doctor's to say.
  await choose('Lung lay', 'DV00066')
  await expect(rows(page)).toHaveCount(2)
  await expect(on('Mòn cơ học')).toContainText('Not in any plan')
  await expect(on('Mòn cơ học').getByTestId('work')).toHaveCount(0)
  await choose('Mòn cơ học', 'DV00172')
  await expect(rows(page)).toHaveCount(2)
  await expect(on('Lung lay').getByTestId('work')).toHaveCount(1)

  await on('Lung lay').getByRole('button', { name: 'Patient agrees', exact: true }).click()
  await on('Lung lay').getByRole('button', { name: 'Mark as done', exact: true }).click()
  await page.getByTestId('done-form').getByRole('button', { name: /^Save/ }).click()
  await expect(on('Lung lay')).toContainText('Treated')
  await expect(on('Mòn cơ học')).toContainText('Awaiting patient')
  await expect(on('Mòn cơ học')).not.toContainText('Treated')
})

test('on a phone, the names in the open list can be read in full', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await patient(page, [decay('46', 'MO')])
  await addTo(page, '46').click()
  const cut = () => offers(page).locator('.k-offer').evaluateAll((all) => all.filter((one) => one.scrollHeight > one.clientHeight + 1).length)
  await expect(offers(page).locator('.k-offer')).not.toHaveCount(0)
  expect(await cut()).toBe(0)
})

test('a service just added is taken off again, or deleted with one press for the reason', async ({ page }) => {
  await patient(page, [decay('46', 'MO')])
  await add(page, '46', /Composite xoang II Nhỏ/)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(row(page, '46')).toContainText('Not in any plan')

  await add(page, '46', /Composite xoang II Nhỏ/)
  await row(page, '46').getByRole('button', { name: /^More for/ }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await row(page, '46').getByRole('button', { name: 'Added by mistake' }).click()
  await expect(row(page, '46')).toContainText('Not in any plan')
  await expect(page.getByTestId('work')).toHaveCount(0)
})

test('any service is found by typing, changed for another, and one that needs more opens its window', async ({ page }) => {
  await patient(page, [{ toothCode: '25', conditionType: 'Pulpitis' }])
  const find = page.getByRole('searchbox', { name: 'Find a service' })
  await addTo(page, '25').click()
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

test('every tooth is on its own, and a tooth with two conditions is there once', async ({ page }) => {
  await patient(page, [{ toothCode: '16', conditionType: 'Calculus' }, { toothCode: '31', conditionType: 'Calculus' }, { toothCode: '11', conditionType: 'Abrasion' }, { toothCode: '11', conditionType: 'Mobility' }])
  await expect(page.getByTestId('tooth-row').locator('.k-num')).toHaveText(['16', '11', '31'])
  await expect(row(page, '11').getByTestId('record-row')).toHaveText([/^Mòn cơ học/, /^Lung lay/])
  await expect(page.getByTestId('tooth-row').getByRole('button', { name: 'Add a service', exact: true })).toHaveCount(4)
})

test('a scaling is for the tooth it was added on and no other, and every tooth keeps its button', async ({ page }) => {
  await patient(page, [{ toothCode: '16', conditionType: 'Calculus' }, { toothCode: '31', conditionType: 'Calculus' }])
  const scale = async (code: string) => {
    await addTo(page, code).click()
    await offers(page).getByRole('searchbox').fill('DV00049')
    await page.keyboard.press('Enter')
    await expect(offers(page)).toHaveCount(0)
  }
  await scale('16')
  await expect(row(page, '16').getByTestId('work')).toContainText('Awaiting patient')
  await expect(row(page, '31')).toContainText('Not in any plan')
  await expect(page.getByTestId('work')).toHaveCount(1)
  for (const code of ['16', '31']) await expect(addTo(page, code)).toBeVisible()

  await row(page, '16').getByRole('button', { name: 'Patient agrees', exact: true }).click()
  await row(page, '16').getByRole('button', { name: 'Mark as done', exact: true }).click()
  await page.getByTestId('done-form').getByRole('button', { name: /^Save/ }).click()
  await expect(row(page, '16')).toContainText('Treated')
  await expect(row(page, '31')).toContainText('Not in any plan')

  // Nothing is wrong with 16 any more. What is added there is for the tooth, and for nothing that is over.
  await scale('16')
  await expect(row(page, '16').getByTestId('work')).toHaveCount(2)
  await expect(row(page, '16')).toContainText('Awaiting patient')
  await expect(row(page, '16').getByTestId('record-row')).toHaveCount(2)
  await expect(addTo(page, '16')).toHaveCount(1)
})

test('a special service is an entry like any other: one press adds it, and nothing asks why', async ({ page }) => {
  await patient(page, [{ toothCode: '23', conditionType: 'Abrasion' }])
  await addTo(page, '23').click()
  await offers(page).getByRole('searchbox').fill('DV00227')
  await offers(page).getByRole('button', { name: /khay trong suốt Độ III/ }).click()
  await expect(row(page, '23')).toContainText('Awaiting patient')
  await expect(dialog(page)).toHaveCount(0)
  await row(page, '23').getByRole('button', { name: 'Patient agrees', exact: true }).click()
  await row(page, '23').getByRole('button', { name: 'Mark as done', exact: true }).click()
  await page.getByTestId('done-form').getByRole('button', { name: 'Save', exact: true }).click()
  await expect(row(page, '23')).toContainText('Done')
  await expect(dialog(page)).toHaveCount(0)
})

test('a service that needs more, chosen with Enter, opens its window and keeps it open', async ({ page }) => {
  await patient(page, [{ toothCode: '24', conditionType: 'Abrasion' }])
  await addTo(page, '24').click()
  await offers(page).getByRole('searchbox').fill('DV00154')
  await page.keyboard.press('Enter')
  await expect(offers(page)).toHaveCount(0)
  await expect(dialog(page).getByTestId('chosen-service')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(row(page, '24')).toContainText('Not in any plan')
})

test('a session is done with its number, and what was refused stays with the reason', async ({ page }) => {
  const id = await patient(page, [{ toothCode: '25', conditionType: 'Pulpitis' }])
  await agreed(page, id, 'st-doc01', [canal('25')])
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

interface OnTeeth { serviceCategoryId: string; plannedSessions: number; teeth: Array<{ toothCode: string }> }
/** A plan led by this doctor with these services, each for what is wrong with its tooth, agreed to. */
async function agreed(page: Page, personId: string, doctorId: string, items: OnTeeth[]): Promise<string[]> {
  const { findings } = await read<{ findings: Array<{ id: string; toothCode: string }> }>(page, `/patients/${personId}/chart`)
  const on = (toothCode: string) => ({ toothCode, addressesConditionId: findings.find((f) => f.toothCode === toothCode)?.id })
  const plan = await post(page, '/plans', { personId, doctorId, title: `With ${doctorId}`, paymentMode: 'PerSession' })
  const ids: string[] = []
  for (const item of items) ids.push((await post(page, `/plans/${plan.id}/procedures`, { ...item, teeth: item.teeth.map((x) => on(x.toothCode)) })).id)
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
  await add(page, '46', /Composite xoang II Nhỏ/)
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
  await expect(addTo(page, '46')).toBeEnabled()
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
