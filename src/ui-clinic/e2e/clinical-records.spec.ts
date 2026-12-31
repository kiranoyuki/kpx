import { expect, test, type Page } from '@playwright/test'

/**
 * Several clinical records for one patient (`decisions.md`, 2026-12-28): a new
 * one starts empty, the one before it is only read, and somebody back after a
 * year or more is offered a new one. Each test registers its own patient.
 */

const AS = { 'X-Acting-User': 'u-mgr01' }
const main = (page: Page) => page.getByRole('main')
const dialog = (page: Page) => page.getByRole('dialog')
const chart = (page: Page) => page.getByRole('group', { name: 'Tooth chart' })
const tooth = (page: Page, code: string) => chart(page).getByRole('button', { name: new RegExp(`^Tooth ${code}(?!.* surface$)`) })
const row = (page: Page) => page.getByRole('navigation', { name: 'Clinical records' })
/** The one in use. The older ones are in a list beside it, which is not there without any. */
const inUse = (page: Page) => row(page).getByRole('link')
const olders = (page: Page) => row(page).getByRole('button')
const rows = (page: Page) => page.getByTestId('record-row')
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true })

async function post(page: Page, path: string, data: object): Promise<{ id: string }> {
  const answer = await page.request.post(`/api/clinic${path}`, { headers: AS, data })
  expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
  return (await answer.json()) as { id: string }
}

/** With a crack on 26 and a plan for it. */
async function patient(page: Page): Promise<{ id: string; planId: string }> {
  const stamp = String(Date.now()).slice(-8)
  const { id } = await post(page, '/patients', { fullName: `Records ${stamp}`, phone: `07${stamp}` })
  await post(page, `/patients/${id}/findings`, { findings: [{ toothCode: '26', conditionType: 'Crack' }] })
  const plan = await post(page, '/plans', { personId: id, doctorId: 'st-doc01', title: 'The old plan', paymentMode: 'PerSession' })
  return { id, planId: plan.id }
}

interface Chart { records: Array<{ openedAt: string }>; record: { openedAt: string; inUse: boolean } | null; away: { years: number; lastHere: string } | null }
/** As it will be in three years: the API reads the real clock, so what it says of the first record is moved back. */
async function threeYearsOn(page: Page): Promise<void> {
  const back = (r: { openedAt: string }) => { r.openedAt = `${String(Number(r.openedAt.slice(0, 4)) - 3)}${r.openedAt.slice(4)}` }
  await page.route('**/api/clinic/patients/*/chart*', async (route) => {
    const answer = await route.fetch()
    const body = await answer.json() as Chart
    const [first] = body.records.slice(-1)
    if (first !== undefined) back(first)
    if (body.record !== null && (body.records.length === 1 || !body.record.inUse)) back(body.record)
    if (body.records.length === 1 && body.record !== null) body.away = { years: 3, lastHere: body.record.openedAt.slice(0, 10) }
    await route.fulfill({ response: answer, json: body })
  })
}

/** A page that is still reading the chart when its test ends is not a failure. */
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }))

async function choose(page: Page, name: string): Promise<void> {
  await page.getByRole('searchbox', { name: 'Find a condition' }).fill(name)
  await page.getByRole('group', { name: 'Condition', exact: true }).getByRole('button', { name: new RegExp(`${name}$`) }).click()
}

