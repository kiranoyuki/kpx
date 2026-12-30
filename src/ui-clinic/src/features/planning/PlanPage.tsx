/**
 * One treatment plan, start to finish: where it stands, every item with the one
 * thing to do next, what it costs, its invoices, and who did what. The patient's
 * clinical record is its second tab, until the plan is closed. The only decision
 * on a plan is the patient's: their first yes starts it (`decisions.md`, 2026-12-23).
 */

import { Button } from 'antd'
import type { UseQueryResult } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'

import { useClinic, type InvoiceSummary, type LedgerEntry, type PlanPageData, type UnbilledPlan } from '../../shared/desk/api'
import { allergyOf, dayOf, money, planStage } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { PageHead, PatientLink, Sheet, Status, Waiting, Who } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import { InvoiceTable } from '../cashier/InvoiceTable'
import { useMoneyForms } from '../cashier/useMoneyForms'
import type { PatientChart } from '../clinical/api'
import { PatientRecord } from '../clinical/PatientRecord'
import { recordMessages } from '../clinical/recordMessages'
import { recordPath, useChart } from '../clinical/records'
import { unplanned } from '../clinical/teeth'
import { PlanLabOrders } from '../lab/PlanLabOrders'
import { LedgerList } from '../ledger/LedgerList'
import { planMessages } from './messages'
import { isLive } from './openPlan'
import { PlanItems } from './PlanItems'
import { RecordTag } from './RecordPlans'
import { usePlanForms } from './usePlanForms'

const TRACK = ['Draft', 'Active', 'Completed']
const SHORT = 6

export function PlanPage({ tab = 'plan' }: { tab?: 'plan' | 'record' }) {
  const { planId = '', tooth } = useParams()
  const query = useClinic<PlanPageData>(`/plans/${planId}`)
  // Not the plan looked at before, which stands in while this one loads: closed, it would lead away.
  return query.data?.id !== planId ? <Waiting query={query} /> : <Plan key={planId} plan={query.data} tab={tab} tooth={tooth} />
}

function Plan({ plan, tab, tooth }: { plan: PlanPageData; tab: 'plan' | 'record'; tooth: string | undefined }) {
  const t = useT(planMessages)
  const d = useT(deskMessages)
  const r = useT(recordMessages)
  // The record it was made in, also once the patient has a newer one: then it is only read.
  const older = plan.record.inUse ? undefined : plan.record.id
  const chartQuery = useChart(plan.personId, older)
  const chart = chartQuery.data
  const allergy = allergyOf(plan.allergies)
  const missing = chart === undefined || older !== undefined ? 0 : unplanned(chart).length
  const here = `/plans/${plan.id}`
  // Nothing goes into a closed plan: the record is then the patient's own, where a service opens a new plan or joins the open one.
  const record = isLive(plan) ? `${here}/record` : recordPath(plan.personId, older)
  if (tab === 'record' && !isLive(plan)) return <Navigate replace to={tooth === undefined || older !== undefined ? record : `${record}/${tooth}`} />
  return (
    <>
      <PageHead
        title={plan.title} back={{ to: '/plans', label: t('all') }}
        sub={<span className="k-row" style={{ gap: '4px 14px' }}><PatientLink id={plan.personId} name={plan.patientName} /><Who role="Doctor" name={plan.doctorName} /><span>{t.value('pay', plan.paymentMode)}</span>{chart !== undefined && <RecordTag plan={plan} records={chart.records} />}</span>}
      />
      {allergy !== null && <p className="k-notice k-red" style={{ marginBottom: 16 }}>{d('allergy', { what: allergy })}</p>}
      <nav className="k-tabs" aria-label={t('tabs')}>
        <Link to={here} aria-current={tab === 'plan' ? 'page' : undefined}>{t('plan')}</Link>
        <Link to={record} aria-current={tab === 'record' ? 'page' : undefined}>{r('title')}{missing > 0 && <> <b className="k-count" title={t('unplannedCount')}>{missing}</b></>}</Link>
      </nav>
      {tab === 'record' ? <PatientRecord key={plan.personId} personId={plan.personId} base={record} tooth={tooth} older={older} plan={plan} /> : <Overview plan={plan} chart={chartQuery} />}
    </>
  )
}

