/** What can be recorded about work at a labo. Each opens the entry dialog and posts one command. */

import { read, send, type PlanPageData } from '../../shared/desk/api'
import { list, text, useAsk, type Field } from '../../shared/desk/entry'
import { dayOf, todayHere } from '../../shared/desk/format'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import { isOpenOrder, lastTrip, type Lab, type LabOrder } from './api'
import { labMessages } from './messages'
import { useLabWords } from './useLabWords'

/** What the list of labos holds for one that is not in it yet. */
const NEW = 'new'
const DONE = ['Completed', 'Declined', 'Skipped']

export function useLabForms() {
  const t = useT(labMessages)
  const ask = useAsk()
  const words = useLabWords()
  const seesMoney = useSeesMoney()

  /** The labos there are, or the name of a new one. */
  const labFields = (labs: readonly Lab[], chosen: string | undefined, value?: string): Field[] => [
    { kind: 'select', name: 'labId', label: t('lab'), half: true, blank: t('chooseLab'), value: value ?? (labs.length === 0 ? NEW : undefined), options: [...labs.map((l) => ({ value: l.id, label: l.name })), { value: NEW, label: t('newLab') }] },
    { kind: 'text', name: 'shade', label: t('shadeField'), half: true, optional: true },
    ...(chosen === NEW ? [
      { kind: 'text', name: 'labName', label: t('labName'), half: true } as const,
      { kind: 'text', name: 'labPhone', label: t('labPhone'), half: true, optional: true } as const,
    ] : []),
  ]
  const about = (o: LabOrder) => <><b>{o.patient}</b>, {o.plan}: {words.work(o)}</>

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
          submit: ({ procedureIds, labId, ...v }) => send('/lab-orders', { ...v, planId: plan.id, procedureIds: list(procedureIds), ...(labId === NEW ? {} : { labId }) }),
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
  }
}
