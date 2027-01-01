/**
 * Everything the manager can record on a treatment plan. Each opens the entry
 * dialog and posts one command; the API decides what is allowed, and nothing
 * here depends on a role. The people named are bookkeeping (`doneBy`).
 */

import { useNavigate } from 'react-router-dom'

import { read, send, usePeople, type PlanItem, type PlanPageData, type Removal } from '../../shared/desk/api'
import { list, useAsk, type Field, type Values } from '../../shared/desk/entry'
import { fullDate, money, todayHere } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { useItemWords } from '../../shared/desk/useItemWords'
import { useServiceName } from '../../shared/desk/useServiceName'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import type { ChartFinding, PatientChart } from '../clinical/api'
import { OverTicks } from '../clinical/ConditionTicks'
import { endingsOf, overAtFirst, waitsAgain } from '../clinical/teeth'
import { LabWorkLeft } from '../lab/WhereAtLab'
import { useBooking } from '../scheduling/useBooking'
import { planMessages } from './messages'

export function usePlanForms() {
  const t = useT(planMessages)
  const d = useT(deskMessages)
  const ask = useAsk()
  const navigate = useNavigate()
  const people = usePeople()
  const nameOf = useServiceName()
  const where = useItemWords()
  const book = useBooking()
  const seesMoney = useSeesMoney()

  /** `beside`: the teeth stand next to it already. */
  const itemName = (i: PlanItem, beside = false): string =>
    [nameOf(i.service, i.serviceVi), i.material, ...where(beside && i.toothScope !== 'Bridge' ? { ...i, teeth: [] } : i)].filter(Boolean).join(', ')
  const userOf = (staffId: Values[string]) => people.find((p) => p.staffId === staffId)?.userId
  /** Work at the chair is entered for whoever did it. */
  const byPerformer = (v: Values): Values => ({ ...v, doneBy: userOf(v['performedBy']) })
  const note: Field = { kind: 'area', name: 'note', label: d('dialog.note'), optional: true }
  const reason = (label = d('dialog.reason')): Field => ({ kind: 'area', name: 'reason', label })
  /** Asked for once per plan, when a special service is added; an older item without one is asked at its next step. */
  const justify = (p: PlanPageData, special: boolean): Field | false => special && p.justification === null && { kind: 'area', name: 'clinicalJustification', label: t('justification') }
  const doctor = (p: PlanPageData, label?: string): Field => ({ kind: 'who', role: 'Doctor', name: 'doneBy', value: p.doctorUserId, ...(label === undefined ? {} : { label }) })
  const performer = (staffId: string): Field => ({ kind: 'who', role: 'Doctor', name: 'performedBy', as: 'staff', value: staffId })
  const helper = (staffId?: string | null): Field => ({ kind: 'who', role: 'Assistant', name: 'assistantId', as: 'staff', ...(staffId === undefined || staffId === null ? {} : { value: staffId }) })

  /** Said before saving: what comes off an invoice already issued, and any money to give back. */
  const removal = async (p: PlanPageData, i?: PlanItem) => {
    const { invoices } = await read<Removal>(`/plans/${p.id}/removal${i === undefined ? '' : `?procedureId=${i.id}`}`)
    if (!seesMoney) return invoices.length > 0 && <div className="k-notice" style={{ marginTop: 10 }} data-testid="removal">{t('removeBilled')}</div>
    return invoices.map((v) => (
      <div key={v.id} className="k-notice" style={{ marginTop: 10 }} data-testid="removal">
        {t('removeCredit', { number: v.number ?? '', amount: money(v.creditVnd), total: money(v.totalVnd) })}{' '}
        {v.leftVnd < 0 ? <b>{t('removeOwed', { amount: money(-v.leftVnd) })}</b> : t('removeLeft', { amount: money(v.leftVnd) })}
      </div>
    ))
  }

  const decide = (i: PlanItem, toStatus: string, body: object) => send(`/procedures/${i.id}/decisions`, { fromStatus: i.status, toStatus, ...body })

  return {
    itemName,

    /** Another plan for this patient, in their record in use (`record`: what it is called). */
    create: (personId: string, record: string) => ask({
      title: t('new'), ok: t('createPlan'), done: t('planCreated'), intro: t('belongs', { name: record }),
      fields: [
        { kind: 'text', name: 'title', label: t('f.title'), value: t('planOn', { date: fullDate(todayHere()) }) },
        { kind: 'select', name: 'paymentMode', label: t('f.payment'), value: 'PerSession', options: (['PerSession', 'Upfront'] as const).map((m) => ({ value: m, label: t(`pay.${m}`) })) },
        { kind: 'area', name: 'notes', label: d('dialog.note'), optional: true },
        { kind: 'who', role: 'Doctor', name: 'doctorId', as: 'staff', label: t('f.leadDoctor') },
      ],
      submit: (v) => send<{ id: string }>('/plans', { ...v, personId, doneBy: userOf(v['doctorId']) }),
      then: (made) => void navigate(`/plans/${(made as { id: string }).id}`),
    }),

    complete: (p: PlanPageData) => ask({
      title: t('complete'), ok: t('completeOk'), done: t('completeDone'), intro: <>{t('completeIntro')}<LabWorkLeft planId={p.id} /></>, fields: [note, doctor(p)], submit: (v) => send(`/plans/${p.id}/complete`, v),
    }),
    cancel: async (p: PlanPageData) => {
      const credits = await removal(p)
      ask({
        title: t('cancel'), ok: t('cancel'), danger: true, done: t('cancelDone'), intro: <>{t('cancelIntro')}{credits}<LabWorkLeft planId={p.id} /></>,
        fields: [reason(), {
          kind: 'select', name: 'doneBy', label: t('cancelBy'), value: p.personId, optional: true,
          options: [{ value: p.personId, label: t('by.patient') }, { value: p.doctorUserId, label: t('by.doctor') }, { value: 'manager', label: t('by.manager') }],
        }],
        submit: (v) => send(`/plans/${p.id}/cancel`, { ...v, doneBy: v['doneBy'] === 'manager' ? undefined : v['doneBy'] }),
      })
    },
    discount: (p: PlanPageData) => ask({
      title: t('discountTitle'), ok: t('discountOk'), done: t('discountDone'), intro: t('discountIntro'),
      fields: [
        { kind: 'number', name: 'percent', label: t('percent'), half: true, min: 0, decimals: 2, value: p.discount?.percent },
        { kind: 'date', name: 'expiresOn', label: t('until'), half: true, value: p.discount?.expiresOn ?? `${todayHere().slice(0, 4)}-12-31` },
        { ...reason(), value: p.discount?.reason } as Field, doctor(p, t('proposedBy')),
      ],
      submit: (v) => send(`/plans/${p.id}/discount`, v),
    }),

    accept: (p: PlanPageData, items: readonly PlanItem[]) => ask({
      title: items.length > 1 ? t('acceptTitle', { n: items.length }) : t('accept'), ok: t('acceptOk'), done: p.status === 'Active' ? t('recorded') : t('startDone'),
      intro: items.map((i) => <div key={i.id}>{itemName(i)}</div>), fields: [justify(p, items.some((i) => i.isSpecial)), note, { kind: 'fixed', role: 'Patient', person: p.patientName }],
      submit: (v) => send(`/plans/${p.id}/acceptances`, { ...v, procedureIds: items.map((i) => i.id), doneBy: p.personId }),
    }),
    decline: (p: PlanPageData, i: PlanItem) => ask({
      title: t('decline'), ok: t('declineOk'), done: t('recorded'), intro: itemName(i),
      fields: [reason(t('declineReason')), { kind: 'check', name: 'riskExplained', label: t('risk') }, { kind: 'fixed', role: 'Patient', person: p.patientName }],
      submit: (v) => decide(i, 'Declined', { reason: v['reason'], riskExplained: v['riskExplained'] === true, doneBy: p.personId }),
    }),
    repropose: (p: PlanPageData, i: PlanItem) => ask({
      title: t('repropose'), ok: t('repropose'), done: t('reproposeDone'), intro: itemName(i), fields: [note, doctor(p)], submit: (v) => decide(i, 'Proposed', v),
    }),
    /** The same service for the condition as it stands: a new item, so the patient is asked again. */
    move: (p: PlanPageData, i: PlanItem, title: string, why: string) => ask({
      title, ok: title, done: t('moveDone'), intro: t('moveIntro', { item: itemName(i) }), fields: [], submit: () => send(`/procedures/${i.id}/moves`, { reason: why, doneBy: p.doctorUserId }),
    }),
    /** "Xoá": the item leaves the plan for good, and the history keeps it. `swap`: the condition another service is chosen for next, on the record, or where `next` leads. */
    remove: async (p: PlanPageData, i: PlanItem, chart: PatientChart, swap?: ChartFinding, next?: () => void) => {
      const credits = await removal(p, i)
      const waits = waitsAgain(chart, i.id).join(', ')
      const [mistake, another, patient] = [t('why.mistake'), t('why.another'), t('why.patient')]
      ask({
        title: t('deleteTitle'), ok: t('delete'), danger: true, done: t('deleteDone'),
        intro: <><b>{itemName(i)}</b><p className="k-sub" style={{ margin: '6px 0 0' }}>{swap !== undefined ? t('deleteSwap', { code: swap.toothCode }) : waits === '' ? t('deleteAgain') : t('deleteWaits', { codes: waits })}</p>{credits}</>,
        fields: [
          { kind: 'quick', name: 'reason', label: d('dialog.reason'), options: [mistake, another, patient], value: swap === undefined ? undefined : another },
          { kind: 'select', name: 'doneBy', label: t('cancelBy'), value: p.doctorUserId, optional: true, options: [{ value: p.doctorUserId, label: t('by.doctor') }, { value: p.personId, label: t('by.patient') }] },
        ],
        onChange: (changed, _, set) => {
          if ([mistake, another, patient].includes(String(changed['reason']))) set({ doneBy: changed['reason'] === patient ? p.personId : p.doctorUserId })
        },
        submit: (v) => decide(i, 'Skipped', v),
        then: () => { if (next !== undefined) next(); else if (swap !== undefined) void navigate(`/plans/${p.id}/record/${swap.toothCode}`, { state: { addFor: swap.id } }) },
      })
    },
    book: (p: PlanPageData, i: PlanItem) => void book({
      procedureId: i.id, personId: p.personId, patient: p.patientName, doctorId: p.doctorId, minutes: i.isSpecial ? 90 : 60, ask: justify(p, i.isSpecial),
      about: itemName(i) + (i.plannedSessions > 1 ? ` (${t('nthSession', { n: i.sessionsDone + 1 })})` : ''),
    }),
    unbook: (i: PlanItem) => ask({
      title: t('unbook'), ok: t('unbook'), done: t('unbookDone'), intro: itemName(i), fields: [reason(), { kind: 'who', role: 'Receptionist', name: 'doneBy' }], submit: (v) => decide(i, 'Accepted', v),
    }),
    startWork: (p: PlanPageData, i: PlanItem) => ask({
      title: t('startWork'), ok: t('startWorkOk'), done: t('startWorkDone'), intro: itemName(i), fields: [justify(p, i.isSpecial), performer(i.nextVisit?.doctorId ?? p.doctorId), helper()], submit: (v) => send(`/procedures/${i.id}/sessions`, byPerformer(v)),
    }),
    /** The last one also asks which conditions are over: `chart` is of the record in use, with the work of every plan. */
    session: (p: PlanPageData, i: PlanItem, chart: PatientChart) => {
      const n = i.sessionsDone + 1
      const endings = n >= i.plannedSessions ? endingsOf(chart, [i.id]) : []
      const price = !seesMoney || i.priceVnd === null || i.isFree || p.paymentMode === 'Upfront' ? null : Math.round(i.priceVnd / i.plannedSessions)
      ask({
        title: i.plannedSessions > 1 ? t('session', { n, total: i.plannedSessions }) : t('result'), ok: n >= i.plannedSessions ? t('sessionLast') : t('sessionSave'), done: t('sessionDone'),
        intro: price === null ? itemName(i) : `${itemName(i)}. ${t('quote', { amount: money(price) })}`,
        fields: [justify(p, i.isSpecial && i.openSession === null), { kind: 'area', name: 'progressNote', label: t('whatDone') },
          endings.length > 0 && { kind: 'own', name: 'treated', control: <OverTicks endings={endings} />, value: overAtFirst(endings) }, performer(i.openSession?.performedBy ?? p.doctorId), helper(i.openSession?.assistantId)],
        // Left empty, nobody helped, whoever the session was opened with.
        submit: (v) => send(`/procedures/${i.id}/session-records`, { ...byPerformer(v), treated: list(v['treated']), assistantId: v['assistantId'] ?? null, sessionsDone: i.sessionsDone }),
      })
    },
  }
}

