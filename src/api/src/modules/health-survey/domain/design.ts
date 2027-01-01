/**
 * "Câu hỏi tiền sử": the form as the clinic can change it, and the new version
 * made of what it sends back. What the page has no box for (the third answer
 * "Không biết", what the box under "Có" asks for) stays with the question it
 * was on.
 */

import { DESCRIBE_EN } from './english.js'
import { DESCRIBE, IN_PERSON, NO, YES, type HealthField, type KeptPage, type KeptQuestion, type Option, type Page, type QuestionSet } from './questions.js'

/** `Choice`: one of several answers of its own, "Dưới 6 tháng". Only the paper has one; its words can be changed, its answers not. */
export type QuestionKind = 'YesNo' | 'List' | 'Written' | 'Choice'

export interface DraftQuestion {
  /** Null for a new one. */
  id: string | null
  text: string
  short: string
  /** Null: a patient reading English gets the Vietnamese. */
  textEn: string | null
  kind: QuestionKind
  /** What can be ticked under "Có"; a new one has no `value`. */
  items: Array<{ value: string | null; label: string }>
  /** Where "Có" writes the answer in the health record. */
  record: HealthField | null
  isPrivate: boolean
}
export interface DraftPage { part: Page['part']; title: string; questions: DraftQuestion[] }

const kindOf = (q: KeptQuestion): QuestionKind =>
  q.choices.length === 0 ? 'Written' : !q.choices.some((c) => c.value === YES.value) ? 'Choice' : q.options.length > 0 ? 'List' : 'YesNo'

/** What can be changed, with what the page shows beside it. */
export type OpenQuestion = DraftQuestion & Pick<KeptQuestion, 'number' | 'hint' | 'choices' | 'opensOn' | 'detail'>

export const draftOf = (set: QuestionSet): Array<Omit<DraftPage, 'questions'> & { questions: OpenQuestion[] }> =>
  set.pages.map((p) => ({
    part: p.part, title: p.title,
    questions: p.questions.map((q) => ({
      id: q.id, text: q.text, short: q.short, textEn: q.en.text, kind: kindOf(q), items: [...q.options], record: q.record?.field ?? null, isPrivate: q.isPrivate,
      number: q.number, hint: q.hint, choices: q.choices, opensOn: q.opensOn, detail: q.detail,
    })),
  }))

/** The codes of `shared/errors/catalogue.ts`; `field` is the question, or the box of a new one. */
export interface Refused { refused: 'HEALTH_QUESTIONS_NONE' | 'HEALTH_QUESTION_UNKNOWN' | 'HEALTH_QUESTION_NO_ITEMS'; field: string }

/**
 * The next version of the form. Ids of new questions and answers carry its
 * number, so none is ever used twice: a patient's old answer can not be read as
 * the answer to something else.
 */
export function designed(from: QuestionSet, pages: readonly DraftPage[], version: number): QuestionSet | Refused {
  const known = new Map(from.pages.flatMap((p) => p.questions).map((q) => [q.id, q]))
  const titles = new Map(from.pages.map((p) => [p.title, p.titleEn]))
  let [questions, items] = [0, 0]
  const newItem = (label: string): Option => ({ value: `v${String(version)}-${String((items += 1))}`, label })

  const made: KeptPage[] = []
  for (const part of ['Medical', 'Dental'] as const) {
    for (const page of pages.filter((p) => p.part === part && p.questions.length > 0)) {
      const kept: KeptQuestion[] = []
      for (const d of page.questions) {
        const was = d.id === null ? undefined : known.get(d.id)
        if (d.id !== null && was === undefined) return { refused: 'HEALTH_QUESTION_UNKNOWN', field: d.id }
        // Each can be in the form once.
        if (d.id !== null) known.delete(d.id)
        if (d.kind === 'Choice' && (was === undefined || kindOf(was) !== 'Choice')) return { refused: 'HEALTH_QUESTION_UNKNOWN', field: d.id ?? 'kind' }
        if (d.kind === 'List' && d.items.length === 0) return { refused: 'HEALTH_QUESTION_NO_ITEMS', field: d.id ?? 'items' }
        if (d.items.some((i) => i.value !== null && !was?.options.some((o) => o.value === i.value))) return { refused: 'HEALTH_QUESTION_UNKNOWN', field: d.id ?? 'items' }
        kept.push(questionOf(d, was, d.id ?? `q${String(version)}-${String((questions += 1))}`, newItem))
      }
      made.push({ part, title: page.title, titleEn: titles.get(page.title) ?? null, questions: kept })
    }
  }
  return made.length === 0 ? { refused: 'HEALTH_QUESTIONS_NONE', field: 'pages' } : { version, pages: numbered(made) }
}

