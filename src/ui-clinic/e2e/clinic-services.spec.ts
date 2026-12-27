import { expect, test } from '@playwright/test'

/** The clinic's own services on a plan: which one, where, and how many. */

const AS = { 'X-Acting-User': 'u-mgr01' }

test('a plan says which service, on which jaw or sextant, how many, and what each tooth is in a bridge', async ({ page }) => {
  const post = async (path: string, data: object) => {
    const answer = await page.request.post(`/api/clinic${path}`, { headers: AS, data })
    expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true)
    return (await answer.json()) as { id: string }
  }
  const stamp = String(Date.now()).slice(-8)
  const { id } = await post('/patients', { fullName: `Services ${stamp}`, phone: `03${stamp}` })
  const plan = await post('/plans', { personId: id, doctorId: 'st-doc01', title: 'Whole mouth', paymentMode: 'PerSession' })
  await post(`/plans/${plan.id}/procedure-batches`, { procedures: [
    { serviceCategoryId: 'dv00057', area: 'Sextant4' },
    { serviceCategoryId: 'dv00243', quantity: 3 },
    { serviceCategoryId: 'dv00169', teeth: [{ toothCode: '14', role: 'Abutment' }, { toothCode: '15', role: 'Pontic' }] },
  ] })

  await page.goto(`/plans/${plan.id}`)
  const items = page.getByTestId('plan-item')
  await expect(items.filter({ hasText: 'DV00057' })).toContainText('Nạo túi nha chu (1 sextant), sextant 4 (38–34)')
  await expect(items.filter({ hasText: 'DV00243' })).toContainText('Mini visTrung bình, 3 pieces')
  await expect(items.filter({ hasText: 'DV00169' })).toContainText('Cầu sứ full Zirconia, #14 abutment, 15 pontic')
  await expect(items.first()).toContainText('No price set')
})
