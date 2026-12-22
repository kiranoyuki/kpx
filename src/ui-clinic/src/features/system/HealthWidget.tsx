import { Badge, Tooltip } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'

import { ApiError, getHealth } from '../../shared/api/client'

/**
 * Says so, on every page, when the API is not answering (`checklist.md` step 11),
 * and nothing while it is.
 *
 * Polling rather than checking once: the question "is the API up?" has an
 * answer that changes after the page loads. The query is shared with the Health
 * page, so navigating there does not issue a second request.
 */
export function HealthWidget() {
  const { error } = useQuery({ queryKey: ['health'], queryFn: getHealth, refetchInterval: 10_000, retry: 1 })
  if (error === null) return null

  const code = error instanceof ApiError ? error.code : 'UNKNOWN'
  return (
    <Tooltip title={`${code}: ${error.message}`}>
      <Link to="/health" className="health-widget" data-testid="health-status" data-state="error">
        <Badge status="error" text={`API · ${code}`} />
      </Link>
    </Tooltip>
  )
}
