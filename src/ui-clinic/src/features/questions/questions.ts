/**
 * The list of questions while it is being changed. Nothing reaches a patient
 * until it is applied: a question that goes is only crossed out, and the whole
 * list is sent at once. It waits outside the page, so leaving with the
 * browser's own Back loses nothing.
 */

import { useSyncExternalStore } from 'react'

import { useClinic } from '../../shared/desk/api'

export type Part = 'Medical' | 'Dental'
export const PARTS: readonly Part[] = ['Medical', 'Dental']
export type Kind = 'YesNo' | 'List' | 'Written' | 'Choice'
export type Fills = 'allergies' | 'medications' | 'conditions'
export interface Item { value: string | null; label: string }

/** What is sent of a question; `id` is null for a new one. */
export interface DraftQuestion { id: string | null; text: string; short: string; textEn: string | null; kind: Kind; items: Item[]; record: Fills | null; isPrivate: boolean }
/** As the API gives it: with what a patient sees around it. */
export interface OpenQuestion extends DraftQuestion { number: string; hint: string | null; choices: Array<{ value: string; label: string }>; opensOn: string | null; detail: string | null }
export interface QuestionList { version: number; pages: Array<{ part: Part; title: string; questions: OpenQuestion[] }> }

export const useQuestions = () => useClinic<QuestionList>('/health-questions')

/** `cut`: crossed out, and gone once the list is applied. `moved`: put in another place. */
export interface Question extends OpenQuestion { key: string; cut?: true | undefined; moved?: true | undefined }
/** `was`: its name in the list; null for a new one. */
export interface PagePart { key: string; part: Part; title: string; was: string | null; cut?: true | undefined; questions: Question[] }
export interface Design { version: number; pages: PagePart[] }

export const startOf = (list: QuestionList): Design => ({
  version: list.version,
  pages: list.pages.map((p, i) => ({ key: `${String(list.version)}-${String(i)}`, part: p.part, title: p.title, was: p.title, questions: p.questions.map((q) => ({ ...q, key: q.id ?? '' })) })),
})

const plain = ({ id, text, short, textEn, kind, items, record, isPrivate }: DraftQuestion): DraftQuestion => ({ id, text, short, textEn, kind, items, record, isPrivate })
/** In a part whose questions are in the order they had, none has moved. */
function settled(pages: PagePart[], start: readonly PagePart[]): PagePart[] {
  const order = (p: PagePart | undefined) => p?.questions.flatMap((q) => (q.id === null ? [] : [q.id])).join()
  return pages.map((p) => (order(p) === order(start.find((s) => s.key === p.key)) ? { ...p, questions: p.questions.map((q) => ({ ...q, moved: undefined })) } : p))
}
/** Everything about a design but how it came to be so. */
const shape = (d: Design): string => JSON.stringify(d.pages.map((p) => [p.key, p.title, p.cut, p.questions.map((q) => [plain(q), q.cut])]))

// ---- What waits to be applied -------------------------------------------------

let waiting: Design | null = null
const listeners = new Set<() => void>()
const keep = (next: Design | null): void => { waiting = next; for (const listener of listeners) listener() }
export const forgetChanges = (): void => keep(null)

/** The list with the changes made so far, and a way to make one more. Put back as it was, nothing waits. */
export function useDesign(list: QuestionList): { design: Design; change: (to: (pages: PagePart[]) => PagePart[]) => void } {
  const kept = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => waiting)
  const start = startOf(list)
  return {
    design: kept ?? start,
    change: (to) => {
      const now = waiting ?? start
      const next = { ...now, pages: settled(to(now.pages), start.pages) }
      keep(now.version === list.version && shape(next) === shape(start) ? null : next)
    },
  }
}

// ---- What can be done to it ---------------------------------------------------

const inPart = (key: string, to: (p: PagePart) => PagePart) => (pages: PagePart[]): PagePart[] => pages.map((p) => (p.key === key ? to(p) : p))

/** A new one just goes; one that patients are asked is crossed out. */
export const cutQuestion = (key: string) => (pages: PagePart[]): PagePart[] =>
  pages.map((p) => ({ ...p, questions: p.questions.flatMap((q) => (q.key !== key ? [q] : q.id === null ? [] : [{ ...q, cut: true as const }])) }))
export const keepQuestion = (key: string) => (pages: PagePart[]): PagePart[] =>
  pages.map((p) => ({ ...p, questions: p.questions.map((q) => (q.key === key ? { ...q, cut: undefined } : q)) }))

export const moveQuestion = (page: string, from: number, by: 1 | -1) => inPart(page, (p) => {
  const questions = [...p.questions]
  const [q] = questions.splice(from, 1)
  if (q !== undefined) questions.splice(from + by, 0, { ...q, moved: true })
  return { ...p, questions }
})

