/** SQL for the patient's health survey (`health_survey`, module 14). */

import { sql, type Tx } from '@kpx/db'

import type { Instant } from '../../shared/time.js'
import type { Span } from '../desk/clinic-day.js'
import { saidFor, type Added, type Answers } from './domain/answers.js'
import { PAPER } from './domain/english.js'
import type { KeptPage, QuestionSet } from './domain/questions.js'

export interface SurveyRow {
  id: string
  patient_id: string
  person_id: string
  code: string
  version: number
  answers: string
  expires_at: string
  signed_at: string | null
  details_note: string | null
}

const surveys = (tx: Tx) =>
  tx.qb.selectFrom('health_survey as s').innerJoin('patient_profile as pp', 'pp.id', 's.patient_id')
    .select(['s.id as id', 's.patient_id as patient_id', 'pp.user_id as person_id', 's.code as code', 's.questions_version as version', 's.answers as answers', 's.expires_at as expires_at', 's.signed_at as signed_at', 's.details_note as details_note'])

type SetRow = { version: number; pages: string }
const sets = (tx: Tx) => tx.qb.selectFrom('health_question_set').select(['version', 'pages'])
const setOf = (row: SetRow | undefined): QuestionSet => (row === undefined ? PAPER : { version: row.version, pages: JSON.parse(row.pages) as KeptPage[] })

/** What a new form asks: the clinic's newest list, or its paper form while there is none. */
export const newestQuestions = (tx: Tx): QuestionSet => setOf(tx.get<SetRow>(sets(tx).orderBy('version', 'desc').limit(1)))

/** What this form asks: the list it was opened with. */
export function questionsOn(tx: Tx, form: { version: number }): QuestionSet {
  if (form.version === PAPER.version) return PAPER
  const row = tx.get<SetRow>(sets(tx).where('version', '=', form.version))
  if (row === undefined) throw new Error(`no health questions of version ${String(form.version)}`)
  return setOf(row)
}

export function insertQuestions(tx: Tx, set: QuestionSet, by: string, at: Instant): void {
  tx.run(tx.qb.insertInto('health_question_set').values({ version: set.version, pages: JSON.stringify(set.pages), made_by: by, made_at: at }))
}

export const answersOf = (row: { answers: string }): Answers => JSON.parse(row.answers) as Answers

export const surveyByCode = (tx: Tx, code: string): SurveyRow | undefined => tx.get<SurveyRow>(surveys(tx).where('s.code', '=', code))

export const latestSurvey = (tx: Tx, personId: string): SurveyRow | undefined =>
  tx.get<SurveyRow>(surveys(tx).where('pp.user_id', '=', personId).orderBy(sql`datetime(s.opened_at)`, 'desc').orderBy(sql`s.rowid`, 'desc').limit(1))

export interface SignedRow {
  id: string
  version: number
  answers: string
  record_added: string | null
  details_note: string | null
  signer: string
  signer_name: string | null
  signature: string
  signed_at: string
  language: string
  reviewer: string | null
  reviewed_at: string | null
}

const signedForms = (tx: Tx) =>
  tx.qb.selectFrom('health_survey as s').innerJoin('patient_profile as pp', 'pp.id', 's.patient_id').leftJoin('app_user as r', 'r.id', 's.reviewed_by')
    .select(['s.id as id', 's.questions_version as version', 's.answers as answers', 's.record_added as record_added', 's.details_note as details_note', 's.signer as signer', 's.signer_name as signer_name', 's.signature as signature',
      's.signed_at as signed_at', 's.language as language', 'r.full_name as reviewer', 's.reviewed_at as reviewed_at'])
    .where('s.signed_at', 'is not', null)

const signedBy = (tx: Tx, personId: string) => signedForms(tx).where('pp.user_id', '=', personId).orderBy(sql`datetime(s.signed_at)`, 'desc').orderBy(sql`s.rowid`, 'desc')

/** The form that counts: the last one they signed. */
export const signedSurvey = (tx: Tx, personId: string): SignedRow | undefined => tx.get<SignedRow>(signedBy(tx, personId).limit(1))

