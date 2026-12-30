/**
 * One patient: their card on top with the tabs in its foot. The first tab has a
 * bit of everything, the others one part each in full, at an address of their
 * own (`decisions.md`, 2026-12-28).
 */

import { Button } from 'antd'
import { useEffect, useRef } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'

import { useClinic, type Appointment, type InvoiceSummary, type LedgerEntry, type PlanEntry, type UnbilledPlan } from '../../shared/desk/api'
import { allergyOf, money } from '../../shared/desk/format'
import { EVERYONE } from '../../shared/desk/Here'
import { deskMessages } from '../../shared/desk/messages'
import { BackLink, Empty, Face, Sheet, Waiting, When } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import { InvoiceTable } from '../cashier/InvoiceTable'
import { UnbilledList } from '../cashier/CashierPage'
import { useMoneyForms } from '../cashier/useMoneyForms'
import type { PatientChart } from '../clinical/api'
import { recordMessages } from '../clinical/recordMessages'
import { useChart, useWholeChart } from '../clinical/records'
import { isCurrent, isTreated, unplanned } from '../clinical/teeth'
import { useFindingWords } from '../clinical/useFindingWords'
import { useLabOrders, type LabOrder } from '../lab/api'
import { LabAtVisit } from '../lab/LabAtVisit'
import { labMessages } from '../lab/messages'
import { PatientLab } from '../lab/PatientLab'
import { LedgerList } from '../ledger/LedgerList'
import { PicturesTab } from '../pictures/PicturesTab'
import { PlanTable } from '../planning/PlanTable'
import { useAppointmentForms } from '../scheduling/useAppointmentForms'
import { patientMessages } from './deskMessages'
import { HealthSheet } from './HealthSheet'
import { AppointmentsTab, EntriesTab, ServicesTab, SessionsTab, TeethTab, type Plans } from './PatientTabs'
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

/** The word in the address; the first tab has none. */
const TABS = ['all', 'health', 'record', 'services', 'sessions', 'payments', 'pictures', 'labo', 'appointments', 'entries'] as const
type Tab = (typeof TABS)[number]

export function PatientPage() {
  const { personId = '' } = useParams()
  return <OnePatient key={personId} personId={personId} />
}

function OnePatient({ personId }: { personId: string }) {
  const { tooth } = useParams()
  const at = useLocation().pathname.split('/')[3] ?? ''
  const query = useClinic<Patient>(`/desk/patients/${personId}`)
  const plans = useClinic<{ plans: PlanEntry[] }>(`/patients/${personId}/plans`)
  const chart = useChart(personId)
  const whole = useWholeChart(personId)
  const orders = useLabOrders({ personId })
  const seesMoney = useSeesMoney()
  const tabs = TABS.filter((x) => x !== 'payments' || seesMoney)
  const tab = at === '' ? 'all' : tabs.find((x) => x === at && x !== 'all')
  if (tab === undefined) return <Navigate replace to={`/patients/${personId}`} />
  if (query.data === undefined) return <Waiting query={query} />

  const p = query.data
  return (
    <>
      <Card patient={p} plans={plans} chart={chart.data} orders={orders.data?.orders ?? []} tabs={tabs} tab={tab} />
      {tab === 'all' && <Overview patient={p} plans={plans} chart={chart} />}
      {tab === 'health' && <div className="k-stack"><HealthSheet personId={p.id} /><SurveySheet personId={p.id} /></div>}
      {tab === 'record' && <TeethTab personId={p.id} plans={plans} tooth={tooth} />}
      {tab === 'services' && <ServicesTab personId={p.id} plans={plans} chart={chart} />}
      {tab === 'sessions' && <SessionsTab chart={whole} />}
      {tab === 'payments' && <div className="k-stack"><Money patient={p} /></div>}
      {tab === 'pictures' && <PicturesTab personId={p.id} chart={chart} />}
      {tab === 'labo' && <PatientLab person={p} plans={plans} orders={orders} records={chart.data?.records} />}
      {tab === 'appointments' && <AppointmentsTab personId={p.id} patient={p.fullName} appointments={p.appointments} />}
      {tab === 'entries' && <EntriesTab personId={p.id} />}
    </>
  )
}

