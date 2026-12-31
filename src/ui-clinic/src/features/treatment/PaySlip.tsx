/**
 * "Thu tiền", beside the teeth: what is finished and on no invoice yet, what is
 * still owed, and one press that makes the invoices and takes the money
 * (`decisions.md`, 2026-12-31). The amounts are the server's; it refuses one
 * that has changed since it was shown. A doctor sees what waits, not how much.
 */

import { Alert, Button, Checkbox, Input, Select } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { ApiError } from '../../shared/api/client'
import { send, usePeople, type PatientMoney, type PlanPageData, type UnbilledPlan } from '../../shared/desk/api'
import { newKey } from '../../shared/desk/entry'
import { dayOf, money } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { MoneyInput } from '../../shared/desk/MoneyInput'
import { Sheet, Waiting } from '../../shared/desk/parts'
import { reloadThen } from '../../shared/desk/reload'
import { refusalText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import { InvoiceTable } from '../cashier/InvoiceTable'
import { useMoneyForms } from '../cashier/useMoneyForms'
import { isLive } from '../planning/openPlan'
import { usePlanForms } from '../planning/usePlanForms'
import { billsOf, unfinished } from './pay'
import { payMessages } from './payMessages'
import { usePatientMoney, usePlanPages } from './reads'

type Method = 'Cash' | 'BankTransfer' | 'Card' | 'Deposit'
interface Settled { invoices: Array<{ id: string; number: string | null; isNew: boolean; leftVnd: number }>; paidVnd: number }

/** Who took money last: the likeliest one next time. */
const lastUsed = new Map<'cashier', string>()

export function PaySlip({ personId }: { personId: string }) {
  const t = useT(payMessages)
  const seesMoney = useSeesMoney()
  const query = usePatientMoney(personId)
  const plans = usePlanPages(personId)
  if (query.data === undefined || plans.data === undefined) return <Sheet title={t(seesMoney ? 'title' : 'desk')} pad><Waiting query={query.data === undefined ? query : plans.waiting ?? query} /></Sheet>
  return seesMoney ? <Slip personId={personId} patient={query.data} plans={plans.data} /> : <AtDesk unbilled={query.data.unbilled} plans={plans.data} />
}

/** A line by its service, as on the list beside it; one that is on a draft only has the invoice's words. */
function useLineName(plans: readonly PlanPageData[]) {
  const t = useT(payMessages)
  const { itemName } = usePlanForms()
  return (line: UnbilledPlan['items'][number]): string => {
    const item = plans.flatMap((p) => p.procedures).find((i) => i.id === line.procedureId)
    if (item === undefined) return line.description
    return line.sessionNumber !== null && item.plannedSessions > 1 ? t('session', { what: itemName(item), n: line.sessionNumber, total: item.plannedSessions }) : itemName(item)
  }
}

function AtDesk({ unbilled, plans }: { unbilled: readonly UnbilledPlan[]; plans: readonly PlanPageData[] }) {
  const t = useT(payMessages)
  const nameOf = useLineName(plans)
  const lines = unbilled.flatMap((u) => u.items)
  return (
    <Sheet title={t('desk')}>
      <div className="k-pad k-stack" data-testid="at-desk">
        {lines.length === 0 ? <p className="k-sub">{t('nothingReady')}</p> : (
          <>
            <b>{t('ready', { n: lines.length })}</b>
            <ul className="k-plain">{lines.map((x, i) => <li key={i}>{nameOf(x)}</li>)}</ul>
            <p className="k-sub">{t('seesIt')}</p>
          </>
        )}
      </div>
    </Sheet>
  )
}

function Slip({ personId, patient, plans }: { personId: string; patient: PatientMoney; plans: readonly PlanPageData[] }) {
  const t = useT(payMessages)
  const d = useT(deskMessages)
  const queryClient = useQueryClient()
  const people = usePeople()
  const cash = useMoneyForms()
  const forms = usePlanForms()
  const nameOf = useLineName(plans)
  const [picked, setPicked] = useState<readonly string[]>([])
  const [method, setMethod] = useState<Method>('Cash')
  /** Null: all of it, also when that changes. */
  const [typed, setTyped] = useState<number | null>(null)
  const [reference, setReference] = useState('')
  const [cashier, setCashier] = useState<string>()
  const [saving, setSaving] = useState<'pay' | 'bill' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [settled, setSettled] = useState<Settled & { method: Method | null } | null>(null)
  // The same one until the server has answered: pressed again after a lost answer, the money still counts once.
  const [key, setKey] = useState(newKey)

  const bills = billsOf(patient.unbilled)
  const debts = patient.invoices.filter((i) => i.leftVnd > 0)
  const paying = debts.filter((i) => picked.includes(i.id))
  const due = bills.reduce((n, u) => n + u.amountVnd, 0) + paying.reduce((n, i) => n + i.leftVnd, 0)
  const by: Method = method === 'Deposit' && patient.depositVnd === 0 ? 'Cash' : method
  const most = by === 'Deposit' ? Math.min(due, patient.depositVnd) : due
  const amount = typed ?? most
  const open = unfinished(plans)
  const cashiers = people.filter((p) => p.role === 'Accountant' && p.working).map((p) => ({ value: p.userId, label: p.name }))
  const manager = people.find((p) => p.role === 'Manager')
  const takenBy = cashier ?? cashiers.find((c) => c.value === lastUsed.get('cashier'))?.value ?? cashiers[0]?.value ?? manager?.userId

  const settle = async (what: 'pay' | 'bill') => {
    setSaving(what)
    setProblem(null)
    setSettled(null)
    try {
      const answer = await send<Settled>(`/patients/${personId}/settlements`, {
        bills: bills.map((u) => ({ planId: u.planId, totalVnd: u.amountVnd })),
        invoiceIds: what === 'pay' ? paying.map((i) => i.id) : [],
        payment: what === 'pay' ? { amountVnd: amount, method: by, ...(by === 'Cash' || reference.trim() === '' ? {} : { referenceNumber: reference.trim() }) } : null,
        doneBy: takenBy,
      }, key)
      if (what === 'pay' && takenBy !== undefined) lastUsed.set('cashier', takenBy)
      await reloadThen(queryClient, () => {
        setSettled({ ...answer, method: what === 'pay' ? by : null })
        setPicked([]); setTyped(null); setReference(''); setKey(newKey()); setSaving(null)
      })
    } catch (error) {
      // It may be another amount by now, or paid already: the page says what is so.
      const changed = error instanceof ApiError && error.code === 'BILL_TOTAL_CHANGED'
      if (error instanceof ApiError && error.status !== undefined && error.status < 500) setKey(newKey())
      if (changed) setTyped(null)
      await queryClient.invalidateQueries()
      setProblem(changed ? t('changed', { why: refusalText(error) }) : refusalText(error))
      setSaving(null)
    }
  }

  const discounts = bills.map((u) => plans.find((p) => p.id === u.planId)).filter((p) => p !== undefined && isLive(p)).filter((p) => p !== undefined)
  const left = settled?.invoices.reduce((n, i) => n + i.leftVnd, 0) ?? 0
  const label = (m: Method) => d(`method.${m}`)
  return (
    <Sheet title={t('title')} extra={<button type="button" className="k-link k-sub" onClick={() => cash.deposit(personId)}>{t('deposit')}</button>}>
      <div className="k-slip" data-testid="pay-slip">
        {settled !== null && bills.length === 0 && (
          <div className="k-paid" role="status">
            <b>{settled.method === null ? t('billed') : t('paid', { amount: money(settled.paidVnd), method: label(settled.method).toLocaleLowerCase() })}</b>
            <span>{t('numbers', { numbers: settled.invoices.map((i) => i.number ?? i.id).join(', ') })}</span>
            {left > 0 && <span>{t('left', { amount: money(left) })}</span>}
          </div>
        )}
        <ul>
          {patient.unbilled.flatMap((u) => [
            ...u.items.map((x) => <li key={`${x.sessionId ?? x.procedureId ?? x.description} ${u.planId}`}><span>{nameOf(x)}</span>{x.amountVnd === null ? <span className="k-flag">{t('unpriced')}</span> : <b className="k-num">{money(x.amountVnd)}</b>}</li>),
            u.discountVnd > 0 && <li key={`off ${u.planId}`}><span>{offText(plans.find((p) => p.id === u.planId))}</span><b className="k-num">−{money(u.discountVnd)}</b></li>,
          ])}
          {debts.map((i) => (
            <li key={i.id}>
              <Checkbox checked={picked.includes(i.id)} disabled={saving !== null} onChange={(e) => { setTyped(null); setPicked(e.target.checked ? [...picked, i.id] : picked.filter((x) => x !== i.id)) }}>{t('owedFrom', { date: dayOf(i.date) })}<span className="k-sub k-num">{i.number ?? i.id}</span></Checkbox>
              <b className="k-num k-bad">{money(i.leftVnd)}</b>
            </li>
          ))}
          {open.n > 0 && <li className="k-dim"><span>{t('open', { n: open.n })}</span>{open.vnd > 0 && <span className="k-num">{money(open.vnd)}</span>}</li>}
        </ul>
        {/* Also when nothing is left to pay: that is what somebody else did, or this one with its answer lost. */}
        {problem !== null && <Alert type="error" showIcon title={problem} style={{ margin: '12px 16px 0' }} />}
        {due === 0 && bills.length === 0 ? <p className="k-pad k-sub">{t(debts.length > 0 ? 'pick' : settled === null ? 'nothing' : 'allDone')}</p> : (
          <form className="k-pad k-stack" onSubmit={(e) => { e.preventDefault(); if (amount > 0 && amount <= most && saving === null) void settle('pay') }}>
            <div className="k-due"><span>{t('toPay')} <span className="k-sub">{t('withVat')}</span></span><b className="k-num" data-testid="due">{money(due)}</b></div>
            {discounts.length > 0 && <div className="k-row">{discounts.map((p) => <button key={p.id} type="button" className="k-link k-sub" onClick={() => forms.discount(p)}>{discounts.length === 1 ? t('discount') : t('discountOn', { plan: p.title })}</button>)}</div>}
            {due > 0 && (
              <>
                <div className={patient.depositVnd > 0 ? 'k-methods k-four' : 'k-methods'} role="group" aria-label={t('method')}>
                  {(['Cash', 'BankTransfer', 'Card', ...(patient.depositVnd > 0 ? ['Deposit' as const] : [])] as const).map((m) => <button key={m} type="button" aria-pressed={by === m} onClick={() => { setMethod(m); setTyped(null) }}>{label(m)}</button>)}
                </div>
                {patient.depositVnd > 0 && <p className="k-sub">{t('held', { amount: money(patient.depositVnd) })}</p>}
                <div className="k-two">
                  <label className="k-lab"><span>{t('amount')}</span><MoneyInput value={amount} onChange={(v) => setTyped(v === null ? 0 : Number(v))} /></label>
                  <label className="k-lab"><span>{d('role.Accountant')}</span><Select value={takenBy} onChange={setCashier} options={[...cashiers, ...(manager === undefined ? [] : [{ value: manager.userId, label: d('dialog.manager') }])]} /></label>
                </div>
                {['BankTransfer', 'Card'].includes(by) && <label className="k-lab"><span>{t('reference')}</span><Input autoComplete="off" value={reference} onChange={(e) => setReference(e.target.value)} /></label>}
                {amount > most ? <p className="k-sub k-bad" role="alert">{t('tooMuch')}</p> : amount < due && <p className="k-sub">{t('leaves', { amount: money(due - amount) })}</p>}
              </>
            )}
            {due > 0 && <Button type="primary" htmlType="submit" className="k-take" block loading={saving === 'pay'} disabled={amount <= 0 || amount > most || saving === 'bill'}>{t('take', { amount: money(amount) })}</Button>}
            {bills.length > 0 && <p className="k-sub k-c">{due > 0 && <>{t('alongside')}<br /></>}<button type="button" className="k-link" disabled={saving !== null} onClick={() => void settle('bill')}>{t('only')}</button></p>}
          </form>
        )}
      </div>
    </Sheet>
  )

  function offText(plan: PlanPageData | undefined): string {
    return plan?.discount == null ? t('offPlain') : t('off', { percent: plan.discount.percent })
  }
}

/** While a tooth is examined in its place: how much waits on the slip, and the way back to it. */
export function ToPay({ personId, onOpen }: { personId: string; onOpen: () => void }) {
  const t = useT(payMessages)
  const unbilled = usePatientMoney(useSeesMoney() ? personId : null).data?.unbilled ?? []
  const due = billsOf(unbilled).reduce((n, u) => n + u.amountVnd, 0)
  return due > 0 && <button type="button" className="k-topay" onClick={onOpen}><span>{t('title')}</span><b className="k-num">{money(due)}</b></button>
}

/** Closed, unless money has to be given back. */
export function InvoicesMade({ personId }: { personId: string }) {
  const t = useT(payMessages)
  const seesMoney = useSeesMoney()
  const invoices = usePatientMoney(personId).data?.invoices ?? []
  const back = invoices.some((i) => i.leftVnd < 0)
  const [open, setOpen] = useState<boolean>()
  if (!seesMoney || invoices.length === 0) return null
  return (
    <details className="k-sheet k-made" open={open ?? back} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{t('made')} <span className="k-dim">{invoices.length}</span></summary>
      <InvoiceTable invoices={invoices} own />
    </details>
  )
}
