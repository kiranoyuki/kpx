import { expect, test, type Page } from '@playwright/test'

/**
 * "Khám răng": press a tooth and choose what it has, or choose a condition and
 * press every tooth that has it. Everything marked is listed under the chart,
 * and saving it, one row or all, leaves the exam open.
 * Each test registers its own patient, because the dev DB persists.
 */

const AS = { 'X-Acting-User': 'u-mgr01' }
const chart = (page: Page) => page.getByRole('group', { name: 'Tooth chart' })
const tooth = (page: Page, code: string) => chart(page).getByRole('button', { name: new RegExp(`^Tooth ${code}(?!.* surface$)`) })
const surface = (page: Page, code: string, name: string) => chart(page).getByRole('button', { name: `Tooth ${code}, ${name} surface`, exact: true })
/** Rows not saved yet. */
const lines = (page: Page) => page.getByTestId('exam-line')
const marked = (page: Page) => page.getByTestId('marked-tooth')
const rowsOf = (page: Page, code: string) => page.locator(`[data-tooth="${code}"]`)
const save = async (page: Page, n: number) => {
  await page.getByRole('button', { name: `Save all (${String(n)})` }).click()
  await expect(page.getByRole('button', { name: 'All saved' })).toBeDisabled()
}
const exam = (page: Page) => page.getByRole('heading', { name: 'Exam', exact: true })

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

test('one pass over the mouth is saved at once, and the exam stays open', async ({ page }) => {
  await openRecord(page)
  await page.getByRole('button', { name: 'Exam', exact: true }).click()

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

  await save(page, 3)
  await expect(exam(page)).toBeVisible()
  await expect(page.getByTestId('by-condition')).toHaveCount(2)
  await page.getByRole('button', { name: 'By tooth' }).click()
  await expect(page.getByTestId('recorded-line')).toHaveCount(3)
  await expect(rowsOf(page, '26').getByRole('textbox')).toHaveValue('Cold hurts')
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(tooth(page, '26')).toHaveAccessibleName('Tooth 26, Sâu răng S3 MO')
  await expect(tooth(page, '31')).toHaveAccessibleName('Tooth 31, Lung lay')
  await expect(tooth(page, '42')).toHaveAccessibleName('Tooth 42')
  await expect(page.getByText('Exam: 3 conditions, teeth: 3')).toHaveCount(1)
})

test('a tooth pressed on the record opens the exam on it, and what is chosen goes on it', async ({ page }) => {
  const planId = await openRecord(page, [{ toothCode: '16', conditionType: 'Crack' }])
  const on = (code: string) => page.getByRole('heading', { name: `Tooth ${code}`, exact: true })
  const pressed = page.getByRole('group', { name: 'Condition', exact: true }).locator('[aria-pressed="true"]')
  await expect(page.getByRole('heading', { name: 'Exam', exact: true })).toHaveCount(0)

  await tooth(page, '16').click()
  await expect(page).toHaveURL(new RegExp(`/plans/${planId}/record/16$`))
  await expect(on('16')).toBeInViewport()
  await expect(rowsOf(page, '16')).toContainText('Nứt răng')

  // On at once; pressed again it is off; its class goes to its line.
  await choose(page, 'Lung lay')
  await expect(lines(page)).toHaveCount(1)
  await choose(page, 'Lung lay')
  await expect(lines(page)).toHaveCount(0)
  await choose(page, 'Lung lay')
  await page.locator('.k-armed .ant-segmented-item', { hasText: '2' }).click()
  await expect(lines(page)).toContainText(/Lung lay.*New, not saved/)
  await expect(lines(page).locator('.ant-select')).toContainText('2')

  // Decay waits for its surface.
  await choose(page, 'Răng sâu')
  await expect(lines(page)).toHaveCount(1)
  await surface(page, '16', 'occlusal').click()
  await expect(lines(page)).toHaveCount(2)
  await expect(lines(page).filter({ hasText: 'Răng sâu O' })).toHaveCount(1)

  // The next tooth: nothing is carried over to it.
  await tooth(page, '26').click()
  await expect(on('26')).toBeVisible()
  await expect(lines(page)).toHaveCount(2)
  await page.getByRole('searchbox', { name: 'Find a condition' }).fill('')
  await expect(pressed).toHaveCount(0)

  // One condition on several teeth, in the same exam.
  await page.getByRole('button', { name: 'Record on several teeth' }).click()
  await expect(marked(page)).toHaveCount(1)
  await choose(page, 'Vôi răng')
  for (const code of ['31', '41']) await tooth(page, code).click()
  await expect(lines(page)).toHaveCount(4)

  // On a phone the page does not slide sideways under its table.
  await page.setViewportSize({ width: 390, height: 800 })
  expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390)

  await save(page, 4)
  await expect(exam(page)).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`/plans/${planId}/record$`))
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(lines(page)).toHaveCount(0)
  await expect(page.getByTestId('record-row')).toHaveCount(5)
  await expect(tooth(page, '16')).toHaveAccessibleName('Tooth 16, Nứt răng, Lung lay, class 2, Răng sâu O')
})

