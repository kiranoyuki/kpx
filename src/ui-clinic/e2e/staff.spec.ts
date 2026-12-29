import { expect, test, type Page } from '@playwright/test'

/**
 * "Nhân sự": Quản lý finds, adds and changes the people work is recorded for.
 * Each run adds its own person, because the dev DB persists.
 */

const row = (page: Page, name: string) => page.getByTestId('staff-row').filter({ hasText: name })
const dialog = (page: Page) => page.getByRole('dialog')

test('someone is added with their job details, found again, and changed', async ({ page }) => {
  const stamp = String(Date.now()).slice(-8)
  const name = `Lê Quang Huy ${stamp}`
  await page.goto('/staff')

  // The list opens on who is working; a search also tells of the others.
  await expect(row(page, 'Trần Văn Minh')).toBeVisible()
  await expect(row(page, 'Ngô Bảo Châu')).toHaveCount(0)
  await page.getByRole('searchbox').fill('ngo bao')
  await page.getByRole('button', { name: 'Show everyone' }).click()
  await expect(row(page, 'Ngô Bảo Châu')).toContainText('Left')

  await page.getByRole('button', { name: 'Add staff' }).click()
  await dialog(page).getByLabel('Full name').fill(name)
  await dialog(page).getByLabel('Phone number').fill('0901 234 502')
  await expect(dialog(page)).toContainText('Already on the list with this number: Trần Văn Minh, Doctor.')
  await dialog(page).getByLabel('Phone number').fill(`09${stamp}`)
  await expect(dialog(page)).not.toContainText('Already on the list')
  await dialog(page).getByRole('button', { name: 'Receptionist' }).click()
  await expect(dialog(page).getByLabel('Licence number')).toHaveCount(0)
  await dialog(page).getByRole('button', { name: 'Doctor' }).click()
  await dialog(page).getByLabel('Licence number').fill(`VN-${stamp}`)
  await dialog(page).getByLabel('Email').fill('bs.minh@kpx.vn')
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(dialog(page)).toContainText('Someone else already has this email address')
  await dialog(page).getByLabel('Email').fill(`huy.${stamp}@kpx.vn`)
  await dialog(page).getByRole('button', { name: 'Save' }).click()

  await page.getByRole('searchbox').fill(stamp)
  await row(page, name).getByRole('link', { name }).click()
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
  await expect(page.getByText(`VN-${stamp}`)).toBeVisible()

  await page.getByRole('button', { name: 'Edit' }).click()
  await dialog(page).getByLabel('Specialty').fill('Endodontics')
  await dialog(page).getByRole('button', { name: 'On probation' }).click()
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Endodontics')).toBeVisible()
  await expect(page.locator('main')).toContainText('On probation')

  // Every wage stays on the page: the one in force, and the one to come.
  const wages = page.getByTestId('wage-row')
  await page.getByRole('button', { name: 'Set the wage' }).click()
  await dialog(page).getByLabel('Wage (đ)').fill('30000000')
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(wages).toContainText('In force')
  await page.getByRole('button', { name: 'Change the wage' }).click()
  await expect(dialog(page)).toContainText('Now 30.000.000 đ per month')
  await dialog(page).getByLabel('Wage (đ)').fill('35000000')
  await dialog(page).getByLabel('Starts on').fill('01/01/2099')
  await dialog(page).getByLabel('Starts on').press('Tab')
  await dialog(page).getByRole('button', { name: 'End of probation' }).click()
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(wages).toHaveCount(2)
  await expect(wages.first()).toContainText('Not started yet · End of probation')
  await expect(wages.last()).toContainText('30.000.000 đ / month')
})

test('Quản lý can change their own details but not their role; nobody else sees the page', async ({ page }) => {
  await page.goto('/staff')
  await row(page, 'Nguyễn Thị Hương').getByRole('button', { name: /^Edit/ }).click()
  await expect(dialog(page).getByLabel('Full name')).toHaveValue('Nguyễn Thị Hương')
  await expect(dialog(page).getByRole('group', { name: 'Role' })).toHaveCount(0)
  await dialog(page).getByRole('button', { name: 'Close' }).first().click()

  await page.evaluate(() => sessionStorage.setItem('kpx.viewRole', 'Receptionist'))
  await page.goto('/staff/st-doc01')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Staff' })).toHaveCount(0)
})

