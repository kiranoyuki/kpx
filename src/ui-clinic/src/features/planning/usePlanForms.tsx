/**
 * Everything the manager can record on a treatment plan. Each opens the entry
 * dialog and posts one command; the API decides what is allowed, and nothing
 * here depends on a role. The people named are bookkeeping (`doneBy`).
 */

import { useNavigate } from 'react-router-dom'

import { read, send, usePatientList, usePeople, type PlanItem, type PlanningOptions, type PlanPageData, type Removal } from '../../shared/desk/api'
import { text, useAsk, type Field, type Values } from '../../shared/desk/entry'
import { money, todayHere } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { useItemWords } from '../../shared/desk/useItemWords'
import { useServiceName } from '../../shared/desk/useServiceName'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import type { ChartFinding, ChartTooth } from '../clinical/api'
import { recordMessages } from '../clinical/recordMessages'
import { useFindingWords } from '../clinical/useFindingWords'
import { useBooking } from '../scheduling/useBooking'
import { planMessages } from './messages'
import { byTooth, onScreen, usualFor } from './pick'

export function usePlanForms() {
  const t = useT(planMessages)
  const d = useT(deskMessages)
  const r = useT(recordMessages)
  const ask = useAsk()
  const navigate = useNavigate()
  const patients = usePatientList().data?.patients ?? []
  const people = usePeople()
  const nameOf = useServiceName()
  const where = useItemWords()
  const book = useBooking()
  const words = useFindingWords()
  const seesMoney = useSeesMoney()

  const itemName = (i: PlanItem): string =>
    [nameOf(i.service, i.serviceVi), i.material, ...where(i)].filter(Boolean).join(', ')
  const userOf = (staffId: Values[string]) => people.find((p) => p.staffId === staffId)?.userId
  /** Work at the chair is entered for whoever did it. */
  const treated = (v: Values): Values => ({ ...v, doneBy: userOf(v['performedBy']) })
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

    create: (personId?: string) => ask({
      title: t('new'), ok: t('createPlan'), done: t('planCreated'),
      fields: [
        { kind: 'select', name: 'personId', label: t('f.patient'), value: personId, blank: d('dialog.choosePatient'), options: patients.map((p) => ({ value: p.id, label: `${p.fullName}, ${p.phone}` })) },
        { kind: 'text', name: 'title', label: t('f.title') },
        { kind: 'select', name: 'paymentMode', label: t('f.payment'), value: 'PerSession', options: (['PerSession', 'Upfront'] as const).map((m) => ({ value: m, label: t(`pay.${m}`) })) },
        { kind: 'area', name: 'notes', label: d('dialog.note'), optional: true },
        { kind: 'who', role: 'Doctor', name: 'doctorId', as: 'staff', label: t('f.leadDoctor') },
      ],
      submit: (v) => send<{ id: string }>('/plans', { ...v, doneBy: userOf(v['doctorId']) }),
      then: (made) => void navigate(`/plans/${(made as { id: string }).id}`),
    }),

    complete: (p: PlanPageData) => ask({
      title: t('complete'), ok: t('completeOk'), done: t('completeDone'), intro: t('completeIntro'), fields: [note, doctor(p)], submit: (v) => send(`/plans/${p.id}/complete`, v),
    }),
    cancel: async (p: PlanPageData) => {
      const credits = await removal(p)
      ask({
        title: t('cancel'), ok: t('cancel'), danger: true, done: t('cancelDone'), intro: <>{t('cancelIntro')}{credits}</>,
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

    /** From the clinical record: an item for one tooth, and the finding it treats. The plan page adds from its chart (`AddItems.tsx`). */
    add: async (p: PlanPageData, tooth: ChartTooth, finding?: ChartFinding) => {
      const { services: listed, materials } = await read<PlanningOptions>('/planning-options')
      const services = listed.filter(onScreen)
      const serviceOf = (v: Values) => services.find((s) => s.id === v['serviceCategoryId'])
      const materialsOf = (v: Values) => materials.filter((m) => m.serviceCategoryId === v['serviceCategoryId'])
      const usual = finding === undefined ? undefined : usualFor(services, finding)
      ask({
        title: t('addFor', { code: tooth.code }), ok: t('addOk'), done: t('addDone'),
        ...(finding === undefined ? {} : { intro: `${t('treats', { what: words.onTooth(finding) })}${usual === undefined ? '' : ` ${t('usual')}`}` }),
        fields: (v) => {
          const service = serviceOf(v)
          const offered = materialsOf(v)
          const unit = (offered.length > 0 ? offered.find((m) => m.id === v['materialOptionId'])?.unitPriceVnd : service?.unitPriceVnd) ?? null
          const bySurface = service?.pricingBasis === 'PerSurface'
          const n = bySurface ? Math.max(text(v['surfaces'])?.length ?? 0, 1) : 1
          return [
            { kind: 'select', name: 'serviceCategoryId', label: t('service'), blank: t('service'), value: usual?.id, options: services.filter(byTooth).map((s) => { const name = nameOf(s.name, s.nameVi); return { value: s.id, label: s.isSpecial ? t('specialMark', { name }) : name } }) },
            offered.length > 0 && { kind: 'select', name: 'materialOptionId', label: t('material'), optional: !service?.requiresMaterialChoice, value: service?.requiresMaterialChoice === true ? offered[0]?.id : undefined, options: offered.map((m) => ({ value: m.id, label: m.unitPriceVnd === null || !seesMoney ? m.name : `${m.name}, ${money(m.unitPriceVnd)}` })) },
            bySurface && { kind: 'letters', name: 'surfaces', label: t('surfaces'), value: finding?.surfaces, options: [...tooth.validSurfaces].map((s) => ({ value: s, label: r.value('surface', s) })) },
            { kind: 'number', name: 'plannedSessions', label: t('plannedSessions'), value: 1, half: true },
            seesMoney && unit !== null && { kind: 'node', node: <output className="k-sub">{n > 1 ? t('quoteMany', { amount: money(unit * n), n, unit: money(unit) }) : t('quote', { amount: money(unit) })}</output> },
            justify(p, service?.isSpecial === true),
            note, doctor(p, t('proposedBy')),
          ]
        },
        onChange: (changed, v, set) => {
          if ('serviceCategoryId' in changed) set({ materialOptionId: serviceOf(v)?.requiresMaterialChoice === true ? materialsOf(v)[0]?.id : undefined })
        },
        submit: ({ surfaces, note: doctorNote, ...v }) => send(`/plans/${p.id}/procedures`, { ...v, doctorNote, teeth: [{ toothCode: tooth.code, surfaces, addressesConditionId: finding?.id }] }),
      })
    },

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
    skip: async (p: PlanPageData, i: PlanItem, then?: () => void) => {
      const credits = await removal(p, i)
      ask({
        title: t('skipTitle'), ok: t('skip'), danger: true, done: t('skipDone'), intro: <>{t('skipIntro', { item: itemName(i) })}{credits}</>,
        fields: [reason(), { kind: 'select', name: 'doneBy', label: t('cancelBy'), value: p.doctorUserId, optional: true, options: [{ value: p.doctorUserId, label: t('by.doctor') }, { value: p.personId, label: t('by.patient') }] }],
        submit: async (v) => { await decide(i, 'Skipped', v); then?.() },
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
      title: t('startWork'), ok: t('startWorkOk'), done: t('startWorkDone'), intro: itemName(i), fields: [justify(p, i.isSpecial), performer(i.nextVisit?.doctorId ?? p.doctorId), helper()], submit: (v) => send(`/procedures/${i.id}/sessions`, treated(v)),
    }),
    session: (p: PlanPageData, i: PlanItem) => {
      const n = i.sessionsDone + 1
      const price = !seesMoney || i.priceVnd === null || i.isFree || p.paymentMode === 'Upfront' ? null : Math.round(i.priceVnd / i.plannedSessions)
      ask({
        title: i.plannedSessions > 1 ? t('session', { n, total: i.plannedSessions }) : t('result'), ok: n >= i.plannedSessions ? t('sessionLast') : t('sessionSave'), done: t('sessionDone'),
        intro: price === null ? itemName(i) : `${itemName(i)}. ${t('quote', { amount: money(price) })}`,
        fields: [justify(p, i.isSpecial && i.openSession === null), { kind: 'area', name: 'progressNote', label: t('whatDone') }, performer(i.openSession?.performedBy ?? p.doctorId), helper(i.openSession?.assistantId)],
        submit: (v) => send(`/procedures/${i.id}/session-records`, treated(v)),
      })
    },
  }
}

