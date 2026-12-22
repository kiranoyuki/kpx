/** "Thu ngân": what is still owed, what has not been invoiced, the deposits held, and what is settled. */

import { Button } from 'antd'
import { Link } from 'react-router-dom'

import { useClinic, type InvoiceSummary, type UnbilledPlan } from '../../shared/desk/api'
import { money } from '../../shared/desk/format'
import { Empty, PageHead, PatientLink, Sheet, Waiting } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { InvoiceTable } from './InvoiceTable'
import { cashierMessages } from './messages'
import { useMoneyForms } from './useMoneyForms'

interface Cashier {
  unbilled: UnbilledPlan[]
  invoices: InvoiceSummary[]
  deposits: Array<{ personId: string; patient: string; remainingVnd: number }>
}

export function CashierPage() {
  const t = useT(cashierMessages)
  const forms = useMoneyForms()
  const query = useClinic<Cashier>('/desk/cashier')
  if (query.data === undefined) return <><PageHead title={t('title')} /><Waiting query={query} /></>
  const { invoices, unbilled, deposits } = query.data
  const open = invoices.filter((i) => i.leftVnd !== 0)
  return (
    <>
      <PageHead title={t('title')} sub={t('owed', { amount: money(open.reduce((n, i) => n + Math.max(i.leftVnd, 0), 0)) })}>
        <Button onClick={() => forms.deposit()}>{t('deposit')}</Button>
      </PageHead>
      <div className="k-stack">
        <Sheet title={t('unpaid')}><InvoiceTable invoices={open} /></Sheet>
        <Sheet title={t('unbilled')}><UnbilledList plans={unbilled} /></Sheet>
        <Sheet title={t('held')}>
          {deposits.length === 0 ? <Empty>{t('noHeld')}</Empty> : (
            <ul className="k-list">{deposits.map((x) => <li key={x.personId}><div><PatientLink id={x.personId} name={x.patient} /></div><b className="k-num">{money(x.remainingVnd)}</b></li>)}</ul>
          )}
        </Sheet>
        <Sheet title={t('paid')}><InvoiceTable invoices={invoices.filter((i) => i.leftVnd === 0)} /></Sheet>
        <p className="k-sub"><Link to="/billing">{t('details')}</Link></p>
      </div>
    </>
  )
}

export function UnbilledList({ plans, own = false }: { plans: readonly UnbilledPlan[]; own?: boolean }) {
  const t = useT(cashierMessages)
  const forms = useMoneyForms()
  if (plans.length === 0) return <Empty>{t('noUnbilled')}</Empty>
  return (
    <ul className="k-list">
      {plans.map((u) => (
        <li key={u.planId} data-testid="unbilled-plan">
          <div>{!own && <><PatientLink id={u.personId} name={u.patient} />, </>}<Link to={`/plans/${u.planId}`}>{u.plan}</Link><div className="k-sub">{u.items.map((x) => x.description).join('; ')}</div></div>
          <div className="k-row"><b className="k-num">{money(u.amountVnd)}</b><Button onClick={() => forms.bill(u)}>{t('bill')}</Button></div>
        </li>
      ))}
    </ul>
  )
}
