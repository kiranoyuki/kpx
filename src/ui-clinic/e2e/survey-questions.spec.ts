import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'

/**
 * The clinic's own questions, and the form filled in again (`decisions.md`,
 * 2027-01-01), across both apps. The list is one for the whole clinic, so the
 * question added here is deleted again at the end; the file runs after
 * `health-survey.spec.ts`, which counts the paper's 44.
 */

const AS = { 'X-Acting-User': 'u-mgr01' }
const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
interface Asked { id: string; choices: Array<{ value: string }> }

/** A patient who signed the form without a phone: "Không" to everything but what is given. */
async function signedPatient(page: Page, answers: Record<string, object>): Promise<{ id: string; name: string }> {
  const stamp = String(Date.now()).slice(-7)
  const name = `Lê Thu Hà ${stamp}`
  const made = await (await page.request.post('/api/clinic/patients', { headers: AS, data: { fullName: name, phone: `093${stamp}`, dateOfBirth: '1990-05-20' } })).json() as { id: string }
  const { code } = await (await page.request.post(`/api/clinic/patients/${made.id}/health-survey`, { headers: AS, data: {} })).json() as { code: string }
  const form = await (await page.request.get(`/api/public/health-surveys/${code}`)).json() as { pages: Array<{ questions: Asked[] }> }
  const no = Object.fromEntries(form.pages.flatMap((p) => p.questions).map((q) => [q.id, { choice: (q.choices.find((c) => c.value === 'No') ?? q.choices[0])?.value ?? null, options: [], detail: '' }]))
  const signed = await page.request.post(`/api/public/health-surveys/${code}/sign`, { data: { answers: { ...no, ...answers }, signer: 'Patient', signature: SIGNATURE } })
  expect(signed.status(), await signed.text()).toBe(200)
  return { id: made.id, name }
}
const phoneAt = async (browser: Browser, link: string): Promise<Page> => {
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage()
  await phone.goto(link)
  return phone
}
/** The link behind the code on the screen. */
const link = async (page: Page) => await page.getByRole('dialog').getByRole('link', { name: 'Open on this device' }).getAttribute('href') ?? ''
const answers = (q: Locator) => q.getByRole('radio').evaluateAll((all) => all.map((r) => r.closest('label')?.textContent?.trim()))

