import { send } from '../../shared/desk/api'
import { useAsk, type Field } from '../../shared/desk/entry'
import { useT } from '../../shared/i18n/messages'
import { stockMessages } from './deskMessages'

interface Item { id: string; name: string; unit: string }
interface Details extends Item { category: string; reorderAt: number }

export function useStockForms() {
  const t = useT(stockMessages)
  const ask = useAsk()
  const details = (i?: Details): Field[] => [
    { kind: 'text', name: 'name', label: t('name'), value: i?.name },
    { kind: 'text', name: 'unit', label: t('unit'), half: true, value: i?.unit }, { kind: 'number', name: 'reorderAt', label: t('reorderAt'), half: true, min: 0, value: i?.reorderAt ?? 0 },
    { kind: 'select', name: 'category', label: t('category'), value: i?.category ?? 'Consumable', options: (['Consumable', 'Medication', 'Lab'] as const).map((c) => ({ value: c, label: t(`category.${c}`) })) },
  ]
  return {
    receiveLabel: t('receive'),
    add: () => ask({
      title: t('add'), ok: t('add'), done: t('added'),
      fields: (v) => [
        ...details(),
        { kind: 'check', name: 'withLot', label: t('withLot') },
        // Named as the API names them, so a refusal lands on its field.
        ...(v['withLot'] === true ? [
          { kind: 'number', name: 'firstLot.quantity', label: t('count'), half: true }, { kind: 'date', name: 'firstLot.expiryDate', label: t('expiry'), half: true },
          { kind: 'text', name: 'firstLot.lotNumber', label: t('lotNumber'), half: true }, { kind: 'money', name: 'firstLot.unitCostVnd', label: t('cost'), half: true }, { kind: 'who', role: 'Assistant', name: 'doneBy' },
        ] satisfies Field[] : []),
      ],
      submit: (v) => send('/inventory-items', {
        name: v['name'], unit: v['unit'], reorderAt: v['reorderAt'], category: v['category'],
        ...(v['withLot'] === true ? {
          doneBy: v['doneBy'],
          firstLot: { quantity: v['firstLot.quantity'], expiryDate: v['firstLot.expiryDate'], lotNumber: v['firstLot.lotNumber'], unitCostVnd: v['firstLot.unitCostVnd'] },
        } : {}),
      }),
    }),
    edit: (i: Details) => ask({ title: t('editTitle', { name: i.name }), ok: t('save'), done: t('saved'), fields: details(i), submit: (v) => send(`/inventory-items/${i.id}`, v) }),
    receive: (i: Item) => ask({
      title: t('receiveTitle', { name: i.name }), ok: t('receive'), done: t('received'),
      fields: [
        { kind: 'number', name: 'quantity', label: t('quantity', { unit: i.unit }), half: true }, { kind: 'date', name: 'expiryDate', label: t('expiry'), half: true },
        { kind: 'text', name: 'lotNumber', label: t('lotNumber'), half: true }, { kind: 'money', name: 'unitCostVnd', label: t('cost'), half: true }, { kind: 'who', role: 'Assistant', name: 'doneBy' },
      ],
      submit: (v) => send(`/inventory-items/${i.id}/batches`, v),
    }),
    use: (i: Item) => ask({
      title: t('useTitle', { name: i.name }), ok: t('use'), done: t('used'), intro: t('useIntro'),
      fields: [{ kind: 'number', name: 'quantity', label: t('quantity', { unit: i.unit }), half: true }, { kind: 'text', name: 'notes', label: t('forWhom'), half: true, optional: true }, { kind: 'who', role: 'Assistant', name: 'doneBy' }],
      submit: (v) => send(`/inventory-items/${i.id}/consumptions`, v),
    }),
  }
}