/** A new question, or one that was changed, goes into the part chosen for it: where it was, or at the end of another. */
export const saveQuestion = (q: Question, to: string) => (pages: PagePart[]): PagePart[] => pages.map((p) => {
  const was = p.questions.some((x) => x.key === q.key)
  if (p.key === to) return { ...p, questions: was ? p.questions.map((x) => (x.key === q.key ? q : x)) : [...p.questions, { ...q, moved: true }] }
  return was ? { ...p, questions: p.questions.filter((x) => x.key !== q.key) } : p
})

export const addPart = (part: Part, title: string, key: string) => (pages: PagePart[]): PagePart[] => [...pages, { key, part, title, was: null, questions: [] }]
export const renamePart = (key: string, title: string) => inPart(key, (p) => ({ ...p, title }))
export const cutPart = (key: string) => (pages: PagePart[]): PagePart[] => pages.flatMap((p) => (p.key !== key ? [p] : p.was === null ? [] : [{ ...p, cut: true as const }]))
export const keepPart = (key: string) => inPart(key, (p) => ({ ...p, cut: undefined }))

// ---- One question, as a patient will get it ------------------------------------

const YES_NO = [{ value: 'Yes', label: 'Có' }, { value: 'No', label: 'Không' }]
const IN_PERSON = { value: 'InPerson', label: 'Nói riêng với bác sĩ' }

/**
 * What is typed, with the answers and the lines that come with it. The API makes
 * the same of it once it is applied (`domain/design.ts`), from the question as it
 * `was` in the list.
 */
export function completed(d: DraftQuestion, was: OpenQuestion | undefined): OpenQuestion {
  const items = d.kind === 'List' ? d.items : []
  const asks = d.kind !== 'Written'
  const same = was?.kind === d.kind
  const before = was !== undefined && (same || was.kind === 'YesNo' || was.kind === 'List') ? was : { choices: YES_NO, opensOn: 'Yes' }
  return {
    ...d, items, number: was?.number ?? '', record: d.isPrivate || !asks || d.kind === 'Choice' ? null : d.record,
    choices: !asks ? [] : [...before.choices.filter((c) => c.value !== IN_PERSON.value), ...(d.isPrivate ? [IN_PERSON] : [])],
    opensOn: !asks ? null : (before.opensOn ?? (d.kind === 'List' ? 'Yes' : null)),
    hint: same && JSON.stringify(was.items) === JSON.stringify(items) ? was.hint : items.length === 0 ? null : `${items.map((i) => i.label).join(', ')}.`,
    detail: was !== undefined && (same || was.detail !== null) ? was.detail : 'Mô tả',
  }
}

/** The first words of a question, for one without a short name. */
export function firstWords(text: string): string {
  const [all, most] = [text.trim(), 45]
  return all.length <= most ? all : `${all.slice(0, most + 1).replace(/\s+\S*$/, '')}…`
}

// ---- Reading it ---------------------------------------------------------------

export type Mark = 'new' | 'changed' | 'cut'
export function markOf(q: Question, list: QuestionList): Mark | null {
  if (q.cut === true) return 'cut'
  if (q.id === null) return 'new'
  const was = list.pages.flatMap((p) => p.questions).find((x) => x.id === q.id)
  return q.moved === true || was === undefined || JSON.stringify(plain(was)) !== JSON.stringify(plain(q)) ? 'changed' : null
}

/** How many things are waiting. A part that goes is one of them, whatever is in it. */
export const countOf = (design: Design, list: QuestionList): number =>
  design.pages.reduce((n, p) => n + (p.cut === true || p.title !== p.was ? 1 : 0) + (p.cut === true ? 0 : p.questions.filter((q) => markOf(q, list) !== null).length), 0)

/** The parts with their questions as a patient will get them, medical before dental. */
export const livePages = (design: Design): PagePart[] =>
  PARTS.flatMap((part) => design.pages.filter((p) => p.part === part && p.cut !== true)).map((p) => ({ ...p, questions: p.questions.filter((q) => q.cut !== true) }))

/** The number each question will have; the paper's 18a and 18b stay one while they follow each other. The same as the API's. */
export function numbersOf(pages: readonly PagePart[]): Map<string, string> {
  const numbers = new Map<string, string>()
  for (const part of PARTS) {
    let [n, pair] = [0, '']
    for (const [i, q, all] of pages.filter((p) => p.part === part).flatMap((p) => p.questions).map((x, at, every) => [at, x, every] as const)) {
      const second = pair !== '' && q.number.endsWith('b')
      const first = q.number.endsWith('a') && all[i + 1]?.number.endsWith('b') === true
      if (!second) n += 1
      numbers.set(q.key, `${String(n)}${second ? 'b' : first ? 'a' : ''}`)
      pair = first ? q.key : ''
    }
  }
  return numbers
}

/** What is sent to be applied. */
export const sent = (design: Design) => ({ from: design.version, pages: livePages(design).map((p) => ({ part: p.part, title: p.title, questions: p.questions.map(plain) })) })
