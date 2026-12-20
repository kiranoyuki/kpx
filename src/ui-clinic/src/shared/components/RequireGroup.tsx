/**
 * A page behind its route group (slice S14). Opened by a role that does not
 * reach it — a link, a bookmark, a typed URL — it says so plainly instead of
 * letting every request on the page come back 403.
 */

import { Result, Spin } from 'antd'
import type { ReactNode } from 'react'

import { useCanUse, useMe, type RouteGroup } from '../api/access'
import { useT } from '../i18n/messages'
import { accessMessages } from './messages'

export function RequireGroup({ group, children }: { group: RouteGroup; children: ReactNode }) {
  const t = useT(accessMessages)
  const me = useMe()
  const allowed = useCanUse(group)
  if (allowed === undefined) return <Spin />
  if (allowed) return <>{children}</>
  return (
    <Result
      status="403"
      title={t('forbidden.title')}
      subTitle={t('forbidden.body', { role: t(`role.${me.data?.role ?? ''}` as 'role.Manager') })}
    />
  )
}
