import { send } from '../../shared/desk/api'
import { useAsk } from '../../shared/desk/entry'
import { useT } from '../../shared/i18n/messages'
import { stockMessages } from './deskMessages'

interface Item { id: string; name: string; unit: string }

export function useStockForms() {
  const t = useT(stockMessages)
  const ask = useAsk()
  return {
    receiveLabel: t('receive'),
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
