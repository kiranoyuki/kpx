/** The clinical record of a patient who has no open plan to read it in; with one, this address leads there. */

import { useState } from 'react'
import { Navigate, useLocation, useParams } from 'react-router-dom'

import { useClinic, type PlanEntry } from '../../shared/desk/api'
import { allergyOf } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { PageHead, Waiting } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { PatientRecord } from '../clinical/PatientRecord'
import { recordMessages } from '../clinical/recordMessages'
import { openPlanOf } from '../planning/openPlan'
import type { PatientPageData } from './usePatientForms'

export function PatientRecordPage() {
  const { personId = '' } = useParams()
  const query = useClinic<PatientPageData>(`/desk/patients/${personId}`)
  const plans = useClinic<{ plans: PlanEntry[] }>(`/patients/${personId}/plans`)
  // Coming from a plan just closed, which the list at hand may still call open.
  const closed = (useLocation().state as { closed?: string } | null)?.closed
  if (query.data === undefined) return <Waiting query={query} />
  if (plans.data === undefined) return <Waiting query={plans} />
  return <Record key={personId} personId={personId} patient={query.data} plan={openPlanOf(plans.data.plans.filter((p) => p.id !== closed))} />
}

function Record({ personId, patient, plan }: { personId: string; patient: PatientPageData; plan: PlanEntry | undefined }) {
  const { tooth } = useParams()
  const t = useT(recordMessages)
  const d = useT(deskMessages)
  const [had] = useState(plan !== undefined)
  const into = plan === undefined ? undefined : `/plans/${plan.id}/record${tooth === undefined ? '' : `/${tooth}`}`
  if (had && into !== undefined) return <Navigate replace to={into} />
  const allergy = allergyOf(patient.allergies)
  // The first service makes the plan while this is open: it stays until the plan is there, so the page keeps its place.
  // A plan somebody else opens waits until the window on top of this is done with.
  return (
    <>
      <PageHead title={t('title')} back={{ to: `/patients/${personId}`, label: patient.fullName }} sub={t('noPlan')} />
      {allergy !== null && <p className="k-notice k-red" style={{ marginBottom: 16 }}>{d('allergy', { what: allergy })}</p>}
      <PatientRecord personId={personId} base={`/patients/${personId}/record`} tooth={tooth} moveOn={into} />
    </>
  )
}
