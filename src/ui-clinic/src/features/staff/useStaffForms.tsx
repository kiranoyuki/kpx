import { App } from 'antd'
import { Link, useNavigate } from 'react-router-dom'

import { read, remove, send, useClinic } from '../../shared/desk/api'
import { text, useAsk } from '../../shared/desk/entry'
import { dayOf, fullDate, money, monthYear, phoneOf, todayHere } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { errorText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import { staffMessages } from './messages'
import { hasWage, oddLength, sameNumber, stretchesOf, type OnePerson, type StaffEntry } from './staff'
import { WeekHours } from './WeekHours'

const ROLES = ['Doctor', 'Assistant', 'Receptionist', 'Accountant'] as const
const STATUSES = ['Active', 'Intern', 'OnLeave'] as const

export function useStaffForms() {
  const t = useT(staffMessages)
  const d = useT(deskMessages)
  const ask = useAsk()
  const { message } = App.useApp()
  const navigate = useNavigate()
  const everyone = useClinic<{ staff: StaffEntry[] }>('/desk/staff').data?.staff ?? []

  const per = (value: 'Monthly' | 'Hourly') => ({ kind: 'pick', name: 'type', label: t('unit'), half: true, value, options: (['Monthly', 'Hourly'] as const).map((u) => ({ value: u, label: t(`unit.${u}`) })) }) as const

  const leave = (s: OnePerson) => ask({
    title: `${t('leave')}: ${s.fullName}`, ok: t('leave'), danger: true, done: t('leftNow', { name: s.fullName }), intro: t('leaveIntro'),
    fields: [
      { kind: 'date', name: 'lastDay', label: t('lastDay'), half: true, value: todayHere(), from: s.joinDate, to: todayHere() },
      s.booked.length > 0 && {
        kind: 'node',
        node: (
          <div className="k-notice" data-testid="still-booked">
            <b>{t('booked', { n: s.booked.length, name: s.fullName })}</b>
            <ul>{s.booked.slice(0, 5).map((a) => <li key={a.id}>{dayOf(a.date)} {a.time}, {a.patient}</li>)}{s.booked.length > 5 && <li>{t('bookedMore', { n: s.booked.length - 5 })}</li>}</ul>
            {t('bookedStay')} <Link to="/calendar" target="_blank">{t('openCalendar')}</Link>
          </div>
        ),
      },
    ],
    submit: (v) => send(`/staff/${s.id}/leave`, v),
  })
  const comeBack = (s: OnePerson) => ask({
    title: `${t('return')}: ${s.fullName}`, ok: t('return'), done: t('returned', { name: s.fullName }), intro: t('returnIntro'),
    fields: [{ kind: 'pick', name: 'employmentStatus', label: t('status'), value: 'Active', options: STATUSES.slice(0, 2).map((x) => ({ value: x, label: d(`staff.${x}`) })) }],
    submit: (v) => send(`/staff/${s.id}/return`, v),
  })
  const erase = (s: OnePerson) => ask({
    title: t('eraseAsk', { name: s.fullName }), ok: t('erase'), danger: true, done: t('erased', { name: s.fullName }), intro: t('eraseIntro'), fields: [],
    // Away from their page before everything on screen is read again: it is no longer there.
    submit: async () => { await remove(`/staff/${s.id}`); await navigate('/staff') },
  })
  /** Leaving or deleting, whichever this person can: never both, and never Quản lý. */
  const ending = (s: OnePerson): { label: string; run: () => void } | undefined =>
    s.role === 'Manager' || s.employmentStatus === 'Departed' ? undefined
      : s.canDelete ? { label: t('erase'), run: () => erase(s) } : { label: t('leave'), run: () => leave(s) }

  const edit = (s?: OnePerson) => {
    const end = s && ending(s)
    const manager = s?.role === 'Manager'
    ask({
      title: s === undefined ? t('add') : `${t('edit')}: ${s.fullName}`, ok: t('save'), done: t('saved'), intro: t(manager ? 'managerIntro' : 'intro'), others: end === undefined ? [] : [end],
      fields: (v) => {
        const twin = sameNumber(everyone, text(v['phone']), s?.id)
        const odd = oddLength(text(v['phone']))
        const about = twin !== undefined ? t('twin', { who: `${twin.fullName}, ${d.value('role', twin.role)}` }) : odd !== undefined ? t('oddPhone', { n: odd }) : undefined
        return [
          { kind: 'text', name: 'fullName', label: t('name'), value: s?.fullName, half: true }, { kind: 'text', name: 'phone', label: t('phone'), value: s && phoneOf(s.phone), half: true },
          about !== undefined && { kind: 'node', node: <p className="k-notice" style={{ marginBottom: 14 }}>{about}</p> },
          !manager && { kind: 'pick', name: 'role', label: t('role'), value: s?.role ?? 'Doctor', options: ROLES.map((r) => ({ value: r, label: d(`role.${r}`), role: r })) },
          !manager && s?.employmentStatus !== 'Departed' && { kind: 'pick', name: 'employmentStatus', label: t('status'), value: s?.employmentStatus ?? 'Active', options: (s === undefined ? STATUSES.slice(0, 2) : STATUSES).map((x) => ({ value: x, label: d(`staff.${x}`) })) },
          { kind: 'date', name: 'joinDate', label: t('since'), half: true, value: s?.joinDate ?? todayHere() }, { kind: 'text', name: 'email', label: t('email'), half: true, optional: true, value: s?.email },
          v['role'] === 'Doctor' && { kind: 'text', name: 'specialty', label: t('specialty'), half: true, optional: true, value: s?.specialty },
          v['role'] === 'Doctor' && { kind: 'text', name: 'licenseNumber', label: t('licence'), half: true, optional: true, value: s?.licenseNumber },
          s === undefined && { kind: 'money', name: 'rateVnd', label: t('wage'), half: true, optional: true },
          s === undefined && per('Monthly'),
        ]
      },
      submit: ({ rateVnd, type, ...v }) => send(s === undefined ? '/staff' : `/staff/${s.id}`, { ...v, ...(typeof rateVnd === 'number' && rateVnd > 0 ? { wage: { type, rateVnd } } : {}) }),
    })
  }
  const wage = (s: OnePerson) => {
    const now = hasWage(s) ? s.wages.find((w) => w.state === 'Now') : undefined
    const from = s.wageOpenFrom > todayHere() ? s.wageOpenFrom : todayHere()
    ask({
      title: `${t(now === undefined ? 'setWage' : 'changeWage')}: ${s.fullName}`, ok: t('save'), done: t('wageSaved'),
      intro: [now && t('wageNow', { rate: money(now.rateVnd), per: t(`unit.${now.type}`).toLowerCase(), from: fullDate(now.from) }), s.wageOpenFrom > s.joinDate && t('wageOpen', { from: fullDate(s.wageOpenFrom) })].filter(Boolean).join(' '),
      fields: (v) => [
        { kind: 'money', name: 'rateVnd', label: t('wage'), half: true, value: now?.rateVnd }, per(s.wage?.type ?? 'Monthly'),
        { kind: 'date', name: 'from', label: t('wageFrom'), half: true, value: from, from: s.wageOpenFrom },
        // Payroll pays a month whole, by the wage in force on its last day.
        v['type'] === 'Monthly' && text(v['from'])?.endsWith('-01') === false && { kind: 'node', node: <p className="k-sub" style={{ margin: '0 0 14px' }}>{t('wholeMonth', { m: monthYear(String(v['from'])) })}</p> },
        { kind: 'quick', name: 'reason', label: t('reason'), optional: true, options: [t('why.probation'), t('why.yearly')] },
      ],
      submit: (v) => send(`/staff/${s.id}/wage`, v),
    })
  }

  /** From the list, which does not have all of someone's details. */
  const byId = (id: string, open: (s: OnePerson) => void) => { read<OnePerson>(`/desk/staff/${id}`).then(open, (error: unknown) => void message.error(errorText(error))) }

  return {
    edit,
    wage,
    ending,
    comeBack,
    hours: (s: OnePerson) => ask({
      title: `${t('week')}: ${s.fullName}`, ok: t('save'), done: t('weekSaved'), intro: t('weekIntro'),
      fields: [{ kind: 'own', name: 'hours', value: JSON.stringify(s.hours), control: <WeekHours /> }],
      submit: (v) => send(`/staff/${s.id}/hours`, { hours: stretchesOf(v['hours']) }),
    }),
    editById: (id: string) => byId(id, edit),
    wageById: (id: string) => byId(id, wage),
    shift: (s: StaffEntry) => ask({
      title: `${t('shift')}: ${s.fullName}`, ok: t('save'), done: t('shiftSaved'),
      fields: [{ kind: 'date', name: 'date', value: todayHere() }, { kind: 'time', name: 'clockIn', label: t('from'), half: true, value: '08:00' }, { kind: 'time', name: 'clockOut', label: t('until'), half: true, value: '17:00' }],
      submit: (v) => send('/attendance', { ...v, staffId: s.id }),
    }),
  }
}
