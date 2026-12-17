import { Alert, Button, Descriptions, Space, Typography } from 'antd'
import { useQuery } from '@tanstack/react-query'

import { ApiError, getHealth } from '../../shared/api/client'
import { useT } from '../../shared/i18n/messages'
import { systemMessages } from './messages'

const { Paragraph, Title } = Typography

/**
 * The readable version of the health widget (`checklist.md` step 11).
 *
 * When the API is down this is the page that has to answer "why", with the
 * error's code and message rather than a blank screen or a stack. `code` is the
 * contract, so it is shown verbatim; the wording beside it is presentation.
 */
export function HealthPage() {
  const t = useT(systemMessages)
  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: ['health'],
    queryFn: getHealth,
    refetchInterval: 10_000,
    retry: 1,
  })

  const code = error instanceof ApiError ? error.code : error ? 'UNKNOWN' : undefined

  return (
    <>
      <Title level={2}>{t('health.title')}</Title>
      <Paragraph>
        {t('health.introBefore')}
        <Typography.Text code>GET /api/health</Typography.Text>
        {t('health.introAfter')}
      </Paragraph>

      {/* `orientation`, not the deprecated `direction`, per AntD 6. */}
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Space>
          <Button onClick={() => void refetch()} loading={isFetching}>
            {t('health.refresh')}
          </Button>
        </Space>

        {isPending ? (
          <Alert type="info" showIcon message={t('health.checking')} />
        ) : error ? (
          <div data-testid="health-error">
            <Alert
              type="error"
              showIcon
              message={t('health.unavailable', { code: code ?? 'ERROR' })}
              description={error.message}
            />
          </div>
        ) : (
          <div data-testid="health-detail">
            <Descriptions bordered size="small" column={1}>
              <Descriptions.Item label="status">{data.status}</Descriptions.Item>
              <Descriptions.Item label="foreignKeys">
                {String(data.foreignKeys)}
              </Descriptions.Item>
              <Descriptions.Item label="journalMode">{data.journalMode}</Descriptions.Item>
            </Descriptions>
          </div>
        )}
      </Space>
    </>
  )
}
