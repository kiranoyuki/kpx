import { describe, expect, it } from 'vitest'

import { carriedOver, healthAfter, linesOf, type Answers } from './answers.js'
import { designed, draftOf, type DraftPage, type DraftQuestion } from './design.js'
import { PAPER, pagesIn } from './english.js'
import type { KeptQuestion, QuestionSet } from './questions.js'

const DRAFT = draftOf(PAPER)
/** The paper with something done to it, as the next version. */
function make(change: (pages: DraftPage[]) => void, from: QuestionSet = PAPER): QuestionSet {
  const pages = structuredClone(draftOf(from)) as DraftPage[]
  change(pages)
  const made = designed(from, pages, from.version + 1)
  if ('refused' in made) throw new Error(made.refused)
  return made
}
const at = (pages: DraftPage[], id: string): DraftQuestion => pages.flatMap((p) => p.questions).find((q) => q.id === id)!
const found = (set: QuestionSet, id: string): KeptQuestion => set.pages.flatMap((p) => p.questions).find((q) => q.id === id)!
const NEW: DraftQuestion = { id: null, text: 'Bạn có bị loãng xương không?', short: 'Loãng xương', textEn: null, kind: 'YesNo', items: [], record: null, isPrivate: false }
const numbers = (set: QuestionSet, part: string) => set.pages.filter((p) => p.part === part).flatMap((p) => p.questions.map((q) => q.number))