function Card({ patient: p, plans, chart, orders, tabs, tab }: { patient: Patient; plans: Plans; chart: PatientChart | undefined; orders: readonly LabOrder[]; tabs: readonly Tab[]; tab: Tab }) {
  const t = useT(patientMessages)
  const r = useT(recordMessages)
  const l = useT(labMessages)
  const d = useT(deskMessages)
  const allergy = allergyOf(p.allergies)
  const seesMoney = useSeesMoney()
  useEffect(() => { document.title = `${p.fullName} · KPX` }, [p.fullName])
  // On a phone the row of tabs is wider than the screen: the open one is brought into view.
  const row = useRef<HTMLElement>(null)
  useEffect(() => {
    const here = row.current?.querySelector('[aria-current]')
    if (row.current !== null && here != null) row.current.scrollLeft += here.getBoundingClientRect().left - row.current.getBoundingClientRect().left - 40
  }, [tab])
  const value = plans.data?.plans.filter((x) => x.status !== 'Cancelled').reduce((n, x) => n + x.valueVnd, 0)
  const figures: ReadonlyArray<[string, number | undefined]> = [
    [t('value'), value], [t('paid'), p.invoices.reduce((n, i) => n + i.paidVnd, 0)], [t('owes'), p.owedVnd], [t('holding'), p.depositVnd],
  ]
  // What waits behind a tab is said on it.
  const waiting: Partial<Record<Tab, { n: number; what: string; look: string }>> = {
    record: { n: chart === undefined ? 0 : unplanned(chart).length, what: r('unplanned'), look: 'k-count' },
    payments: { n: p.unbilled.length, what: t('unbilled'), look: 'k-count k-warn' },
    labo: { n: orders.filter((o) => o.state === 'Late' || o.state === 'Back').length, what: l('needs'), look: orders.some((o) => o.state === 'Late') ? 'k-count' : 'k-count k-warn' },
  }
  return (
    <>
      <BackLink to={`/patients?${EVERYONE}=1`} label={t('all')} />
      <section className="k-patient">
        <div>
          <div className="k-named"><Face name={p.fullName} /><div>
            <div className="k-row"><h1>{p.fullName}</h1>{p.inClinic && <span className="k-wherenow k-at-here">{t('here')}</span>}{allergy !== null && <span className="k-flag k-red k-allergy">{d('allergy', { what: allergy })}</span>}</div>
            <div className="k-sub"><a href={`tel:${p.phone}`}>{p.phone}</a>{p.dateOfBirth !== null && `, ${t('born', { year: p.dateOfBirth.slice(0, 4) })}`}{p.referralSource !== null && `, ${t('source', { source: p.referralSource })}`}</div>
          </div></div>
          {seesMoney && (
            <dl className="k-figures" data-testid="figures">
              {figures.map(([label, n]) => <div key={label}><dt>{label}</dt><dd className={label === t('owes') && p.owedVnd > 0 ? 'k-num k-bad' : 'k-num'}>{n === undefined ? '…' : money(n)}</dd></div>)}
            </dl>
          )}
        </div>
        <nav ref={row} className="k-tabs" aria-label={t('tabs')}>
          {tabs.map((x) => {
            const w = waiting[x]
            return <Link key={x} to={x === 'all' ? `/patients/${p.id}` : `/patients/${p.id}/${x}`} aria-current={x === tab ? 'page' : undefined}>{t(`tab.${x}`)}{w !== undefined && w.n > 0 && <> <b className={w.look} title={w.what}>{w.n}</b></>}</Link>
          })}
        </nav>
      </section>
    </>
  )
}

function Overview({ patient: p, plans, chart }: { patient: Patient; plans: Plans; chart: ReturnType<typeof useChart> }) {
  const t = useT(patientMessages)
  const d = useT(deskMessages)
  const r = useT(recordMessages)
  const words = useFindingWords()
  const recent = useClinic<{ entries: LedgerEntry[] }>(`/ledger?personId=${p.id}&limit=6`)
  const appointments = useAppointmentForms()
  const seesMoney = useSeesMoney()
  const found = (chart.data?.findings ?? []).filter(isCurrent)
  const open = new Set(chart.data === undefined ? [] : unplanned(chart.data).map((f) => f.id))
  const record = `/patients/${p.id}/record`
  return (
    <div className="k-split">
      <div className="k-stack">
        <SurveySheet personId={p.id} />
        <Sheet title={t('plans')}>{plans.data === undefined ? <div className="k-pad"><Waiting query={plans} /></div> : <PlanTable plans={plans.data.plans} records={chart.data?.records} />}</Sheet>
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
        {seesMoney && <Money patient={p} />}
      </div>
      <aside className="k-stack">
        <HealthSheet personId={p.id} />
        <Sheet title={t('appointments')}>
          {p.appointments.length === 0 ? <Empty>{t('noAppointments')}</Empty> : (
            <ul className="k-list">
              {p.appointments.map((a) => (
                <li key={a.id}><div><button type="button" className="k-link" onClick={() => void appointments.openOn(a.date, a.id)}><When date={a.date} time={a.time} /></button><div className="k-sub">{appointments.aboutOf(a)}</div><LabAtVisit visitId={a.id} /></div><span className="k-sub">{d.value('appt', a.status)}</span></li>
              ))}
            </ul>
          )}
        </Sheet>
        <Sheet title={t('recent')}>{recent.data === undefined ? <div className="k-pad"><Waiting query={recent} /></div> : <LedgerList entries={recent.data.entries} withPatient={false} />}</Sheet>
      </aside>
    </div>
  )
}

/** What is not invoiced yet, the invoices, and the deposit. */
function Money({ patient: p }: { patient: Patient }) {
  const t = useT(patientMessages)
  const cash = useMoneyForms()
  return (
    <>
      {p.unbilled.length > 0 && <Sheet title={t('unbilled')}><UnbilledList plans={p.unbilled} own /></Sheet>}
      <Sheet
        title={t('invoices')}
        extra={<div className="k-row"><span className="k-sub">{p.owedVnd > 0 && <>{t('owes')} <b className="k-num">{money(p.owedVnd)}</b>. </>}{t('holding')} <b className="k-num">{money(p.depositVnd)}</b></span><Button onClick={() => cash.deposit(p.id)}>{t('deposit')}</Button></div>}
      >
        <InvoiceTable invoices={p.invoices} own />
      </Sheet>
    </>
  )
}
