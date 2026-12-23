/** A patient's medical history, on their page and on their clinical record. */

import { useClinic } from '../../shared/desk/api'
import { Sheet, Waiting } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { patientMessages } from './deskMessages'
import { usePatientForms, type PatientPageData } from './usePatientForms'

export function HealthSheet({ personId }: { personId: string }) {
  const t = useT(patientMessages)
  const forms = usePatientForms()
  const query = useClinic<PatientPageData>(`/desk/patients/${personId}`)
  const p = query.data
  if (p === undefined) return <Sheet title={t('history')} pad><Waiting query={query} /></Sheet>
  const fact = (label: string, value: string | null) => <div>{label}: <b>{value === null || value === '' ? t('notRecorded') : value}</b></div>
  return (
    <Sheet title={t('history')} extra={<button type="button" className="k-link k-sub" onClick={() => forms.health(p)}>{t('edit')}</button>}>
      <div className="k-pad k-sub k-stack" style={{ gap: 8 }}>{fact(t('allergy'), p.allergies)}{fact(t('medication'), p.medications)}{fact(t('conditions'), p.conditions)}</div>
    </Sheet>
  )
}
