/** One tooth of "Răng và dịch vụ": a row for each thing wrong with it, its services, and the next thing to do about each. */

import { Button, Dropdown } from 'antd'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { todayHere } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { Status } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import type { ChartFinding, PatientChart } from '../clinical/api'
import { recordMessages } from '../clinical/recordMessages'
import { isCurrent, isTreated } from '../clinical/teeth'
import { useFindingWords } from '../clinical/useFindingWords'
import type { LabOrder } from '../lab/api'
import { useLabForms } from '../lab/useLabForms'
import { ItemCheck } from '../planning/ItemCheck'
import { planMessages } from '../planning/messages'
import { isLive } from '../planning/openPlan'
import { ItemFacts } from '../planning/PlanItems'
import type { usePlanForms } from '../planning/usePlanForms'
import { DoneForm } from './DoneForm'
import { treatMessages } from './messages'
import { isOpenWork, type TreatRow, type TreatTooth, type Work } from './rows'
import { payMessages } from './payMessages'
import type { Panel } from './TreatList'

export interface RowTools {
  chart: PatientChart
  orders: readonly LabOrder[]
  forms: ReturnType<typeof usePlanForms>
  /** Empty for who sees no money. */
  paid: ReadonlyMap<string, 'Paid' | 'Owed'>
  panel: Panel
  setPanel: (panel: Panel) => void
  /** The row whose list of services is open. */
  finding: string | null
  /** What is being saved: a row, a service, or `all`. */
  busy: string | null
  severalPlans: boolean
  at: string | undefined
  onTooth: (toothCode: string) => void
  find: (key: string) => void
  finder: (row: TreatRow) => ReactNode
  agree: (works: readonly Work[], what: string) => void
  askDelete: (work: Work) => Promise<void>
  drop: (work: Work, reason: string, doneBy: string) => void
  lacksReason: (work: Work) => boolean
  noteOf: (work: Work, nth?: number) => string
  shortOf: (work: Work) => string
  /** What was typed for "Đã làm gì" and is not saved yet, by session. */
  notes: Readonly<Record<string, string>>
  onNote: (session: string, note: string) => void
}

export function Tooth({ tooth: { tooth, rows }, tools }: { tooth: TreatTooth; tools: RowTools }) {
  const t = useT(treatMessages)
  // Each thing wrong with it has the button to add a service. With nothing wrong any more, the tooth still has one.
  const has = rows.some((row) => row.findings.some(isCurrent)) ? (row: TreatRow) => row.findings.some(isCurrent) : (row: TreatRow) => tooth !== undefined && row === rows.at(-1)
  return (
    <li data-testid="tooth-row" className={tooth !== undefined && tooth === tools.at ? 'k-here' : undefined}>
      <div className="k-num">{tooth === undefined ? <span className="k-dim">{t('mouth')}</span> : <button type="button" className="k-link" onClick={() => tools.onTooth(tooth)}><b>{tooth}</b></button>}</div>
      <ul>{rows.map((row) => <Row key={row.key} row={row} adds={has(row)} tools={tools} />)}</ul>
    </li>
  )
}

function Row({ row, adds, tools }: { row: TreatRow; adds: boolean; tools: RowTools }) {
  const t = useT(treatMessages)
  const r = useT(recordMessages)
  const words = useFindingWords()
  const { chart, busy } = tools
  const flag = (f: ChartFinding) => (f.status === 'EnteredInError' ? r('wrong') : isTreated(chart, f) ? r('resolved') : f.status === 'Monitoring' ? r('watching') : null)
  return (
    <li data-testid="record-row" className={row.stands === 'Past' ? 'k-off' : undefined}>
      <div>
        {row.findings.map((f) => (
          <div key={f.id} className={isCurrent(f) ? undefined : 'k-dim'}>
            <span className={f.status === 'EnteredInError' ? 'k-strike' : undefined}>{words.state(f)}</span> {flag(f) !== null && <span className="k-flag">{flag(f)}</span>}
            {f.note !== null && <div className="k-sub">{f.note}</div>}
          </div>
        ))}
        {row.waits && <span className="k-flag k-red">{r('unplanned')}</span>}
      </div>
      <div className="k-works">
        {row.works.map((w) => <OneWork key={w.item.id} row={row} work={w} tools={tools} />)}
        {row.shared.map(({ item, at }) => (
          <div key={item.id} data-testid="shared-work">
            <b>{tools.forms.itemName(item, true)}</b>
            <div className="k-row k-sub" style={{ gap: '2px 14px' }}><Status of="proc" value={item.status} /><span>{t('sameAs', { code: at })}</span></div>
          </div>
        ))}
        {tools.finding === row.key ? tools.finder(row) : adds && <Button icon={<span aria-hidden="true">+</span>} disabled={busy !== null} onClick={() => tools.find(row.key)}>{t('addOne')}</Button>}
      </div>
    </li>
  )
}

