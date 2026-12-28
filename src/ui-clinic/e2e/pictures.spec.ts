/// <reference lib="dom" />
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { expect, test, type Page } from '@playwright/test'

/**
 * Pictures of a patient's mouth (`decisions.md`, 2026-12-28): each belongs to a
 * clinical record, on a tab of its own and under the tooth chart. Each test
 * registers its own patient. The pictures are drawn here, except one HEIC.
 */

const AS = { 'X-Acting-User': 'u-mgr01' }
const HEIC = fileURLToPath(new URL('./files/photo.heic', import.meta.url))
const main = (page: Page) => page.getByRole('main')
const pictures = (page: Page) => page.getByTestId('picture')
const rows = (page: Page) => page.getByTestId('picture-row')
const viewer = (page: Page) => page.getByTestId('picture-viewer')
const adding = (page: Page) => page.getByRole('dialog').filter({ hasText: 'Add pictures for' })
const recordName = /record \d\d\/\d{4}/

async function patient(page: Page, name = 'Pictures'): Promise<string> {
  const stamp = String(Date.now()).slice(-8)
  const made = await page.request.post('/api/clinic/patients', { headers: AS, data: { fullName: `${name} ${stamp}`, phone: `05${stamp}` } })
  expect(made.ok(), await made.text()).toBe(true)
  return ((await made.json()) as { id: string }).id
}

/** A real PNG, of one colour. */
async function drawn(page: Page, name: string, colour = '#b04a4a') {
  const data = await page.evaluate((fill) => {
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 900
    const at = canvas.getContext('2d')
    if (at !== null) { at.fillStyle = fill; at.fillRect(0, 0, 1200, 900) }
    return canvas.toDataURL('image/png').split(',')[1] ?? ''
  }, colour)
  return { name, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') }
}
type Drawn = Awaited<ReturnType<typeof drawn>>

async function send(page: Page, personId: string, file: Drawn, said: object = {}): Promise<{ id: string; recordId: string }> {
  const answer = await page.request.post(`/api/clinic/patients/${personId}/pictures`, { headers: AS, multipart: { data: JSON.stringify({ type: 'Photograph', takenAt: '2026-12-01', doneBy: 'u-ast01', ...said }), file } })
  expect(answer.status(), await answer.text()).toBe(201)
  return (await answer.json()) as { id: string; recordId: string }
}

const open = async (page: Page, personId: string, tab = 'pictures') => { await page.goto(`/patients/${personId}/${tab}`); await expect(main(page).getByRole('heading', { name: /^Pictures/, level: 2 })).toBeVisible() }
/** The picture is really there, not only its frame. */
const drawnWidth = (page: Page) => viewer(page).locator('.k-frame img').evaluate((img: HTMLImageElement) => img.naturalWidth)

test('films and photos are added together, each with its description, and the first ones open the record', async ({ page }) => {
  const id = await patient(page)
  await open(page, id)
  await expect(main(page)).toContainText('No pictures yet.')
  await main(page).getByRole('button', { name: 'Add pictures' }).click()
  await expect(adding(page)).toContainText('The first clinical record is opened with them')

  await page.getByTestId('picture-files').setInputFiles([await drawn(page, 'mouth.png'), await drawn(page, 'film 36.png', '#777'), { name: 'IMG_2214.heic', mimeType: 'image/heic', buffer: await readFile(HEIC) }, { name: 'scan.stl', mimeType: '', buffer: Buffer.from('solid x') }, { name: 'letter.png', mimeType: 'image/png', buffer: Buffer.from('%PDF-1.7') }])
  await expect(rows(page)).toHaveCount(5)
  await expect(rows(page).nth(3)).toContainText('Take a screenshot of the scan')
  await expect(rows(page).nth(4)).toContainText('This file is called .png, but what is in it is not a picture.')
  // An iPhone's photo is a JPG by the time it is sent; what has no colour is taken for a film.
  await expect(rows(page).nth(2)).toContainText('IMG_2214.jpg')
  await expect(rows(page).nth(0)).toContainText('Photo')
  await expect(rows(page).nth(1)).toContainText('X-ray')

  await rows(page).nth(0).getByLabel('Description').fill('Both jaws closed')
  await rows(page).nth(1).getByLabel('Teeth').click()
  for (const code of ['36', '35']) { await page.keyboard.type(code); await page.keyboard.press('Enter') }
  await adding(page).getByRole('button', { name: 'Before treatment' }).click()
  await expect(adding(page)).toContainText('Pictures: 3')
  await adding(page).getByRole('button', { name: 'Save', exact: true }).click()

  await expect(adding(page)).toHaveCount(0)
  await expect(pictures(page)).toHaveCount(3)
  await page.reload()
  await expect(pictures(page)).toHaveCount(3)
  await expect(page.getByTestId('picture-group')).toContainText([/^Record \d\d\/\d{4}In use/])
  await expect(pictures(page).filter({ hasText: 'Both jaws closed' })).toContainText('whole mouth')
  await expect(pictures(page).filter({ hasText: 'X-ray' })).toContainText('tooth 35, 36')
  await expect(pictures(page).filter({ hasText: 'Before' })).toHaveCount(3)

  await main(page).getByRole('button', { name: 'X-rays' }).click()
  await expect(pictures(page)).toHaveCount(1)
})

test('files are dropped on the page or pasted, and are not lost by closing the window', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const id = await patient(page)
  await send(page, id, await drawn(page, 'first.png'))
  await open(page, id)
  const held = await page.evaluateHandle(async (data) => {
    const blob = await (await fetch(`data:image/png;base64,${data}`)).blob()
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    const files = new DataTransfer()
    files.items.add(new File([blob], 'mouth.png', { type: 'image/png' }))
    return files
  }, (await drawn(page, '')).buffer.toString('base64'))

  await pictures(page).first().dispatchEvent('dragover', { dataTransfer: held })
  await expect(main(page)).toContainText(new RegExp(`Drop here to add to ${recordName.source} of Pictures`))
  await pictures(page).first().dispatchEvent('drop', { dataTransfer: held })
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page).first()).toContainText('mouth.png')
  await page.keyboard.press('Control+V')
  await expect(rows(page)).toHaveCount(2)
  await expect(rows(page).last()).toContainText('Screenshot.png')

  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Go on' }).click()
  await expect(rows(page)).toHaveCount(2)
  await adding(page).getByRole('button', { name: 'Close' }).last().click()
  await page.getByRole('button', { name: 'Leave', exact: true }).click()
  await expect(adding(page)).toHaveCount(0)
  await expect(pictures(page)).toHaveCount(1)

  // With no window open, pasting opens it.
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('Control+V')
  await expect(rows(page)).toHaveCount(1)
})