test('a new record starts empty, and once it is saved the old one can only be read', async ({ page }) => {
  const { id, planId } = await patient(page)
  await threeYearsOn(page)
  await page.goto(`/patients/${id}/record`)
  await expect(inUse(page)).toHaveCount(1)
  await expect(olders(page)).toHaveCount(0)
  await expect(main(page)).toContainText('The patient is back. Years away: 3.')

  // What it does is said first, and going back changes nothing.
  await button(page, 'New record').click()
  await expect(dialog(page)).toContainText(/Once the new record is saved, record \d\d\/\d{4} can only be read/)
  await expect(dialog(page)).toContainText('The new record starts empty.')
  await dialog(page).getByRole('button', { name: 'Go back' }).click()
  await expect(rows(page)).toHaveCount(1)

  await button(page, 'New record').click()
  await dialog(page).getByRole('button', { name: 'Open a new record' }).click()
  await expect(main(page).getByRole('heading', { name: /^New record \d\d\/\d{4}$/ })).toBeVisible()
  await expect(tooth(page, '26')).toHaveAccessibleName('Tooth 26')
  await choose(page, 'Mất răng')
  await tooth(page, '36').click()
  // Saved whole: a line has no button of its own, and services come after.
  await expect(page.getByTestId('exam-line')).toHaveCount(1)
  await expect(button(page, 'Save')).toHaveCount(0)
  await expect(page.getByTestId('exam-line')).toContainText('Save the record first')

  // Still there after a look at another page. The old one can still be written on until this is saved.
  await page.getByRole('link', { name: 'Overview', exact: true }).click()
  await page.getByRole('link', { name: /^Treatment( \d+)?$/ }).click()
  await expect(page.getByTestId('exam-line')).toHaveCount(1)
  await main(page).getByRole('button', { name: /^Save record/ }).click()

  await expect(olders(page)).toHaveText('Older recordsRecords: 1')
  await expect(inUse(page)).toHaveAttribute('aria-current', 'true')
  await expect(inUse(page)).toContainText('In use')
  await expect(rows(page)).toHaveCount(1)
  await expect(tooth(page, '36')).toHaveAccessibleName('Tooth 36, Mất răng')
  await expect(main(page)).not.toContainText('The patient is back.')
  await expect(main(page)).toContainText('No plan yet. The record can be used without one.')

  // Closed again without choosing, nothing changes.
  const listed = page.getByRole('menuitem')
  await olders(page).click()
  await expect(listed).toHaveText([/^Record \d\d\/\d{4}Opened \d\d\/\d\d\/\d{4}$/])
  await page.keyboard.press('Escape')
  await expect(listed).toBeHidden()
  await expect(inUse(page)).toHaveAttribute('aria-current', 'true')
  await olders(page).click()
  await listed.click()
  await expect(page).toHaveURL(/\?record=/)
  await expect(olders(page)).toHaveText(/^Record \d\d\/\d{4}Older recordOpened/)
  await expect(olders(page)).toHaveAttribute('aria-current', 'true')
  await expect(inUse(page)).not.toHaveAttribute('aria-current')
  await expect(main(page)).toContainText('You are reading an older record. It can no longer be changed.')
  await expect(rows(page)).toHaveCount(1)
  await expect(tooth(page, '26')).toHaveAccessibleName(/^Tooth 26, Nứt răng/)
  await expect(tooth(page, '26')).toBeDisabled()
  for (const name of ['Exam', 'Add a service without a tooth', 'Another service…']) await expect(button(page, name)).toHaveCount(0)
  await main(page).getByRole('link', { name: 'Go to the record in use' }).click()
  await expect(button(page, 'Exam')).toBeVisible()

  // The list works from the keyboard as well.
  await olders(page).press('Enter')
  await expect(listed).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\?record=/)
  await inUse(page).click()
  await expect(button(page, 'Exam')).toBeVisible()

  // The plan made in the old one shows that one, and takes nothing new.
  await page.goto(`/plans/${planId}/record`)
  await expect(main(page)).toContainText('You are reading an older record.')
  await expect(rows(page)).toContainText('Nứt răng')
  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await expect(main(page)).toContainText('A plan of an older record takes no new items.')
  await main(page).getByRole('link', { name: /^Add on record/ }).click()
  await expect(page).toHaveURL(new RegExp(`/patients/${id}/record$`))

  // A service here goes into a plan of its own, and both plans say which record they belong to.
  await button(page, 'Add a service without a tooth').click()
  await main(page).getByRole('searchbox', { name: 'Find a service' }).fill('Consultation')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('record-plan')).toHaveText(/^Treatment \d\d\/\d\d\/\d{4}Items: 1, not done: 1/)
  await page.getByRole('link', { name: 'Overview', exact: true }).click()
  await expect(page.getByTestId('plan-row')).toHaveCount(2)
  const old = page.getByTestId('plan-row').filter({ hasText: 'The old plan' }).getByRole('link', { name: /^Record/ })
  await expect(old).toHaveAttribute('href', /\?record=/)
  await expect(page.getByTestId('plan-row').filter({ hasText: /Treatment \d/ }).getByRole('link', { name: /^Record/ })).toHaveAttribute('href', `/patients/${id}/record`)
  await old.click()
  await expect(main(page)).toContainText('You are reading an older record.')
  await expect(page.getByTestId('record-plan')).toHaveText(/^The old plan/)
})

