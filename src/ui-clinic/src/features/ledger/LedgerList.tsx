/** Entries in the record book: when, what, for whom, and whose work it is. */

import { App } from 'antd'

import { send, type LedgerEntry } from '../../shared/desk/api'
import { text, useAsk } from '../../shared/desk/entry'
import { PatientLink, When, Whos } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import { ledgerMessages } from './messages'
import { useEntryWords } from './useEntryWords'

/** Money taken or given back, or what a labo asks: left out for a role that does not see money. */
const isMoney = (e: LedgerEntry): boolean => ['Payment', 'Deposit', 'DepositUse'].includes(e.kind) || (e.kind === 'Lab' && e.event === 'CostChanged')

export function LedgerList({ entries: all, withPatient = true, none }: { entries: readonly LedgerEntry[]; withPatient?: boolean; none?: string }) {
  const t = useT(ledgerMessages)
  const words = useEntryWords()
  const ask = useAsk()
  const { message } = App.useApp()
  const seesMoney = useSeesMoney()
  const entries = seesMoney ? all : all.filter((e) => !isMoney(e))

  const fix = (e: LedgerEntry) => {
    const people = e.people.filter((p) => p.entryKind !== null && p.role !== 'Patient')
    ask({
      title: t('fixTitle'), ok: t('fixOk'), intro: <>{words(e)}<br />{t('fixIntro')}</>,
      fields: [
        { kind: 'area', name: 'reason', label: t('fixReason'), optional: true },
        ...people.map((p, i) => ({ kind: 'who' as const, name: `who${String(i)}`, role: p.role === 'Manager' ? (e.kind === 'Payment' || e.kind.startsWith('Deposit') ? 'Accountant' as const : 'Receptionist' as const) : p.role, value: p.userId })),
      ],
      submit: async (v) => {
        let kept = false
        for (const [i, p] of people.entries()) {
          const nowBy = text(v[`who${String(i)}`])
          if (nowBy === undefined || nowBy === p.userId) continue
          const done = await send<{ commissionKept: boolean }>('/ledger/corrections', { entryKind: p.entryKind, entryId: e.entryId, nowBy, reason: v['reason'] })
          kept ||= done.commissionKept
        }
        return kept
      },
      then: (kept) => void (kept === true ? message.warning(t('kept'), 8) : message.success(t('fixed'))),
    })
  }

  if (entries.length === 0) return <p className="k-empty">{none ?? t('none')}</p>
  return (
    <ol className="k-led">
      {entries.map((e) => {
        const was = e.people.flatMap((p) => (p.wasName === null ? [] : [p.wasName]))
        return (
          <li key={e.id} data-testid="ledger-entry">
            <div className="k-row" style={{ justifyContent: 'space-between' }}>
              <time><When date={e.date} time={e.time} /></time>
              {e.people.some((p) => p.entryKind !== null && p.role !== 'Patient') && (
                <button type="button" className="k-link k-sub" onClick={() => fix(e)}>{t('fix')}<span className="k-sr">: {words(e)}</span></button>
              )}
            </div>
            <div>{words(e)}{withPatient && e.personId !== null && <><span className="k-dim">, </span><PatientLink id={e.personId} name={e.patient ?? ''} /></>}</div>
            {e.reason !== null && <div className="k-sub">{t('reasonIs', { reason: e.reason })} {e.riskExplained && t('risk')}</div>}
            {e.reason === null && e.note !== null && <div className="k-sub">{e.note}</div>}
            {was.length > 0 && <span className="k-sub k-strike">{was.join(', ')}</span>}
            <Whos people={e.people.filter((p, i) => e.people.findIndex((x) => x.userId === p.userId && x.role === p.role) === i)} />
          </li>
        )
      })}
    </ol>
  )
}
