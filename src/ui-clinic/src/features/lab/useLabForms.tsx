/** What can be recorded about work at a labo. Each opens the entry dialog and posts one command. */

import { read, send, type PatientEntry, type PlanEntry, type PlanPageData } from '../../shared/desk/api'
import { text, useAsk, type Field, type Values } from '../../shared/desk/entry'
import { dayOf, todayHere } from '../../shared/desk/format'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import { isLive } from '../planning/openPlan'
import { isOpenOrder, lastTrip, mayCost, type GivenPrice, type Lab, type LabOrder, type LabTrip, type LastPrices, type VisitAhead } from './api'
import { labMessages } from './messages'
import { PriceBoxes } from './PriceBoxes'
import { pricesOf, readChosen, writeChosen, type PriceLine } from './prices'
import { useLabWords } from './useLabWords'

/** What the list of labos holds for one that is not in it yet. */
const NEW = 'new'
const DONE = ['Completed', 'Declined', 'Skipped']
const AGAIN = ['TryIn', 'LabFault', 'ClinicFault'] as const
/** What was typed, with the labo said the one way the API takes it. */
const withLab = ({ labId, ...v }: Values) => ({ ...v, ...(labId === NEW ? {} : { labId }) })

/** What can go to a labo from one plan. */
interface ToSend {
  linesAt: (labId: string | undefined) => PriceLine[]
  only: string | undefined
}

