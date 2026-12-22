/** One patient: plans, teeth, money, medical history, appointments and the latest entries. */

import { Button } from 'antd'
import { Link, useParams } from 'react-router-dom'

import { useClinic, type Appointment, type InvoiceSummary, type LedgerEntry, type PlanEntry, type UnbilledPlan } from '../../shared/desk/api'
import { allergyOf, money } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { Empty, PageHead, Sheet, Waiting, When } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { InvoiceTable } from '../cashier/InvoiceTable'
import { UnbilledList } from '../cashier/CashierPage'
import { useMoneyForms } from '../cashier/useMoneyForms'
import type { ChartFinding } from '../clinical/api'
import { clinicalMessages } from '../clinical/messages'
import { LedgerList } from '../ledger/LedgerList'
import { PlanTable } from '../planning/PlanTable'
import { usePlanForms } from '../planning/usePlanForms'
import { useAppointmentForms } from '../scheduling/useAppointmentForms'
import { useBooking } from '../scheduling/useBooking'
import { patientMessages } from './deskMessages'
import { usePatientForms, type PatientPageData } from './usePatientForms'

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

const ONE_TO_EIGHT = [1, 2, 3, 4, 5, 6, 7, 8]
const row = (right: number, left: number): string[] => [...[...ONE_TO_EIGHT].reverse().map((n) => `${String(right)}${String(n)}`), ...ONE_TO_EIGHT.map((n) => `${String(left)}${String(n)}`)]
const JAWS = [row(1, 2), row(4, 3)]

function look(found: readonly ChartFinding[]): string {
  if (found.length === 0) return ''
  if (found.some((f) => f.conditionType === 'Missing')) return 'k-gone'
  if (found.some((f) => f.layer === 'finding' && f.status === 'Active')) return 'k-care'
  if (found.some((f) => f.status === 'Monitoring')) return 'k-watch'
  return 'k-fixed'
}

export function PatientPage() {
  const { personId = '' } = useParams()
  const t = useT(patientMessages)
  const d = useT(deskMessages)
  const c = useT(clinicalMessages)
  const query = useClinic<Patient>(`/desk/patients/${personId}`)
  const plans = useClinic<{ plans: PlanEntry[] }>(`/patients/${personId}/plans`)
  const chart = useClinic<{ findings: ChartFinding[] }>(`/patients/${personId}/chart`)
  const recent = useClinic<{ entries: LedgerEntry[] }>(`/ledger?personId=${personId}&limit=6`)
  const forms = usePatientForms()
  const planForms = usePlanForms()
  const cash = useMoneyForms()
  const appointments = useAppointmentForms()
  const book = useBooking()
  if (query.data === undefined) return <Waiting query={query} />

  const p = query.data
  const allergy = allergyOf(p.allergies)
  const found = (chart.data?.findings ?? []).filter((f) => f.status === 'Active' || f.status === 'Monitoring')
  const on = (code: string) => found.filter((f) => f.toothCode === code)
  const fact = (label: string, value: string | null) => <div>{label}: <b>{value === null || value === '' ? t('notRecorded') : value}</b></div>
  return (
    <>
      <PageHead
        title={p.fullName} back={{ to: '/patients', label: t('all') }}
        sub={<><a href={`tel:${p.phone}`}>{p.phone}</a>{p.dateOfBirth !== null && `, ${t('born', { year: p.dateOfBirth.slice(0, 4) })}`}{p.referralSource !== null && `, ${t('source', { source: p.referralSource })}`}{p.inClinic && `. ${t('here')}`}</>}
      >
        <Button onClick={() => void book({ personId: p.id, patient: p.fullName })}>{t('book')}</Button>
        <Button type="primary" onClick={() => planForms.create(p.id)}>{t('newPlan')}</Button>
      </PageHead>
      {allergy !== null && <p className="k-notice k-red" style={{ marginBottom: 16 }}>{d('allergy', { what: allergy })}</p>}
      <div className="k-split">
        <div className="k-stack">
          <Sheet title={t('plans')}>{plans.data === undefined ? <div className="k-pad"><Waiting query={plans} /></div> : <PlanTable plans={plans.data.plans} />}</Sheet>
          <Sheet title={t('chart')} extra={<span className="k-sub">{t('chartHint')}</span>}>
            <div className="k-pad k-stack">
              <div className="k-scroll">
                {JAWS.map((jaw) => (
                  <div key={jaw[0]} className="k-jaw">
                    {jaw.map((code) => {
                      const here = on(code)
                      return <button key={code} type="button" className={look(here)} aria-label={[t('tooth', { code }), ...here.map((f) => c.value('condition', f.conditionType))].join(', ')} onClick={() => void forms.tooth(p.id, code, here)}>{code}</button>
                    })}
                  </div>
                ))}
              </div>
              <Link className="k-sub" to={`/chart?person=${p.id}`}>{t('fullChart')}</Link>
            </div>
            {found.length > 0 && (
              <ul className="k-list" style={{ borderTop: '1px solid var(--line)' }}>
                {[...found].sort((a, b) => a.toothCode.localeCompare(b.toothCode)).map((f) => (
                  <li key={f.id} data-testid="finding"><div><b className="k-num">{f.toothCode}</b> {c.value('condition', f.conditionType)} {f.surfaces !== null && <span className="k-dim">{f.surfaces}</span>} {f.status === 'Monitoring' && <span className="k-flag">{t('watching')}</span>}</div><span className="k-sub">{f.note}</span></li>
                ))}
              </ul>
            )}
          </Sheet>
          {p.unbilled.length > 0 && <Sheet title={t('unbilled')}><UnbilledList plans={p.unbilled} own /></Sheet>}
          <Sheet
            title={t('invoices')}
            extra={<div className="k-row"><span className="k-sub">{p.owedVnd > 0 && <>{t('owes')} <b className="k-num">{money(p.owedVnd)}</b>. </>}{t('holding')} <b className="k-num">{money(p.depositVnd)}</b></span><Button onClick={() => cash.deposit(p.id)}>{t('deposit')}</Button></div>}
          >
            <InvoiceTable invoices={p.invoices} own />
          </Sheet>
        </div>
        <aside className="k-stack">
          <Sheet title={t('history')} extra={<button type="button" className="k-link k-sub" onClick={() => forms.health(p)}>{t('edit')}</button>}>
            <div className="k-pad k-sub k-stack" style={{ gap: 8 }}>{fact(t('allergy'), p.allergies)}{fact(t('medication'), p.medications)}{fact(t('conditions'), p.conditions)}</div>
          </Sheet>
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
