import { Button } from 'antd'

import type { InvoiceSummary } from '../../shared/desk/api'
import { dayOf, money } from '../../shared/desk/format'
import { Empty, PatientLink } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { cashierMessages } from './messages'
import { useMoneyForms } from './useMoneyForms'

/** `own`: all of one patient, so the name is not repeated. */
export function InvoiceTable({ invoices, own = false }: { invoices: readonly InvoiceSummary[]; own?: boolean }) {
  const t = useT(cashierMessages)
  const forms = useMoneyForms()
  if (invoices.length === 0) return <Empty>{t('none')}</Empty>
  return (
    <div className="k-scroll">
      <table className={own ? 'k-cards k-tight' : 'k-cards'}>
        <thead><tr><th>{t('col.invoice')}</th><th>{t('col.what')}</th><th className="k-r">{t('col.total')}</th><th className="k-r">{t('col.paid')}</th><th className="k-r">{t('col.left')}</th><th /></tr></thead>
        <tbody>
          {invoices.map((i) => (
            <tr key={i.id} data-testid="invoice-row">
              <td>{!own && <PatientLink id={i.personId} name={i.patient} />}<div className="k-sub k-num">{i.number ?? i.id}{own ? <br /> : ', '}{dayOf(i.date)}</div></td>
              <td>
                {i.lines.map((l, n) => <div key={n}>{l.amountVnd < 0 ? t('credit', { what: l.description.replace(/^Credit — /, '') }) : l.description} <span className="k-dim k-num">{money(l.amountVnd)}</span></div>)}
                <div className="k-sub">{[i.discountVnd > 0 && t('off', { amount: money(i.discountVnd) }), i.vatVnd > 0 && t('vat', { amount: money(i.vatVnd) })].filter(Boolean).join(', ')}</div>
              </td>
              <td className="k-r k-num" data-label={t('col.total')}>{money(i.totalVnd)}</td>
              <td className="k-r k-num" data-label={t('col.paid')}>{money(i.paidVnd)}</td>
              <td className="k-r k-num" data-label={t('col.left')}><b>{i.leftVnd === 0 ? t('settled') : money(i.leftVnd)}</b></td>
              <td className="k-r">
                {i.leftVnd > 0 && <Button type="primary" onClick={() => void forms.collect(i)}>{t('collect')}</Button>}
                {i.leftVnd < 0 && <Button onClick={() => forms.refund(i)}>{t('refund')}</Button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
