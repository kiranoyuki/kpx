/** The unread count in the header (slice S16): direct notifications only, a link to the inbox. */

import { useQuery } from '@tanstack/react-query'
import { Badge } from 'antd'
import { Link } from 'react-router-dom'

import { Icon } from '../../shared/components/Icon'
import { useT } from '../../shared/i18n/messages'
import { notificationsApi } from './api'
import { notificationMessages } from './messages'

export function InboxBadge() {
  const t = useT(notificationMessages)
  const inbox = useQuery({ queryKey: ['inbox'], queryFn: notificationsApi.inbox, refetchInterval: 30_000 })
  const count = typeof inbox.data?.unread === 'number' ? inbox.data.unread : 0
  return (
    <Link to="/inbox" className="k-iconbtn" aria-label={t('header.aria', { count })} title={t('title')} data-testid="inbox-badge">
      <Badge count={count} size="small"><Icon name="mail" /></Badge>
    </Link>
  )
}
