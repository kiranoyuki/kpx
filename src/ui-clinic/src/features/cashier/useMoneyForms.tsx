/** Money entries: invoice finished work, collect, refund, take a deposit. Each carries its own key, so a double click counts once. */

import { read, send, usePatientList, type InvoiceSummary, type UnbilledPlan } from '../../shared/desk/api'
import { newKey, number, useAsk, type Field } from '../../shared/desk/entry'
import { money } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { useT } from '../../shared/i18n/messages'
import { cashierMessages } from './messages'

export function useMoneyForms() {
  const t = useT(cashierMessages)
  const d = useT(deskMessages)
  const ask = useAsk()
  const patients = usePatientList().data?.patients ?? []
  const cashier: Field = { kind: 'who', role: 'Accountant', name: 'doneBy' }
  const method = (extra: readonly string[] = []): Field => ({
    kind: 'select', name: 'method', label: t('method'), half: true, value: 'Cash', options: ['Cash', 'BankTransfer', 'Card', ...extra].map((m) => ({ value: m, label: d.value('method', m) })),
  })
  return {
    collect: async (i: InvoiceSummary) => {
      const { depositVnd } = await read<{ depositVnd: number }>(`/desk/patients/${i.personId}`)
      const key = newKey()
      ask({
        title: t('collect'), ok: t('collect'), done: t('collected'),
        intro: <>{t('collectIntro', { patient: i.patient, number: i.number ?? i.id })} <b className="k-num">{money(i.leftVnd)}</b>. {depositVnd > 0 && t('holding', { amount: money(depositVnd) })}</>,
        fields: [{ kind: 'money', name: 'amountVnd', label: t('amount'), half: true, value: i.leftVnd }, method(depositVnd > 0 ? ['Deposit'] : []), { kind: 'text', name: 'referenceNumber', label: t('reference'), optional: true }, cashier],
        submit: (v) => send(`/invoices/${i.id}/collect`, v, key),
      })
    },
    refund: (i: InvoiceSummary) => {
      const key = newKey()
      ask({
        title: t('refund'), ok: t('refund'), done: t('refunded'), intro: t('refundIntro', { patient: i.patient, amount: money(-i.leftVnd) }), fields: [method(), cashier],
        submit: (v) => send(`/invoices/${i.id}/refunds`, { ...v, amountVnd: -i.leftVnd }, key),
      })
    },
    deposit: (personId?: string) => {
      const key = newKey()
      ask({
        title: t('deposit'), ok: t('deposit'), done: t('deposited'),
        fields: [
          { kind: 'select', name: 'personId', label: t('f.patient'), value: personId, blank: d('dialog.choosePatient'), options: patients.map((p) => ({ value: p.id, label: `${p.fullName}, ${p.phone}` })) },
          { kind: 'money', name: 'amountVnd', label: t('amount'), half: true }, method(), cashier,
        ],
        submit: ({ personId: who, ...v }) => send(`/patients/${String(who)}/deposits`, { ...v, amountVnd: number(v['amountVnd']) }, key),
      })
    },
    bill: (u: UnbilledPlan) => {
      const key = newKey()
      ask({
        title: t('bill'), ok: t('bill'), done: t('billed'),
        intro: <>{t('billIntro', { patient: u.patient, plan: u.plan, amount: money(u.amountVnd) })}{u.items.map((x, i) => <div key={i}>{x.description}: <span className="k-num">{x.amountVnd === null ? t('unpriced') : money(x.amountVnd)}</span></div>)}{u.discountVnd > 0 && <div>{t('off', { amount: money(u.discountVnd) })}</div>}{t('receipt')}</>,
        fields: [], submit: () => send(`/plans/${u.planId}/bill`, {}, key),
      })
    },
  }
}