test('going back leaves the tooth, but never an exam that is not saved', async ({ page }) => {
  await openRecord(page, [{ toothCode: '36', conditionType: 'Crack' }])
  await page.getByTestId('record-row').getByRole('button', { name: '36', exact: true }).click()
  await expect(exam(page)).toBeVisible()
  await tooth(page, '37').click()
  await page.goBack()
  await expect(page).toHaveURL(/\/record$/)
  await expect(exam(page)).toHaveCount(0)

  await tooth(page, '36').click()
  await choose(page, 'Lung lay')
  await page.goBack()
  await expect(page).toHaveURL(/\/record$/)
  await expect(lines(page)).toHaveCount(1)
  // What was chosen for 36 is not in hand for the tooth pressed next.
  await tooth(page, '26').click()
  await expect(page).toHaveURL(/\/record\/26$/)
  await expect(lines(page)).toHaveCount(1)
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: 'Leave', exact: true }).click()
  await expect(exam(page)).toHaveCount(0)
  await expect(tooth(page, '36')).toHaveAccessibleName('Tooth 36, Nứt răng')
})

test('a service is added beside the exam of its tooth, and the exam under way is not lost to the new plan', async ({ page }) => {
  const stamp = String(Date.now()).slice(-8)
  const post = async (path: string, data: object) => (await (await page.request.post(`/api/clinic${path}`, { headers: AS, data })).json()) as { id: string }
  const { id } = await post('/patients', { fullName: `Exam ${stamp}`, phone: `08${stamp}` })
  await post(`/patients/${id}/findings`, { findings: [{ toothCode: '45', conditionType: 'RetainedRoot' }] })
  await page.goto(`/patients/${id}/record`)
  await tooth(page, '45').click()
  await choose(page, 'Lung lay')

  await expect(page).toHaveURL(new RegExp(`/patients/${id}/record/45$`))
  await page.getByTestId('record-row').getByRole('button', { name: 'Add a service', exact: true }).click()
  await page.getByTestId('find-service').locator('.k-offer').first().click()
  await expect(page.getByTestId('work')).toHaveCount(1)
  await expect(lines(page)).toHaveCount(1)

  // Saved, there is nothing to stay for: the list beside it has the tooth.
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(exam(page)).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`/patients/${id}/record$`))
  await expect(tooth(page, '45')).toHaveAccessibleName('Tooth 45, Còn chân răng, Lung lay, has a service')
})

