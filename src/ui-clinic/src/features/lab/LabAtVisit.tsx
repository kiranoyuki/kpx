import { dayOf, todayHere } from '../../shared/desk/format'
import { useT } from '../../shared/i18n/messages'
import { lastTrip } from './api'
import { labMessages } from './messages'
import { useLabAtVisit } from './useLabAtVisit'

/** Under a booking, in words. */
export function LabAtVisit({ visitId }: { visitId: string }) {
  const t = useT(labMessages)
  const { missing, back } = useLabAtVisit()(visitId)
  return (
    <>
      {missing.map((o) => {
        const due = lastTrip(o).dueOn
        return <div key={o.id} data-testid="lab-missing"><span className="k-flag k-red">{t('misses')}</span> <span className="k-sub">{t(due === todayHere() ? 'dueToday' : 'dueOnDay', { lab: o.lab.name, date: dayOf(due) })}</span></div>
      })}
      {back.map((o) => <div key={o.id} className="k-sub">{t('backOn', { lab: o.lab.name, date: dayOf(lastTrip(o).returnedOn ?? '') })}</div>)}
    </>
  )
}
