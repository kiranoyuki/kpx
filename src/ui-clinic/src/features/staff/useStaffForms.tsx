import { App } from 'antd'

import { read, send, useClinic } from '../../shared/desk/api'
import { text, useAsk } from '../../shared/desk/entry'
import { phoneOf, todayHere } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { errorText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import { staffMessages } from './messages'
import { oddLength, sameNumber, type OnePerson, type StaffEntry } from './staff'

const ROLES = ['Doctor', 'Assistant', 'Receptionist', 'Accountant'] as const
const STATUSES = ['Active', 'Intern', 'OnLeave', 'Departed'] as const

export function useStaffForms() {
  const t = useT(staffMessages)
  const d = useT(deskMessages)
  const ask = useAsk()
  const { message } = App.useApp()
  const everyone = useClinic<{ staff: StaffEntry[] }>('/desk/staff').data?.staff ?? []

  const edit = (s?: OnePerson) => {
    const manager = s?.role === 'Manager'
    ask({
      title: s === undefined ? t('add') : `${t('edit')}: ${s.fullName}`, ok: t('save'), done: t('saved'), intro: t(manager ? 'managerIntro' : 'intro'),
      fields: (v) => {
        const twin = sameNumber(everyone, text(v['phone']), s?.id)
        const odd = oddLength(text(v['phone']))
        const about = twin !== undefined ? t('twin', { who: `${twin.fullName}, ${d.value('role', twin.role)}` }) : odd !== undefined ? t('oddPhone', { n: odd }) : undefined
        return [
          { kind: 'text', name: 'fullName', label: t('name'), value: s?.fullName, half: true }, { kind: 'text', name: 'phone', label: t('phone'), value: s && phoneOf(s.phone), half: true },
          about !== undefined && { kind: 'node', node: <p className="k-notice" style={{ marginBottom: 14 }}>{about}</p> },
          !manager && { kind: 'choice', name: 'role', label: t('role'), value: s?.role ?? 'Doctor', options: ROLES.map((r) => ({ value: r, label: d(`role.${r}`), role: r })) },
          !manager && { kind: 'choice', name: 'employmentStatus', label: t('status'), value: s?.employmentStatus ?? 'Active', options: (s === undefined ? STATUSES.slice(0, 2) : STATUSES).map((x) => ({ value: x, label: d(`staff.${x}`) })) },
          { kind: 'date', name: 'joinDate', label: t('since'), half: true, value: s?.joinDate ?? todayHere() }, { kind: 'text', name: 'email', label: t('email'), half: true, optional: true, value: s?.email },
          v['role'] === 'Doctor' && { kind: 'text', name: 'specialty', label: t('specialty'), half: true, optional: true, value: s?.specialty },
          v['role'] === 'Doctor' && { kind: 'text', name: 'licenseNumber', label: t('licence'), half: true, optional: true, value: s?.licenseNumber },
          { kind: 'money', name: 'rateVnd', label: t('wage'), half: true, optional: true, value: s?.wage?.rateVnd },
          { kind: 'choice', name: 'type', label: t('unit'), half: true, value: s?.wage?.type ?? 'Monthly', options: (['Monthly', 'Hourly'] as const).map((u) => ({ value: u, label: t(`unit.${u}`) })) },
        ]
      },
      submit: ({ rateVnd, type, ...v }) => send(s === undefined ? '/staff' : `/staff/${s.id}`, { ...v, ...(typeof rateVnd === 'number' ? { wage: { type, rateVnd } } : {}) }),
    })
  }
  return {
    edit,
    /** From the list, which does not have all of someone's details. */
    editById: (id: string) => { read<OnePerson>(`/desk/staff/${id}`).then(edit, (error: unknown) => void message.error(errorText(error))) },
    shift: (s: StaffEntry) => ask({
      title: `${t('shift')}: ${s.fullName}`, ok: t('save'), done: t('shiftSaved'),
      fields: [{ kind: 'date', name: 'date', value: todayHere() }, { kind: 'time', name: 'clockIn', label: t('from'), half: true, value: '08:00' }, { kind: 'time', name: 'clockOut', label: t('until'), half: true, value: '17:00' }],
      submit: (v) => send('/attendance', { ...v, staffId: s.id }),
    }),
  }
}