test('one that is refused stays in the window, the others are saved', async ({ page }) => {
  // Under the chart of a patient without a record: the first picture opens one while the window is still there.
  const id = await patient(page)
  await open(page, id, 'record')
  let n = 0
  await page.route('**/api/clinic/patients/*/pictures', async (route) => {
    if (route.request().method() === 'POST') { n += 1; if (n === 2) return route.abort() }
    return route.fallback()
  })
  await main(page).getByRole('button', { name: 'Add pictures' }).click()
  await page.getByTestId('picture-files').setInputFiles([await drawn(page, 'one.png'), await drawn(page, 'two.png'), await drawn(page, 'three.png')])
  await expect(adding(page)).toContainText('Pictures: 3')
  await rows(page).nth(1).getByLabel('Description').fill('The second')
  await adding(page).getByRole('button', { name: 'Save', exact: true }).click()

  await expect(adding(page)).toContainText('Pictures not saved: 1.')
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page)).toContainText('the API could not be reached')
  await expect(rows(page).getByLabel('Description')).toHaveValue('The second')
  await adding(page).getByRole('button', { name: 'Save', exact: true }).click()
  await expect(adding(page)).toHaveCount(0)
  await expect(pictures(page)).toHaveCount(3)
})

test('a picture is looked at closely, beside another, and downloaded', async ({ page }) => {
  const id = await patient(page)
  await send(page, id, await drawn(page, 'before.png'), { stage: 'Before', teeth: ['37'], notes: 'Before the filling' })
  await send(page, id, await drawn(page, 'after.png', '#ddd0b0'), { stage: 'After', teeth: ['37'], notes: 'After the filling' })
  await send(page, id, await drawn(page, 'film.png', '#777'), { type: 'Xray', teeth: ['36'], notes: 'The film' })
  await open(page, id)
  await pictures(page).filter({ hasText: 'The film' }).click()
  await expect.poll(() => drawnWidth(page)).toBe(1200)
  await expect(viewer(page)).toContainText('film.png')

  const image = viewer(page).locator('.k-frame img')
  await viewer(page).getByRole('button', { name: 'Zoom in' }).click()
  await expect(viewer(page).locator('output')).toHaveText('125%')
  await viewer(page).getByRole('button', { name: 'Invert' }).click()
  await expect(image).toHaveAttribute('style', /invert\(1\)/)
  await viewer(page).getByLabel('Contrast').fill('180')
  await expect(image).toHaveAttribute('style', /contrast\(180%\)/)

  // The next one starts as it is, and a photo has nothing to change about its light.
  await viewer(page).getByRole('button', { name: 'Next picture' }).click()
  await expect(viewer(page)).toContainText('After the filling')
  await page.keyboard.press('ArrowRight')
  await expect(viewer(page)).toContainText('Before the filling')
  await page.keyboard.press('ArrowLeft')
  await expect(viewer(page)).toContainText('After the filling')
  await expect(viewer(page).locator('output')).toHaveText('100%')
  await expect(viewer(page).getByRole('button', { name: 'Invert' })).toHaveCount(0)

  await viewer(page).getByRole('button', { name: 'Compare' }).click()
  await expect(viewer(page).locator('figcaption')).toContainText(['Before the filling', 'After the filling'])
  await viewer(page).getByRole('button', { name: /^The film/ }).click()
  await expect(viewer(page).locator('figcaption').filter({ hasText: 'The film' })).toBeVisible()
  await viewer(page).getByRole('button', { name: 'Stop comparing' }).click()

  const download = page.waitForEvent('download')
  await viewer(page).getByRole('button', { name: 'Download' }).click()
  expect((await download).suggestedFilename()).toBe('after.png')
})

