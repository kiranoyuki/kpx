import { Badge, Tooltip } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'

import { ApiError, getHealth } from '../../shared/api/client'

/**
 * The always-visible health surface (`checklist.md` step 11).
 *
 * Polling rather than checking once: the question "is the API up?" has an
 * answer that changes after the page loads, and a stale green dot is worse than
 * none. The query is shared with the Health page, so navigating there does not
 * issue a second request.
 */
export function HealthWidget() {
  const { data, error, isPending } = useQuery({
    queryKey: ['health'],
    queryFn: getHealth,
    refetchInterval: 10_000,
    retry: 1,
  })

  const code = error instanceof ApiError ? error.code : error ? 'UNKNOWN' : undefined
  const state = isPending ? 'loading' : error ? 'error' : 'ok'
  const label = isPending ? 'API · checking…' : error ? `API · ${code ?? 'ERROR'}` : 'API healthy'

  const detail =
    error !== null && error !== undefined
      ? `${code ?? 'ERROR'}: ${error.message}`
      : data
        ? `foreignKeys: ${String(data.foreignKeys)} · journalMode: ${data.journalMode}`
        : 'Waiting for the API'

  return (
    <Tooltip title={detail}>
      <Link to="/health" className="health-widget" data-testid="health-status" data-state={state}>
        <Badge
          status={state === 'ok' ? 'success' : state === 'error' ? 'error' : 'processing'}
          text={label}
        />
      </Link>
    </Tooltip>
  )
}
