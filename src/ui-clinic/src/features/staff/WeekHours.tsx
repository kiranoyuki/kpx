/** A doctor's week: which days, from when until when, and a break at midday. Kept as text, like every value of an entry. */

import { Checkbox, TimePicker } from 'antd'
import dayjs from 'dayjs'

import { weekdayName } from '../../shared/desk/format'
import { useLanguage } from '../../shared/i18n/language'
import { useT } from '../../shared/i18n/messages'
import { staffMessages } from './messages'
import { hasMidday, stretchesOf, WEEK, withBreak, withoutBreak, type Stretch } from './staff'

export function WeekHours({ value, onChange }: { value?: string; onChange?: (value: string) => void }) {
  const t = useT(staffMessages)
  const language = useLanguage()
  const all = stretchesOf(value)
  const put = (weekday: number, day: Stretch[]) => onChange?.(JSON.stringify([...all.filter((h) => h.weekday !== weekday), ...day]))
  return (
    <div className="k-week">
      {WEEK.map((weekday) => {
        const name = weekdayName(weekday, language)
        const day = all.filter((h) => h.weekday === weekday)
        const time = (h: Stretch, i: number, end: 'from' | 'until') => (
          <TimePicker
            format="HH:mm" minuteStep={15} needConfirm={false} allowClear={false} value={dayjs(`2000-01-01T${h[end]}`)}
            aria-label={`${name}, ${t(end === 'from' ? 'startsAt' : 'endsAt')}${i === 0 ? '' : ` ${String(i + 1)}`}`}
            onChange={(v) => { if (v !== null) put(weekday, day.map((x, j) => (i === j ? { ...x, [end]: v.format('HH:mm') } : x))) }}
          />
        )
        return (
          <div key={weekday} role="group" aria-label={name}>
            <Checkbox checked={day.length > 0} onChange={(e) => put(weekday, e.target.checked ? [{ weekday, from: '08:00', until: '17:00' }] : [])}>{name}</Checkbox>
            {day.length === 0 ? <span className="k-dim">{t('dayOff')}</span> : (
              <div>
                {day.map((h, i) => <span key={i}>{time(h, i, 'from')} – {time(h, i, 'until')}</span>)}
                {hasMidday(day) && <button type="button" className="k-link k-sub" onClick={() => put(weekday, withBreak(day))}>{t('addBreak')}</button>}
                {day.length > 1 && <button type="button" className="k-link k-sub" onClick={() => put(weekday, withoutBreak(day))}>{t('dropBreak')}</button>}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
