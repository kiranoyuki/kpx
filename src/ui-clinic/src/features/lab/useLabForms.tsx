/** What can be recorded about work at a labo. Each opens the entry dialog and posts one command. */

import { read, send, type PlanPageData } from '../../shared/desk/api'
import { list, text, useAsk, type Field, type Values } from '../../shared/desk/entry'
import { dayOf, todayHere } from '../../shared/desk/format'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import { isOpenOrder, lastTrip, mayCost, type Lab, type LabOrder } from './api'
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

  return {
    /** `orders`: the plan's, so a service already on one is not offered again. */
    send: async (plan: PlanPageData, orders: readonly LabOrder[]) => {
      const { labs } = await read<{ labs: Lab[] }>('/labs')
      const items = plan.procedures.filter((i) => !DONE.includes(i.status)).map((i) => {
        const at = orders.find((o) => isOpenOrder(o) && o.items.some((x) => x.id === i.id))
        return { value: i.id, label: words.itemsWords([i]), ...(at === undefined ? {} : { disabled: true, note: t('alreadyAt', { lab: at.lab.name }) }) }
      })
      const free = items.filter((i) => i.disabled !== true)
      ask({
        title: t('send'), ok: t('sendOk'), done: t('sent'), intro: <><b>{plan.patientName}</b>, {plan.title}</>,
        fields: (v) => [
          items.length === 0 ? { kind: 'node', node: <p className="k-notice" style={{ marginBottom: 14 }}>{t('noServices')}</p> }
            : { kind: 'boxes', name: 'procedureIds', label: t('services'), options: items, value: free.length === 1 ? free[0]?.value : undefined },
          ...labFields(labs, text(v['labId'])),
          { kind: 'date', name: 'sentOn', label: t('sentOn'), half: true, value: todayHere(), to: todayHere() },
          { kind: 'date', name: 'dueOn', label: t('dueOn'), half: true, from: text(v['sentOn']) },
          { kind: 'area', name: 'instructions', label: t('instructions'), optional: true },
          seesMoney && { kind: 'money', name: 'costVnd', label: t('cost'), half: true, optional: true, hint: t('costLater') },
          { kind: 'who', role: 'Assistant', name: 'doneBy', label: t('doneBy') },
        ],
        ...(items.length === 0 ? {} : {
          submit: ({ procedureIds, ...v }) => send('/lab-orders', { ...withLab(v), planId: plan.id, procedureIds: list(procedureIds) }),
        }),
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

    sendAgain: (o: LabOrder) => {
      const trip = lastTrip(o)
      ask({
        title: t('againTitle'), ok: t('againOk'), done: t('againDone'), intro: <>{about(o)}<br />{t('againIntro', { lab: o.lab.name, n: o.trips.length })}</>,
        fields: (v) => [
          { kind: 'boxes', one: true, name: 'reason', label: t('againWhy'), options: AGAIN.map((r) => ({ value: r, label: t(`reason.${r}`), note: t(`free.${r}`) })) },
          { kind: 'area', name: 'instructions', label: t('againWhat') },
          { kind: 'date', name: 'sentOn', label: t('sentOn'), half: true, value: todayHere(), from: o.fittedOn ?? trip.returnedOn ?? trip.sentOn, to: todayHere() },
          { kind: 'date', name: 'dueOn', label: t('dueOn'), half: true, from: text(v['sentOn']) },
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
  }
}