function OneWork({ row, work, tools }: { row: TreatRow; work: Work; tools: RowTools }) {
  const t = useT(treatMessages)
  const p = useT(planMessages)
  const d = useT(deskMessages)
  const m = useT(payMessages)
  const labs = useLabForms()
  const { chart, forms, panel, setPanel, busy } = tools
  const { plan, item } = work
  const name = forms.itemName(item)
  const paid = tools.paid.get(item.id)
  const on = panel !== null && panel.kind !== 'doneAll' && panel.for === item.id ? panel.kind : null
  const step = item.plannedSessions > 1 ? t('finishNth', { n: item.sessionsDone + 1, total: item.plannedSessions }) : t('finish')
  // Booked for another day: it can be done today all the same, but that is not what is waited for.
  const later = item.nextVisit !== null && item.nextVisit.date !== todayHere()
  const now = row.findings.find(isCurrent)
  const last = chart.procedures.find((x) => x.id === item.id)?.sessions.filter((s) => s.status === 'Completed').at(-1)
  // The tooth of the row need not be said again; others do: a bridge, or one scaling for many teeth.
  const sameTeeth = item.teeth.every((x) => x.toothCode === row.tooth)
  const [mistake, another, patient] = [p('why.mistake'), p('why.another'), p('why.patient')]

  const booked = item.status === 'Scheduled' && item.nextVisit !== null
  const others = [
    item.status === 'Proposed' && { key: 'decline', label: p('decline'), onClick: () => forms.decline(plan, item) },
    ['Accepted', 'Scheduled'].includes(item.status) && !booked && { key: 'book', label: p('book'), onClick: () => forms.book(plan, item) },
    item.status === 'InProgress' && item.plannedSessions > 1 && item.nextVisit === null && { key: 'book', label: p('bookNext'), onClick: () => forms.book(plan, item) },
    item.status === 'Scheduled' && { key: 'unbook', label: p('unbook'), onClick: () => forms.unbook(item) },
    ['Accepted', 'Scheduled'].includes(item.status) && item.openSession === null && { key: 'start', label: p('startWork'), onClick: () => forms.startWork(plan, item) },
    { key: 'lab', label: t('sendLab'), onClick: () => void labs.send(plan, tools.orders.filter((o) => o.planId === plan.id)) },
    // Another service would be a new one, and nothing new goes into the plan of an older record.
    now !== undefined && plan.record.inUse && { key: 'swap', label: p('swapItem'), onClick: () => void forms.remove(plan, item, chart, now, () => tools.find(row.key)) },
    { key: 'delete', label: p('delete'), danger: true, onClick: () => void tools.askDelete(work) },
  ].filter((x) => x !== false)

  const finish = () => (tools.lacksReason(work) && item.openSession === null ? forms.session(plan, item) : setPanel({ kind: 'done', for: item.id }))
  return (
    <div className="k-onework" data-testid="work">
      <ItemFacts item={item} orders={tools.orders} beside={sameTeeth} more={<>{paid !== undefined && <span className={paid === 'Owed' ? 'k-bad' : undefined}>{m(paid === 'Owed' ? 'rowOwed' : 'rowPaid')}</span>}{tools.severalPlans && <Link to={`/plans/${plan.id}`}>{plan.title}</Link>}</>}>
        {/* Left as it was filled in, it says nothing new. */}
        {last?.progressNote != null && last.progressNote !== '' && last.progressNote !== tools.noteOf(work, last.sessionNumber) && <div className="k-sub">{last.progressNote}</div>}
      </ItemFacts>
      {isOpenWork(work) ? on === null && panel?.kind !== 'doneAll' && (
        <div className="k-row">
          {item.status === 'Proposed' ? <Button type="primary" loading={busy === item.id} disabled={busy !== null && busy !== item.id} onClick={() => tools.agree([work], item.id)}>{p('accept')}</Button>
            : <Button type={later ? 'default' : 'primary'} disabled={busy !== null} onClick={finish}>{step}</Button>}
          <Dropdown trigger={['click']} placement="bottomRight" autoFocus menu={{ items: others }}><Button className="k-dots3" disabled={busy !== null} aria-label={t('more', { what: name })}>⋯</Button></Dropdown>
        </div>
      ) : item.status === 'Declined' && isLive(plan) && <Button onClick={() => forms.repropose(plan, item)}>{p('repropose')}</Button>}
      {on === 'done' && isOpenWork(work) && <DoneForm works={[work]} shortOf={tools.shortOf} noteOf={tools.noteOf} notes={tools.notes} onNote={tools.onNote} onClose={() => setPanel(null)} />}
      {on === 'delete' && (
        <div className="k-doneform" role="group" aria-label={t('whyDelete', { what: name })} onKeyDown={(e) => { if (e.key === 'Escape') setPanel(null) }}>
          <b>{t('whyDelete', { what: name })}</b>
          <div className="k-row">
            {[mistake, another, patient].map((why, i) => <Button key={why} autoFocus={i === 0} loading={busy === item.id && i === 0} disabled={busy !== null} onClick={() => tools.drop(work, why, why === patient ? plan.personId : plan.doctorUserId)}>{why}</Button>)}
            <Button type="text" onClick={() => setPanel(null)}>{d('dialog.close')}</Button>
          </div>
        </div>
      )}
      <ItemCheck plan={plan} item={item} chart={chart} forms={forms} />
    </div>
  )
}
