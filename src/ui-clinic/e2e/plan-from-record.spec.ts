import { expect, test } from '@playwright/test'

/** A plan made from the record in one go: a service for each condition, then all of them added together. */

const AS = { 'X-Acting-User': 'u-mgr01' }

test('each recorded condition gets a service, and all are added at once', async ({ page }) => {
  const post = async (path: string, data: object) => {
    const answer = await page.request.post(`/api/clinic${path}`, { headers: AS, data })
    expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
    return (await answer.json()) as { id: string }
  }
  const stamp = String(Date.now()).slice(-8)
  const { id } = await post('/patients', { fullName: `From record ${stamp}`, phone: `07${stamp}` })
  await post(`/patients/${id}/findings`, { findings: [
    { toothCode: '16', surfaces: 'O', conditionType: 'Caries' }, { toothCode: '26', surfaces: 'O', conditionType: 'Caries' }, { toothCode: '36', surfaces: 'MO', conditionType: 'Caries' },
    { toothCode: '31', conditionType: 'Calculus' }, { toothCode: '41', conditionType: 'Plaque' }, { toothCode: '11', conditionType: 'Fistula' },
  ] })
  const plan = await post('/plans', { personId: id, doctorId: 'st-doc01', title: 'From the record', paymentMode: 'PerSession' })
  await page.goto(`/plans/${plan.id}`)

  const waiting = page.getByTestId('unplanned')
  const rows = page.getByTestId('unplanned-row')
  const choose = async (teeth: string, typed: string) => {
    await waiting.getByRole('combobox', { name: `Service for tooth ${teeth}`, exact: true }).click()
    await page.keyboard.type(typed)
    await page.keyboard.press('Enter')
  }
  await expect(waiting).toContainText('6 recorded conditions are not in the plan yet')
  // One line for both teeth that need a scaling.
  await expect(rows).toHaveCount(5)
  await expect(waiting.getByRole('button', { name: 'Add 1 item' })).toBeDisabled()

  await choose('16', 'dv00062')
  // 36 is another cavity, with other fillings.
  await waiting.getByRole('button', { name: 'Use for 26 too' }).click()
  await expect(waiting.getByRole('button', { name: /^Use for/ })).toHaveCount(0)
  await choose('41, 31', 'dv00049')
  await waiting.getByRole('button', { name: 'Add 3 items' }).click()

  const items = page.getByTestId('plan-item')
  await expect(items).toHaveCount(3)
  await expect(items.filter({ hasText: 'DV00062' })).toHaveCount(2)
  await expect(items.filter({ hasText: 'DV00049' })).toContainText('For teeth 41, 31')
  await expect(rows).toHaveCount(2)

  // Another service, or none suggested: the tooth is chosen in the list below.
  await choose('36', 'another')
  await expect(page.getByTestId('add-items').getByRole('heading', { name: 'Tooth 36' })).toBeVisible()
  await rows.filter({ hasText: 'Lỗ dò' }).getByRole('button', { name: 'Find a service' }).click()
  await expect(page.getByTestId('add-items').getByRole('heading', { name: 'Tooth 11' })).toBeVisible()
})