/** Every form they signed, the one that counts first. */
export const signedSurveys = (tx: Tx, personId: string): SignedRow[] => tx.all<SignedRow>(signedBy(tx, personId))

export const signedSurveyById = (tx: Tx, id: string): SignedRow | undefined => tx.get<SignedRow>(signedForms(tx).where('s.id', '=', id))

/** What signing it put into the record; worked out again for one signed before that was kept. */
export const addedBy = (tx: Tx, s: SignedRow): Added[] => (s.record_added === null ? saidFor(questionsOn(tx, s), answersOf(s)) : (JSON.parse(s.record_added) as Added[]))

export function markReviewed(tx: Tx, id: string, by: string, at: Instant): void {
  tx.run(tx.qb.updateTable('health_survey').set({ reviewed_by: by, reviewed_at: at }).where('id', '=', id).where('reviewed_at', 'is', null))
}

/** Whether they were here before today: a visit that ended, an appointment that was kept, or a plan made on an earlier day. */
export function wasHereBefore(tx: Tx, personId: string, today: Span): boolean {
  const visit = tx.qb.selectFrom('visit').select('id').where('person_id', '=', personId).where('status', '=', 'Closed').limit(1)
  const kept = tx.qb.selectFrom('appointment').select('id').where('person_id', '=', personId).where('status', '=', 'Completed').limit(1)
  const plan = tx.qb.selectFrom('treatment_plan as p').innerJoin('patient_profile as pp', 'pp.id', 'p.patient_id').select('p.id as id')
    .where('pp.user_id', '=', personId).where(sql<boolean>`datetime(p.created_at) < ${today.from}`).limit(1)
  return tx.get(visit) !== undefined || tx.get(kept) !== undefined || tx.get(plan) !== undefined
}

export function insertSurvey(tx: Tx, s: { id: string; patientId: string; code: string; version: number; answers: Answers; openedBy: string; openedAt: Instant; expiresAt: Instant }): void {
  tx.run(tx.qb.insertInto('health_survey').values({
    id: s.id, patient_id: s.patientId, code: s.code, questions_version: s.version, answers: JSON.stringify(s.answers), opened_by: s.openedBy, opened_at: s.openedAt, expires_at: s.expiresAt,
  }))
}

export function keepAnswers(tx: Tx, id: string, answers: Answers): void {
  tx.run(tx.qb.updateTable('health_survey').set({ answers: JSON.stringify(answers) }).where('id', '=', id).where('signed_at', 'is', null))
}

export function signRow(tx: Tx, id: string, s: { answers: Answers; detailsNote: string | null; signer: string; signerName: string | null; signature: string; language: 'vi' | 'en'; at: Instant }): void {
  tx.run(tx.qb.updateTable('health_survey').set({
    answers: JSON.stringify(s.answers), details_note: s.detailsNote, signer: s.signer, signer_name: s.signerName, signature: s.signature, signed_at: s.at, language: s.language,
  }).where('id', '=', id).where('signed_at', 'is', null))
}

export function keepAdded(tx: Tx, id: string, added: readonly Added[]): void {
  tx.run(tx.qb.updateTable('health_survey').set({ record_added: JSON.stringify(added) }).where('id', '=', id))
}

export interface FormPerson { full_name: string; phone: string; date_of_birth: string | null; doctor: string | null }

/** What the form greets them with; the doctor is the one booked for the visit they are here on. */
export const formPerson = (tx: Tx, personId: string): FormPerson | undefined =>
  tx.get<FormPerson>(
    tx.qb.selectFrom('app_user as u')
      .leftJoin('visit as v', (j) => j.onRef('v.person_id', '=', 'u.id').on('v.status', 'not in', ['Closed', 'LeftWithoutBeingSeen']))
      .leftJoin('appointment as a', 'a.id', 'v.appointment_id').leftJoin('staff_profile as sp', 'sp.id', 'a.doctor_id').leftJoin('app_user as d', 'd.id', 'sp.user_id')
      .select(['u.full_name as full_name', 'u.phone as phone', 'u.date_of_birth as date_of_birth', 'd.full_name as doctor']).where('u.id', '=', personId),
  )
