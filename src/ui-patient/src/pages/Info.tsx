/** Home, services, address and contact (slice S17): patient requirements 2, 3 and 4. */

import { Alert, Button, Card, Descriptions, List, Space, Typography } from 'antd'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { formatVnd, publicApi, type Service } from '../api'
import { CLINIC } from '../clinic'
import { useLang, useWords } from '../i18n'

const { Title, Paragraph, Text } = Typography

export function Home() {
  const t = useWords()
  return (
    <Space direction="vertical" size="large" style={{ width: '100%', paddingBlock: 32 }}>
      <Title>{t('home.title')}</Title>
      <Paragraph style={{ fontSize: 17 }}>{t('home.lead')}</Paragraph>
      <Space wrap>
        <Link to="/book"><Button type="primary" size="large">{t('home.book')}</Button></Link>
        <Link to="/check"><Button size="large">{t('home.check')}</Button></Link>
      </Space>
      <Hours />
    </Space>
  )
}

export function Services() {
  const t = useWords()
  const [services, setServices] = useState<Service[] | undefined>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    publicApi.services().then((r) => setServices(r.services), () => setFailed(true))
  }, [])
  return (
    <>
      <Title level={2}>{t('services.title')}</Title>
      {failed && <Alert type="warning" showIcon title={t('error.unreachable', { phone: CLINIC.phone })} />}
      <List
        loading={services === undefined && !failed}
        dataSource={services ?? []}
        renderItem={(s) => (
          <List.Item data-testid="service" extra={s.fromPriceVnd === null ? null : <Text strong>{t('services.from', { price: formatVnd(s.fromPriceVnd) })}</Text>}>
            <List.Item.Meta title={s.name} description={s.description} />
          </List.Item>
        )}
      />
      <Paragraph type="secondary">{t('services.note')}</Paragraph>
    </>
  )
}

function Hours() {
  const t = useWords()
  return (
    <Descriptions bordered size="small" column={1}>
      {CLINIC.hours.map((h) => (
        <Descriptions.Item key={h.days} label={t(h.days === 'weekdays' ? 'hours.weekdays' : 'hours.saturday')}>{h.open} – {h.close}</Descriptions.Item>
      ))}
      <Descriptions.Item label={t('hours.sunday')}>{t('hours.closed')}</Descriptions.Item>
    </Descriptions>
  )
}

export function Visit() {
  const t = useWords()
  const { lang } = useLang()
  return (
    <>
      <Title level={2}>{t('visit.title')}</Title>
      <Card style={{ marginBottom: 16 }}>
        <Paragraph style={{ fontSize: 16, marginBottom: 8 }}>{CLINIC.address[lang]}</Paragraph>
        {CLINIC.mapHref !== null && <a href={CLINIC.mapHref} target="_blank" rel="noreferrer">{t('visit.map')}</a>}
      </Card>
      <Hours />
    </>
  )
}

export function Contact() {
  const t = useWords()
  return (
    <>
      <Title level={2}>{t('contact.title')}</Title>
      <Paragraph>{t('contact.lead')}</Paragraph>
      <Descriptions bordered column={1}>
        <Descriptions.Item label={t('contact.phone')}><a href={CLINIC.phoneHref} style={{ fontSize: 18 }}>{CLINIC.phone}</a></Descriptions.Item>
        <Descriptions.Item label={t('contact.email')}><a href={`mailto:${CLINIC.email}`}>{CLINIC.email}</a></Descriptions.Item>
      </Descriptions>
    </>
  )
}
