/**
 * "Răng và dịch vụ" on a patient's page: every condition of the record in use and
 * the services for it, and all that is done about them, without leaving the row.
 * "+ Thêm dịch vụ điều trị" opens the services on the row; "⋯" has the rest, in the windows of the plan's page
 * (`decisions.md`, 2026-12-31).
 */

import { App, Button } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { clinicQuery, read, send, useClinic, usePeople, type PlanningOptions, type PlanPageData, type Removal } from '../../shared/desk/api'
import { fullDate, todayHere } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { Empty, Sheet, Waiting } from '../../shared/desk/parts'
import { reloadThen } from '../../shared/desk/reload'
import { ON_TEETH } from '../../shared/desk/useItemWords'
import { refusalText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import type { ChartFinding, PatientChart } from '../clinical/api'
import { isCurrent, unplanned } from '../clinical/teeth'
import { useFindingWords } from '../clinical/useFindingWords'
import { useLabOrders } from '../lab/api'
import { planMessages } from '../planning/messages'
import { isLive } from '../planning/openPlan'
import { byTooth, linesOf } from '../planning/pick'
import { fits, hints, type Service } from '../planning/suggest'
import { usePlanForms } from '../planning/usePlanForms'
import { DoneForm } from './DoneForm'
import { treatMessages } from './messages'
import { Finder } from './Offers'
import { paidOf } from './pay'
import { leaderOf, pickedFor, saysEnough } from './quickAdd'
import { usePatientMoney, usePlanPages } from './reads'
import { isOpenWork, treatRows, type TreatRow, type Work } from './rows'
import { Row, type RowTools } from './TreatRow'

/** What is open under a service, one at a time. `for`: the service. */
export type Panel = { kind: 'done' | 'delete'; for: string } | { kind: 'doneAll' } | null
/** What the whole form for adding a service opens with. */
export interface AddWith { tooth?: string; finding?: ChartFinding; service?: string }

const FOOT = 'foot'

interface TreatListProps {
  personId: string
  chart: PatientChart
  /** Where a service goes unless another plan is chosen; undefined: a new one is made with it. */
  plan: PlanPageData | undefined
  withMistakes: boolean
  /** Shown instead of the rows: the same conditions, each with its teeth. */
  instead: ReactNode
  tools: ReactNode
  /** The tooth being examined beside the list. */
  at: string | undefined
  onTooth: (toothCode: string) => void
  onWindow: (what: AddWith) => void
  /** Asks first when the record is an old one to write on. */
  touch: (go: () => void) => void
}

export function TreatList(props: TreatListProps) {
  const options = useClinic<PlanningOptions>('/planning-options')
  const plans = usePlanPages(props.personId)
  const t = useT(treatMessages)
  if (options.data === undefined || plans.data === undefined) return <Sheet title={t('title')} pad><Waiting query={options.data === undefined ? options : plans.waiting ?? options} /></Sheet>
  return <List {...props} services={options.data.services} plans={plans.data} />
}

function List({ personId, chart, plan, withMistakes, instead, tools: extra, at, onTooth, onWindow, touch, services, plans }: TreatListProps & { services: readonly Service[]; plans: readonly PlanPageData[] }) {
  const t = useT(treatMessages)
  const p = useT(planMessages)
  const d = useT(deskMessages)
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const people = usePeople()
  const forms = usePlanForms()
  const words = useFindingWords()
  const orders = useLabOrders({ personId }).data?.orders ?? []
  const money = usePatientMoney(useSeesMoney() ? personId : null).data
  const [panel, setPanel] = useState<Panel>(null)
  /** The row, or the foot, whose list of services is open. Beside a panel: a result being written stays on the screen. */
  const [finding, setFinding] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [notes, setNotes] = useState<RowTools['notes']>({})

  const livePlans = plans.filter((x) => x.record.inUse && isLive(x)).length
  const waiting = unplanned(chart)
  const rows = treatRows(chart, plans, withMistakes, todayHere())
  const works = rows.flatMap((r) => r.works).filter(isOpenWork)
  const proposed = works.filter((w) => w.item.status === 'Proposed')
  /** An older special service without the doctor's reason: its window asks for it. */
  const lacksReason = ({ plan: of, item }: Work) => item.isSpecial && of.justification === null
  const ready = works.filter((w) => w.item.status === 'Accepted' && !lacksReason(w))

  // The last of them was finished on another screen.
  if (panel?.kind === 'doneAll' && ready.length === 0) setPanel(null)

  /** One entry, then the whole page at once as it is after it, with what is open elsewhere on it still open. What was refused is said, and the page read again: somebody else may have been first. */
  const run = async (what: string, entry: () => Promise<unknown>, said: () => Parameters<typeof message.success>[0]) => {
    setBusy(what)
    try {
      await entry()
    } catch (error) {
      await queryClient.invalidateQueries()
      setBusy(null)
      return void message.error(refusalText(error))
    }
    await reloadThen(queryClient, () => { setBusy(null); setFinding((now) => (now === what ? null : now)); setPanel((now) => (now !== null && now.kind !== 'doneAll' && now.for === what ? null : now)) })
    void message.success(said())
  }

  const add = (service: Service, row?: TreatRow) => touch(() => {
    const finding = row?.findings.find((f) => waiting.some((x) => x.id === f.id)) ?? row?.findings.find(isCurrent)
    const teeth = !byTooth(service) ? [] : row?.teeth.length === 1 ? row.teeth : []
    if (!saysEnough(service, teeth, plan)) return onWindow({ ...(row?.teeth.length === 1 && row.teeth[0] !== undefined ? { tooth: row.teeth[0] } : {}), ...(finding === undefined ? {} : { finding }), service: service.id })
    // A tooth can have two that wait: the one it was pressed beside goes first.
    const open = [...waiting].sort((a, b) => Number(b.id === finding?.id) - Number(a.id === finding?.id))
    const gone = new Set(chart.findings.filter((f) => isCurrent(f) && f.layer === 'Gone').map((f) => f.toothCode))
    const procedures = linesOf(pickedFor(teeth, service), service, open, gone).map((line) => ({ ...line, serviceCategoryId: service.id }))
    const lead = leaderOf(people, finding)
    let made: string[] = []
    const undo = () => void run('undo', async () => {
      for (const id of made) await send(`/procedures/${id}/decisions`, { fromStatus: 'Proposed', toStatus: 'Skipped', reason: p('why.mistake'), doneBy: plan?.doctorUserId ?? lead?.userId })
    }, () => t('undone'))
    void run(row?.key ?? FOOT, async () => {
      const [to, body] = plan === undefined
        ? [`/patients/${personId}`, { doneBy: lead?.userId, procedures, newPlan: { title: p('planOn', { date: fullDate(todayHere()) }), doctorId: lead?.staffId, paymentMode: 'PerSession' } }]
        : [`/plans/${plan.id}`, { doneBy: plan.doctorUserId, procedures }]
      const answer = await send<{ procedures: Array<{ id: string }>; planId?: string }>(`${to}/procedure-batches`, body)
      made = answer.procedures.map((x) => x.id)
      // At hand, the new plan shows at once.
      if (answer.planId !== undefined) await queryClient.prefetchQuery(clinicQuery(`/plans/${answer.planId}`))
    }, () => ({ duration: 8, content: <>{plan !== undefined && livePlans > 1 ? t('addedTo', { plan: plan.title }) : t('added')} <button type="button" className="k-link" onClick={undo}>{t('undo')}</button></> }))
  })

  /** Each plan has its own yes. One that needs the doctor's reason first asks for it in its window. */
  const agree = (these: readonly Work[], what: string) => {
    const of = [...new Set(these.map((w) => w.plan))].map((x) => ({ plan: x, items: these.filter((w) => w.plan === x) }))
    const asks = of.find((x) => x.items.some(lacksReason))
    if (asks !== undefined) return forms.accept(asks.plan, asks.items.map((w) => w.item))
    void run(what, async () => { for (const x of of) await send(`/plans/${x.plan.id}/acceptances`, { procedureIds: x.items.map((w) => w.item.id), doneBy: x.plan.personId }) }, () => t('agreed'))
  }
  /** Asked about here, or in the window that says what comes off an invoice. */
  const askDelete = async (w: Work) => {
    try {
      const { invoices } = await read<Removal>(`/plans/${w.plan.id}/removal?procedureId=${w.item.id}`)
      if (invoices.length > 0) return void forms.remove(w.plan, w.item, chart)
      setPanel({ kind: 'delete', for: w.item.id })
    } catch (error) {
      void message.error(refusalText(error))
    }
  }

  const surfacesAt = (w: Work, toothCode: string): string | null => {
    const link = chart.procedureTeeth.find((x) => x.procedureId === w.item.id && x.toothCode === toothCode)
    return link?.surfaces ?? chart.findings.find((f) => f.id === link?.addressesConditionId)?.surfaces ?? null
  }
  const shortOf = ({ item }: Work): string => (ON_TEETH.includes(item.toothScope) && item.teeth.length > 0 ? item.teeth.map((x) => x.toothCode).join(', ') : forms.itemName(item))
  /** What a session is filled in with, the next one unless another is asked for. */
  const noteOf = (w: Work, nth = w.item.sessionsDone + 1): string => [
    forms.itemName(w.item, true),
    ON_TEETH.includes(w.item.toothScope) && w.item.teeth.length > 0 && t('tooth', { code: w.item.teeth.map((x) => [x.toothCode, surfacesAt(w, x.toothCode)].filter(Boolean).join(' ')).join(', ') }),
    w.item.plannedSessions > 1 && t('session', { n: nth, total: w.item.plannedSessions }),
  ].filter(Boolean).join(', ')

  /** What suits the conditions still without a service, or else those on the teeth now; then the rest, with what is for a tooth like this first. */
  const offered = (row: TreatRow | undefined) => {
    const open = row?.findings.filter((f) => waiting.some((x) => x.id === f.id)) ?? []
    const needs = open.length > 0 ? open : row?.findings.filter(isCurrent) ?? []
    const suited = hints(services, needs, row?.teeth ?? [])
    const suits = (s: Service) => (row === undefined || row.teeth.length !== 1 ? !byTooth(s) : byTooth(s) && row.teeth.every((code) => fits(s, code)))
    const need = [...new Set(needs.map((f) => (row?.teeth.length === 1 ? words.state(f) : f.conditionName)))].join(', ')
    // Inside a sentence now, unless it is an abbreviation.
    return { suited, others: services.filter((s) => !suited.includes(s)).sort((a, b) => Number(suits(b)) - Number(suits(a))), need: need.replace(/^\p{Lu}(?!\p{Lu})/u, (x) => x.toLowerCase()) }
  }
  const finder = (row?: TreatRow) => (
    <Finder
      {...offered(row)} what={row?.teeth.join(', ') ?? t('mouth')} busy={busy !== null} onAdd={(s) => add(s, row)} onClose={() => setFinding(null)}
      onWindow={() => touch(() => { const finding = row?.findings.find(isCurrent); setFinding(null); onWindow({ ...(row?.teeth.length === 1 && row.teeth[0] !== undefined ? { tooth: row.teeth[0] } : {}), ...(finding === undefined ? {} : { finding }) }) })}
    />
  )

  const tools: RowTools = {
    chart, orders, forms, paid: paidOf(money?.invoices ?? [], money?.unbilled ?? []), panel, setPanel, finding, busy, at, onTooth, agree, askDelete, noteOf, shortOf, lacksReason, finder, notes,
    onNote: (session, note) => setNotes((all) => ({ ...all, [session]: note })),
    severalPlans: new Set(rows.flatMap((r) => r.works.map((w) => w.plan.id))).size > 1,
    find: (key) => touch(() => setFinding(key)),
    drop: (w, reason, doneBy) => void run(w.item.id, () => send(`/procedures/${w.item.id}/decisions`, { fromStatus: w.item.status, toStatus: 'Skipped', reason, doneBy }), () => t('deleted')),
  }

  return (
    <Sheet
      title={<>{t('title')} <span className="k-dim">{rows.length}</span></>}
      extra={(
        <div className="k-row">
          {plan !== undefined && <Link className="k-sub" to={`/plans/${plan.id}`}>{t('inPlan', { plan: plan.title })}</Link>}
          {extra}
          {instead === undefined && panel?.kind !== 'doneAll' && (proposed.length > 1 ? <Button type="primary" loading={busy === 'all'} disabled={busy !== null} onClick={() => agree(proposed, 'all')}>{p('acceptAll', { n: proposed.length })}</Button>
            : proposed.length === 0 && ready.length > 1 && <Button type="primary" disabled={busy !== null} onClick={() => setPanel({ kind: 'doneAll' })}>{t('finishAll', { n: ready.length })}</Button>)}
        </div>
      )}
    >
      {instead ?? (
        <>
          {panel?.kind === 'doneAll' && ready.length > 0 && <DoneForm works={ready} shortOf={shortOf} noteOf={noteOf} notes={notes} onNote={tools.onNote} onClose={() => setPanel(null)} />}
          {rows.length === 0 ? <Empty>{t('none')}</Empty> : <ul className="k-treat">{rows.map((r) => <Row key={r.key} row={r} tools={tools} />)}</ul>}
          <div className="k-addhere">
            {finding === FOOT ? finder() : <Button icon={<span aria-hidden="true">+</span>} onClick={() => tools.find(FOOT)}>{t('withoutTooth')}</Button>}
          </div>
        </>
      )}
      <span className="k-sr" role="status">{busy !== null && d('loading')}</span>
    </Sheet>
  )
}