export function useLabForms() {
  const t = useT(labMessages)
  const ask = useAsk()
  const words = useLabWords()
  const seesMoney = useSeesMoney()

  /** The labos there are, or the name of a new one. */
  const labFields = (labs: readonly Lab[], chosen: string | undefined, now?: LabOrder): Field[] => [
    { kind: 'select', name: 'labId', label: t('lab'), half: true, blank: t('chooseLab'), value: now?.lab.id ?? (labs.length === 0 ? NEW : undefined), options: [...labs.map((l) => ({ value: l.id, label: l.name })), { value: NEW, label: t('newLab') }] },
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
    const linesAt = (labId: string | undefined): PriceLine[] => plan.procedures.filter((i) => !DONE.includes(i.status)).map((i) => {
      const at = orders.find((o) => isOpenOrder(o) && o.items.some((x) => x.id === i.id))
      const known = services.find((s) => s.procedureId === i.id)
      return { ...words.line(i, known?.units ?? 1), note: at && t('alreadyAt', { lab: at.lab.name }), last: known?.last.find((p) => p.labId === labId) }
    })
    const free = linesAt(undefined).filter((l) => l.note === undefined)
    return { linesAt, only: free.length === 1 ? free[0]?.id : undefined }
  }
  const boxes = ({ linesAt, only }: ToSend, v: Values): Field => {
    const lines = linesAt(text(v['labId']))
    const label = t(seesMoney ? 'servicesAndPrices' : 'services')
    return { kind: 'own', name: 'procedureIds', label, required: true, value: only, control: <PriceBoxes label={label} lines={lines} pick priced={seesMoney} />, hint: lines.length === 0 ? t('noServices') : undefined, warns: true }
  }
  /** A price for each service in a trip there is, one box each. */
  const tripPrices = (o: LabOrder, trip: Pick<LabTrip, 'prices'>): PriceLine[] =>
    trip.prices.flatMap((p) => o.items.filter((i) => i.id === p.procedureId).map((i) => words.line(i, p.units)))
  const pricing = (name: string, label: string, lines: readonly PriceLine[], more: { value?: string; hint?: string } = {}): Field =>
    ({ kind: 'own', name, label, control: <PriceBoxes label={label} lines={lines} />, ...more })
  const visitsOf = async (personId: string) => (await read<{ visits: VisitAhead[] }>(`/patients/${personId}/lab-orders`)).visits
  /** The day typed is not before the patient's next visit. One booked for some other service is passed over, as the API does. */
  const clash = (visits: readonly VisitAhead[], v: Values, items: readonly string[]): Field | false => {
    const due = text(v['dueOn'])
    const next = visits.find((x) => x.procedureId === null || items.includes(x.procedureId))
    if (due === undefined || next === undefined || due < next.at.slice(0, 10)) return false
    return { kind: 'node', node: <p className="k-notice" role="status">{t('clash', { visit: `${dayOf(next.at)} ${next.at.slice(11, 16)}`, due: dayOf(due) })}</p> }
  }
  /** The labo stands before the services: what it asked last time depends on it. */
  const tripFields = (labs: readonly Lab[], v: Values, visits: readonly VisitAhead[], items: ToSend | undefined): (Field | undefined | false)[] => [
    ...labFields(labs, text(v['labId'])),
    items && boxes(items, v),
    { kind: 'date', name: 'sentOn', label: t('sentOn'), half: true, value: todayHere(), to: todayHere() },
    { kind: 'date', name: 'dueOn', label: t('dueOn'), half: true, from: text(v['sentOn']) },
    clash(visits, v, [...readChosen(v['procedureIds']).keys()]),
    { kind: 'area', name: 'instructions', label: t('instructions'), optional: true },
    { kind: 'who', role: 'Assistant', name: 'doneBy', label: t('doneBy') },
  ]
  const sendOne = (planId: string, items: ToSend | undefined, { procedureIds, ...v }: Values) => {
    const chosen = readChosen(procedureIds)
    const lines = items?.linesAt(text(v['labId'])).filter((l) => chosen.has(l.id)) ?? []
    return send('/lab-orders', { ...withLab(v), planId, procedureIds: [...chosen.keys()], prices: seesMoney ? pricesOf(lines, chosen) : [] })
  }

  return {
    /** `orders`: the plan's, so a service already on one is not offered again. */
    send: async (plan: PlanPageData, orders: readonly LabOrder[]) => {
      const [{ labs }, visits, items] = await Promise.all([read<{ labs: Lab[] }>('/labs'), visitsOf(plan.personId), toSend(plan, orders)])
      ask({
        title: t('send'), ok: t('sendOk'), done: t('sent'), intro: <><b>{plan.patientName}</b>, {plan.title}</>,
        fields: (v) => tripFields(labs, v, visits, items),
        submit: (v) => sendOne(plan.id, items, v),
      })
    },

    /** From a patient's page, or from the page of every order: whose work it is, then which plan it belongs to. */
    sendFor: async (person?: { id: string; fullName: string }) => {
      const [{ labs }, { patients }] = await Promise.all([read<{ labs: Lab[] }>('/labs'), person === undefined ? read<{ patients: PatientEntry[] }>('/desk/patients') : { patients: [] }])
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
        title: t('send'), ok: t('sendOk'), done: t('sent'), intro: person && <b>{person.fullName}</b>,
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
        submit: ({ planId, ...v }) => sendOne(String(planId), items, v),
      })
    },

    receive: (o: LabOrder) => {
      const trip = lastTrip(o)
      const unknown = tripPrices(o, { prices: trip.prices.filter((p) => p.priceVnd === null) })
      ask({
        title: t('receiveTitle'), ok: t('receiveOk'), done: t('received'),
        intro: <>{about(o)}<br />{t('receiveIntro', { lab: o.lab.name, sent: dayOf(trip.sentOn), due: dayOf(trip.dueOn) })}</>,
        fields: [
          { kind: 'date', name: 'returnedOn', label: t('returnedOn'), half: true, value: todayHere(), from: trip.sentOn, to: todayHere() },
          seesMoney && unknown.length > 0 && pricing('prices', t('priceNotYet'), unknown),
          { kind: 'who', role: 'Assistant', name: 'doneBy', label: t('receivedBy') },
        ],
        submit: ({ prices, ...v }) => send(`/lab-orders/${o.id}/receive`, { ...v, prices: pricesOf(unknown, readChosen(prices)) }),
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
          seesMoney && v['reason'] === 'ClinicFault' && pricing('prices', t('extraCost'), extra, { hint: t('extraHint') }),
          { kind: 'who', role: 'Assistant', name: 'doneBy', label: t('doneBy') },
        ],
        submit: ({ prices, ...v }) => send(`/lab-orders/${o.id}/send-again`, { ...v, prices: v['reason'] === 'ClinicFault' ? pricesOf(extra, readChosen(prices)) : [] }),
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
      const { labs } = await read<{ labs: Lab[] }>('/labs')
      const trip = lastTrip(o)
      const many = o.trips.length > 1
      const priced = seesMoney ? o.trips.filter(mayCost) : []
      ask({
        title: t('changeTitle'), done: t('changed'), intro: about(o), others: [{ label: t('cancel'), run: () => cancel(o) }],
        fields: (v) => [
          ...labFields(labs, text(v['labId']), o),
          { kind: 'date', name: 'dueOn', label: t('dueOn'), half: true, value: trip.dueOn, from: trip.sentOn, hint: many ? t('onTrip', { n: trip.number }) : undefined },
          ...priced.map((x) => pricing(`prices${String(x.number)}`, t(x.reason === 'First' ? 'labPrice' : 'extraCost') + (many ? `, ${t('onTrip', { n: x.number }).toLowerCase()}` : ''), tripPrices(o, x), { value: writeChosen(new Map(x.prices.map((p) => [p.procedureId, p.priceVnd]))) })),
          { kind: 'who', role: 'Assistant', name: 'doneBy' },
        ],
        submit: ({ labId, labName, labPhone, shade, dueOn, doneBy, ...prices }) => {
          const typed = (x: LabTrip): GivenPrice[] => pricesOf(tripPrices(o, x), readChosen(prices[`prices${String(x.number)}`]))
          return send(`/lab-orders/${o.id}/change`, { ...withLab({ labId, labName, labPhone, shade, dueOn, doneBy }), prices: priced.flatMap((x) => typed(x).map((p) => ({ number: x.number, ...p }))) })
        },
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