describe('the clinic\'s own list', () => {
  it('with nothing changed is the paper, word for word', () => {
    expect(make(() => undefined)).toEqual({ ...PAPER, version: 2 })
  })

  it('a question taken off is gone, and the others close up; 18a and 18b stay one question', () => {
    const set = make((pages) => { pages[0]!.questions.splice(1, 1) })
    expect(found(set, 'm2')).toBeUndefined()
    expect(numbers(set, 'Medical').slice(0, 3)).toEqual(['1', '2', '3'])
    expect(numbers(set, 'Medical').slice(-5)).toEqual(['17a', '17b', '18', '19', '20'])
    expect(numbers(make((pages) => { const p = pages[3]!; p.questions = p.questions.filter((q) => q.id !== 'm18a') }), 'Medical').slice(-4)).toEqual(['18', '19', '20', '21'])
  })

  it('a new question asks "Có" or "Không", and has an id no other version uses', () => {
    const set = make((pages) => { pages[0]!.questions.push(NEW) })
    expect(set.pages[0]!.questions.at(-1)).toMatchObject({
      id: 'q2-1', number: '7', text: 'Bạn có bị loãng xương không?', hint: null, opensOn: 'Yes', notice: ['Yes'], detail: 'Mô tả', record: null,
      choices: [{ value: 'Yes', label: 'Có' }, { value: 'No', label: 'Không' }], en: { text: null, short: null, detail: 'Please describe', hint: null, options: {} },
    })
    expect(make((pages) => { pages[0]!.questions.push(NEW) }, set).pages[0]!.questions.at(-1)?.id).toBe('q3-1')
  })

  it('a question with other words keeps its answers, its place in the record and its English', () => {
    const set = make((pages) => { Object.assign(at(pages, 'd21'), { text: 'Bạn từng phản ứng với thuốc tê chưa?', textEn: 'Have you reacted to anaesthetic?' }) })
    expect(found(set, 'd21')).toEqual({ ...found(PAPER, 'd21'), text: 'Bạn từng phản ứng với thuốc tê chưa?', en: { ...found(PAPER, 'd21').en, text: 'Have you reacted to anaesthetic?' } })
  })

  it('a new short name has no English until somebody writes one', () => {
    const set = make((pages) => { at(pages, 'm7').short = 'Huyết áp cao' })
    expect(found(set, 'm7').en.short).toBeNull()
    expect(linesOf(set, {}, 'en').find((l) => l.id === 'm7')?.short).toBe('Do you have, or have you ever had, high blood pressure?')
  })

  it('moves a question and a whole part, and keeps medical before dental', () => {
    const set = make((pages) => {
      pages[4]!.questions.push(pages[0]!.questions.shift()!)
      pages.push({ part: 'Medical', title: 'Xương khớp', questions: [NEW] })
    })
    expect(found(set, 'm1').number).toBe('5')
    expect(set.pages.map((p) => p.part)).toEqual([...Array<string>(5).fill('Medical'), ...Array<string>(4).fill('Dental')])
    expect(set.pages[4]).toMatchObject({ title: 'Xương khớp', titleEn: null, questions: [{ id: 'q2-1', number: '21' }] })
  })

  it('a part with no question is left out, and one with another name is read in Vietnamese', () => {
    const set = make((pages) => { pages[1]!.questions = []; pages[0]!.title = 'Tim mạch' })
    expect(set.pages.map((p) => p.title)).not.toContain('Bệnh đang có hoặc từng mắc')
    expect(pagesIn(set, 'en').map((p) => p.title).slice(0, 2)).toEqual(['Tim mạch', 'Medicines and allergies'])
  })

  describe('a list to choose from', () => {
    it('names what can be chosen under the question, so "Có" or "Không" can be said', () => {
      const set = make((pages) => { pages[2]!.questions.push({ ...NEW, kind: 'List', items: [{ value: null, label: 'Niken' }, { value: null, label: 'Crom' }], record: 'allergies' }) })
      const q = set.pages[2]!.questions.at(-1)!
      expect(q).toMatchObject({ hint: 'Niken, Crom.', options: [{ value: 'v2-1', label: 'Niken' }, { value: 'v2-2', label: 'Crom' }], record: { field: 'allergies' } })
      expect(healthAfter({ allergies: null, medications: null, conditions: null }, set, { [q.id]: { choice: 'Yes', options: ['v2-1'], detail: '' } }).health.allergies).toBe('Loãng xương: Niken')
    })

    it('with one thing more keeps the others as they were, in both languages', () => {
      const set = make((pages) => { at(pages, 'm12').items.push({ value: null, label: 'Amoxicillin' }) })
      const q = found(set, 'm12')
      expect(q.options.map((o) => o.value)).toEqual(['Penicillin', 'Ibuprofen', 'Aspirin', 'Codeine', 'Acetaminophen', 'Barbiturates', 'v2-1'])
      expect(q.hint).toBe('Penicillin, Ibuprofen, Aspirin, Codeine, Acetaminophen (Paracetamol, Panadol), Barbiturates (thuốc an thần, gây ngủ), Amoxicillin.')
      expect(pagesIn(set, 'en').flatMap((p) => p.questions).find((x) => x.id === 'm12')).toMatchObject({ hint: q.hint, options: expect.arrayContaining([{ value: 'Barbiturates', label: 'Barbiturates (sedatives, sleeping pills)' }, { value: 'v2-1', label: 'Amoxicillin' }]) as unknown })
    })

    it('one renamed loses the English that said something else', () => {
      const set = make((pages) => { at(pages, 'm12').items[2]!.label = 'Aspirin và Ibuprofen' })
      expect(found(set, 'm12').en.options).not.toHaveProperty('Aspirin')
    })

    it('has to have something in it', () => {
      const pages = structuredClone(DRAFT) as DraftPage[]
      at(pages, 'm12').items = []
      expect(designed(PAPER, pages, 2)).toEqual({ refused: 'HEALTH_QUESTION_NO_ITEMS', field: 'm12' })
    })
  })

  it('a question made written asks for no "Có", and one made "Có / Không" again does', () => {
    const written = make((pages) => { Object.assign(at(pages, 'm20'), { kind: 'Written', record: 'conditions' }) })
    expect(found(written, 'm20')).toMatchObject({ choices: [], opensOn: null, notice: [], record: null, detail: 'Bao nhiêu điếu mỗi ngày?' })
    expect(found(make((pages) => { at(pages, 'd23').kind = 'YesNo' }), 'd23')).toMatchObject({ choices: [{ value: 'Yes' }, { value: 'No' }], opensOn: 'Yes', notice: ['Yes'] })
  })

  it('a private one can be answered in person and never goes into the record', () => {
    const set = make((pages) => { Object.assign(at(pages, 'm9'), { isPrivate: true }); Object.assign(at(pages, 'm8'), { isPrivate: false }) })
    expect(found(set, 'm9')).toMatchObject({ isPrivate: true, record: null, notice: ['Yes', 'InPerson'], choices: [{ value: 'Yes' }, { value: 'No' }, { value: 'InPerson', label: 'Nói riêng với bác sĩ' }] })
    expect(found(set, 'm8')).toMatchObject({ isPrivate: false, notice: ['Yes'], choices: [{ value: 'Yes' }, { value: 'No' }] })
  })

  it('a question set to fill in another box does, under its short name', () => {
    const set = make((pages) => { at(pages, 'm15').record = 'conditions'; at(pages, 'm20').record = 'conditions'; at(pages, 'm3').record = null })
    expect([found(set, 'm15').record, found(set, 'm20').record, found(set, 'm3').record, found(set, 'm12').record]).toEqual([{ field: 'conditions' }, { field: 'conditions' }, null, { field: 'allergies', alone: true }])
  })

  it('is refused empty, with a question it does not know, or with one in it twice', () => {
    const wrong = (change: (pages: DraftPage[]) => void) => { const pages = structuredClone(DRAFT) as DraftPage[]; change(pages); return designed(PAPER, pages, 2) }
    expect(wrong((pages) => { for (const p of pages) p.questions = [] })).toEqual({ refused: 'HEALTH_QUESTIONS_NONE', field: 'pages' })
    expect(wrong((pages) => { pages[0]!.questions.push({ ...NEW, id: 'm99' }) })).toEqual({ refused: 'HEALTH_QUESTION_UNKNOWN', field: 'm99' })
    expect(wrong((pages) => { pages[0]!.questions.push(pages[1]!.questions[0]!) })).toEqual({ refused: 'HEALTH_QUESTION_UNKNOWN', field: 'm7' })
    expect(wrong((pages) => { at(pages, 'm12').items.push({ value: 'Morphine', label: 'Morphine' }) })).toEqual({ refused: 'HEALTH_QUESTION_UNKNOWN', field: 'm12' })
    expect(wrong((pages) => { pages[0]!.questions.push({ ...NEW, kind: 'Choice' }) })).toEqual({ refused: 'HEALTH_QUESTION_UNKNOWN', field: 'kind' })
  })

  it('a patient filling it in again is asked only what is new or says something else', () => {
    const set = make((pages) => { at(pages, 'm7').text = 'Bạn có bị cao huyết áp không?'; at(pages, 'm7').short = 'Huyết áp'; at(pages, 'm9').short = 'Gan'; pages[0]!.questions.push(NEW) })
    const before: Answers = Object.fromEntries(PAPER.pages.flatMap((p) => p.questions).filter((q) => q.choices.length > 0).map((q) => [q.id, { choice: q.choices[1]!.value, options: [], detail: '' }]))
    const start = carriedOver(PAPER, before, set)
    expect(Object.keys(before).concat('q2-1').filter((id) => start[id] === undefined)).toEqual(['m7', 'm8', 'm16', 'm17', 'q2-1'])
  })
})
