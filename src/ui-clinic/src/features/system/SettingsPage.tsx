import { Typography } from 'antd'

import { useT } from '../../shared/i18n/messages'
import { systemMessages } from './messages'

const { Title, Paragraph } = Typography

export function SettingsPage() {
  const t = useT(systemMessages)

  return (
    <>
      <Title level={2}>{t('settings.title')}</Title>
      <Paragraph>{t('settings.body')}</Paragraph>
    </>
  )
}
