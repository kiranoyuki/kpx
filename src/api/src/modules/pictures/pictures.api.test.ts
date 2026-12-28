/* eslint-disable @typescript-eslint/no-explicit-any -- a JSON answer; the assertions are its type */
/**
 * Pictures of a patient's mouth, through the real router: each belongs to one
 * clinical record, only pictures are taken, and nothing is ever lost.
 *
 * Seed facts relied on: `u-pat03` has the record `cr-pp-03`; `u-mgr01` is the
 * login. Today is 2026-09-04.
 */

import { existsSync, readdirSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'

const api = useManagerApi()

const OLD = 'cr-pp-03'
const bytes = (start: number[] | string, length = 64) => Buffer.concat([Buffer.from(start as string, 'latin1'), Buffer.alloc(length, 7)])
const JPG = bytes([0xff, 0xd8, 0xff, 0xe0])
const PNG = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const WEBP = bytes('RIFF\x40\0\0\0WEBPVP8 ')
const film = { type: 'Xray', stage: 'Before', teeth: ['36'], notes: 'Phim quanh chóp', takenAt: '2026-09-03', doneBy: 'u-ast01' }

interface Sent {
  file?: Buffer | null
  name?: string
  small?: Buffer
  person?: string
  as?: string
}
async function add(t: ManagerApi, facts: object = {}, { file = PNG, name = 'phim răng 36.png', small, person = 'u-pat03', as = t.staffId }: Sent = {}): Promise<[number, any]> {
  const form = new FormData()
  form.set('data', JSON.stringify({ ...film, ...facts }))
  if (file !== null) form.set('file', new Blob([new Uint8Array(file)]), name)
  if (small !== undefined) form.set('small', new Blob([new Uint8Array(small)]), 'small.jpg')
  const body = new Response(form)
  const r = await t.inject({
    method: 'POST', url: `/api/clinic/patients/${person}/pictures`, as,
    headers: { 'content-type': body.headers.get('content-type') ?? '' }, payload: Buffer.from(await body.arrayBuffer()),
  })
  return [r.statusCode, r.json()]
}
const listOf = async (t: ManagerApi, person = 'u-pat03'): Promise<any[]> => (await t.get(`/patients/${person}/pictures`))[1].pictures
const fileOf = (t: ManagerApi, id: string, query = '') => t.inject({ method: 'GET', url: `/api/clinic/pictures/${id}/file${query}`, as: t.staffId })
const code = ([status, body]: [number, any]): unknown => [status, body.error?.code, body.error?.field]
const onDisk = (t: ManagerApi): string[] => (existsSync(t.picturesPath) ? readdirSync(t.picturesPath).sort() : [])
const trailOf = (t: ManagerApi, id: string) => t.rows('SELECT action, recorded_by, reason FROM clinical_entry_log WHERE entity_id = ? ORDER BY rowid', id)

async function newcomer(t: ManagerApi): Promise<string> {
  return (await t.post('/patients', { fullName: 'Nguyễn Văn Mẫu', phone: '0900000001' }))[1].id
}

describe('adding a picture', () => {
  it('goes on the record in use, with what is said of it, who took it and which login added it', async () => {
    const t = api()
    const [status, made] = await add(t, { recordId: OLD, teeth: ['37', '36', '37'] })
    expect([status, made]).toEqual([201, { id: expect.any(String), recordId: OLD }])
    expect(await listOf(t)).toEqual([{
      id: made.id, recordId: OLD, type: 'Xray', stage: 'Before', teeth: ['36', '37'], notes: 'Phim quanh chóp', takenAt: '2026-09-03',
      takenBy: { name: 'Đỗ Văn Nam', role: 'Assistant' }, fileName: 'phim răng 36.png', bytes: PNG.length, uploadedAt: '2026-09-04T10:00:00.000Z', mistake: null,
    }])
    expect(t.row('SELECT taken_by, uploaded_by FROM patient_media')).toEqual({ taken_by: 'u-ast01', uploaded_by: 'u-mgr01' })
    expect(trailOf(t, made.id)).toEqual([{ action: 'Created', recorded_by: 'u-ast01', reason: null }])
  })

  it('needs no more than its kind and its day: no teeth means the whole mouth', async () => {
    const t = api()
    expect((await add(t, { type: 'Photograph', stage: null, teeth: [], notes: ' ' }))[0]).toBe(201)
    expect((await listOf(t))[0]).toMatchObject({ stage: null, teeth: [], notes: null })
  })

  it("opens a patient's first record, and the next one goes in the same", async () => {
    const t = api()
    const person = await newcomer(t)
    const [, first] = await add(t, {}, { person })
    const [, second] = await add(t, {}, { person })
    expect(second.recordId).toBe(first.recordId)
    expect((await t.get(`/patients/${person}/chart`))[1].records).toMatchObject([{ id: first.recordId, number: 1, inUse: true }])
  })

  it.each([['JPG', JPG, 'image/jpeg'], ['PNG', PNG, 'image/png'], ['WebP', WEBP, 'image/webp']])('gives a %s back as it was, and does not let the browser keep it', async (_name, file, type) => {
    const t = api()
    const [, { id }] = await add(t, {}, { file, name: 'anh' })
    const r = await fileOf(t, id)
    expect([r.statusCode, r.headers['content-type'], r.headers['x-content-type-options'], r.headers['cache-control']]).toEqual([200, type, 'nosniff', 'private, no-store'])
    expect(r.rawPayload.equals(file)).toBe(true)
  })

  it('has a small copy when one came with it, and answers with the picture when none did', async () => {
    const t = api()
    const small = bytes([0xff, 0xd8, 0xff], 9)
    const [, one] = await add(t, {}, { small })
    const [, none] = await add(t)
    const [a, b] = [await fileOf(t, one.id, '?size=small'), await fileOf(t, none.id, '?size=small')]
    expect([a.headers['content-type'], a.rawPayload.equals(small)]).toEqual(['image/jpeg', true])
    expect([b.headers['content-type'], b.rawPayload.equals(PNG)]).toEqual(['image/png', true])
  })
})

describe('only pictures', () => {
  it.each([
    ['a DICOM film', bytes('\0'.repeat(128) + 'DICM')], ['a 3D scan', bytes('solid scan')], ['a GIF', bytes('GIF89a')], ['an SVG', bytes('<svg xmlns="http://www.w3.org/2000/svg">')],
    ['a PDF', bytes('%PDF-1.7')], ['a HEIC, which the page turns into a JPG first', bytes('\0\0\0\x18ftypheic')], ['an empty file', Buffer.alloc(0)],
  ])('%s is refused, whatever it is called', async (_name, file) => {
    const t = api()
    expect(code(await add(t, {}, { file, name: 'phim.jpg' }))).toEqual([422, 'PICTURE_NOT_A_PICTURE', 'file'])
    expect([await listOf(t), onDisk(t)]).toEqual([[], []])
  })

  it('25 MB is the most, also for a body too big to be read at all', async () => {
    const t = api()
    const picture = (size: number) => Buffer.concat([JPG, Buffer.alloc(size - JPG.length)])
    expect((await add(t, {}, { file: picture(25_000_000) }))[0]).toBe(201)
    expect(code(await add(t, {}, { file: picture(25_000_001) }))).toEqual([422, 'PICTURE_TOO_LARGE', 'file'])
    expect(code(await add(t, {}, { file: picture(28_000_000) }))).toEqual([422, 'PICTURE_TOO_LARGE', 'file'])
    expect(onDisk(t)).toHaveLength(1)
  })
})

describe('what is refused leaves nothing behind', () => {
  it.each([
    ['a day after today', { takenAt: '2026-09-05' }, [422, 'PICTURE_TAKEN_LATER', 'takenAt']],
    ['a day that is none', { takenAt: '2026-02-30' }, [400, 'VALIDATION_FAILED', 'takenAt']],
    ['a tooth nobody has', { teeth: ['36', '56'] }, [422, 'REFERENCED_ROW_MISSING', 'teeth.1']],
    ['a kind there is not', { type: 'CBCT' }, [400, 'VALIDATION_FAILED', 'type']],
    ["another patient's record", { recordId: 'cr-pp-01' }, [409, 'RECORD_NOT_IN_USE', 'recordId']],
  ])('%s', async (_name, facts, refusal) => {
    const t = api()
    expect(code(await add(t, facts))).toEqual(refusal)
    expect([await listOf(t), onDisk(t)]).toEqual([[], []])
  })

  it('no file, no such patient, or a small copy that is no picture', async () => {
    const t = api()
    expect(code(await add(t, {}, { file: null }))).toEqual([400, 'VALIDATION_FAILED', 'file'])
    expect(code(await add(t, {}, { person: 'u-nobody' }))).toEqual([404, 'NOT_FOUND', undefined])
    expect(code(await add(t, {}, { small: bytes('<svg>') }))).toEqual([422, 'PICTURE_NOT_A_PICTURE', 'small'])
    expect(onDisk(t)).toEqual([])
  })

  it('a body that is not what it says it is', async () => {
    const t = api()
    const r = await t.inject({ method: 'POST', url: '/api/clinic/patients/u-pat03/pictures', as: t.staffId, headers: { 'content-type': 'multipart/form-data; boundary=x' }, payload: 'nothing' })
    expect(code([r.statusCode, r.json()])).toEqual([400, 'VALIDATION_FAILED', 'data'])
  })

  it('rolls back: when its teeth or its trail fail, there is no picture, no file and no first record', async () => {
    for (const table of ['patient_media_tooth', 'clinical_entry_log']) {
      const t = api()
      const person = await newcomer(t)
      t.breakWritesTo(table)
      expect((await add(t, {}, { person }))[0]).toBe(500)
      expect([t.rows('SELECT id FROM patient_media'), onDisk(t), (await t.get(`/patients/${person}/chart`))[1].records]).toEqual([[], [], []])
    }
  })

  it('somebody who does not sign in is refused before the file is read', async () => {
    const t = api()
    expect((await add(t, {}, { as: 'u-doc01' }))[0]).toBe(403)
    expect((await add(t, {}, { as: 'u-pat03' }))[0]).toBe(401)
    const [, { id }] = await add(t)
    expect((await t.inject({ method: 'GET', url: `/api/clinic/pictures/${id}/file` })).statusCode).toBe(401)
    expect((await fileOf(t, 'pm-none')).statusCode).toBe(404)
  })
})

describe('correcting one', () => {
  it('puts a new version in its place with the same file, and keeps the old one', async () => {
    const t = api()
    const [, was] = await add(t)
    const [status, now] = await t.post(`/pictures/${was.id}/corrections`, { ...film, teeth: ['37'], notes: 'Phim răng 37', takenAt: '2026-09-02', doneBy: 'u-doc01' })
    expect(status).toBe(201)
    const [only, ...more] = await listOf(t)
    expect([only, more]).toEqual([expect.objectContaining({ id: now.id, teeth: ['37'], notes: 'Phim răng 37', takenAt: '2026-09-02', takenBy: { name: 'Đỗ Văn Nam', role: 'Assistant' }, uploadedAt: '2026-09-04T10:00:00.000Z' }), []])
    expect((await fileOf(t, now.id)).rawPayload.equals(PNG)).toBe(true)

    expect(t.row('SELECT status, notes, taken_at FROM patient_media WHERE id = ?', was.id)).toEqual({ status: 'Replaced', notes: 'Phim quanh chóp', taken_at: '2026-09-03' })
    expect(t.rows('SELECT tooth_code FROM patient_media_tooth WHERE media_id = ?', was.id)).toEqual([{ tooth_code: '36' }])
    expect(trailOf(t, was.id)).toMatchObject([{ action: 'Created' }, { action: 'Updated', recorded_by: 'u-doc01' }])
    expect(trailOf(t, now.id)).toEqual([{ action: 'Corrected', recorded_by: 'u-doc01', reason: 'Was Xray of 36.' }])
  })

  it('is refused when nothing changed, when it is checked and found wrong, and when somebody was first', async () => {
    const t = api()
    const [, { id }] = await add(t, { teeth: ['36', '37'] })
    const correct = (facts: object) => t.post(`/pictures/${id}/corrections`, { ...film, teeth: ['37', '36'], ...facts })
    expect(code(await correct({}))).toEqual([422, 'PICTURE_UNCHANGED', undefined])
    expect(code(await correct({ takenAt: '2026-09-05' }))).toEqual([422, 'PICTURE_TAKEN_LATER', 'takenAt'])
    expect((await correct({ stage: null }))[0]).toBe(201)
    expect(code(await correct({ notes: 'x' }))).toEqual([409, 'PICTURE_NOT_CURRENT', undefined])
    expect(code(await t.post('/pictures/pm-none/corrections', film))).toEqual([404, 'NOT_FOUND', undefined])
  })

  it('rolls back: when the trail fails, the old version still counts', async () => {
    const t = api()
    const [, { id }] = await add(t)
    t.breakWritesTo('clinical_entry_log')
    expect((await t.post(`/pictures/${id}/corrections`, { ...film, notes: 'x' }))[0]).toBe(500)
    expect(await listOf(t)).toMatchObject([{ id, notes: 'Phim quanh chóp' }])
  })
})

describe('a mistake', () => {
  it('is marked and says why; the row and the file stay', async () => {
    const t = api()
    const [, { id }] = await add(t)
    expect(code(await t.post(`/pictures/${id}/entered-in-error`, { reason: ' ' }))).toEqual([400, 'VALIDATION_FAILED', 'reason'])
    expect(await t.post(`/pictures/${id}/entered-in-error`, { reason: 'Ảnh của người khác', doneBy: 'u-doc01' })).toEqual([200, { id, status: 'EnteredInError' }])
    expect(await listOf(t)).toMatchObject([{ id, mistake: { reason: 'Ảnh của người khác' } }])
    expect((await fileOf(t, id)).statusCode).toBe(200)
    expect(trailOf(t, id)).toMatchObject([{ action: 'Created' }, { action: 'EnteredInError', recorded_by: 'u-doc01' }])
    expect(code(await t.post(`/pictures/${id}/entered-in-error`, { reason: 'x' }))).toEqual([409, 'PICTURE_NOT_CURRENT', undefined])
    expect(code(await t.post(`/pictures/${id}/corrections`, { ...film, notes: 'x' }))).toEqual([409, 'PICTURE_NOT_CURRENT', undefined])
  })

  it('rolls back: when the trail fails, it still counts', async () => {
    const t = api()
    const [, { id }] = await add(t)
    t.breakWritesTo('clinical_entry_log')
    expect((await t.post(`/pictures/${id}/entered-in-error`, { reason: 'x' }))[0]).toBe(500)
    expect(await listOf(t)).toMatchObject([{ id, mistake: null }])
  })

  it('nothing takes a picture away or writes over it', async () => {
    const t = api()
    const [, { id }] = await add(t)
    for (const method of ['DELETE', 'PUT', 'PATCH'] as const) {
      expect((await t.inject({ method, url: `/api/clinic/pictures/${id}`, as: t.staffId, payload: {} })).statusCode).toBe(404)
    }
  })
})

describe('a new record', () => {
  it('starts with no pictures; those of the one before stay in it and are only read', async () => {
    const t = api()
    const [, old] = await add(t)
    const [, record] = await t.post('/patients/u-pat03/clinical-records', { replaces: OLD, findings: [] })
    expect(code(await add(t, { recordId: OLD }))).toEqual([409, 'RECORD_NOT_IN_USE', 'recordId'])
    const [, fresh] = await add(t, { recordId: record.id })
    expect((await listOf(t)).map((p) => [p.id, p.recordId]).sort()).toEqual([[old.id, OLD], [fresh.id, record.id]].sort())
    expect(code(await t.post(`/pictures/${old.id}/corrections`, { ...film, notes: 'x' }))).toEqual([409, 'RECORD_NOT_IN_USE', undefined])
    expect(code(await t.post(`/pictures/${old.id}/entered-in-error`, { reason: 'x' }))).toEqual([409, 'RECORD_NOT_IN_USE', undefined])
    expect((await fileOf(t, old.id)).statusCode).toBe(200)
  })
})
