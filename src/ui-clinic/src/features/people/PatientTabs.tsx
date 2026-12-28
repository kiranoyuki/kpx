/** What the tabs of a patient's page show, each one part in full. The first tab is in `PatientPage.tsx`. */

import { Button } from 'antd'
import type { UseQueryResult } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { useClinic, type Appointment, type LedgerEntry, type PlanEntry, type PlanPageData } from '../../shared/desk/api'
import { Empty, Sheet, Status, Waiting, When, Whos } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import type { PatientChart } from '../clinical/api'
import { PatientRecord } from '../clinical/PatientRecord'
import { recordMessages } from '../clinical/recordMessages'
import { SessionsDone } from '../clinical/SessionsDone'
import { LedgerList } from '../ledger/LedgerList'
import { ledgerMessages } from '../ledger/messages'
import { isLive, openPlanOf } from '../planning/openPlan'
import { ItemsToRead } from '../planning/PlanItems'
import { PlanTable } from '../planning/PlanTable'
import { usePlanForms } from '../planning/usePlanForms'
import { useAppointmentForms } from '../scheduling/useAppointmentForms'
import { useBooking } from '../scheduling/useBooking'
import { patientMessages } from './deskMessages'

export type Plans = UseQueryResult<{ plans: PlanEntry[] }>

/** The clinical record, worked on in the plan that is open. The first service of a record without one opens it. An older record is only read. */
export function TeethTab({ personId, plans, tooth }: { personId: string; plans: Plans; tooth: string | undefined }) {
  const t = useT(patientMessages)
  const r = useT(recordMessages)
  const older = useSearchParams()[0].get('record') ?? undefined
  const live = (plans.data?.plans ?? []).filter((p) => isLive(p) && p.record.inUse)
  const open = openPlanOf(live)
  const query = useClinic<PlanPageData>(open === undefined ? null : `/plans/${open.id}`)
  // Neither the plan open before, which stands in while this one loads, nor one just closed.
  const plan = query.data !== undefined && query.data.id === open?.id && isLive(query.data) ? query.data : undefined
  const ready = plans.data !== undefined && (open === undefined || query.data !== undefined)
  // Once there it stays, with whatever is being filled in, also while a plan somebody else opened loads.
  const [shown, setShown] = useState(ready)
  if (ready && !shown) setShown(true)
  if (!ready && !shown) return <Waiting query={plans.data === undefined ? plans : query} />
  return (
    <>
      {older === undefined && open === undefined && <p className="k-sub" style={{ marginBottom: 12 }}>{r('noPlan')}</p>}
      {older === undefined && open !== undefined && live.length > 1 && <p className="k-sub" style={{ marginBottom: 12 }}>{t('addsTo')} <Link to={`/plans/${open.id}`}>{open.title}</Link>. {t('otherPlans')}</p>}
      <PatientRecord personId={personId} base={`/patients/${personId}/record`} tooth={tooth} older={older} plan={plan} onPatient />
    </>
  )
}

/** Every plan with its services to read. They are worked on in the plan, and added on the record. */
export function ServicesTab({ personId, plans }: { personId: string; plans: Plans }) {
  const t = useT(patientMessages)
  const forms = usePlanForms()
  if (plans.data === undefined) return <Waiting query={plans} />
  // The first plan is made with its first service, on the record.
  const second = plans.data.plans.some(isLive)
  return (
    <Sheet title={t('plans')} extra={second && <Button onClick={() => forms.create(personId)}>{t('newPlan')}</Button>}>
      <PlanTable plans={plans.data.plans} under={(p) => <ItemsToRead planId={p.id} />} />
    </Sheet>
  )
}

export function SessionsTab({ chart }: { chart: UseQueryResult<PatientChart> }) {
  return chart.data === undefined ? <Waiting query={chart} /> : <SessionsDone chart={chart.data} />
}

export function AppointmentsTab({ personId, patient, appointments }: { personId: string; patient: string; appointments: readonly Appointment[] }) {
  const t = useT(patientMessages)
  const forms = useAppointmentForms()
  const book = useBooking()
  return (
    <Sheet title={t('appointments')} extra={<Button type="primary" onClick={() => void book({ personId, patient })}>{t('book')}</Button>}>
      {appointments.length === 0 ? <Empty>{t('noAppointments')}</Empty> : (
        <div className="k-scroll">
          <table>
            <thead><tr><th>{t('col.time')}</th><th>{t('col.service')}</th><th>{t('col.people')}</th><th>{t('col.chair')}</th><th>{t('col.status')}</th></tr></thead>
            <tbody>
              {appointments.map((a) => {
                const about = forms.aboutOf(a)
                return (
                  <tr key={a.id} data-testid="appointment-row">
                    <td><button type="button" className="k-link" style={{ padding: 0 }} onClick={() => void forms.openOn(a.date, a.id)}><When date={a.date} time={a.time} /></button><div className="k-sub">{t('minutes', { n: a.durationMinutes })}</div></td>
                    <td>{about}{a.notes !== null && a.notes !== about && <div className="k-sub">{a.notes}</div>}</td>
                    <td><Whos people={[{ role: 'Doctor', name: a.doctor }, ...(a.assistant === null ? [] : [{ role: 'Assistant' as const, name: a.assistant }])]} /></td>
                    <td>{a.chair ?? <span className="k-dim">{t('noChair')}</span>}</td>
                    <td><Status of="appt" value={a.status} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Sheet>
  )
}

const PAGE = 40

export function EntriesTab({ personId }: { personId: string }) {
  const t = useT(patientMessages)
  const l = useT(ledgerMessages)
  const seesMoney = useSeesMoney()
  const [limit, setLimit] = useState(PAGE)
  const query = useClinic<{ entries: LedgerEntry[]; total: number }>(`/ledger?personId=${personId}&limit=${String(limit)}`)
  if (query.data === undefined) return <Waiting query={query} />
  const left = query.data.total - query.data.entries.length
  return (
    <>
      <Sheet title={t('entries')}><LedgerList entries={query.data.entries} withPatient={false} /></Sheet>
      {left > 0 && <p style={{ marginTop: 12 }}><Button onClick={() => setLimit(Math.min(limit + PAGE, 1000))}>{seesMoney ? l('more', { n: left }) : l('older')}</Button></p>}
    </>
  )
}
