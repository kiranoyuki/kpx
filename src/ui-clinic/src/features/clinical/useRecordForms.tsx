/** What the manager can enter on a clinical record besides a condition: a mistake, a corrected note, material used. */

import { read, send, usePeople } from '../../shared/desk/api'
import { useAsk } from '../../shared/desk/entry'
import { useItemWords } from '../../shared/desk/useItemWords'
import { useServiceName } from '../../shared/desk/useServiceName'
import { useT } from '../../shared/i18n/messages'
import type { ChartFinding, ChartProcedure, ChartSession, PatientChart } from './api'
import { recordMessages } from './recordMessages'
import { useFindingWords } from './useFindingWords'

export function useRecordForms(chart: PatientChart) {
  const t = useT(recordMessages)
  const ask = useAsk()
  const people = usePeople()
  const words = useFindingWords()
  const nameOf = useServiceName()
  const where = useItemWords()

  const itemName = (p: ChartProcedure): string => [nameOf(p.service, p.serviceVi), p.material, ...where({ ...p, teeth: [] })].filter(Boolean).join(', ')
  /** With its teeth, as the plan writes it: for where the tooth is not already said. */
  const fullName = (p: ChartProcedure): string =>
    [nameOf(p.service, p.serviceVi), p.material, ...where({ ...p, teeth: chart.procedureTeeth.filter((x) => x.procedureId === p.id) })].filter(Boolean).join(', ')

  return {
    itemName,
    fullName,

    mistake: (f: ChartFinding) => ask({
      title: t('mistakeTitle'), ok: t('mistakeTitle'), danger: true, done: t('mistakeDone'), intro: t('mistakeIntro', { what: words.onTooth(f) }),
      fields: [{ kind: 'area', name: 'reason', label: t('mistakeReason'), optional: true }, { kind: 'who', role: 'Doctor', name: 'doneBy' }],
      submit: (v) => send(`/findings/${f.id}/entered-in-error`, v),
    }),

    note: (p: ChartProcedure, s: ChartSession) => ask({
      title: t('noteTitle'), ok: t('noteOk'), done: t('noteDone'), intro: t('noteIntro', { what: fullName(p) }),
      fields: [
        { kind: 'area', name: 'progressNote', label: t('whatDone'), value: s.progressNote }, { kind: 'area', name: 'reason', label: t('whyNote') },
        { kind: 'who', role: 'Doctor', name: 'doneBy', value: people.find((x) => x.staffId === s.performedBy)?.userId },
      ],
      submit: (v) => send(`/sessions/${s.id}/corrections`, v),
    }),

    material: async (p: ChartProcedure) => {
      const { items } = await read<{ items: Array<{ id: string; name: string; unit: string; onHand: number }> }>('/inventory')
      ask({
        title: t('materialTitle'), ok: t('materialOk'), done: t('materialDone'), intro: t('materialIntro', { what: fullName(p) }),
        fields: [
          { kind: 'select', name: 'itemId', label: t('material'), options: items.filter((i) => i.onHand > 0).map((i) => ({ value: i.id, label: t('left', { name: i.name, n: i.onHand, unit: i.unit }) })) },
          { kind: 'number', name: 'quantity', label: t('quantity'), value: 1, half: true }, { kind: 'who', role: 'Assistant', name: 'doneBy' },
        ],
        submit: ({ itemId, ...v }) => send(`/inventory-items/${String(itemId)}/consumptions`, { ...v, procedureId: p.id }),
      })
    },
  }
}
