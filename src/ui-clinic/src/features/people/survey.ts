/** What the clinic reads of a patient's health form. */

import { useQuery } from '@tanstack/react-query'

import { clinicQuery, type VisitCard } from '../../shared/desk/api'
import { useLanguage } from '../../shared/i18n/language'

export type SurveyPart = 'Medical' | 'Dental'
/** One question of a signed form, in words (`linesOf` in the API). */
export interface AnswerLine {
  part: SurveyPart; number: string; question: string; short: string; said: string; detail: string; noted: boolean; unclear: boolean; inPerson: boolean; isPrivate: boolean
}
export interface PatientSurvey {
  state: VisitCard['survey']
  signed: {
    id: string; signedDate: string; signedTime: string; signer: 'Patient' | 'Guardian'; signerName: string | null; signature: string; signedIn: string; detailsNote: string | null
    lines: AnswerLine[]; review: { by: string; date: string; time: string } | null
  } | null
}
/** The API words the questions, so each language is asked for on its own. */
export function usePatientSurvey(personId: string) {
  const query = clinicQuery<PatientSurvey>(`/patients/${personId}/health-survey`)
  return useQuery({ ...query, queryKey: [...query.queryKey, useLanguage()], retry: 1 })
}
