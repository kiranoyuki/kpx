/** What the clinic reads of a patient's health form. */

import { useClinic, type VisitCard } from '../../shared/desk/api'

export type SurveyPart = 'Medical' | 'Dental'
/** One question of a signed form, in words (`linesOf` in the API). */
export interface AnswerLine {
  part: SurveyPart; number: string; question: string; short: string; said: string; detail: string; noted: boolean; unclear: boolean; inPerson: boolean; isPrivate: boolean
}
export interface PatientSurvey {
  state: VisitCard['survey']
  signed: {
    id: string; signedDate: string; signedTime: string; signer: 'Patient' | 'Guardian'; signerName: string | null; signature: string; detailsNote: string | null
    lines: AnswerLine[]; review: { by: string; date: string; time: string } | null
  } | null
}
export const usePatientSurvey = (personId: string) => useClinic<PatientSurvey>(`/patients/${personId}/health-survey`)
