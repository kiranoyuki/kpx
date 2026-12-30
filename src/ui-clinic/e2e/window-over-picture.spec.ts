/// <reference lib="dom" />
import { expect, test } from '@playwright/test'

/**
 * A form can open over a picture. The picture's window used to take the cursor when it
 * had finished opening, so someone quick typed into nothing, and Enter closed the form.
 */

const AS = { 'X-Acting-User': 'u-mgr01' }
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

test('a form opened at once over a picture keeps the cursor', async ({ page }) => {
  const stamp = String(Date.now()).slice(-8)
  const made = await page.request.post('/api/clinic/patients', { headers: AS, data: { fullName: `Quick ${stamp}`, phone: `06${stamp}` } })
  expect(made.status(), await made.text()).toBe(201)
  const { id } = (await made.json()) as { id: string }
  const sent = await page.request.post(`/api/clinic/patients/${id}/pictures`, { headers: AS, multipart: { data: JSON.stringify({ type: 'Photograph', takenAt: '2026-12-01', doneBy: 'u-ast01', notes: 'Tooth 36' }), file: { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(PIXEL, 'base64') } } })
  expect(sent.status(), await sent.text()).toBe(201)
  await page.goto(`/patients/${id}/record`)
  await expect(page.getByTestId('picture')).toBeVisible()

  // Pressed from inside the page: Playwright itself would first wait until a window stands still.
  await page.evaluate(async () => {
    const found = async (where: string, says: string): Promise<HTMLElement> => {
      for (;;) {
        const it = Array.from(document.querySelectorAll<HTMLElement>(where)).find((x) => x.textContent.includes(says))
        if (it !== undefined) return it
        await new Promise(requestAnimationFrame)
      }
    }
    const picture = await found('[data-testid=picture]', 'Tooth 36')
    ;(picture.querySelector('button') ?? picture).click()
    const correct = await found('[data-testid=picture-viewer] button', 'Correct')
    // As soon as someone could: the window is drawn, but still fading in. A press puts the cursor on what is pressed.
    await new Promise((drawn) => setTimeout(drawn, 50))
    correct.focus()
    correct.click()
    ;(await found('[role=dialog] .ant-form-item', 'Teeth')).querySelector('input')?.focus()
  })
  const form = page.getByRole('dialog').filter({ hasText: 'Correct the picture' })
  await expect(form.getByLabel('Teeth')).toBeFocused()
  await page.waitForTimeout(700)
  await expect(form.getByLabel('Teeth')).toBeFocused()
})
