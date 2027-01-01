/** What the clinic reads of a patient's health form. */

import { useQuery } from '@tanstack/react-query'

import { clinicQuery, type VisitCard } from '../../shared/desk/api'
import { useLanguage } from '../../shared/i18n/language'

export type SurveyPart = 'Medical' | 'Dental'
/** One question of a signed form, in words (`linesOf` in the API). */
export interface AnswerLine {
  id: string; part: SurveyPart; number: string; question: string; short: string; said: string; detail: string; noted: boolean; unclear: boolean; inPerson: boolean; isPrivate: boolean
}
/** `was` is null for a question that was not asked last time. */
export interface AnswerChange { part: SurveyPart; number: string; short: string; was: string | null; now: string; isPrivate: boolean }
interface Signer { signer: 'Patient' | 'Guardian'; signerName: string | null }
export interface SignedForm extends Signer {
  id: string; signedDate: string; signedTime: string; signature: string; signedIn: string; detailsNote: string | null
  questions: number; lines: AnswerLine[]; review: { by: string; date: string; time: string } | null
  before: { date: string; changes: AnswerChange[] } | null
}
export interface FormTime extends Signer { id: string; date: string; time: string }
export interface PatientSurvey {
  state: VisitCard['survey']
  signed: SignedForm | null
  /** Every form they signed, the one in use first. */
  forms: FormTime[]
}
/** The API words the questions, so each language is asked for on its own. */
export function usePatientSurvey(personId: string) {
  const query = clinicQuery<PatientSurvey>(`/patients/${personId}/health-survey`)
  return useQuery({
    ...query, queryKey: [...query.queryKey, useLanguage()], retry: 1,
    // The patient may be signing in the next room.
    refetchInterval: ({ state }) => (state.data?.state?.state === 'Open' ? 10_000 : false),
  })
}

/** An earlier form, which never changes. */
export function useSignedForm(id: string) {
  const query = clinicQuery<SignedForm>(`/health-surveys/${id}`)
  return useQuery({ ...query, queryKey: [...query.queryKey, useLanguage()], retry: 1 })
}
