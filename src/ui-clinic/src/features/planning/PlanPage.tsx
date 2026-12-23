/**
 * One treatment plan, start to finish: where it stands, every item with the one
 * thing to do next, what it costs, its invoices, and who did what. The patient's
 * clinical record is its second tab. The manager makes every move here
 * (`decisions.md`, 2026-12-22).
 */

import { Button } from 'antd'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { useClinic, type InvoiceSummary, type LedgerEntry, type PlanItem, type PlanPageData, type UnbilledPlan } from '../../shared/desk/api'
import { allergyOf, dayMonth, money } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { Empty, PageHead, PatientLink, Sheet, Status, Waiting, When, Who } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { InvoiceTable } from '../cashier/InvoiceTable'
import { useMoneyForms } from '../cashier/useMoneyForms'
import type { PatientChart } from '../clinical/api'
import { PatientRecord } from '../clinical/PatientRecord'
import { recordMessages } from '../clinical/recordMessages'
import { isCurrent, unplanned } from '../clinical/teeth'
import { useFindingWords } from '../clinical/useFindingWords'
import { LedgerList } from '../ledger/LedgerList'
import { useAppointmentForms } from '../scheduling/useAppointmentForms'
import { ItemActions } from './ItemActions'
import { planMessages } from './messages'
import { usePlanForms } from './usePlanForms'

const TRACK = ['Draft', 'PendingApproval', 'Active', 'Completed']
const SHORT = 6

export function PlanPage({ tab = 'plan' }: { tab?: 'plan' | 'record' }) {
  const { planId = '', tooth } = useParams()
  const query = useClinic<PlanPageData>(`/plans/${planId}`)
  return query.data === undefined ? <Waiting query={query} /> : <Plan key={planId} plan={query.data} tab={tab} tooth={tooth} />
}

function Plan({ plan, tab, tooth }: { plan: PlanPageData; tab: 'plan' | 'record'; tooth: string | undefined }) {
  const t = useT(planMessages)
  const d = useT(deskMessages)
  const r = useT(recordMessages)
  const chart = useClinic<PatientChart>(`/patients/${plan.personId}/chart`).data
  const allergy = allergyOf(plan.allergies)
  const missing = chart === undefined ? 0 : unplanned(chart).length
  const here = `/plans/${plan.id}`
  return (
    <>
      <PageHead
        title={plan.title} back={{ to: '/plans', label: t('all') }}
        sub={<span className="k-row" style={{ gap: '4px 14px' }}><PatientLink id={plan.personId} name={plan.patientName} /><Who role="Doctor" name={plan.doctorName} /><span>{t.value('pay', plan.paymentMode)}</span></span>}
      />
      {allergy !== null && <p className="k-notice k-red" style={{ marginBottom: 16 }}>{d('allergy', { what: allergy })}</p>}
      <nav className="k-tabs" aria-label={t('tabs')}>
        <Link to={here} aria-current={tab === 'plan' ? 'page' : undefined}>{t('plan')}</Link>
        <Link to={`${here}/record`} aria-current={tab === 'record' ? 'page' : undefined}>{r('title')}{missing > 0 && <> <b className="k-count" title={t('unplannedCount')}>{missing}</b></>}</Link>
      </nav>
      {tab === 'record' ? <PatientRecord personId={plan.personId} base={`${here}/record`} tooth={tooth} plan={plan} /> : <Overview plan={plan} chart={chart} />}
    </>
  )
}

