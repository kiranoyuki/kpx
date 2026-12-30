/** What can be recorded about work at a labo. Each opens the entry dialog and posts one command. */

import { read, send, type PatientEntry, type PlanEntry, type PlanPageData } from '../../shared/desk/api'
import { list, text, useAsk, type Field, type Values } from '../../shared/desk/entry'
import { dayOf, todayHere } from '../../shared/desk/format'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import { isLive } from '../planning/openPlan'
import { isOpenOrder, lastTrip, mayCost, type Lab, type LabOrder, type VisitAhead } from './api'
import { labMessages } from './messages'
import { useLabWords } from './useLabWords'

/** What the list of labos holds for one that is not in it yet. */
const NEW = 'new'
const DONE = ['Completed', 'Declined', 'Skipped']
const AGAIN = ['TryIn', 'LabFault', 'ClinicFault'] as const
/** What was typed, with the labo said the one way the API takes it. */
const withLab = ({ labId, ...v }: Values) => ({ ...v, ...(labId === NEW ? {} : { labId }) })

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

  /** The services of a plan to choose from; `only`, when there is no choice to make. */
  const toSend = ({ plan, orders }: { plan: PlanPageData; orders: readonly LabOrder[] }): { field: Field; only: string | undefined } => {
    const options = plan.procedures.filter((i) => !DONE.includes(i.status)).map((i) => {
      const at = orders.find((o) => isOpenOrder(o) && o.items.some((x) => x.id === i.id))
      return { value: i.id, label: words.itemsWords([i]), ...(at === undefined ? {} : { disabled: true, note: t('alreadyAt', { lab: at.lab.name }) }) }
    })
    const free = options.filter((i) => i.disabled !== true)
    const only = free.length === 1 ? free[0]?.value : undefined
    return { only, field: { kind: 'boxes', name: 'procedureIds', label: t('services'), options, value: only, hint: options.length === 0 ? t('noServices') : undefined, warns: true } }
  }
  const visitsOf = async (personId: string) => (await read<{ visits: VisitAhead[] }>(`/patients/${personId}/lab-orders`)).visits
  /** The day typed is not before the patient's next visit. One booked for some other service is passed over, as the API does. */
  const clash = (visits: readonly VisitAhead[], v: Values, items: readonly string[]): Field | false => {
    const due = text(v['dueOn'])
    const next = visits.find((x) => x.procedureId === null || items.includes(x.procedureId))
    if (due === undefined || next === undefined || due < next.at.slice(0, 10)) return false
    return { kind: 'node', node: <p className="k-notice" role="status">{t('clash', { visit: `${dayOf(next.at)} ${next.at.slice(11, 16)}`, due: dayOf(due) })}</p> }
  }
  const tripFields = (labs: readonly Lab[], v: Values, visits: readonly VisitAhead[]): (Field | false)[] => [
    ...labFields(labs, text(v['labId'])),
    { kind: 'date', name: 'sentOn', label: t('sentOn'), half: true, value: todayHere(), to: todayHere() },
    { kind: 'date', name: 'dueOn', label: t('dueOn'), half: true, from: text(v['sentOn']) },
    clash(visits, v, list(v['procedureIds'])),
    { kind: 'area', name: 'instructions', label: t('instructions'), optional: true },
    seesMoney && { kind: 'money', name: 'costVnd', label: t('cost'), half: true, optional: true, hint: t('costLater') },
    { kind: 'who', role: 'Assistant', name: 'doneBy', label: t('doneBy') },
  ]
  const sendOne = (planId: string, { procedureIds, ...v }: Values) => send('/lab-orders', { ...withLab(v), planId, procedureIds: list(procedureIds) })

  return {
    /** `orders`: the plan's, so a service already on one is not offered again. */
    send: async (plan: PlanPageData, orders: readonly LabOrder[]) => {
      const [{ labs }, visits] = await Promise.all([read<{ labs: Lab[] }>('/labs'), visitsOf(plan.personId)])
      const items = toSend({ plan, orders })
      ask({
        title: t('send'), ok: t('sendOk'), done: t('sent'), intro: <><b>{plan.patientName}</b>, {plan.title}</>,
        fields: (v) => [items.field, ...tripFields(labs, v, visits)],
        submit: (v) => sendOne(plan.id, v),
      })
    },

    /** From a patient's page, or from the page of every order: whose work it is, then which plan it belongs to. */
    sendFor: async (person?: { id: string; fullName: string }) => {
      const [{ labs }, { patients }] = await Promise.all([read<{ labs: Lab[] }>('/labs'), person === undefined ? read<{ patients: PatientEntry[] }>('/desk/patients') : { patients: [] }])
      let plans: PlanEntry[] | undefined
      let items: ReturnType<typeof toSend> | undefined
      let visits: VisitAhead[] = []
      /** The last thing asked for: an answer about an earlier choice comes too late. */
      let latest: string | undefined
      const choosePlan = async (id: string | undefined, set: (patch: Values) => void) => {
        latest = id
        items = undefined
        set({ planId: id, procedureIds: undefined })
        if (id === undefined) return
        const [plan, { orders }] = await Promise.all([read<PlanPageData>(`/plans/${id}`), read<{ orders: LabOrder[] }>(`/plans/${id}/lab-orders`)])
        if (latest !== id) return
        items = toSend({ plan, orders })
        set({ procedureIds: items.only })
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
          items?.field,
          ...tripFields(labs, v, visits),
        ],
        onChange: (changed, _, set) => {
          const [person, plan] = [text(changed['personId']), text(changed['planId'])]
          if (person !== undefined) void choosePerson(person, set)
          else if (plan !== undefined) void choosePlan(plan, set)
        },
        submit: ({ planId, ...v }) => sendOne(String(planId), v),
      })
    },

    receive: (o: LabOrder) => {
      const trip = lastTrip(o)
      ask({
        title: t('receiveTitle'), ok: t('receiveOk'), done: t('received'),
        intro: <>{about(o)}<br />{t('receiveIntro', { lab: o.lab.name, sent: dayOf(trip.sentOn), due: dayOf(trip.dueOn) })}</>,
        fields: [
          { kind: 'date', name: 'returnedOn', label: t('returnedOn'), half: true, value: todayHere(), from: trip.sentOn, to: todayHere() },
          seesMoney && trip.costVnd === null && { kind: 'money', name: 'costVnd', label: t('cost'), half: true, optional: true, hint: t('costNotYet') },
          { kind: 'who', role: 'Assistant', name: 'doneBy', label: t('receivedBy') },
        ],
        submit: (v) => send(`/lab-orders/${o.id}/receive`, v),
      })
    },

    sendAgain: async (o: LabOrder) => {
      const trip = lastTrip(o)
      const visits = await visitsOf(o.personId)
      ask({
        title: t('againTitle'), ok: t('againOk'), done: t('againDone'), intro: <>{about(o)}<br />{t('againIntro', { lab: o.lab.name, n: o.trips.length })}</>,
        fields: (v) => [
          { kind: 'boxes', one: true, name: 'reason', label: t('againWhy'), options: AGAIN.map((r) => ({ value: r, label: t(`reason.${r}`), note: t(`free.${r}`) })) },
          { kind: 'area', name: 'instructions', label: t('againWhat') },
          { kind: 'date', name: 'sentOn', label: t('sentOn'), half: true, value: todayHere(), from: o.fittedOn ?? trip.returnedOn ?? trip.sentOn, to: todayHere() },
          { kind: 'date', name: 'dueOn', label: t('dueOn'), half: true, from: text(v['sentOn']) },
          clash(visits, v, o.items.map((i) => i.id)),
          seesMoney && v['reason'] === 'ClinicFault' && { kind: 'money', name: 'costVnd', label: t('extraCost'), half: true, optional: true, hint: t('extraHint') },
          { kind: 'who', role: 'Assistant', name: 'doneBy', label: t('doneBy') },
        ],
        submit: (v) => send(`/lab-orders/${o.id}/send-again`, v),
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
          ...priced.map((x) => ({ kind: 'money' as const, name: `cost${String(x.number)}`, label: many ? t('costOfTrip', { n: x.number }) : t('cost'), half: true, optional: true, value: x.costVnd })),
          { kind: 'who', role: 'Assistant', name: 'doneBy' },
        ],
        submit: ({ labId, labName, labPhone, shade, dueOn, doneBy, ...costs }) =>
          send(`/lab-orders/${o.id}/change`, { ...withLab({ labId, labName, labPhone, shade, dueOn, doneBy }), costs: priced.map((x) => ({ number: x.number, costVnd: costs[`cost${String(x.number)}`] })) }),
      })
    },

    saveLab: (lab?: Lab) => ask({
      title: t(lab === undefined ? 'addLab' : 'editLab'), done: t('labSaved'),
      fields: [
        { kind: 'text', name: 'name', label: t('nameOfLab'), half: true, value: lab?.name },
        { kind: 'text', name: 'phone', label: t('labPhone'), half: true, optional: true, value: lab?.phone },
      ],
      submit: (v) => send(lab === undefined ? '/labs' : `/labs/${lab.id}`, v),
    }),
  }
}
