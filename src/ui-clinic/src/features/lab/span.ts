/** A span of days, from and to, each `2026-12-31`. A side that is empty has no limit. */

import dayjs from 'dayjs'

import { fullDate, monthYear } from '../../shared/desk/format'

export interface Span { from: string; to: string }

const month = (today: string, back: number) => dayjs(today).startOf('month').subtract(back, 'month')
const day = (d: dayjs.Dayjs): string => d.format('YYYY-MM-DD')

/** The spans asked for most, one press each. */
export const shortcuts = (today: string): Record<'thisMonth' | 'lastMonth' | 'threeMonths' | 'thisYear', Span> => ({
  thisMonth: { from: day(month(today, 0)), to: day(month(today, 0).endOf('month')) },
  lastMonth: { from: day(month(today, 1)), to: day(month(today, 1).endOf('month')) },
  threeMonths: { from: day(month(today, 2)), to: day(month(today, 0).endOf('month')) },
  thisYear: { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` },
})

export const isReversed = ({ from, to }: Span): boolean => from !== '' && to !== '' && from > to

/** Which sentence says it: a whole month goes by its name, anything else by its two days. */
export function spanWords({ from, to }: Span): { key: 'span.month' | 'span.both' | 'span.from' | 'span.to' | 'span.all'; from: string; to: string } {
  const wholeMonth = from.endsWith('-01') && to === day(dayjs(from).endOf('month'))
  if (wholeMonth) return { key: 'span.month', from: monthYear(from), to: '' }
  const said = { from: from === '' ? '' : fullDate(from), to: to === '' ? '' : fullDate(to) }
  return { key: from === '' ? (to === '' ? 'span.all' : 'span.to') : to === '' ? 'span.from' : 'span.both', ...said }
}

/** The span in an address. With neither side in it, this month; an empty side there was emptied by hand. */
export function spanAt(params: URLSearchParams, today: string): Span {
  if (!params.has('from') && !params.has('to')) return shortcuts(today).thisMonth
  const side = (name: string): string => { const v = params.get(name) ?? ''; return /^\d{4}-\d{2}-\d{2}$/.test(v) && dayjs(v).isValid() && day(dayjs(v)) === v ? v : '' }
  return { from: side('from'), to: side('to') }
}