test('what is not saved waits while another page is looked at, and is not dropped without asking', async ({ page }) => {
  const planId = await openRecord(page)
  await page.getByRole('button', { name: 'Exam', exact: true }).click()
  await choose(page, 'Mất răng')
  await tooth(page, '36').click()

  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/plans/${planId}$`))
  await page.getByRole('link', { name: 'Clinical record' }).first().click()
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

test('a condition found again changes the line that is there', async ({ page }) => {
  await openRecord(page, [{ toothCode: '16', surfaces: 'O', conditionType: 'Caries' }])
  await page.getByRole('button', { name: 'Exam', exact: true }).click()
  await choose(page, 'Sâu răng S2')
  await surface(page, '16', 'distal').click()
  // The chart shows the one line it will be, before it is saved and after.
  await expect(tooth(page, '16')).toHaveAccessibleName('Tooth 16, Sâu răng S2 OD')
  await expect(lines(page)).toContainText('Changed, not saved')
  await save(page, 1)
  await expect(tooth(page, '16')).toHaveAccessibleName('Tooth 16, Sâu răng S2 OD')
  await expect(page.getByTestId('earlier')).toContainText('corrected from: Răng sâu O')
})

test('every marked tooth is a row to change and save where it stands', async ({ page }) => {
  await openRecord(page, [
    { toothCode: '16', surfaces: 'O', conditionType: 'Caries', note: 'Cold hurts' }, { toothCode: '26', conditionType: 'Crack' },
    { toothCode: '36', conditionType: 'Mobility', grade: 1 }, { toothCode: '36', conditionType: 'Crack' },
  ])
  await tooth(page, '36').click()
  await expect(page.locator('.k-examlines')).toContainText('teeth: 3, conditions: 4')
  const order = async (...codes: string[]) => { for (const [i, code] of codes.entries()) await expect(marked(page).nth(i)).toHaveAttribute('data-tooth', code) }
  await order('36', '16', '26')
  // Its picture chooses a tooth, and one with nothing on it has a row as well.
  await rowsOf(page, '26').getByRole('button', { name: 'Tooth 26', exact: true }).click()
  await expect(page).toHaveURL(/\/record\/26$/)
  await order('26', '16', '36')
  await tooth(page, '11').click()
  await expect(rowsOf(page, '11')).toContainText('Nothing recorded on this tooth.')

  // Two rows changed, on teeth that are not the chosen one; one is saved, and the other waits.
  const note = (code: string) => rowsOf(page, code).getByRole('textbox', { name: `Note, tooth ${code}` }).first()
  await expect(note('16')).toHaveValue('Cold hurts')
  await note('16').press('End')
  await note('16').pressSequentially(' and sweet')
  await rowsOf(page, '26').getByRole('checkbox', { name: 'Only watch, tooth 26' }).check()
  await expect(lines(page)).toHaveCount(2)
  await rowsOf(page, '16').getByRole('button', { name: 'Update' }).click()
  await expect(page.getByText('Tooth 16 saved.')).toBeVisible()
  await expect(lines(page)).toHaveCount(1)
  await expect(note('16')).toHaveValue('Cold hurts and sweet')
  await expect(page).toHaveURL(/\/record\/11$/)
  await rowsOf(page, '26').getByRole('button', { name: 'Undo' }).click()
  await expect(lines(page)).toHaveCount(0)
  await expect(rowsOf(page, '26').getByRole('checkbox')).not.toBeChecked()

  // A note is cleared, not only added to.
  await note('16').fill('')
  await save(page, 1)
  await page.reload()
  await expect(note('16')).toHaveValue('')

  // What is on record already is not written twice, and its last surface is not pressed away.
  await tooth(page, '36').click()
  await choose(page, 'Lung lay')
  await expect(page.getByText('Tooth 36 already has “Lung lay”.')).toBeVisible()
  await tooth(page, '16').click()
  await choose(page, 'Răng sâu')
  await surface(page, '16', 'occlusal').click()
  await expect(page.getByText('It needs at least one surface.')).toBeVisible()
  await expect(lines(page)).toHaveCount(0)
})

test('a condition pressed right after a tooth goes on that tooth', async ({ page }) => {
  await openRecord(page)
  await tooth(page, '11').click()
  await page.getByRole('searchbox', { name: 'Find a condition' }).fill('Lung lay')
  const condition = page.getByRole('group', { name: 'Condition', exact: true }).getByRole('button', { name: /Lung lay$/ })
  await expect(condition).toBeVisible()
  // Both presses from inside the page: faster than any hand, on any computer.
  const [next, lungLay] = [await tooth(page, '36').elementHandle(), await condition.elementHandle()]
  await page.evaluate(async ([a, b]) => {
    a?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    await new Promise((done) => setTimeout(done, 0))
    b?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  }, [next, lungLay])
  await expect(lines(page)).toHaveCount(1)
  await expect(rowsOf(page, '36').getByTestId('exam-line')).toHaveCount(1)
})

test('a row that is refused says why, and the others are saved', async ({ page }) => {
  await openRecord(page, [{ toothCode: '16', conditionType: 'Crack' }, { toothCode: '26', conditionType: 'Crack' }])
  await tooth(page, '16').click()
  await choose(page, 'Lung lay')
  await rowsOf(page, '26').getByRole('textbox').fill('Upper left')
  await rowsOf(page, '16').getByTestId('recorded-line').getByRole('textbox').fill('Upper right')

  // Somebody else marks 26 as a mistake meanwhile.
  const personId = (await (await page.request.get(`/api/clinic/plans/${/plans\/([^/]+)/.exec(page.url())?.[1] ?? ''}`, { headers: AS })).json() as { personId: string }).personId
  const { findings } = await (await page.request.get(`/api/clinic/patients/${personId}/chart`, { headers: AS })).json() as { findings: Array<{ id: string; toothCode: string }> }
  const gone = await page.request.post(`/api/clinic/findings/${findings.find((f) => f.toothCode === '26')?.id ?? ''}/entered-in-error`, { headers: AS, data: {} })
  expect(gone.ok()).toBe(true)

  await page.getByRole('button', { name: 'Save all (3)' }).click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Tooth 26, Nứt răng: ')
  await expect(page.getByRole('main').getByRole('alert')).not.toContainText('Tooth 16')
  await expect(lines(page)).toHaveCount(1)
  await expect(lines(page)).toContainText('Changed, not saved')
  await expect(rowsOf(page, '16').getByTestId('recorded-line')).toHaveCount(2)
  await rowsOf(page, '26').getByRole('button', { name: /^Remove/ }).click()
  await expect(marked(page)).toHaveCount(1)
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0)
})

test('a service added with no tooth chosen leaves the exam open in the new plan', async ({ page }) => {
  const stamp = String(Date.now()).slice(-8)
  const post = async (path: string, data: object) => (await (await page.request.post(`/api/clinic${path}`, { headers: AS, data })).json()) as { id: string }
  const { id } = await post('/patients', { fullName: `Exam ${stamp}`, phone: `08${stamp}` })
  await post(`/patients/${id}/findings`, { findings: [{ toothCode: '45', conditionType: 'RetainedRoot' }] })
  await page.goto(`/patients/${id}/record`)
  await page.getByRole('button', { name: 'Exam', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await rowsOf(page, '45').getByRole('button', { name: 'Add to plan' }).click()
  await dialog.getByTestId('add-service').getByRole('button', { name: /DV\d+/ }).first().click()
  await dialog.getByRole('button', { name: 'Add to plan' }).click()
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(new RegExp(`/patients/${id}/record$`))
  await expect(exam(page)).toBeVisible()
  await expect(rowsOf(page, '45').getByTestId('tooth-item')).toHaveCount(1)
})