/** What the question may be answered with. */
function answersOf(d: DraftQuestion, was: KeptQuestion | undefined): Pick<KeptQuestion, 'choices' | 'opensOn' | 'notice'> {
  if (d.kind === 'Written') return { choices: [], opensOn: null, notice: [] }
  const before = was === undefined || (kindOf(was) !== d.kind && (kindOf(was) === 'Written' || kindOf(was) === 'Choice')) ? { choices: [YES, NO], opensOn: YES.value, notice: [YES.value] } : was
  // Somebody beside their family might otherwise just press "Không".
  const open = <T>(all: readonly T[], inPerson: T, is: (one: T) => boolean): readonly T[] => [...all.filter((one) => !is(one)), ...(d.isPrivate ? [inPerson] : [])]
  return {
    choices: open(before.choices, IN_PERSON, (c) => c.value === IN_PERSON.value), notice: open(before.notice, IN_PERSON.value, (n) => n === IN_PERSON.value),
    opensOn: before.opensOn ?? (d.kind === 'List' ? YES.value : null),
  }
}

function questionOf(d: DraftQuestion, was: KeptQuestion | undefined, id: string, newItem: (label: string) => Option): KeptQuestion {
  const options = d.kind !== 'List' ? [] : d.items.map((i) => (i.value === null ? newItem(i.label) : { value: i.value, label: i.label }))
  const sameOptions = was !== undefined && JSON.stringify(was.options) === JSON.stringify(options)
  const english = Object.fromEntries(options.flatMap((o) => {
    const label = was?.options.some((x) => x.value === o.value && x.label === o.label) === true ? was.en.options[o.value] : undefined
    return label === undefined ? [] : [[o.value, label]]
  }))
  const sameKind = was !== undefined && kindOf(was) === d.kind
  const keepsDetail = was !== undefined && (sameKind || was.detail !== null)
  const fills = (d.kind === 'YesNo' || d.kind === 'List') && !d.isPrivate && d.record !== null
  return {
    id, number: was?.number ?? '', text: d.text, short: d.short, isPrivate: d.isPrivate, options, ...answersOf(d, was),
    // The list is only in sight after "Có", so the question names what is in it.
    hint: sameOptions && sameKind ? was.hint : options.length === 0 ? null : `${options.map((o) => o.label).join(', ')}.`,
    detail: keepsDetail ? was.detail : DESCRIBE,
    record: !fills ? null : was?.record?.field === d.record ? was.record : { field: d.record as HealthField },
    en: {
      text: d.textEn, short: was?.short === d.short ? was.en.short : null, detail: keepsDetail ? was.en.detail : DESCRIBE_EN,
      hint: sameOptions && sameKind ? was.en.hint : options.length > 0 && options.every((o) => o.value in english) ? `${options.map((o) => english[o.value]).join(', ')}.` : null,
      options: english,
    },
  }
}

/** 1, 2, 3 in each part, as a patient sees them; the paper's 18a and 18b stay one question while they follow each other. */
function numbered(pages: readonly KeptPage[]): KeptPage[] {
  const count = { Medical: 0, Dental: 0 }
  const last = { Medical: '', Dental: '' }
  const isPair = (a: string, b: string): boolean => a.endsWith('a') && b.endsWith('b')
  const order = pages.flatMap((p) => p.questions.map((q) => ({ part: p.part, was: q.number })))
  let at = 0
  return pages.map((p) => ({
    ...p,
    questions: p.questions.map((q) => {
      const next = order[(at += 1)]
      const second = isPair(last[p.part], q.number)
      if (!second) count[p.part] += 1
      last[p.part] = q.number
      return { ...q, number: `${String(count[p.part])}${second ? 'b' : next?.part === p.part && isPair(q.number, next.was) ? 'a' : ''}` }
    }),
  }))
}
