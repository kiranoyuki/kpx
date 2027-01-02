/** What can be recorded about work at a labo. Each opens the entry dialog and posts one command. */

import { read, send, type PatientEntry, type PlanEntry, type PlanPageData } from '../../shared/desk/api'
import { text, useAsk, type Field, type Values } from '../../shared/desk/entry'
import { dayOf, todayHere } from '../../shared/desk/format'
import { useT } from '../../shared/i18n/messages'
import { isLive } from '../planning/openPlan'
import { isOpenOrder, lastTrip, mayCost, type GivenPrice, type Lab, type LabOrder, type LabPriceList, type LabTrip, type LastPrices, type VisitAhead } from './api'
import { ItemBoxes } from './ItemBoxes'
import { givenOf, linesOf, readChosen, writeChosen, type Chosen, type ItemLine, type ServiceLine } from './itemLines'
import { labMessages } from './messages'
import { useLabWords } from './useLabWords'

/** What the list of labos holds for one that is not in it yet. */
const NEW = 'new'
const DONE = ['Completed', 'Declined', 'Skipped']
const AGAIN = ['TryIn', 'LabFault', 'ClinicFault'] as const
/** What was typed, with the labo said the one way the API takes it. */
const withLab = ({ labId, ...v }: Values) => ({ ...v, ...(labId === NEW ? {} : { labId }) })

/** What a labo asks for a mistake of the clinic is one amount for each service, without items. */
const mayName = (trip: LabTrip) => trip.reason === 'First'

/** What can go to a labo from one plan. */
interface ToSend {
  servicesAt: (labId: string | undefined) => ServiceLine[]
  only: string | undefined
}
const labsNow = async () => (await read<{ labs: LabPriceList[] }>('/labs/products')).labs
const listAt = (labs: readonly LabPriceList[], labId: string | undefined) => labs.find((l) => l.id === labId)