function Overview({ plan, chart }: { plan: PlanPageData; chart: PatientChart | undefined }) {
  const t = useT(planMessages)
  const d = useT(deskMessages)
  const words = useFindingWords()
  const forms = usePlanForms()
  const moneyForms = useMoneyForms()
  const [whole, setWhole] = useState(false)
  const history = useClinic<{ entries: LedgerEntry[]; total: number }>(`/ledger?planId=${plan.id}&limit=${whole ? '1000' : String(SHORT)}`)
  const bills = useClinic<{ invoices: InvoiceSummary[]; unbilled: UnbilledPlan | null }>(`/desk/plans/${plan.id}/invoices`)

  const live = TRACK.slice(0, 3).includes(plan.status)
  const at = TRACK.indexOf(plan.status)
  const stepOf = (status: string) => plan.steps.find((s) => s.status === status)
  const under = (status: string): string => {
    if (status === 'Draft') return t('created', { date: dayMonth(plan.createdAt) })
    const step = stepOf(status)
    if (step !== undefined && TRACK.indexOf(status) <= at) return dayMonth(step.date)
    return status === 'PendingApproval' ? t('ifReview') : ''
  }
  const missing = live && chart !== undefined ? unplanned(chart) : []
  const only = missing.length === 1 && missing[0] !== undefined ? words.onTooth(missing[0]) : ''
  const asked = plan.procedures.filter((i) => i.status === 'Proposed')

  return (
    <>
      <div className="k-split">
        <div className="k-stack">
          <Sheet pad>
            {plan.status === 'Cancelled' ? (
              <div><Status of="plan" value="Cancelled" /> <span className="k-sub">{dayMonth(stepOf('Cancelled')?.date ?? '')}. {stepOf('Cancelled')?.reason}</span></div>
            ) : (
              <ol className="k-track" data-testid="plan-track">
                {TRACK.map((s, i) => (
                  <li key={s} className={i === at ? 'k-here' : i < at && (s !== 'PendingApproval' || stepOf(s) !== undefined) ? 'k-past' : ''} aria-current={i === at ? 'step' : undefined}>
                    <b>{d.value('plan', s)}</b>{under(s)}
                  </li>
                ))}
              </ol>
            )}
            {plan.status === 'PendingApproval' && plan.justification !== null && <div><h3>{t('basis')}</h3><p className="k-sub">{plan.justification}</p></div>}
            {live && (
              <div className="k-row">
                {plan.status !== 'Active' && <Button type="primary" disabled={plan.procedures.length === 0} onClick={() => forms.start(plan)}>{t('start')}</Button>}
                {plan.status === 'Draft' && <Button disabled={plan.procedures.length === 0} onClick={() => forms.hold(plan)}>{t('hold')}</Button>}
                {plan.status === 'PendingApproval' && <Button onClick={() => forms.giveBack(plan)}>{t('return')}</Button>}
                {plan.status === 'Active' && <Button type={plan.open === 0 ? 'primary' : 'default'} disabled={plan.open > 0} onClick={() => forms.complete(plan)}>{t('complete')}</Button>}
                {plan.status === 'Active' && plan.open > 0 && <span className="k-sub">{t('left', { n: plan.open })}</span>}
                <Button danger style={{ marginLeft: 'auto' }} onClick={() => void forms.cancel(plan)}>{t('cancel')}</Button>
              </div>
            )}
          </Sheet>

          <Sheet
            title={t('items')}
            extra={live && (
              <div className="k-row">
                {asked.length > 1 && <Button onClick={() => forms.accept(plan, asked)}>{t('acceptAll', { n: asked.length })}</Button>}
                <Button onClick={() => void forms.add(plan)}>{t('addItem')}</Button>
              </div>
            )}
          >
            {plan.procedures.length === 0 ? <Empty>{t('noItems')}</Empty> : (
              <ul className="k-list">{plan.procedures.map((i) => <Item key={i.id} plan={plan} item={i} chart={chart} forms={forms} />)}</ul>
            )}
            {missing[0] !== undefined && (
              <div className="k-pad k-row k-nudge" data-testid="unplanned">
                <span>{missing.length > 1 ? t('manyUnplanned', { n: missing.length }) : t('oneUnplanned', { what: only.charAt(0).toUpperCase() + only.slice(1) })}</span>
                <Link className="k-btn" to={`/plans/${plan.id}/record/${missing[0].toothCode}`}>{t('seeRecord')}</Link>
              </div>
            )}
            <div className="k-pad k-row" style={{ borderTop: '1px solid var(--line)', justifyContent: 'space-between' }}>
              <span>{t('value')} <b className="k-num">{money(plan.valueVnd)}</b> <span className="k-dim">{t('beforeVat')}</span></span>
              <span className="k-row">
                {plan.discount !== null && <span className="k-flag">{t('discounted', { percent: plan.discount.percent, date: dayMonth(plan.discount.expiresOn) })}</span>}
                {live && <button type="button" className="k-link k-sub" onClick={() => forms.discount(plan)}>{plan.discount === null ? t('discount') : t('editDiscount')}</button>}
              </span>
            </div>
          </Sheet>

          {plan.notes !== null && plan.notes !== '' && <Sheet pad><div><h2>{t('notes')}</h2><p className="k-sub">{plan.notes}</p></div></Sheet>}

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
        </div>

        <aside>
          <Sheet title={t('history')}>
            {history.data === undefined ? <div className="k-pad"><Waiting query={history} /></div> : <LedgerList entries={history.data.entries} withPatient={false} />}
            {history.data !== undefined && history.data.total > history.data.entries.length && (
              <div className="k-pad" style={{ borderTop: '1px solid var(--line)' }}>
                <button type="button" className="k-link" onClick={() => setWhole(true)}>{t('wholeHistory', { n: history.data.total })}</button>
              </div>
            )}
          </Sheet>
        </aside>
      </div>
    </>
  )
}

function Item({ plan, item, chart, forms }: { plan: PlanPageData; item: PlanItem; chart: PatientChart | undefined; forms: ReturnType<typeof usePlanForms> }) {
  const t = useT(planMessages)
  const words = useFindingWords()
  const appointments = useAppointmentForms()
  const visit = item.nextVisit
  return (
    <li data-testid="plan-item">
      <div>
        <b className={item.status === 'Skipped' ? 'k-strike' : ''}>{forms.itemName(item)}</b> {item.isSpecial && <span className="k-flag">{t('special')}</span>}
        <div className="k-row k-sub" style={{ gap: '2px 14px' }}>
          <Status of="proc" value={item.status} />
          {item.plannedSessions > 1 && <span className="k-num">{t('sessions', { done: item.sessionsDone, total: item.plannedSessions })}</span>}
          <span className="k-num">{item.isFree ? t('free') : item.priceVnd === null ? t('noPrice') : money(item.priceVnd)}</span>
          {visit !== null && <button type="button" className="k-link k-sub" onClick={() => void appointments.openOn(visit.date, visit.id)}><When date={visit.date} time={visit.time} /></button>}
        </div>
        {item.doctorNote !== null && item.doctorNote !== '' && <div className="k-sub">{item.doctorNote}</div>}
        {item.teeth.length > 0 && (
          <div className="k-row k-sub" style={{ gap: '2px 14px' }}>
            {item.teeth.map(({ toothCode }) => {
              const now = item.teeth.length > 1 ? undefined : chart?.findings.find((f) => f.toothCode === toothCode && isCurrent(f))
              return <span key={toothCode}><Link to={`/plans/${plan.id}/record/${toothCode}`}>{t('toothRecord', { code: toothCode })}</Link>{now !== undefined && `: ${words.state(now)}`}</span>
            })}
          </div>
        )}
      </div>
      <ItemActions plan={plan} item={item} />
    </li>
  )
}
