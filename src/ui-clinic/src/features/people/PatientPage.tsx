/**
 * One patient: plans, what is on their teeth, money, medical history,
 * appointments and the latest entries. The clinical record itself is read and
 * written in their open plan; this page lists it and leads there.
 */

import { Button } from 'antd'
import { Link, useParams } from 'react-router-dom'

import { useClinic, type Appointment, type InvoiceSummary, type LedgerEntry, type PlanEntry, type UnbilledPlan } from '../../shared/desk/api'
import { allergyOf, money } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { Empty, PageHead, Sheet, Waiting, When } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import { InvoiceTable } from '../cashier/InvoiceTable'
import { UnbilledList } from '../cashier/CashierPage'
import { useMoneyForms } from '../cashier/useMoneyForms'
import type { PatientChart } from '../clinical/api'
import { recordMessages } from '../clinical/recordMessages'
import { isCurrent, isTreated, unplanned } from '../clinical/teeth'
import { useFindingWords } from '../clinical/useFindingWords'
import { LedgerList } from '../ledger/LedgerList'
import { openPlanOf } from '../planning/openPlan'
import { PlanTable } from '../planning/PlanTable'
import { usePlanForms } from '../planning/usePlanForms'
import { useAppointmentForms } from '../scheduling/useAppointmentForms'
import { useBooking } from '../scheduling/useBooking'
import { patientMessages } from './deskMessages'
import { HealthSheet } from './HealthSheet'
import { SurveySheet } from './SurveySheet'
import type { PatientPageData } from './usePatientForms'

interface Patient extends PatientPageData {
  dateOfBirth: string | null
  referralSource: string | null
  inClinic: boolean
  appointments: Appointment[]
  invoices: InvoiceSummary[]
  unbilled: UnbilledPlan[]
  owedVnd: number
  depositVnd: number
}

export function PatientPage() {
  const { personId = '' } = useParams()
  const t = useT(patientMessages)
  const d = useT(deskMessages)
  const r = useT(recordMessages)
  const words = useFindingWords()
  const query = useClinic<Patient>(`/desk/patients/${personId}`)
  const plans = useClinic<{ plans: PlanEntry[] }>(`/patients/${personId}/plans`)
  const chart = useClinic<PatientChart>(`/patients/${personId}/chart`)
  const recent = useClinic<{ entries: LedgerEntry[] }>(`/ledger?personId=${personId}&limit=6`)
  const planForms = usePlanForms()
  const cash = useMoneyForms()
  const appointments = useAppointmentForms()
  const book = useBooking()
  const seesMoney = useSeesMoney()
  if (query.data === undefined) return <Waiting query={query} />

  const p = query.data
  const allergy = allergyOf(p.allergies)
  const found = (chart.data?.findings ?? []).filter(isCurrent)
  const open = new Set(chart.data === undefined ? [] : unplanned(chart.data).map((f) => f.id))
  const plan = openPlanOf(plans.data?.plans ?? [])
  const record = plan === undefined ? `/patients/${p.id}/record` : `/plans/${plan.id}/record`
  return (
    <>
      <PageHead
        title={p.fullName} back={{ to: '/patients', label: t('all') }}
        sub={<><a href={`tel:${p.phone}`}>{p.phone}</a>{p.dateOfBirth !== null && `, ${t('born', { year: p.dateOfBirth.slice(0, 4) })}`}{p.referralSource !== null && `, ${t('source', { source: p.referralSource })}`}{p.inClinic && `. ${t('here')}`}</>}
      >
        <Button onClick={() => void book({ personId: p.id, patient: p.fullName })}>{t('book')}</Button>
        {/* The first plan is made with its first service, on the record. */}
        {plan !== undefined && <Button type="primary" onClick={() => planForms.create(p.id)}>{t('newPlan')}</Button>}
      </PageHead>
      {allergy !== null && <p className="k-notice k-red" style={{ marginBottom: 16 }}>{d('allergy', { what: allergy })}</p>}
      <div className="k-split">
        <div className="k-stack">
          <SurveySheet personId={p.id} />
          <Sheet title={t('plans')}>{plans.data === undefined ? <div className="k-pad"><Waiting query={plans} /></div> : <PlanTable plans={plans.data.plans} />}</Sheet>
          <Sheet title={r('title')} extra={<Link className="k-btn" to={record}>{r('open')}</Link>}>
            {chart.data === undefined ? <div className="k-pad"><Waiting query={chart} /></div> : found.length === 0 ? <Empty>{r('none')}</Empty> : (
              <ul className="k-list">
                {found.map((f) => (
                  <li key={f.id} data-testid="finding">
                    <div><Link to={`${record}/${f.toothCode}`}><b className="k-num">{f.toothCode}</b></Link> {words.state(f)} {chart.data !== undefined && isTreated(chart.data, f) ? <span className="k-flag">{r('resolved')}</span> : f.status === 'Monitoring' && <span className="k-flag">{r('watching')}</span>} {open.has(f.id) && <span className="k-flag k-red">{r('unplanned')}</span>}</div>
                    <span className="k-sub">{f.note}</span>
                  </li>
                ))}
              </ul>
            )}
          </Sheet>
          {seesMoney && p.unbilled.length > 0 && <Sheet title={t('unbilled')}><UnbilledList plans={p.unbilled} own /></Sheet>}
          {seesMoney && (
            <Sheet
              title={t('invoices')}
              extra={<div className="k-row"><span className="k-sub">{p.owedVnd > 0 && <>{t('owes')} <b className="k-num">{money(p.owedVnd)}</b>. </>}{t('holding')} <b className="k-num">{money(p.depositVnd)}</b></span><Button onClick={() => cash.deposit(p.id)}>{t('deposit')}</Button></div>}
            >
              <InvoiceTable invoices={p.invoices} own />
            </Sheet>
          )}
        </div>
        <aside className="k-stack">
          <HealthSheet personId={p.id} />
          <Sheet title={t('appointments')}>
            {p.appointments.length === 0 ? <Empty>{t('noAppointments')}</Empty> : (
              <ul className="k-list">
                {p.appointments.map((a) => (
                  <li key={a.id}><div><button type="button" className="k-link" onClick={() => void appointments.openOn(a.date, a.id)}><When date={a.date} time={a.time} /></button><div className="k-sub">{appointments.aboutOf(a)}</div></div><span className="k-sub">{d.value('appt', a.status)}</span></li>
                ))}
              </ul>
            )}
          </Sheet>
          <Sheet title={t('recent')}>{recent.data === undefined ? <div className="k-pad"><Waiting query={recent} /></div> : <LedgerList entries={recent.data.entries} withPatient={false} />}</Sheet>
        </aside>
      </div>
    </>
  )
}