test('what is said of a picture is corrected, and a wrong one marked, on the record as well', async ({ page }) => {
  const id = await patient(page)
  await send(page, id, await drawn(page, 'a.png'), { notes: 'Tooth 36' })
  await send(page, id, await drawn(page, 'b.png'), { notes: 'Somebody else' })
  const files: string[] = []
  page.on('request', (r) => { if (r.url().includes('/pictures/') && r.url().includes('/file')) files.push(r.url()) })
  await open(page, id, 'record')
  await pictures(page).filter({ hasText: 'Tooth 36' }).click()
  await viewer(page).getByRole('button', { name: 'Correct' }).click()
  const form = page.getByRole('dialog').filter({ hasText: 'Correct the picture' })
  await form.getByLabel('Description').fill('Tooth 37 from above')
  await form.getByLabel('Teeth').click()
  await page.keyboard.type('37')
  await page.keyboard.press('Enter')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(form).toHaveCount(0)
  // Still open, on the corrected one.
  await expect(viewer(page)).toContainText('Tooth 37 from above')
  await page.keyboard.press('Escape')
  await expect(pictures(page).filter({ hasText: 'tooth 37' })).toHaveCount(1)

  await pictures(page).filter({ hasText: 'Somebody else' }).click()
  await viewer(page).getByRole('button', { name: 'Mistake' }).click()
  const mark = page.getByRole('dialog').filter({ hasText: 'What was wrong' })
  await mark.getByRole('button', { name: 'Mark as a mistake' }).click()
  await expect(mark).toContainText('This cannot be blank.')
  await mark.getByLabel('What was wrong').fill('Of another patient')
  await mark.getByRole('button', { name: 'Mark as a mistake' }).click()
  await expect(viewer(page)).toHaveCount(0)
  await expect(pictures(page)).toHaveCount(1)
  await expect(page.getByTestId('record-entry')).toContainText(['Mistake: a picture', 'Corrected a picture', 'Pictures added: 2'])

  await main(page).getByRole('button', { name: 'Show pictures marked as mistakes: 1' }).click()
  await pictures(page).filter({ hasText: 'Somebody else' }).click()
  await expect(viewer(page)).toContainText('Of another patient')
  await expect(viewer(page).getByRole('button', { name: 'Correct' })).toHaveCount(0)
  // Saving asks for everything again, but not for files that cannot have changed.
  expect(new Set(files).size).toBe(files.length)
})

test('the pictures of an older record are only looked at', async ({ page }) => {
  const id = await patient(page)
  const { recordId } = await send(page, id, await drawn(page, 'old.png'), { notes: 'Years ago' })
  const made = await page.request.post(`/api/clinic/patients/${id}/clinical-records`, { headers: AS, data: { doneBy: 'u-doc01', replaces: recordId, findings: [] } })
  expect(made.status(), await made.text()).toBe(201)

  await open(page, id)
  const groups = page.getByTestId('picture-group')
  await expect(groups).toHaveCount(2)
  await expect(groups.first()).toContainText('No pictures on this record yet.')
  await expect(groups.last()).toContainText('Older record')
  await send(page, id, await drawn(page, 'new.png'), { notes: 'Today' })
  await page.reload()
  await expect(groups.first()).toContainText('Today')

  await groups.last().getByRole('link', { name: 'Open record' }).click()
  await expect(main(page)).toContainText('You are reading an older record.')
  await expect(pictures(page)).toHaveCount(1)
  await expect(pictures(page)).toContainText('Years ago')
  await expect(main(page).getByRole('button', { name: 'Add pictures' })).toHaveCount(0)
  await expect(page.getByTestId('record-entry')).toHaveText([/Pictures added: 1/])
  await pictures(page).click()
  await expect(viewer(page)).toContainText('read only')
  await expect(viewer(page).getByRole('button', { name: /Correct|Mistake/ })).toHaveCount(0)
  await expect(viewer(page).getByRole('button', { name: 'Download' })).toBeEnabled()
})