test('a question is written, tried on a phone, applied, asked as it was shown, and deleted again', async ({ page, browser }) => {
  const words = `Bạn có dị ứng với kim loại không? ${String(Date.now()).slice(-5)}`
  const signed = await signedPatient(page, {})
  await page.goto('/questions')
  const parts = page.getByRole('group', { name: 'Parts of the form' })
  const row = page.getByTestId('question').filter({ hasText: words })
  await parts.getByRole('button', { name: /^Thuốc và dị ứng/ }).click()
  await page.getByRole('button', { name: '+ Add a question' }).click()
  await page.getByLabel('Question', { exact: true }).fill(words)
  await page.getByLabel('Short name for the doctor').fill('Dị ứng kim loại')
  await page.getByRole('radio', { name: 'Yes / No, and choose from a list' }).check()
  await page.getByLabel('Choice 1', { exact: true }).fill('Niken')
  await page.getByRole('button', { name: '+ Add one' }).click()
  await page.getByLabel('Choice 2', { exact: true }).fill('Crom')
  await page.getByRole('combobox', { name: /write it in the record/ }).click()
  await page.getByTitle('Allergies (shows the red warning)').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click()
  await expect(row).toContainText('New')

  await page.getByRole('button', { name: 'Try it on a phone' }).click()
  const trial = page.getByRole('region', { name: 'The form on a phone' }).locator('.k-w-q').filter({ hasText: words })
  await trial.getByRole('radio', { name: 'Có' }).check()
  const shown = { answers: await answers(trial), items: await trial.getByRole('checkbox').count(), title: await trial.getByRole('heading').innerText() }
  expect(shown).toMatchObject({ answers: ['Có', 'Không'], items: 2 })
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()

  // Nobody is asked it until it is applied; leaving asks first.
  const asks = async () => (await (await page.request.get('/api/clinic/health-questions', { headers: AS })).text()).includes(words)
  expect(await asks()).toBe(false)
  await page.getByRole('link', { name: 'Patients', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('1 changes are not applied')
  await page.getByRole('dialog').getByRole('button', { name: 'Stay here' }).click()
  await page.getByRole('button', { name: 'Apply to new forms' }).click()
  await expect(page.getByText('Applied. Forms opened from now on ask these questions.')).toBeVisible()
  expect(await asks()).toBe(true)

  // The phone shows what the trial showed. Last time's "Không" stays; the new question waits for an answer.
  await page.goto(`/patients/${signed.id}/health`)
  await expect(page.getByTestId('survey')).toContainText('See all 44 answers')
  await page.getByRole('button', { name: 'Fill in again' }).click()
  const phone = await phoneAt(browser, await link(page))
  await phone.getByRole('button', { name: 'Xem lại' }).click()
  await phone.getByRole('button', { name: 'Đúng rồi, tiếp tục' }).click()
  await phone.getByRole('button', { name: 'Tiếp', exact: true }).click()
  await phone.getByRole('radiogroup', { name: /HIV/ }).getByRole('radio', { name: 'Không', exact: true }).check()
  await phone.getByRole('button', { name: 'Tiếp', exact: true }).click()
  await expect(phone.getByRole('heading', { name: 'Thuốc và dị ứng', level: 1 })).toBeVisible()
  const group = phone.getByRole('radiogroup', { name: words })
  await expect(group.getByRole('radio', { checked: true })).toHaveCount(0)
  expect(await answers(group)).toEqual(shown.answers)
  await expect(phone.getByRole('heading', { name: words })).toHaveText(shown.title.replace(/\s*\n\s*/, ''))
  await group.getByRole('radio', { name: 'Có' }).check()
  await expect(phone.getByRole('checkbox', { name: 'Niken' })).toBeVisible()

  await page.goto('/questions')
  await parts.getByRole('button', { name: /^Thuốc và dị ứng/ }).click()
  await row.getByRole('button', { name: /^Delete/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete the question' }).click()
  await expect(row).toContainText('To be deleted')
  await page.getByRole('button', { name: 'Apply to new forms' }).click()
  await expect(row).toHaveCount(0)
  expect(await asks()).toBe(false)
  // The form that is already open keeps the question.
  await phone.reload()
  await expect(phone.getByRole('radiogroup', { name: words })).toBeVisible()
})

test('the form filled in again starts from last time, and says what is different', async ({ page, browser }) => {
  const { id, name } = await signedPatient(page, { m12: { choice: 'Yes', options: ['Penicillin'], detail: '' }, m8: { choice: 'Yes', options: [], detail: 'Đang điều trị' } })
  await page.goto(`/patients/${id}/health`)
  await expect(page.getByText('Allergy: Penicillin').first()).toBeVisible()
  await page.getByRole('button', { name: 'Fill in again' }).click()
  const phone = await phoneAt(browser, await link(page))
  await page.getByRole('dialog').locator('.ant-modal-footer').getByRole('button', { name: 'Close' }).click()
  await expect(phone.getByRole('heading', { name: `Chào bạn trở lại, ${name}!` })).toBeVisible()
  await phone.getByRole('button', { name: 'Xem lại' }).click()
  await phone.getByRole('button', { name: 'Đúng rồi, tiếp tục' }).click()
  const next = () => phone.getByRole('button', { name: 'Tiếp', exact: true }).click()
  await next()
  // A private answer is not put on the phone again.
  await expect(phone.getByRole('heading', { name: 'Bệnh đang có hoặc từng mắc', level: 1 })).toBeVisible()
  const hiv = phone.getByRole('radiogroup', { name: /HIV/ })
  await expect(hiv.getByRole('radio', { checked: true })).toHaveCount(0)
  await hiv.getByRole('radio', { name: 'Nói riêng với bác sĩ' }).check()
  await next()
  await expect(phone.getByRole('checkbox', { name: 'Penicillin' })).toBeChecked()
  await phone.locator('input[name="m12"]').nth(1).check()
  await next()
  for (const title of ['Thói quen và tình trạng hiện tại', 'Chăm sóc răng hằng ngày', 'Răng và nướu', 'Khớp hàm và thói quen', 'Những lần điều trị trước']) {
    await expect(phone.getByRole('heading', { name: title, level: 1 })).toBeVisible()
    // The other two private ones start empty as well.
    for (const q of await phone.getByRole('radiogroup').all()) if (await q.getByRole('radio', { checked: true }).count() === 0) await q.getByRole('radio', { name: 'Không', exact: true }).check()
    await next()
  }
  const box = await (async () => { const pad = phone.getByRole('img', { name: 'Khung ký tên' }); await pad.scrollIntoViewIfNeeded(); return pad.boundingBox() })()
  if (box === null) throw new Error('nowhere to sign')
  await phone.mouse.move(box.x + 60, box.y + 60)
  await phone.mouse.down()
  await phone.mouse.move(box.x + 200, box.y + 100, { steps: 6 })
  await phone.mouse.up()
  await phone.getByRole('button', { name: 'Ký và gửi' }).click()
  await expect(phone.getByRole('heading', { name: 'Cảm ơn bạn!' })).toBeVisible()

  // The doctor sees what is different, the red warning is gone, and the earlier form is still there to look at.
  const changes = page.getByRole('region', { name: /^Different from last time/ })
  await expect(changes).toContainText('Medicine allergyYes: Penicillin → No', { timeout: 20_000 })
  await expect(changes).toContainText('HIV/AIDS')
  await expect(page.getByText('Allergy: Penicillin')).toHaveCount(0)
  await page.getByRole('button', { name: /^See: / }).click()
  await expect(page.getByText(/^Health form of/)).toBeVisible()
  await expect(page.getByText('An earlier form, only to look at.')).toBeVisible()
})
