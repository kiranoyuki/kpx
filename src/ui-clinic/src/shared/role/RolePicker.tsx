import { Select } from 'antd'

import { leaving } from '../desk/leaving'
import { deskMessages } from '../desk/messages'
import { Stamp } from '../desk/parts'
import { useT } from '../i18n/messages'
import { setViewRole, useViewRole, VIEW_ROLES, type ViewRole } from './viewRole'

/**
 * The dropdown that stands in for a login: in the bar at the top, and on the way in.
 * Its list is kept beside it: in the page, it would move when the page scrolls and the bar does not.
 */
export function RolePicker({ label, size = 'middle' }: { label: string; size?: 'middle' | 'large' }) {
  const d = useT(deskMessages)
  const role = useViewRole()
  return (
    <div className="k-role">
      <span aria-hidden="true">{label}</span>
      <div>
        <Stamp role={role} />
        <Select<ViewRole> getPopupContainer={(box) => box.parentElement ?? document.body} aria-label={label} data-testid="role-picker" size={size} value={role} onChange={(next) => leaving(() => setViewRole(next))} options={VIEW_ROLES.map((r) => ({ value: r, label: d.value('role', r) }))} />
      </div>
    </div>
  )
}
