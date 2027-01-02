/** What one entry says, in the language of the screen. */

import type { LedgerEntry } from '../../shared/desk/api'
import { dayOf, money } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { useServiceName } from '../../shared/desk/useServiceName'
import { useT } from '../../shared/i18n/messages'
import { ledgerMessages } from './messages'

export function useEntryWords() {
  const t = useT(ledgerMessages)
  const d = useT(deskMessages)
  const nameOf = useServiceName()
  return (e: LedgerEntry): string => {
    const again = e.kind === 'Plan' && e.event === 'Draft' && e.fromEvent !== null ? 'Plan.back'
      : e.kind === 'Procedure' && e.event === 'Proposed' && e.fromEvent !== null ? 'Procedure.again'
      : e.kind === 'Procedure' && e.event === 'Accepted' && e.fromEvent === 'Scheduled' ? 'Procedure.unbooked'
      : e.kind === 'Session' ? ((e.total ?? 1) > 1 ? 'Session.many' : 'Session.one')
      : e.kind === 'CheckIn' || e.kind === 'CheckOut' ? e.kind
      : e.kind === 'Contact' && !['Reached', 'NoAnswer', 'CallbackRequested'].includes(e.event) ? 'Contact.other'
      : e.kind === 'Lab' && e.event === 'ShadeChanged' && e.detail === null ? 'Lab.noShade'
      : e.kind === 'Lab' && e.event === 'CostChanged' && e.amountVnd === null ? 'Lab.noCost'
      : e.kind === 'Lab' && e.event === 'ItemsChanged' && e.detail === null ? 'Lab.noItems'
      : `${e.kind}.${e.event}`
    const slot = e.kind.startsWith('Appointment') && e.detail !== null ? `${dayOf(e.detail)} ${e.detail.slice(11, 16)}` : e.kind === 'Lab' && e.event === 'DueChanged' ? dayOf(e.detail ?? '') : ''
    const material = e.kind === 'Procedure' || e.kind === 'Session' ? e.detail : null
    return t(again as 'CheckIn', {
      subject: [nameOf(e.subject, e.subjectVi) || t('visit'), material].filter(Boolean).join(', '), detail: e.detail ?? '', slot,
      number: e.number ?? '', total: e.total ?? '', n: Math.abs(e.number ?? 0), unit: e.detail ?? '',
      amount: money(e.amountVnd ?? 0), method: d.value('method', e.detail ?? '').toLowerCase(),
    })
  }
}
