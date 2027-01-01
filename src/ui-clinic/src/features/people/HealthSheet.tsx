/** A patient's medical history, on their page and on their clinical record. */

import { Link } from 'react-router-dom'

import { useClinic } from '../../shared/desk/api'
import { fullDate } from '../../shared/desk/format'
import { Sheet, Waiting } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { patientMessages } from './deskMessages'
import { usePatientSurvey } from './survey'
import { SurveyLine } from './SurveyLine'
import { surveyMessages } from './surveyMessages'
import { usePatientForms, type PatientPageData } from './usePatientForms'

/** `link`: away from the patient's page, where their form is. `asks`: says here when there is no form yet. */
export function HealthSheet({ personId, link = false, asks = true }: { personId: string; link?: boolean; asks?: boolean }) {
  const t = useT(patientMessages)
  const forms = usePatientForms()
  const query = useClinic<PatientPageData>(`/desk/patients/${personId}`)
  const s = useT(surveyMessages)
  const survey = usePatientSurvey(personId).data
  const p = query.data
  if (p === undefined) return <Sheet title={t('history')} pad><Waiting query={query} /></Sheet>
  const fact = (label: string, value: string | null) => <div>{label}: <b>{value === null || value === '' ? t('notRecorded') : value}</b></div>
  return (
    <Sheet title={t('history')} extra={<button type="button" className="k-link k-sub" onClick={() => forms.health(p)}>{t('edit')}</button>}>
      <div className="k-pad k-sub k-stack" style={{ gap: 8 }}>{fact(t('allergy'), p.allergies)}{fact(t('medication'), p.medications)}{fact(t('conditions'), p.conditions)}
        {survey !== undefined && (survey.signed === null
          ? asks && <SurveyLine visit={{ personId, patient: p.fullName, survey: survey.state ?? { state: 'Missing' } }} />
          : link && <div>{s('from', { date: fullDate(survey.signed.signedDate) })} <Link to={`/patients/${personId}`}>{s('see')}</Link></div>)}
      </div>
    </Sheet>
  )
}