function Overview({ plan, chart }: { plan: PlanPageData; chart: UseQueryResult<PatientChart> }) {
  const t = useT(planMessages)
  const d = useT(deskMessages)
  const forms = usePlanForms()
  const moneyForms = useMoneyForms()
  const seesMoney = useSeesMoney()
  const [whole, setWhole] = useState(false)
  const history = useClinic<{ entries: LedgerEntry[]; total: number }>(`/ledger?planId=${plan.id}&limit=${whole ? '1000' : String(SHORT)}`)
  const bills = useClinic<{ invoices: InvoiceSummary[]; unbilled: UnbilledPlan | null }>(`/desk/plans/${plan.id}/invoices`)

  const live = isLive(plan)
  // -1 only once cancelled, which draws no track.
  const at = plan.status === 'PendingApproval' ? 0 : TRACK.indexOf(plan.status)
  const stepOf = (status: string) => plan.steps.find((s) => s.status === status)
  const under = (status: string): string => {
    if (status === 'Draft') return t('created', { date: dayOf(plan.createdAt) })
    const step = stepOf(status)
    if (step !== undefined && TRACK.indexOf(status) <= at) return dayOf(step.date)
    return status === 'Active' ? t('whenAgreed') : ''
  }

  return (
    <>
      <div className="k-split">
        <div className="k-stack">
          <Sheet pad>
            {plan.status === 'Cancelled' ? (
              <div><Status of="plan" value="Cancelled" /> <span className="k-sub">{dayOf(stepOf('Cancelled')?.date ?? '')}. {stepOf('Cancelled')?.reason}</span></div>
            ) : (
              <ol className="k-track" data-testid="plan-track">
                {TRACK.map((s, i) => (
                  <li key={s} className={i === at ? 'k-here' : i < at ? 'k-past' : ''} aria-current={i === at ? 'step' : undefined}>
                    <b>{d.value('plan', i === 0 && at === 0 ? planStage(plan) : s)}</b>{under(s)}
                  </li>
                ))}
              </ol>
            )}
            {plan.justification !== null && <div><h3>{t('basis')}</h3><p className="k-sub">{plan.justification}</p></div>}
            {live && (
              <div className="k-row">
                {plan.status === 'Active' && <Button type={plan.open === 0 ? 'primary' : 'default'} disabled={plan.open > 0} onClick={() => forms.complete(plan)}>{t('complete')}</Button>}
                {plan.status === 'Active' && plan.open > 0 && <span className="k-sub">{t('left', { n: plan.open })}</span>}
                <Button danger style={{ marginLeft: 'auto' }} onClick={() => void forms.cancel(plan)}>{t('cancel')}</Button>
              </div>
            )}
          </Sheet>

          <PlanItems plan={plan} chart={chart} live={live} />

          <PlanLabOrders plan={plan} live={live} />

          {plan.notes !== null && plan.notes !== '' && <Sheet pad><div><h2>{t('notes')}</h2><p className="k-sub">{plan.notes}</p></div></Sheet>}

          {seesMoney && (
            <Sheet
              title={t('invoices')}
              extra={bills.data?.unbilled != null && (
                <div className="k-row">
                  <span className="k-sub">{t('ready', { amount: money(bills.data.unbilled.amountVnd) })}</span>
                  <Button onClick={() => bills.data?.unbilled != null && moneyForms.bill(bills.data.unbilled)}>{t('bill')}</Button>
                </div>
              )}
            >
              {bills.data === undefined ? <div className="k-pad"><Waiting query={bills} /></div> : <InvoiceTable invoices={bills.data.invoices} own />}
            </Sheet>
          )}
        </div>

        <aside>
          <Sheet title={t('history')}>
            {history.data === undefined ? <div className="k-pad"><Waiting query={history} /></div> : <LedgerList entries={history.data.entries} withPatient={false} />}
            {history.data !== undefined && history.data.total > history.data.entries.length && (
              <div className="k-pad" style={{ borderTop: '1px solid var(--line)' }}>
                <button type="button" className="k-link" onClick={() => setWhole(true)}>{seesMoney ? t('wholeHistory', { n: history.data.total }) : t('fullHistory')}</button>
              </div>
            )}
          </Sheet>
        </aside>
      </div>
    </>
  )
}
