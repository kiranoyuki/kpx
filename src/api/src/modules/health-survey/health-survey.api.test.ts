/** The patient's health survey, from reception opening it to the red warning after it is signed. */

import { describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'
import type { Clock } from '../../shared/clock.js'
import { toInstant } from '../../shared/time.js'
import type { Answers } from './domain/answers.js'
import { PAPER } from './domain/english.js'
import { QUESTIONS } from './domain/questions.js'
import { healthSurveyPublicRoutes } from './health-survey.routes.js'

const manager = useManagerApi()
const SIGNATURE = 'data:image/png;base64,iVBORw0KGgo='
const allNo = (but: Answers = {}): Answers => ({
  ...Object.fromEntries(QUESTIONS.filter((q) => q.choices.length > 0).map((q) => [q.id, { choice: q.id === 'd5' ? 'Never' : 'No', options: [], detail: '' }])), ...but,
})
const PENICILLIN: Answers = { m12: { choice: 'Yes', options: ['Penicillin'], detail: '' } }

/** 17:00 at the clinic on 4 September, until a test moves it. */
function setup() {
  let now = toInstant('2026-09-04T10:00:00Z')
  const clock: Clock = { now: () => now }
  const t = manager({ clock, routes: { public: [healthSurveyPublicRoutes] } })
  const patient = async (method: 'GET' | 'POST', path: string, payload?: object, language = 'vi') => {
    const r = await t.inject({ method, url: `/api/public/health-surveys/${path}`, headers: { 'accept-language': language }, ...(payload === undefined ? {} : { payload }) })
    return [r.statusCode, r.json()] as const
  }
  return { ...t, patient, setNow: (at: string) => { now = toInstant(at) } }
}
/** Someone never seen here before, in the queue. */
async function arrive(t: ManagerApi): Promise<string> {
  const [, made] = await t.post('/patients', { fullName: 'Trần Thị Mai', phone: '0912 000 333', dateOfBirth: '1988-03-14' })
  expect((await t.post('/visits', { personId: made.id, reason: 'Đau răng' }))[0]).toBe(201)
  return made.id as string
}
const card = async (t: ManagerApi, personId: string) => (await t.get('/desk/today'))[1].visits.find((v: { personId: string }) => v.personId === personId)
/** The form as staff read it, in Vietnamese unless they have the app in English. */
const read = async (t: ManagerApi, personId: string, language = 'vi') =>
  (await t.inject({ method: 'GET', url: `/api/clinic/patients/${personId}/health-survey`, as: t.staffId, headers: { 'accept-language': language } })).json()
const open = async (t: ManagerApi, personId: string): Promise<string> => (await t.post(`/patients/${personId}/health-survey`, { doneBy: 'u-rec01' }))[1].code as string
const signed = (more: object = {}) => ({ answers: allNo(PENICILLIN), signer: 'Patient', signature: SIGNATURE, ...more })

describe('the health survey', () => {
  it('goes from reception to the signature, and the allergy shows on the card', async () => {
    const t = setup()
    const id = await arrive(t)
    expect((await card(t, id)).survey).toEqual({ state: 'Missing' })

    const code = await open(t, id)
    expect(t.row('SELECT opened_by, questions_version FROM health_survey WHERE code = ?', code)).toEqual({ opened_by: 'u-rec01', questions_version: 1 })
    const [, form] = await t.patient('GET', code)
    expect(form).toMatchObject({ patient: { fullName: 'Trần Thị Mai', dateOfBirth: '1988-03-14', doctor: null }, today: '2026-09-04', answers: {} })
    expect(form.pages).toHaveLength(8)

    expect(await t.patient('POST', `${code}/answers`, { answers: PENICILLIN })).toEqual([200, { answered: 1, total: 44 }])
    expect((await card(t, id)).survey).toEqual({ state: 'Open', answered: 1, total: 44 })
    expect((await t.patient('GET', code))[1].answers).toEqual(PENICILLIN)

    expect(await t.patient('POST', `${code}/sign`, signed({ detailsNote: 'Sai ngày sinh' }))).toEqual([200, { signed: true }])
    expect(await card(t, id)).toMatchObject({ allergies: 'Penicillin', survey: { state: 'Signed', time: '17:00', note: 'Sai ngày sinh' } })
    expect(t.row("SELECT recorded_by, action, after_summary FROM clinical_entry_log WHERE entity_type = 'HealthRecord' ORDER BY rowid DESC LIMIT 1"))
      .toEqual({ recorded_by: id, action: 'Created', after_summary: 'Allergies: Penicillin · Medications: Không · Conditions: Không' })
    expect(t.row('SELECT signer, signer_name, details_note, signature, language FROM health_survey WHERE code = ?', code))
      .toEqual({ signer: 'Patient', signer_name: null, details_note: 'Sai ngày sinh', signature: SIGNATURE, language: 'vi' })
  })

  it('is one form a day: pressed again it is the same, and after signing a new one', async () => {
    const t = setup()
    const id = await arrive(t)
    const code = await open(t, id)
    expect(await open(t, id)).toBe(code)
    await t.patient('POST', `${code}/sign`, signed())
    expect(await open(t, id)).not.toBe(code)
  })

  it('the link closes once signed and says nothing about the patient; at midnight it is gone', async () => {
    const t = setup()
    const id = await arrive(t)
    const code = await open(t, id)
    const other = await open(t, 'u-pat03')
    await t.patient('POST', `${code}/sign`, signed())
    for (const answer of [await t.patient('GET', code), await t.patient('POST', `${code}/answers`, { answers: {} }), await t.patient('POST', `${code}/sign`, signed())]) {
      expect(answer).toMatchObject([409, { error: { code: 'HEALTH_SURVEY_SIGNED' } }])
      expect(JSON.stringify(answer)).not.toContain('Mai')
    }
    t.setNow('2026-09-04T16:59:59Z')
    expect((await t.patient('GET', other))[0]).toBe(200)
    t.setNow('2026-09-04T17:00:00Z')
    for (const gone of [other, code, 'made-up']) expect(await t.patient('GET', gone)).toMatchObject([404, { error: { code: 'HEALTH_SURVEY_LINK_UNKNOWN' } }])
    expect(await t.patient('POST', `${other}/sign`, signed())).toMatchObject([404, {}])
    expect(await open(t, 'u-pat03')).not.toBe(other)
  })

  it('is not signed with a question left, an answer it does not offer, no name for a guardian, or anything but a PNG', async () => {
    const t = setup()
    const code = await open(t, 'u-pat03')
    const refused = async (body: object) => { const [status, b] = await t.patient('POST', `${code}/sign`, body); return [status, b.error.code, b.error.field] }
    const rest = Object.fromEntries(Object.entries(allNo()).filter(([id]) => id !== 'm9'))
    expect(await refused(signed({ answers: rest }))).toEqual([422, 'HEALTH_SURVEY_INCOMPLETE', 'm9'])
    expect(await refused(signed({ answers: allNo({ m7: { choice: 'Maybe', options: [], detail: '' } }) }))).toEqual([422, 'HEALTH_SURVEY_ANSWER_UNKNOWN', 'm7'])
    expect(await refused(signed({ signer: 'Guardian' }))).toEqual([400, 'VALIDATION_FAILED', 'signerName'])
    expect(await refused(signed({ signature: 'data:image/svg+xml;base64,PHN2Zz4=' }))).toEqual([400, 'VALIDATION_FAILED', 'signature'])
    expect(t.row('SELECT signed_at FROM health_survey WHERE code = ?', code)).toEqual({ signed_at: null })
    expect((await t.patient('POST', `${code}/sign`, signed({ signer: 'Guardian', signerName: 'Lê Văn Bình' })))[0]).toBe(200)
  })

  it.each(['clinical_entry_log', 'health_record'])('rolls back: when %s cannot be written, the form is not signed', async (table) => {
    const t = setup()
    const id = await arrive(t)
    const code = await open(t, id)
    t.breakWritesTo(table)
    expect((await t.patient('POST', `${code}/sign`, signed()))[0]).toBe(500)
    expect(t.row('SELECT signed_at, answers FROM health_survey WHERE code = ?', code)).toEqual({ signed_at: null, answers: '{}' })
    expect(await card(t, id)).toMatchObject({ allergies: null, survey: { state: 'Open' } })
  })

  it('the doctor reads it, private answers marked as such, and says once that they went through it', async () => {
    const t = setup()
    const id = await arrive(t)
    expect(await read(t, id)).toEqual({ state: { state: 'Missing' }, signed: null, forms: [] })
    const code = await open(t, id)
    expect(await read(t, id)).toMatchObject({ state: { state: 'Open' }, signed: null })
    const inPerson: Answers = { ...PENICILLIN, m8: { choice: 'InPerson', options: [], detail: '' }, m15: { choice: 'Yes', options: [], detail: '' }, d23: { choice: null, options: [], detail: 'Răng trắng hơn' } }
    await t.patient('POST', `${code}/sign`, signed({ answers: allNo(inPerson), signer: 'Guardian', signerName: 'Lê Văn Bình' }))

    const form = (await read(t, id)).signed
    expect(form).toMatchObject({ signedDate: '2026-09-04', signedTime: '17:00', signer: 'Guardian', signerName: 'Lê Văn Bình', signature: SIGNATURE, review: null })
    const line = (number: string, part = 'Medical') => form.lines.find((l: { number: string; part: string }) => l.number === number && l.part === part)
    expect(line('12')).toMatchObject({ said: 'Có: Penicillin', detail: 'Penicillin', noted: true, isPrivate: false })
    expect(line('8')).toMatchObject({ said: 'Nói riêng với bác sĩ', noted: true, inPerson: true, isPrivate: true })
    expect(line('15')).toMatchObject({ said: 'Có', detail: '', noted: true, unclear: true })
    expect(line('7')).toMatchObject({ said: 'Không', detail: '', noted: false })
    expect(line('5', 'Dental')).toMatchObject({ detail: 'Chưa từng', noted: true })
    expect(line('23', 'Dental')).toMatchObject({ said: 'Răng trắng hơn', noted: true })

    expect((await t.post(`/health-surveys/${form.id}/review`, { doneBy: 'u-doc04' }))[0]).toBe(200)
    expect((await read(t, id)).signed.review).toMatchObject({ date: '2026-09-04', time: '17:00' })
    expect(t.row('SELECT reviewed_by FROM health_survey WHERE id = ?', form.id)).toEqual({ reviewed_by: 'u-doc04' })
    expect(await t.post(`/health-surveys/${form.id}/review`)).toMatchObject([409, { error: { code: 'HEALTH_SURVEY_REVIEWED' } }])
  })

  it('in English the patient reads and signs English; the record stays Vietnamese, and staff read it in their own language', async () => {
    const t = setup()
    const id = await arrive(t)
    const code = await open(t, id)
    const [, form] = await t.patient('GET', code, undefined, 'en')
    expect(form.pages[0]).toMatchObject({ title: 'General health and heart', questions: [{ id: 'm1', text: 'Do you feel you are in good health?' }, {}, {}, {}, {}, {}] })
    const answers = allNo({ ...PENICILLIN, m7: { choice: 'Yes', options: [], detail: 'since 2023' } })
    expect((await t.patient('POST', `${code}/sign`, signed({ answers }), 'en'))[0]).toBe(200)
    expect(t.row("SELECT medical_conditions FROM health_record ORDER BY rowid DESC LIMIT 1")).toEqual({ medical_conditions: 'Cao huyết áp: since 2023' })

    const seen = async (language: string) => {
      const { signedIn, lines } = (await read(t, id, language)).signed
      return [signedIn, lines.find((l: { part: string; number: string }) => l.part === 'Medical' && l.number === '7').said]
    }
    expect(await seen('vi')).toEqual(['en', 'Có: since 2023'])
    expect(await seen('en')).toEqual(['en', 'Yes: since 2023'])
  })

  it('a form that is not signed cannot be gone through', async () => {
    const t = setup()
    await open(t, 'u-pat03')
    const { id } = t.row('SELECT id FROM health_survey LIMIT 1')
    expect((await t.post(`/health-surveys/${String(id)}/review`))[0]).toBe(404)
  })

  it('asks on the card only on a first visit; nobody who is not a patient gets a form', async () => {
    const t = setup()
    const id = await arrive(t)
    const plan = { personId: id, doctorId: 'st-doc04', title: 'Điều trị', paymentMode: 'PerSession' }
    expect((await t.post('/plans', plan))[0]).toBe(201)
    // A plan made on this first visit does not make them known here; one from an earlier day does.
    expect((await card(t, id)).survey).toEqual({ state: 'Missing' })
    t.setNow('2026-09-05T02:00:00Z')
    expect((await card(t, id)).survey).toBeNull()
    expect((await t.post('/patients/nobody/health-survey'))[0]).toBe(404)
  })

  it('keeps the questions it was opened with, in progress and signed; the next form has the newest', async () => {
    const t = setup()
    const id = await arrive(t)
    const code = await open(t, id)
    const only = { ...PAPER.pages[0]!, title: 'Chỉ còn một câu', questions: [PAPER.pages[0]!.questions[3]!] }
    t.db.sqlite.prepare("INSERT INTO health_question_set (version, pages, made_by, made_at) VALUES (2, ?, 'u-mgr01', '2026-09-04T09:00:00Z')").run(JSON.stringify([only]))

    expect((await t.patient('GET', code))[1].pages).toHaveLength(8)
    expect(await t.patient('POST', `${code}/answers`, { answers: PENICILLIN })).toEqual([200, { answered: 1, total: 44 }])
    expect((await card(t, id)).survey).toEqual({ state: 'Open', answered: 1, total: 44 })
    expect(await t.patient('POST', `${code}/sign`, signed())).toEqual([200, { signed: true }])
    expect((await read(t, id)).signed.lines).toHaveLength(45)

    const next = await open(t, id)
    expect((await t.patient('GET', next))[1].pages).toMatchObject([{ title: 'Chỉ còn một câu', questions: [{ id: 'm4' }] }])
    expect(await t.patient('POST', `${next}/answers`, { answers: PENICILLIN })).toMatchObject([422, { error: { code: 'HEALTH_SURVEY_ANSWER_UNKNOWN', field: 'm12' } }])
    expect((await t.patient('POST', `${next}/sign`, signed({ answers: { m4: { choice: 'No', options: [], detail: '' } } })))[0]).toBe(200)
    expect((await read(t, id)).signed.lines).toMatchObject([{ short: 'Tim mạch hoặc chảy máu', said: 'Không' }])
  })
})

describe('the health survey, filled in again', () => {
  const yes = (detail: string) => ({ choice: 'Yes', options: [], detail })
  const FIRST = allNo({ ...PENICILLIN, m3: yes('Amlodipine 5mg'), m8: { choice: 'InPerson', options: [], detail: '' }, m18a: yes('3 tháng') })
  const record = (t: ManagerApi) => t.row('SELECT allergies, current_medications AS medications, medical_conditions AS conditions FROM health_record ORDER BY rowid DESC LIMIT 1')
  /** Signed on 4 September, and here again on 10 March. */
  async function backAgain() {
    const t = setup()
    const id = await arrive(t)
    await t.patient('POST', `${await open(t, id)}/sign`, signed({ answers: FIRST }))
    t.setNow('2027-03-10T02:00:00Z')
    return { ...t, id, code: await open(t, id) }
  }

  it('starts with last time\'s answers, and the signed form counts until the new one is signed', async () => {
    const t = await backAgain()
    const [, form] = await t.patient('GET', t.code)
    expect(form.answers).toMatchObject({ m3: yes('Amlodipine 5mg'), m7: { choice: 'No' } })
    for (const secret of ['m8', 'm16', 'm17']) expect([form.answers[secret], form.previous.answers[secret]]).toEqual([undefined, undefined])
    expect(form.previous).toMatchObject({ date: '2026-09-04', answers: { m3: yes('Amlodipine 5mg') } })

    // What they change does not change what they said last time.
    await t.patient('POST', `${t.code}/answers`, { answers: { ...form.answers, m3: yes('Losartan 50mg') } })
    expect((await t.patient('GET', t.code))[1]).toMatchObject({ answers: { m3: yes('Losartan 50mg') }, previous: { answers: { m3: yes('Amlodipine 5mg') } } })
    expect(await read(t, t.id)).toMatchObject({ state: { state: 'Open', again: true }, signed: { signedDate: '2026-09-04', before: null } })
    expect(record(t)).toMatchObject({ medications: 'Amlodipine 5mg' })
  })

  it('a first form has nothing from before', async () => {
    const t = setup()
    const code = await open(t, 'u-pat03')
    expect((await t.patient('GET', code))[1]).toMatchObject({ answers: {}, previous: null })
    expect((await read(t, 'u-pat03')).state).toEqual({ state: 'Open', answered: 0, total: 44 })
  })

  it('signed, it takes the place of the first in the record, next to what staff wrote', async () => {
    const t = await backAgain()
    expect(record(t)).toEqual({ allergies: 'Penicillin', medications: 'Amlodipine 5mg', conditions: 'Đang mang thai: 3 tháng' })
    await t.post(`/patients/${t.id}/health`, { allergies: 'Penicillin; Latex', medications: 'Amlodipine 5mg', conditions: 'Đang mang thai: 3 tháng' })
    await t.patient('POST', `${t.code}/sign`, signed({ answers: allNo({ m3: yes('Losartan 50mg') }) }))
    expect(record(t)).toEqual({ allergies: 'Latex', medications: 'Losartan 50mg', conditions: 'Không' })
  })

  it('takes the place of one signed before the record said where its words came from', async () => {
    const t = await backAgain()
    t.db.sqlite.prepare('UPDATE health_survey SET record_added = NULL').run()
    await t.patient('POST', `${t.code}/sign`, signed({ answers: allNo() }))
    expect(record(t)).toEqual({ allergies: 'Không', medications: 'Không', conditions: 'Không' })
  })

  it('shows the doctor what changed, and keeps every form to look at', async () => {
    const t = await backAgain()
    await t.patient('POST', `${t.code}/sign`, signed({ answers: { ...FIRST, m3: yes('Losartan 50mg'), m18a: { choice: 'No', options: [], detail: '' } } }))
    const { signed: now, forms } = await read(t, t.id)
    expect(now).toMatchObject({ signedDate: '2027-03-10', questions: 44, review: null, before: { date: '2026-09-04', changes: [{ number: '3', was: 'Có: Amlodipine 5mg', now: 'Có: Losartan 50mg' }, { number: '18a', was: 'Có: 3 tháng', now: 'Không' }] } })
    expect(forms).toEqual([
      { id: now.id, date: '2027-03-10', time: '09:00', signer: 'Patient', signerName: null },
      { id: expect.any(String) as string, date: '2026-09-04', time: '17:00', signer: 'Patient', signerName: null },
    ])
    const [status, old] = await t.get(`/health-surveys/${forms[1].id}`)
    expect([status, old.signedDate, old.signature]).toEqual([200, '2026-09-04', SIGNATURE])
    expect(old.lines.find((l: { number: string; part: string }) => l.part === 'Medical' && l.number === '3').said).toMatch(/Amlodipine 5mg$/)
    expect(await t.get('/health-surveys/made-up')).toMatchObject([404, { error: { code: 'NOT_FOUND' } }])
  })

  it('one that is not signed cannot be read as a form', async () => {
    const t = await backAgain()
    expect((await t.get(`/health-surveys/${t.row('SELECT id FROM health_survey WHERE code = ?', t.code).id}`))[0]).toBe(404)
  })
})

describe('the questions themselves', () => {
  const NEW = { id: null, text: 'Bạn có bị loãng xương không?', short: 'Loãng xương', textEn: 'Do you have osteoporosis?', kind: 'YesNo', items: [], record: 'conditions', isPrivate: false }
  const list = async (t: ManagerApi) => (await t.get('/health-questions'))[1]

  it('are read as they can be changed, and a changed list is asked of the next new patient', async () => {
    const t = setup()
    const id = await arrive(t)
    const open1 = await open(t, id)
    const now = await list(t)
    expect(now).toMatchObject({ version: 1, pages: [{ part: 'Medical', title: 'Sức khoẻ chung và tim mạch' }, {}, {}, {}, {}, {}, {}, {}] })
    expect(now.pages[2].questions[0]).toMatchObject({ id: 'm12', number: '12', kind: 'List', record: 'allergies', isPrivate: false, textEn: expect.stringContaining('allergy') as string, items: [{ value: 'Penicillin', label: 'Penicillin' }, {}, {}, {}, {}, {}] })

    const [first] = now.pages
    const pages = [{ ...first, questions: [...first.questions.slice(1), NEW] }]
    expect(await t.post('/health-questions', { from: 1, pages, doneBy: 'u-doc04' })).toEqual([200, { version: 2 }])
    expect(t.rows('SELECT version, made_by, made_at FROM health_question_set')).toEqual([{ version: 2, made_by: 'u-doc04', made_at: '2026-09-04T10:00:00Z' }])
    expect(await list(t)).toMatchObject({ version: 2, pages: [{ questions: [{ id: 'm2', number: '1' }, {}, {}, {}, {}, { id: 'q2-1', number: '6', short: 'Loãng xương', record: 'conditions' }] }] })

    // The form that was open already still asks what it asked.
    expect((await t.patient('GET', open1))[1].pages).toHaveLength(8)
    const [, form] = await t.patient('GET', await open(t, 'u-pat03'), undefined, 'en')
    expect(form.pages.flatMap((p: { questions: Array<{ id: string }> }) => p.questions.map((q) => q.id))).toEqual(['m2', 'm3', 'm4', 'm5', 'm6', 'q2-1'])
    expect(form.pages[0].questions[5]).toMatchObject({ text: 'Do you have osteoporosis?' })
    expect(JSON.stringify(form.pages)).not.toMatch(/record|"en"/)
  })

  it('a list that somebody else has changed since is not written over', async () => {
    const t = setup()
    const { pages } = await list(t)
    expect((await t.post('/health-questions', { from: 1, pages: pages.slice(0, 2) }))[0]).toBe(200)
    expect(await t.post('/health-questions', { from: 1, pages })).toMatchObject([409, { error: { code: 'HEALTH_QUESTIONS_CHANGED' } }])
    expect(t.rows('SELECT version FROM health_question_set')).toEqual([{ version: 2 }])
  })

  it('is refused with nothing in it, without words, or with more than a phone can show, and nothing is kept', async () => {
    const t = setup()
    const { pages } = await list(t)
    const refused = async (given: object[]) => { const [status, b] = await t.post('/health-questions', { from: 1, pages: given }); return [status, b.error.code, b.error.field] }
    const withOne = (more: object) => [{ ...pages[0], questions: [{ ...NEW, ...more }] }]
    expect(await refused([])).toEqual([422, 'HEALTH_QUESTIONS_NONE', 'pages'])
    expect(await refused(withOne({ kind: 'List' }))).toEqual([422, 'HEALTH_QUESTION_NO_ITEMS', 'items'])
    expect((await refused(withOne({ text: '  ' }))).slice(0, 2)).toEqual([400, 'VALIDATION_FAILED'])
    expect((await refused(withOne({ short: 'x'.repeat(81) }))).slice(0, 2)).toEqual([400, 'VALIDATION_FAILED'])
    expect((await refused(withOne({ record: 'notes' }))).slice(0, 2)).toEqual([400, 'VALIDATION_FAILED'])
    expect(t.rows('SELECT version FROM health_question_set')).toEqual([])
  })
})
