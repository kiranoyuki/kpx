import { expect, test } from '@playwright/test'

import type { Page } from '@playwright/test'

/**
 * The clinic pages in Vietnamese. Read-only against the seed: the English
 * specs own the write paths; these prove the same screens speak Vietnamese —
 * labels, validation, enum values and AntD's own pickers and dialogs.
 */
async function inVietnamese(page: Page, path: string): Promise<void> {
  await page.goto('/')
  await page.getByTestId('language-switcher').getByText('Tiếng Việt').click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi')
  await page.goto(path)
}

test('patients: labels, validation and the empty search in Vietnamese', async ({ page }) => {
  await inVietnamese(page, '/patients')

  await expect(page.getByRole('heading', { name: 'Bệnh nhân', level: 1 })).toBeVisible()
  await page.getByRole('main').getByRole('button', { name: 'Đăng ký bệnh nhân' }).click()
  await page.getByRole('dialog').locator('.ant-modal-footer .ant-btn-primary').click()
  await expect(page.getByRole('dialog').getByText('Không được để trống').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()

  await page.getByRole('main').getByRole('searchbox').fill('zzz-không-có-ai')
  await expect(page.getByTestId('patient-row')).toHaveCount(0)
  await page.getByRole('button', { name: 'Mọi bệnh nhân' }).click()
  await page.getByRole('main').getByRole('searchbox').fill('lan anh')
  await expect(page.getByTestId('patient-row').first()).toContainText('Nguyễn Thị Lan Anh')
})

test('appointments: the day sheet, the change dialog and history in Vietnamese', async ({
  page,
}) => {
  await inVietnamese(page, '/appointments')

  await expect(page.getByRole('heading', { name: 'Lịch trong ngày' })).toBeVisible()
  // AntD's own text comes from viVN.
  await expect(page.getByPlaceholder('Chọn thời gian')).toBeVisible()

  await page.getByLabel('Ngày của lịch').fill('2026-09-03')
  await page.keyboard.press('Enter')

  const confirmed = page.getByRole('row', { name: /ap-05/ })
  await expect(confirmed).toContainText('Đã xác nhận')
  await expect(confirmed).toContainText('Thủ thuật')
  await expect(page.getByRole('row', { name: /ap-07/ })).toContainText('Đang điều trị')

  await confirmed.getByRole('button', { name: 'Dời lịch' }).click()
  const modal = page.getByRole('dialog')
  await expect(modal).toContainText('Dời lịch — ap-05')
  await expect(modal.getByText('Ngày mới')).toBeVisible()
  await expect(modal.getByRole('button', { name: 'Ghi nhận thay đổi' })).toBeVisible()
  await modal.getByRole('button', { name: 'Hủy' }).click()
  await expect(modal).toBeHidden()

  await confirmed.getByRole('button', { name: 'Lịch sử' }).click()
  await expect(page.getByText('Lịch sử thay đổi — ap-05')).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Người thực hiện / thời điểm' })).toBeVisible()
})

test('treatment plans: a seeded plan, its items and the add window in Vietnamese', async ({ page }) => {
  await inVietnamese(page, '/plans/tp-03')

  await expect(page.getByTestId('plan-track').locator('[aria-current=step]')).toContainText('Đang điều trị')
  await expect(page.getByText('Trả theo từng buổi')).toBeVisible()
  await expect(page.getByTestId('plan-item').filter({ hasText: 'Điều trị tủy' }).first()).toContainText('Đã đặt lịch')

  await expect(page.getByTestId('plan-item').getByRole('button', { name: 'Xoá', exact: true }).first()).toBeVisible()

  await page.getByRole('link', { name: 'Hồ sơ lâm sàng' }).click()
  await page.getByRole('main').getByRole('button', { name: 'Thêm dịch vụ', exact: true }).first().click()
  const form = page.getByTestId('add-service')
  await form.getByRole('button', { name: /^Khám 1$/ }).click()
  await form.getByRole('button', { name: /^Khám và tư vấn/ }).click()
  await expect(form.getByRole('button', { name: 'Thêm dịch vụ' })).toBeEnabled()
  await form.getByRole('combobox', { name: 'Răng' }).click()
  await page.keyboard.type('27')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await form.getByRole('button', { name: /^Nhổ răng/ }).click()
  await expect(form.getByRole('button', { name: /DV00111, mỗi răng$/ })).toBeVisible()
  await expect(form.getByRole('button', { name: 'Thêm dịch vụ' })).toBeDisabled()
  await expect(page.locator('body')).not.toContainText(/hạng mục/i)
})

test('clinical record: the tooth chart, a tooth and the record in Vietnamese', async ({ page }) => {
  await inVietnamese(page, '/chart?person=u-pat03&tooth=36')

  // the first visit to /chart in a run compiles the page in the dev server
  const chart = page.getByRole('group', { name: 'Sơ đồ răng' })
  await expect(chart).toBeVisible({ timeout: 20_000 })
  await expect(chart.getByRole('button', { name: /^Răng \d\d$/ })).toHaveCount(52)
  await expect(chart).toContainText('Hàm trên · răng sữa')
  await expect(page.getByText('v-06 · Đang thanh toán')).toBeVisible()

  const tooth = page
    .locator('.ant-card')
    .filter({ has: page.locator('.ant-card-head-title', { hasText: 'Răng 36' }) })
  await expect(tooth).toContainText('Răng sâu MOD')
  await expect(tooth).toContainText('Hiện có')

  const record = page
    .locator('.ant-card')
    .filter({ has: page.locator('.ant-card-head-title', { hasText: 'Tình trạng trong hồ sơ' }) })
  await expect(record.getByRole('row', { name: /tc-10/ })).toContainText('Ghi nhầm')

  await page.getByRole('button', { name: 'Ghi nhận', exact: true }).click()
  await expect(page.getByText('Chọn tình trạng')).toBeVisible()
})

test('16 — a refusal from the API arrives in Vietnamese, its code and field unchanged', async ({
  page,
}) => {
  await inVietnamese(page, '/chart?person=u-pat03&tooth=37')
  const findingCard = page
    .locator('.ant-card')
    .filter({ has: page.locator('.ant-card-head-title', { hasText: 'Ghi nhận tình trạng' }) })
  // the first visit to /chart in a run compiles the page in the dev server
  await expect(findingCard.getByRole('combobox', { name: 'Răng có tình trạng' })).toBeVisible({
    timeout: 20_000,
  })
  await findingCard.getByRole('combobox', { name: 'Tình trạng', exact: true }).click()
  await page.keyboard.type('Răng sâu')
  await page.keyboard.press('Enter')
  await findingCard.getByRole('textbox', { name: 'Mặt răng của tình trạng' }).fill('DOM')

  const refused = page.waitForResponse((r) => r.url().endsWith('/findings') && r.status() === 422)
  await findingCard.getByRole('button', { name: 'Ghi nhận', exact: true }).click()
  const response = await refused
  expect(response.request().headers()['accept-language']).toBe('vi')
  const body = (await response.json()) as { error: { code: string; field?: string } }
  expect(body.error).toMatchObject({ code: 'FINDING_SURFACES_INVALID', field: 'findings.0.surfaces' })

  await expect(
    findingCard.getByText('các mặt răng không phải là tập con theo thứ tự chuẩn của các mặt hợp lệ của răng này'),
  ).toBeVisible()
})
