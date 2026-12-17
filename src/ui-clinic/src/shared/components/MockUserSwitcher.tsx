import { Select, Space, Tag } from 'antd'
import { useQueryClient } from '@tanstack/react-query'

import {
  MOCK_USER_SWITCHER_ENABLED,
  SEED_STAFF,
  setActingUser,
  useActingUser,
} from '../api/actingUser'
import { useT } from '../i18n/messages'
import { switcherMessages } from './messages'

/**
 * Dev-only mock sign-in (`decisions.md`, 2026-09-05).
 *
 * Choosing a person changes the `X-Acting-User` header on every request. The
 * API still decides whether that person reaches the staff portal, so a switcher
 * cannot grant access the real guard would refuse.
 *
 * Hooks run before the production-build early return, so the hook order is the
 * same in every build.
 */
export function MockUserSwitcher() {
  const actingUser = useActingUser()
  const queryClient = useQueryClient()
  const t = useT(switcherMessages)

  if (!MOCK_USER_SWITCHER_ENABLED) return null

  return (
    <Space size={4} data-testid="mock-user-switcher" data-acting-user={actingUser.id}>
      <Tag color="gold">{t('mockAuth.tag')}</Tag>
      <Select
        aria-label={t('mockAuth.label')}
        size="small"
        value={actingUser.id}
        style={{ minWidth: 240 }}
        options={SEED_STAFF.map((user) => ({
          value: user.id,
          label: `${user.name} — ${t(`role.${user.role}`)}`,
        }))}
        onChange={(id: string) => {
          setActingUser(id)
          // The next request should be made as the newly chosen person; without
          // this the health query keeps showing the previous request's answer.
          void queryClient.invalidateQueries()
        }}
      />
    </Space>
  )
}
