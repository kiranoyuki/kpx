import { expect, test, type Page } from '@playwright/test'

/**
 * Bảng giá: the manager adds, changes and stops services and groups. The dev DB
 * persists, so each run has its own names and numbers, and takes off what it added.
 */
const AS = { 'X-Acting-User': 'u-mgr01' }
const newStamp = () => String(Date.now()).slice(-7)

const row = (page: Page, text: string) => page.getByTestId('price-row').filter({ hasText: text })
const dialog = (page: Page) => page.getByRole('dialog')
/** After a refusal the button can keep its spinner, too narrow to see, and with it the word "loading". */
const press = (page: Page, name: string) => dialog(page).getByRole('button', { name: new RegExp(`^(loading )?${name}$`) }).click()
const choose = async (page: Page, field: string, option: string) => {
  await dialog(page).getByRole('combobox', { name: field, exact: true }).click()
  const list = page.locator('.ant-select-dropdown:visible')
  // While the list is opening, Playwright scrolls the page and presses where the option no longer is.
  await expect(list).not.toHaveClass(/slide/)
  await list.locator('.ant-select-item-option').getByText(option, { exact: true }).click()
}
/** What is said under a field the API refused. */
const refused = (page: Page, field: string) => dialog(page).locator('.ant-form-item', { has: page.getByLabel(field, { exact: true }) }).locator('.ant-form-item-explain-error')
const edit = (page: Page, text: string) => row(page, text).getByRole('button', { name: /^Edit/ }).click()

async function post(page: Page, path: string, data: object = {}): Promise<{ id: string }> {
  const answer = await page.request.post(`/api/clinic${path}`, { headers: AS, data })
  expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
  return (await answer.json()) as { id: string }
}

test('add a service in a new group, put right what is refused, price it, change it, and take both off again', async ({ page }) => {
  const stamp = newStamp()
  const [group, code, name] = [`Laser ${stamp}`, `E${stamp}`, `Cắt nướu ${stamp}`]
  await page.goto('/prices')
  await page.getByRole('main').getByRole('button', { name: 'Add service', exact: true }).click()
  await dialog(page).getByLabel('Name of the service').fill(name)
  await choose(page, 'Group', '+ New group')
  await dialog(page).getByLabel('Name of the new group').fill('noi nha')
  await dialog(page).getByLabel('Number', { exact: true }).fill('dv00049')
  await press(page, 'Add service')
  await expect(refused(page, 'Number')).toBeVisible()
  await dialog(page).getByLabel('Number', { exact: true }).fill(code)
  await press(page, 'Add service')
  await expect(refused(page, 'Name of the new group')).toBeVisible()
  await dialog(page).getByLabel('Name of the new group').fill(group)
  await press(page, 'Add service')

  // Shown in its group, waiting for its price.
  await expect(page.getByRole('heading', { name: group })).toBeVisible()
  await expect(row(page, code)).toContainText('per tooth')
  await expect(row(page, code).getByRole('textbox')).toBeFocused()
  await page.keyboard.type('900000')
  await page.getByRole('button', { name: 'Save 1 prices' }).click()
  await expect(page.getByText('1 prices saved.')).toBeVisible()

  await edit(page, code)
  await dialog(page).getByLabel('Name of the service').fill(`${name} hai hàm`)
  await press(page, 'Each jaw')
  await press(page, 'Save')
  await expect(row(page, code)).toContainText(`${name} hai hàm`)
  await expect(row(page, code)).toContainText('per jaw')

  // While there is a service in it, the group stays.
  await page.getByRole('button', { name: 'Edit group' }).click()
  await expect(dialog(page).getByRole('button', { name: 'Remove group' })).toHaveCount(0)
  await dialog(page).getByLabel('Name of the group').fill(`${group} nha khoa`)
  await press(page, 'Save')
  await expect(page.getByRole('heading', { name: `${group} nha khoa` })).toBeVisible()

  await edit(page, code)
  await press(page, 'Remove service')
  await expect(dialog(page)).toContainText('No patient has it')
  await press(page, 'Remove service')
  await expect(page.getByText('This group has no services yet.')).toBeVisible()
  await page.getByRole('button', { name: 'Edit group' }).click()
  await press(page, 'Remove group')
  await expect(page.getByRole('button', { name: new RegExp(`^${group}`) })).toHaveCount(0)
})

test('a service a patient has is stopped, not removed, and can be used again', async ({ page }) => {
  const stamp = newStamp()
  const [code, name] = [`S${stamp}`, `Tẩy trắng ${stamp}`]
  const { id } = await post(page, '/services', { name, code, group: { groupId: 'Whitening' }, toothScope: 'FullMouth', leaves: null, isSpecial: false, unitPriceVnd: 500_000 })
  const patient = await post(page, '/patients', { fullName: `Stop ${stamp}`, phone: `081${stamp}` })
  const plan = await post(page, '/plans', { personId: patient.id, doctorId: 'st-doc01', title: 'Whitening', paymentMode: 'PerSession' })
  await post(page, `/plans/${plan.id}/procedures`, { serviceCategoryId: id })

  await page.goto('/prices')
  await page.getByRole('searchbox').fill(code)
  await edit(page, code)
  await expect(dialog(page).getByRole('button', { name: 'Once', exact: true })).toBeDisabled()
  await expect(dialog(page).getByRole('button', { name: 'Remove service' })).toHaveCount(0)
  await press(page, 'Stop using')
  await expect(dialog(page)).toContainText('Stop using this service?')
  await press(page, 'Stop using')
  await expect(row(page, code)).toHaveCount(0)

  await page.getByRole('button', { name: /^Stopped \d/ }).click()
  // Who has it is still to be invoiced, so its price can change.
  await row(page, code).getByRole('textbox').fill('450000')
  await page.getByRole('button', { name: 'Save 1 prices' }).click()
  await expect(page.getByText('1 prices saved.')).toBeVisible()
  await page.goto(`/plans/${plan.id}`)
  await expect(page.getByRole('main')).toContainText(name)
  await expect(page.getByRole('main')).toContainText('450.000')

  await page.goto('/prices')
  await page.getByRole('button', { name: /^Stopped \d/ }).click()
  await edit(page, code)
  await press(page, 'Use again')
  await expect(row(page, code)).toHaveCount(0)
  await page.getByRole('searchbox').fill(code)
  await page.getByRole('button', { name: /^All services/ }).click()
  await expect(row(page, code).getByRole('textbox')).toHaveValue('450.000')
  // Leaves no extra service behind for the specs that count or choose them.
  await post(page, `/services/${id}/stop`)
})
