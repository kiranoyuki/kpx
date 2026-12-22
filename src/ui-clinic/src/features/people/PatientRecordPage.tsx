/** The clinical record of a patient who has no open plan to read it in; with one, this address leads there. */

import { Button } from 'antd'
import { Navigate, useParams } from 'react-router-dom'

import { useClinic, type PlanEntry } from '../../shared/desk/api'
import { allergyOf } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { PageHead, Waiting } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { PatientRecord } from '../clinical/PatientRecord'
import { recordMessages } from '../clinical/recordMessages'
import { openPlanOf } from '../planning/openPlan'
import { usePlanForms } from '../planning/usePlanForms'
import { patientMessages } from './deskMessages'
import type { PatientPageData } from './usePatientForms'

export function PatientRecordPage() {
  const { personId = '', tooth } = useParams()
  const t = useT(recordMessages)
  const p = useT(patientMessages)
  const d = useT(deskMessages)
  const planForms = usePlanForms()
  const query = useClinic<PatientPageData>(`/desk/patients/${personId}`)
  const plans = useClinic<{ plans: PlanEntry[] }>(`/patients/${personId}/plans`)
  if (query.data === undefined) return <Waiting query={query} />
  if (plans.data === undefined) return <Waiting query={plans} />
  const plan = openPlanOf(plans.data.plans)
  if (plan !== undefined) return <Navigate replace to={`/plans/${plan.id}/record${tooth === undefined ? '' : `/${tooth}`}`} />
  const allergy = allergyOf(query.data.allergies)
  return (
    <>
      <PageHead title={t('title')} back={{ to: `/patients/${personId}`, label: query.data.fullName }} sub={t('noPlan')}>
        <Button type="primary" onClick={() => planForms.create(personId)}>{p('newPlan')}</Button>
      </PageHead>
      {allergy !== null && <p className="k-notice k-red" style={{ marginBottom: 16 }}>{d('allergy', { what: allergy })}</p>}
      <PatientRecord key={personId} personId={personId} base={`/patients/${personId}/record`} tooth={tooth} />
    </>
  )
}
