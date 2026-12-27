import { expect, test, type Page } from '@playwright/test'

/**
 * A new patient's health form across both apps (`decisions.md`, 2026-12-27):
 * registered at the desk → the card says nothing has been asked → the code
 * opens the form on the patient's phone → signed there → the allergy is on the
 * card. The form never holds up the visit, so "Seat" is there throughout.
 */

const answerPage = async (page: Page, title: string, but: Record<string, string> = {}) => {
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
  for (const question of await page.getByRole('radiogroup').all()) {
    const id = await question.locator('input').first().getAttribute('name')
    await question.getByRole('radio', { name: but[id ?? ''] ?? (id === 'd5' ? 'Chưa từng' : 'Không'), exact: true }).check()
  }
}
const next = (page: Page) => page.getByRole('button', { name: 'Tiếp', exact: true }).click()

test('register → the code → nine pages on a phone → signed → the allergy is on the card', async ({ page, browser }) => {
  const stamp = String(Date.now()).slice(-7)
  const name = `Trần Thị Mai ${stamp}`

  await page.goto('/patients')
  await page.getByRole('main').getByRole('button', { name: 'Register a patient' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Full name').fill(name)
  await dialog.getByLabel('Phone number').fill(`091${stamp}`)
  await dialog.getByRole('button', { name: 'Save record' }).click()
  await expect(dialog.getByText(`Ask ${name} to fill in the health form now?`)).toBeVisible()
  // The patient is not at the desk yet: "Close" is a no, and nothing is made.
  await dialog.locator('.ant-modal-footer').getByRole('button', { name: 'Close' }).click()

  await page.goto('/')
  await page.getByRole('button', { name: 'Check in a patient' }).click()
  await dialog.getByRole('combobox', { name: 'Patient' }).fill(name)
  await page.keyboard.press('Enter')
  await dialog.getByLabel('Reason for coming').fill('Đau răng')
  await dialog.getByRole('button', { name: 'Add to the queue' }).click()
  const card = page.getByTestId('visit-card').filter({ hasText: name })
  await expect(card.getByText('Health form not filled in')).toBeVisible()
  await expect(card.getByRole('button', { name: 'Seat' })).toBeEnabled()

  await card.getByRole('button', { name: 'Health form' }).click()
  const link = await dialog.getByRole('link', { name: 'Open on this device' }).getAttribute('href') ?? ''
  await dialog.locator('.ant-modal-footer').getByRole('button', { name: 'Close' }).click()

  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage()
  await phone.goto(link)
  await expect(phone.getByRole('heading', { name: `Xin chào, ${name}!` })).toBeVisible()
  await phone.getByRole('button', { name: 'Bắt đầu' }).click()
  await phone.getByRole('button', { name: 'Đúng rồi, tiếp tục' }).click()
  await answerPage(phone, 'Sức khoẻ chung', { m1: 'Có' })
  await next(phone)
  await answerPage(phone, 'Tim mạch, huyết áp, gan', { m8: 'Nói riêng với bác sĩ' })
  await next(phone)
  await answerPage(phone, 'Bệnh từng mắc')
  await next(phone)

  // The desk sees how far they are without touching anything, and the phone picks up where it was.
  await expect(card.getByText('Filling in the health form, 11 of 44')).toBeVisible({ timeout: 20_000 })
  await phone.goto(link)
  await phone.getByRole('button', { name: 'Tiếp tục' }).click()

  await answerPage(phone, 'Thuốc và dị ứng', { m12: 'Có' })
  await phone.getByRole('checkbox', { name: 'Penicillin' }).check()
  await next(phone)
  await answerPage(phone, 'Thói quen và tình trạng hiện tại')
  await next(phone)
  await answerPage(phone, 'Chăm sóc răng hằng ngày', { d1: 'Có', d2: 'Có' })
  await next(phone)
  await answerPage(phone, 'Răng và nướu')
  await next(phone)
  await answerPage(phone, 'Khớp hàm và thói quen')
  await next(phone)
  await answerPage(phone, 'Những lần điều trị trước', { d22: 'Có' })
  await next(phone)

  await expect(phone.getByText('Đã trả lời 44/44')).toBeVisible()
  await expect(phone.getByRole('listitem').filter({ hasText: 'Dị ứng thuốc' })).toContainText('Penicillin')
  const pad = phone.getByRole('img', { name: 'Khung ký tên' })
  await pad.scrollIntoViewIfNeeded()
  const box = await pad.boundingBox()
  if (box === null) throw new Error('nowhere to sign')
  await phone.mouse.move(box.x + 60, box.y + 60)
  await phone.mouse.down()
  await phone.mouse.move(box.x + 200, box.y + 100, { steps: 6 })
  await phone.mouse.up()
  await phone.getByRole('button', { name: 'Ký và gửi' }).click()
  await expect(phone.getByRole('heading', { name: 'Cảm ơn bạn!' })).toBeVisible()
  await phone.goto(link)
  await expect(phone.getByRole('heading', { name: 'Phiếu này đã được ký' })).toBeVisible()

  await expect(card.getByText(/^Health form signed at /)).toBeVisible({ timeout: 20_000 })
  await expect(card.getByText('Allergy: Penicillin')).toBeVisible()
  await expect(card).not.toContainText('HIV')
})