export function useLabForms() {
  const t = useT(labMessages)
  const ask = useAsk()
  const words = useLabWords()

  /** The labos there are, or the name of a new one. */
  const labFields = (labs: readonly Lab[], chosen: string | undefined, now?: LabOrder): Field[] => [
    { kind: 'select', name: 'labId', label: t('lab'), half: true, blank: t('chooseLab'), value: now?.lab.id ?? (labs.length === 0 ? NEW : undefined), options: [...[...(now === undefined || labs.some((l) => l.id === now.lab.id) ? [] : [now.lab]), ...labs].map((l) => ({ value: l.id, label: l.name })), { value: NEW, label: t('newLab') }] },
    { kind: 'text', name: 'shade', label: t('shadeField'), half: true, optional: true, value: now?.shade },
    ...(chosen === NEW ? [
      { kind: 'text', name: 'labName', label: t('labName'), half: true } as const,
      { kind: 'text', name: 'labPhone', label: t('labPhone'), half: true, optional: true } as const,
    ] : []),
  ]
  const about = (o: LabOrder) => <><b>{o.patient}</b>, {o.plan}: {words.work(o)}</>
  const cancel = (o: LabOrder) => ask({
    title: t('cancelTitle'), ok: t('cancel'), danger: true, done: t('cancelled'), intro: about(o),
    fields: [{ kind: 'area', name: 'reason', label: t('cancelWhy') }],
    submit: (v) => send(`/lab-orders/${o.id}/cancel`, v),
  })

  /** The services of a plan to choose from, with what a labo asked for each last time; `only`, when there is no choice to make. */
  const toSend = async (plan: PlanPageData, orders: readonly LabOrder[]): Promise<ToSend> => {
    const { services } = await read<LastPrices>(`/plans/${plan.id}/lab-prices`)
    const servicesAt = (labId: string | undefined): ServiceLine[] => plan.procedures.filter((i) => !DONE.includes(i.status)).map((i) => {
      const at = orders.find((o) => isOpenOrder(o) && o.items.some((x) => x.id === i.id))
      const known = services.find((s) => s.procedureId === i.id)
      return { ...words.line(i, known?.units ?? 1), note: at && t('alreadyAt', { lab: at.lab.name }), last: known?.last.find((p) => p.labId === labId) }
    })
    const [first, ...others] = servicesAt(undefined).filter((s) => s.note === undefined)
    return { servicesAt, only: first !== undefined && others.length === 0 ? writeChosen({ on: [[first.id, null]] }) : undefined }
  }
  const boxes = ({ servicesAt, only }: ToSend, labs: readonly LabPriceList[], v: Values): Field => {
    const labId = text(v['labId'])
    const services = servicesAt(labId)
    const lab = labId === NEW ? { id: NEW, name: text(v['labName']) ?? t('thisLab'), products: [] } : listAt(labs, labId)
    return { kind: 'own', name: 'procedureIds', label: t('servicesAndPrices'), required: true, value: only, control: <ItemBoxes label={t('servicesAndPrices')} services={services} lab={lab} pick />, hint: services.length === 0 ? t('noServices') : undefined, warns: true }
  }
  /** What is written of a trip, to be put right; `fill`: a price not known yet may come from the labo's list. */
  const written = (o: LabOrder, trip: LabTrip, { fill = false, of = o.items }: { fill?: boolean; of?: LabOrder['items'] } = {}): Required<Pick<Chosen, 'on'>> & { services: ServiceLine[]; value: string } => {
    const linesIn = (id: string) => trip.prices.filter((p) => p.procedureId === id)
    const on = of.map((i): [string, ItemLine[]] => [i.id, linesIn(i.id).map((p) => ({ item: p.item, unit: p.unit, units: p.units, ...(fill && p.priceVnd === null ? {} : { price: p.priceVnd }) }))])
    return { services: of.map((i) => words.line(i, linesIn(i.id)[0]?.units ?? 1)), on, value: writeChosen({ lab: o.lab.id, on }) }
  }
  /** Everything typed for these services, as the API takes it. */
  const typedFor = (services: readonly ServiceLine[], typed: Values[string], lab: LabPriceList | undefined, writtenFor?: string): GivenPrice[] =>
    services.flatMap((s) => givenOf(s, linesOf(s, readChosen(typed), writtenFor ?? lab?.id, lab?.products ?? []), lab?.products ?? []))
  const visitsOf = async (personId: string) => (await read<{ visits: VisitAhead[] }>(`/patients/${personId}/lab-orders`)).visits
  /** The day typed is not before the patient's next visit. One booked for some other service is passed over, as the API does. */
  const clash = (visits: readonly VisitAhead[], v: Values, items: readonly string[]): Field | false => {
    const due = text(v['dueOn'])
    const next = visits.find((x) => x.procedureId === null || items.includes(x.procedureId))
    if (due === undefined || next === undefined || due < next.at.slice(0, 10)) return false
    return { kind: 'node', node: <p className="k-notice" role="status">{t('clash', { visit: `${dayOf(next.at)} ${next.at.slice(11, 16)}`, due: dayOf(due) })}</p> }
  }
  /** The labo stands before the services: what it asked last time depends on it. */
  const tripFields = (labs: readonly LabPriceList[], v: Values, visits: readonly VisitAhead[], items: ToSend | undefined): (Field | undefined | false)[] => [
    ...labFields(labs, text(v['labId'])),
    items && boxes(items, labs, v),
    { kind: 'date', name: 'sentOn', label: t('sentOn'), half: true, value: todayHere(), to: todayHere() },
    { kind: 'date', name: 'dueOn', label: t('dueOn'), half: true, from: text(v['sentOn']) },
    clash(visits, v, readChosen(v['procedureIds']).on.map(([id]) => id)),
    { kind: 'area', name: 'instructions', label: t('instructions'), optional: true },
    { kind: 'who', role: 'Assistant', name: 'doneBy', label: t('doneBy') },
  ]
  const sendOne = (planId: string, items: ToSend | undefined, labs: readonly LabPriceList[], { procedureIds, ...v }: Values) => {
    const ids = readChosen(procedureIds).on.map(([id]) => id)
    const labId = text(v['labId'])
    const services = items?.servicesAt(labId).filter((s) => ids.includes(s.id)) ?? []
    return send('/lab-orders', { ...withLab(v), planId, procedureIds: ids, prices: typedFor(services, procedureIds, listAt(labs, labId), labId) })
  }

  return {
    /** `orders`: the plan's, so a service already on one is not offered again. */
    send: async (plan: PlanPageData, orders: readonly LabOrder[]) => {
      const [labs, visits, items] = await Promise.all([labsNow(), visitsOf(plan.personId), toSend(plan, orders)])
      ask({
        title: t('send'), ok: t('sendOk'), wide: true, done: t('sent'), intro: <><b>{plan.patientName}</b>, {plan.title}</>,
        fields: (v) => tripFields(labs, v, visits, items),
        submit: (v) => sendOne(plan.id, items, labs, v),
      })
    },

    /** From a patient's page, or from the page of every order: whose work it is, then which plan it belongs to. */
    sendFor: async (person?: { id: string; fullName: string }) => {
      const [labs, { patients }] = await Promise.all([labsNow(), person === undefined ? read<{ patients: PatientEntry[] }>('/desk/patients') : { patients: [] }])
      let plans: PlanEntry[] | undefined
      let items: ToSend | undefined
      let visits: VisitAhead[] = []
      /** The last thing asked for: an answer about an earlier choice comes too late. */
      let latest: string | undefined
      const choosePlan = async (id: string | undefined, set: (patch: Values) => void) => {
        latest = id
        items = undefined
        set({ planId: id, procedureIds: undefined })
        if (id === undefined) return
        const [plan, { orders }] = await Promise.all([read<PlanPageData>(`/plans/${id}`), read<{ orders: LabOrder[] }>(`/plans/${id}/lab-orders`)])
        const found = await toSend(plan, orders)
        if (latest !== id) return
        items = found
        set({ procedureIds: found.only })
      }
      const choosePerson = async (id: string, set: (patch: Values) => void) => {
        latest = id
        plans = undefined
        items = undefined
        visits = []
        set({ planId: undefined, procedureIds: undefined })
        const [{ plans: every }, ahead] = await Promise.all([read<{ plans: PlanEntry[] }>(`/patients/${id}/plans`), visitsOf(id)])
        if (latest !== id) return
        const all = every.filter(isLive)
        plans = all
        visits = ahead
        await choosePlan(all.length === 1 ? all[0]?.id : undefined, set)
      }
      if (person !== undefined) await choosePerson(person.id, () => undefined)
      ask({
        title: t('send'), ok: t('sendOk'), wide: true, done: t('sent'), intro: person && <b>{person.fullName}</b>,
        fields: (v) => [
          person === undefined && { kind: 'select', name: 'personId', label: t('patient'), blank: t('choosePatient'), options: patients.map((p) => ({ value: p.id, label: `${p.fullName}, ${p.phone}` })) },
          (person !== undefined || text(v['personId']) !== undefined) && { kind: 'select', name: 'planId', label: t('plan'), blank: t('choosePlan'), value: plans?.length === 1 ? plans[0]?.id : undefined, options: (plans ?? []).map((p) => ({ value: p.id, label: p.title })), hint: plans?.length === 0 ? t('noPlan') : undefined, warns: true },
          ...tripFields(labs, v, visits, items),
        ],
        onChange: (changed, _, set) => {
          const [person, plan] = [text(changed['personId']), text(changed['planId'])]
          if (person !== undefined) void choosePerson(person, set)
          else if (plan !== undefined) void choosePlan(plan, set)
        },
        submit: ({ planId, ...v }) => sendOne(String(planId), items, labs, v),
      })
    },

    receive: async (o: LabOrder) => {
      const trip = lastTrip(o)
      const unknown = o.items.filter((i) => trip.prices.some((p) => p.procedureId === i.id && p.priceVnd === null))
      const lab = unknown.length === 0 ? undefined : listAt(await labsNow(), o.lab.id)
      const { services, value } = written(o, trip, { fill: true, of: unknown })
      ask({
        title: t('receiveTitle'), ok: t('receiveOk'), wide: true, done: t('received'),
        intro: <>{about(o)}<br />{t('receiveIntro', { lab: o.lab.name, sent: dayOf(trip.sentOn), due: dayOf(trip.dueOn) })}</>,
        fields: [
          { kind: 'date', name: 'returnedOn', label: t('returnedOn'), half: true, value: todayHere(), from: trip.sentOn, to: todayHere() },
          unknown.length > 0 && { kind: 'own', name: 'prices', label: t('priceNotYet'), value, control: <ItemBoxes label={t('priceNotYet')} services={services} lab={lab} writtenFor={o.lab.id} bare={!mayName(trip)} /> },
          { kind: 'who', role: 'Assistant', name: 'doneBy', label: t('receivedBy') },
        ],
        submit: ({ prices, ...v }) => send(`/lab-orders/${o.id}/receive`, { ...v, prices: typedFor(services, prices, lab, o.lab.id) }),
      })
    },

    sendAgain: async (o: LabOrder) => {
      const trip = lastTrip(o)
      const visits = await visitsOf(o.personId)
      // One amount for each service: a labo may ask for part of a bridge.
      const extra = o.items.map((i) => words.line(i, 1))
      ask({
        title: t('againTitle'), ok: t('againOk'), done: t('againDone'), intro: <>{about(o)}<br />{t('againIntro', { lab: o.lab.name, n: o.trips.length })}</>,
        fields: (v) => [
          { kind: 'boxes', one: true, name: 'reason', label: t('againWhy'), options: AGAIN.map((r) => ({ value: r, label: t(`reason.${r}`), note: t(`free.${r}`) })) },
          { kind: 'area', name: 'instructions', label: t('againWhat') },
          { kind: 'date', name: 'sentOn', label: t('sentOn'), half: true, value: todayHere(), from: o.fittedOn ?? trip.returnedOn ?? trip.sentOn, to: todayHere() },
          { kind: 'date', name: 'dueOn', label: t('dueOn'), half: true, from: text(v['sentOn']) },
          clash(visits, v, o.items.map((i) => i.id)),
          v['reason'] === 'ClinicFault' && { kind: 'own', name: 'prices', label: t('extraCost'), hint: t('extraHint'), control: <ItemBoxes label={t('extraCost')} services={extra} bare /> },
          { kind: 'who', role: 'Assistant', name: 'doneBy', label: t('doneBy') },
        ],
        submit: ({ prices, ...v }) => send(`/lab-orders/${o.id}/send-again`, { ...v, prices: v['reason'] === 'ClinicFault' ? typedFor(extra, prices, undefined) : [] }),
      })
    },

    /** Asked for, not one press: work recorded as fitted by a slip would leave the list of open orders. */
    fit: (o: LabOrder) => ask({
      title: t('fitTitle'), ok: t('fitOk'), done: t('fitted'), intro: about(o),
      fields: [
        { kind: 'date', name: 'fittedOn', label: t('fittedOn'), half: true, value: todayHere(), from: lastTrip(o).returnedOn ?? undefined, to: todayHere() },
        { kind: 'who', role: 'Doctor', name: 'doneBy', label: t('fittedBy'), value: o.doctorUserId },
      ],
      submit: (v) => send(`/lab-orders/${o.id}/fit`, v),
    }),

    change: async (o: LabOrder) => {
      const labs = await labsNow()
      const trip = lastTrip(o)
      const many = o.trips.length > 1
      const priced = o.trips.filter(mayCost).map((x) => ({ ...written(o, x), trip: x, name: `prices${String(x.number)}`, label: t(mayName(x) ? 'labPrice' : 'extraCost') + (many ? `, ${t('onTrip', { n: x.number }).toLowerCase()}` : '') }))
      ask({
        title: t('changeTitle'), done: t('changed'), wide: true, intro: about(o), others: [{ label: t('cancel'), run: () => cancel(o) }],
        fields: (v) => [
          ...labFields(labs, text(v['labId']), o),
          { kind: 'date', name: 'dueOn', label: t('dueOn'), half: true, value: trip.dueOn, from: trip.sentOn, hint: many ? t('onTrip', { n: trip.number }) : undefined },
          ...priced.map(({ name, label, services, value, trip: x }): Field => ({ kind: 'own', name, label, value, control: <ItemBoxes label={label} services={services} lab={listAt(labs, text(v['labId']))} writtenFor={o.lab.id} bare={!mayName(x)} /> })),
          { kind: 'who', role: 'Assistant', name: 'doneBy' },
        ],
        submit: ({ labId, labName, labPhone, shade, dueOn, doneBy, ...typed }) => send(`/lab-orders/${o.id}/change`, {
          ...withLab({ labId, labName, labPhone, shade, dueOn, doneBy }),
          prices: priced.flatMap((x) => typedFor(x.services, typed[x.name], listAt(labs, text(labId)), o.lab.id).map((p) => ({ number: x.trip.number, ...p }))),
        }),
      })
    },

    /** `then`: with the labo's id, once it is saved. */
    saveLab: (lab?: Lab, then?: (id: string) => void) => ask({
      title: t(lab === undefined ? 'addLab' : 'editLab'), done: t('labSaved'),
      fields: [
        { kind: 'text', name: 'name', label: t('nameOfLab'), half: true, value: lab?.name },
        { kind: 'text', name: 'phone', label: t('labPhone'), half: true, optional: true, value: lab?.phone },
      ],
      submit: (v) => send(lab === undefined ? '/labs' : `/labs/${lab.id}`, v),
      then: (saved) => then?.((saved as { id: string }).id),
    }),
  }
}