test('a mouth with nothing to record is saved as well, for a new patient and for one who is back', async ({ page }) => {
  const stamp = String(Date.now()).slice(-8)
  const { id } = await post(page, '/patients', { fullName: `Healthy ${stamp}`, phone: `06${stamp}` })
  await threeYearsOn(page)
  await page.goto(`/patients/${id}/record`)
  await expect(row(page)).toHaveCount(0)
  await button(page, 'Exam').click()
  await main(page).getByRole('button', { name: /^Save record/ }).click()
  await expect(inUse(page)).toHaveCount(1)
  await expect(main(page)).toContainText('No condition recorded.')

  await button(page, 'New record').click()
  await dialog(page).getByRole('button', { name: 'Open a new record' }).click()
  await expect(main(page)).toContainText('It can be saved with no condition.')
  await main(page).getByRole('button', { name: /^Save record/ }).click()
  await expect(olders(page)).toContainText('Records: 1')
})

test('after years away, writing on the old record is asked about first, once', async ({ page }) => {
  const { id, planId } = await patient(page)
  await threeYearsOn(page)
  await page.goto(`/patients/${id}/record`)
  await tooth(page, '16').click()
  await expect(dialog(page)).toContainText('The patient is back. Years away: 3')
  await dialog(page).getByRole('button', { name: 'Close' }).click()
  await expect(dialog(page)).toBeHidden()
  await expect(page).toHaveURL(new RegExp(`/patients/${id}/record$`))

  await button(page, 'Add a service without a tooth').click()
  await dialog(page).getByRole('button', { name: /^Write on record/ }).click()
  await expect(page.getByTestId('find-service')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('find-service')).toBeHidden()
  await tooth(page, '16').click()
  await expect(main(page).getByRole('heading', { name: 'Exam', exact: true })).toBeVisible()
  await expect(dialog(page)).toBeHidden()

  // The same before another plan.
  await page.goto(`/patients/${id}/record`)
  await button(page, 'New plan').click()
  await dialog(page).getByRole('button', { name: /^Write on record/ }).click()
  await expect(dialog(page)).toContainText(/Belongs to record \d\d\/\d{4}, the one in use\./)
  await page.keyboard.press('Escape')

  // From its plan, it leads to the patient's own page.
  await page.goto(`/plans/${planId}/record`)
  await button(page, 'Exam').click()
  await dialog(page).getByRole('button', { name: 'Open a new record' }).click()
  await expect(page).toHaveURL(new RegExp(`/patients/${id}/record$`))
  await expect(main(page).getByRole('heading', { name: /^New record/ })).toBeVisible()
})

test('a second record on the same day is not offered', async ({ page }) => {
  const { id } = await patient(page)
  await page.goto(`/patients/${id}/record`)
  await expect(main(page)).not.toContainText('The patient is back.')

  // Beside the record, not at the far end of the row.
  const [record, add] = [await inUse(page).boundingBox(), await button(page, 'New record').boundingBox()]
  if (record === null || add === null) throw new Error('The record or the button is not on the page')
  expect(add.x - (record.x + record.width)).toBeLessThan(20)
  expect(add.y).toBe(record.y)
  await button(page, 'New record').click()
  await expect(page.getByText(/^Record \d\d\/\d{4} was opened today\./)).toBeVisible()
  await expect(dialog(page)).toHaveCount(0)
})