test('someone added by mistake is deleted; someone with work recorded leaves, and can come back', async ({ page }) => {
  const stamp = String(Date.now()).slice(-8)
  const as = { headers: { 'X-Acting-User': 'u-mgr01' } }
  const add = async (fullName: string): Promise<string> => {
    const made = await page.request.post('/api/clinic/staff', { ...as, data: { fullName, phone: `08${stamp}`, role: 'Doctor', employmentStatus: 'Active', joinDate: '2026-01-05' } })
    return ((await made.json()) as { id: string }).id
  }
  const real = await add(`Bác Sĩ ${stamp}`)
  const twin = await add(`Bac Si ${stamp}`)

  await page.goto(`/staff/${twin}`)
  await expect(page.locator('main')).toContainText('If one was added by mistake, it can be deleted.')
  await page.getByRole('button', { name: 'Delete' }).click()
  await dialog(page).getByRole('button', { name: 'Delete' }).click()
  await expect(page).toHaveURL(/\/staff$/)
  await page.getByRole('searchbox').fill(stamp)
  await expect(page.getByTestId('staff-row')).toHaveCount(1)
  await expect(row(page, `Bác Sĩ ${stamp}`)).not.toContainText('Same phone number')

  // One appointment is enough to keep the name: from now on they can only leave.
  const { id: personId } = (await (await page.request.post('/api/clinic/patients', { ...as, data: { fullName: `Khách ${stamp}`, phone: `07${stamp}` } })).json()) as { id: string }
  const booked = await page.request.post('/api/clinic/appointments', { ...as, data: { personId, doctorId: real, date: '2099-01-05', time: '09:00', durationMinutes: 30 } })
  expect(booked.ok(), await booked.text()).toBe(true)
  await page.goto(`/staff/${real}`)
  await page.getByRole('button', { name: 'Edit' }).click()
  await dialog(page).getByRole('button', { name: 'Mark as left' }).click()
  await expect(page.getByTestId('still-booked')).toContainText(`05/01/2099 09:00, Khách ${stamp}`)
  await dialog(page).getByRole('button', { name: 'Mark as left' }).click()
  await expect(page.getByText('Last day')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mark as left' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Take back' }).click()
  await dialog(page).getByRole('button', { name: 'Take back' }).click()
  await expect(page.getByText('Last day')).toHaveCount(0)
  await expect(page.locator('main')).toContainText('Working')
})

test('a new doctor gets weekly hours, and Appointments shows them working', async ({ page }) => {
  const stamp = String(Date.now()).slice(-8)
  const name = `Bác Sĩ Giờ ${stamp}`
  const made = await page.request.post('/api/clinic/staff', { headers: { 'X-Acting-User': 'u-mgr01' }, data: { fullName: name, phone: `05${stamp}`, role: 'Doctor', employmentStatus: 'Active' } })
  const { id } = (await made.json()) as { id: string }

  await page.goto(`/staff/${id}`)
  await expect(page.locator('main')).toContainText('No hours yet')
  await page.getByRole('button', { name: 'Set the hours' }).click()
  const monday = dialog(page).getByRole('group', { name: 'Monday' })
  await monday.getByRole('checkbox').check()
  await monday.getByRole('button', { name: 'Add a midday break' }).click()
  await monday.getByLabel('Monday, until 2').fill('16:30')
  await monday.getByLabel('Monday, until 2').press('Tab')
  await dialog(page).getByRole('group', { name: 'Sunday' }).getByRole('checkbox').check()
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(page.getByTestId('week')).toContainText('Monday08:00–12:00, 13:00–16:30')
  await expect(page.getByTestId('week')).toContainText('Sunday08:00–17:00')

  // 2099-01-05 is a Monday.
  await page.goto('/calendar?date=2099-01-05')
  await expect(page.locator('main')).toContainText(`${name} 13:00–16:30`)
})
