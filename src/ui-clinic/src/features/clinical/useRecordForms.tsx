/** What the manager can enter on a clinical record: a condition, a mistake, a corrected note, material used. */

import { read, send, usePeople } from '../../shared/desk/api'
import { useAsk } from '../../shared/desk/entry'
import { deskMessages } from '../../shared/desk/messages'
import { useServiceName } from '../../shared/desk/useServiceName'
import { useT } from '../../shared/i18n/messages'
import type { ChartFinding, ChartProcedure, ChartSession, ChartTooth, ClinicalOptions, PatientChart } from './api'
import { recordMessages } from './recordMessages'
import { useFindingWords } from './useFindingWords'

/** The one condition with a depth. */
const DECAY = 'Caries'
const steps = (from: number, before = '') => [0, 1, 2, 3, 4].filter((n) => n >= from).map((n) => ({ value: String(n), label: `${before}${String(n)}` }))

export function useRecordForms(chart: PatientChart) {
  const t = useT(recordMessages)
  const d = useT(deskMessages)
  const ask = useAsk()
  const people = usePeople()
  const words = useFindingWords()
  const nameOf = useServiceName()

  const itemName = (p: ChartProcedure): string => [nameOf(p.service, p.serviceVi), p.material].filter(Boolean).join(', ')
  /** With its teeth, as the plan writes it: for where the tooth is not already said. */
  const fullName = (p: ChartProcedure): string => {
    const teeth = chart.procedureTeeth.filter((x) => x.procedureId === p.id).map((x) => x.toothCode)
    return teeth.length === 0 ? itemName(p) : `${itemName(p)}, #${teeth.join(', ')}`
  }

  return {
    itemName,
    fullName,

    record: (personId: string, tooth: ChartTooth, name: string, { conditionTypes }: ClinicalOptions, doctorUserId?: string) => ask({
      title: t('recordTitle', { code: tooth.code }), ok: t('recordOk'), done: t('recorded'), intro: name,
      fields: (v) => [
        { kind: 'select', name: 'conditionType', label: t('state'), options: conditionTypes.filter((x) => x.offered).map((x) => ({ value: x.value, label: x.name, search: `${x.badge ?? ''} ${x.searchWords ?? ''}` })) },
        conditionTypes.find((x) => x.value === v['conditionType'])?.bySurface === true && {
          kind: 'letters', name: 'surfaces', label: t('surfaces'), optional: true, options: [...tooth.validSurfaces].map((s) => ({ value: s, label: t.value('surface', s) })),
        },
        v['conditionType'] === DECAY && { kind: 'select', name: 'decayLevel', label: t('decayLevel'), optional: true, blank: t('notStated'), options: steps(1, 'S') },
        { kind: 'select', name: 'grade', label: t('grade'), optional: true, blank: t('notStated'), options: steps(0) },
        { kind: 'area', name: 'note', label: d('dialog.note'), optional: true },
        { kind: 'check', name: 'watch', label: t('watch') },
        { kind: 'who', role: 'Doctor', name: 'doneBy', label: t('examinedBy'), value: doctorUserId },
      ],
      submit: ({ watch, doneBy, ...v }) => send(`/patients/${personId}/findings`, { doneBy, findings: [{ ...v, toothCode: tooth.code, status: watch === true ? 'Monitoring' : 'Active' }] }),
    }),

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
