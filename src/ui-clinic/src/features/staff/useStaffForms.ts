import { send, type Role } from '../../shared/desk/api'
import { useAsk } from '../../shared/desk/entry'
import { todayHere } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { useT } from '../../shared/i18n/messages'
import { staffMessages } from './messages'

export interface StaffEntry {
  id: string
  userId: string
  fullName: string
  phone: string
  role: Role
  employmentStatus: string
  working: boolean
  entries: number
  commissionVnd: number
  payVnd: number
  wage: { type: 'Monthly' | 'Hourly'; rateVnd: number } | null
  minutes: number
  baseVnd: number
}

const ROLES = ['Doctor', 'Assistant', 'Receptionist', 'Accountant'] as const
const STATUSES = ['Active', 'Intern', 'OnLeave', 'Departed'] as const

export function useStaffForms() {
  const t = useT(staffMessages)
  const d = useT(deskMessages)
  const ask = useAsk()
  return {
    edit: (s?: StaffEntry) => ask({
      title: s === undefined ? t('add') : `${t('edit')}: ${s.fullName}`, ok: t('save'), done: t('saved'), intro: t('intro'),
      fields: [
        { kind: 'text', name: 'fullName', label: t('name'), value: s?.fullName, half: true }, { kind: 'text', name: 'phone', label: t('phone'), value: s?.phone, half: true },
        { kind: 'select', name: 'role', label: t('role'), half: true, value: s?.role ?? 'Doctor', options: ROLES.map((r) => ({ value: r, label: d(`role.${r}`) })) },
        { kind: 'select', name: 'employmentStatus', label: t('status'), half: true, value: s?.employmentStatus ?? 'Active', options: STATUSES.map((x) => ({ value: x, label: d(`staff.${x}`) })) },
        { kind: 'money', name: 'rateVnd', label: t('wage'), half: true, optional: true, value: s?.wage?.rateVnd },
        { kind: 'select', name: 'type', label: t('unit'), half: true, value: s?.wage?.type ?? 'Monthly', options: (['Monthly', 'Hourly'] as const).map((u) => ({ value: u, label: t(`unit.${u}`) })) },
      ],
      submit: ({ rateVnd, type, ...v }) => send(s === undefined ? '/staff' : `/staff/${s.id}`, { ...v, ...(typeof rateVnd === 'number' ? { wage: { type, rateVnd } } : {}) }),
    }),
    shift: (s: StaffEntry) => ask({
      title: `${t('shift')}: ${s.fullName}`, ok: t('save'), done: t('shiftSaved'),
      fields: [{ kind: 'date', name: 'date', value: todayHere() }, { kind: 'time', name: 'clockIn', label: t('from'), half: true, value: '08:00' }, { kind: 'time', name: 'clockOut', label: t('until'), half: true, value: '17:00' }],
      submit: (v) => send('/attendance', { ...v, staffId: s.id }),
    }),
  }
}
