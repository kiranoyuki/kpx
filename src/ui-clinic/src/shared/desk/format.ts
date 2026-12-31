import dayjs from 'dayjs'

import type { Language } from '../i18n/language'

export const money = (vnd: number): string => `${vnd.toLocaleString('vi-VN')} đ`

/** `2026-09-04` → `04/09`. */
export const dayMonth = (date: string): string => `${date.slice(8, 10)}/${date.slice(5, 7)}`
export const fullDate = (date: string): string => `${dayMonth(date)}/${date.slice(0, 4)}`
/** `2026-09-04` → `09/2026`. */
export const monthYear = (date: string): string => fullDate(date).slice(3)

const CLINIC_NOW = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
/** Now on the clinic's wall clock, whatever the browser's zone: `2026-09-04 17:00`. */
export const clinicNow = (): string => CLINIC_NOW.format(new Date()).replace(', ', ' ')
/** A stored instant on the clinic's wall clock. */
export const clinicAt = (instant: string): { date: string; time: string } => {
  const at = CLINIC_NOW.format(new Date(instant)).replace(', ', ' ')
  return { date: at.slice(0, 10), time: at.slice(11) }
}
export const todayHere = (): string => clinicNow().slice(0, 10)
/** `2026-09-04` → `04/09`, with its year unless that is this one. */
export const dayOf = (date: string): string => (date.slice(0, 4) === todayHere().slice(0, 4) ? dayMonth(date) : fullDate(date))
export const shiftDay = (date: string, days: number): string => dayjs(date).add(days, 'day').format('YYYY-MM-DD')
export const daysApart = (from: string, to: string): number => dayjs(to).diff(dayjs(from), 'day')

const WEEKDAYS: Record<Language, readonly string[]> = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  vi: ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'],
}
/** 0 is Sunday. */
export const weekdayName = (day: number, language: Language): string => WEEKDAYS[language][day] ?? ''
export const weekday = (date: string, language: Language): string => weekdayName(dayjs(date).day(), language)
export const longDay = (date: string, language: Language): string => `${weekday(date, language)} ${dayMonth(date)}`

export const minutesOf = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
export const timeOf = (minutes: number): string => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/** The allergy to warn about: "None known" is an answer, not a warning. */
export const allergyOf = (recorded: string | null): string | null =>
  recorded === null || /^(none|none known|no|nil|không|không có|chưa ghi nhận)?[\s.]*$/i.test(recorded.trim()) ? null : recorded

/** `0912000201` → `0912 000 201`; anything else as it was typed. */
export const phoneOf = (phone: string): string => phone.replace(/^(0\d{3})(\d{3})(\d{3})$/, '$1 $2 $3')

/** Lower case, no diacritics: "Lan Anh" finds "lân ánh". */
export const plain = (text: string): string => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')

/** Whether a patient is who is being looked for, by name or phone number, as typed. */
export const patientFinder = (typed: string): ((p: { fullName: string; phone: string }) => boolean) => {
  const wanted = plain(typed.trim())
  const digits = wanted.replace(/\D/g, '')
  return (p) => plain(p.fullName).includes(wanted) || (digits !== '' && p.phone.replace(/\D/g, '').includes(digits))
}

interface Option { label?: unknown; /** Other words it is found by; its first is its short name. */ search?: string | undefined }
/**
 * For a select that is typed into, without accents. What is typed comes first
 * where it stands earliest in the name, so "rang sau" offers Răng sâu before
 * Miếng trám cổ răng sâu tái phát; a short name typed in full comes before both.
 */
export const typedSearch = {
  filterOption: (typed: string, o?: Option): boolean => plain(`${String(o?.label ?? '')} ${o?.search ?? ''}`).includes(plain(typed)),
  filterSort: (a: Option, b: Option, { searchValue }: { searchValue: string }): number => {
    const typed = plain(searchValue)
    const place = (o: Option): number => {
      if (typed !== '' && plain(o.search ?? '').split(' ')[0] === typed) return -1
      const at = plain(String(o.label ?? '')).indexOf(typed)
      return at === -1 ? Number.MAX_SAFE_INTEGER : at
    }
    return place(a) - place(b)
  },
}

/** What a plan's status says on screen. Before the patient's first yes it depends on whether there is anything to agree to. */
export const planStage = (p: { status: string; total: number }): string =>
  p.status === 'Draft' || p.status === 'PendingApproval' ? (p.total === 0 ? 'Empty' : 'Draft') : p.status
