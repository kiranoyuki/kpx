/**
 * Who did it (slice S14): one look for every "checked in by", "opened by",
 * "received by" and "accepted by" on the detail screens. The name comes from
 * the row's own actor column (`opened_by`, `created_by`, `received_by`,
 * `decided_by`…), never from who is signed in now.
 */

import { Typography } from 'antd'

export function Actor({ children }: { children: string }) {
  return (
    <Typography.Text type="secondary" data-testid="actor" style={{ fontSize: 12 }}>
      ◦ {children}
    </Typography.Text>
  )
}
