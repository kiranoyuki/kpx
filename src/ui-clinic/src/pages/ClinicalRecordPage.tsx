/**
 * Clinical record (slice S5, AT03): a patient's 52-tooth chart, the findings
 * charted on it and the work planned against them.
 *
 * Nothing is edited in place. Every finding ever charted stays in the record
 * table, including those entered in error (rule 15); the chart draws only the
 * ones still on the record.
 */

import { useQuery } from '@tanstack/react-query'
import { Card, Col, Descriptions, Empty, Row, Select, Space, Table, Tag, Typography } from 'antd'
import type { TableProps } from 'antd'
import { Link, useSearchParams } from 'react-router-dom'

import { apiFetch } from '../api/client'
import { clinicalApi, type ChartFinding, type PatientChart } from '../api/clinical'
import { ChartLegend, ToothChart } from '../components/ToothChart'

const { Title, Paragraph, Text } = Typography

const STATUS_COLOR: Record<string, string> = {
  Proposed: 'blue',
  Accepted: 'green',
  Declined: 'red',
  Scheduled: 'cyan',
  InProgress: 'gold',
  Completed: 'default',
  Skipped: 'default',
  Active: 'red',
  Monitoring: 'orange',
  Resolved: 'default',
  EnteredInError: 'default',
}

const clinicTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  dateStyle: 'short',
  timeStyle: 'short',
})

/** Seed ids are short (`tc-08`); API ids are UUIDs — show their first 8 characters. */
const shortId = (id: string): string => (id.length > 12 ? id.slice(0, 8) : id)

export function ClinicalRecordPage() {
  const [params, setParams] = useSearchParams()
  const personId = params.get('person') ?? undefined
  const selectedTooth = params.get('tooth') ?? undefined

  const patients = useQuery({
    queryKey: ['patients', 'chart-options'],
    queryFn: () => apiFetch<{ patients: Array<{ id: string; fullName: string }> }>('/api/clinic/patients?q='),
  })
  const options = useQuery({ queryKey: ['clinical-options'], queryFn: clinicalApi.options })
  const chart = useQuery({
    queryKey: ['chart', personId],
    queryFn: () => clinicalApi.chart(personId ?? ''),
    enabled: personId !== undefined,
  })

  const select = (next: { person?: string; tooth?: string }) => {
    const search = new URLSearchParams()
    if (next.person !== undefined) search.set('person', next.person)
    if (next.tooth !== undefined) search.set('tooth', next.tooth)
    setParams(search)
  }

  const chooseTooth = (code: string) => {
    select({ person: personId, tooth: code })
  }

  const data: PatientChart | undefined = chart.data
  const teeth = options.data?.teeth ?? []
  const onTooth = (data?.findings ?? []).filter((f) => f.toothCode === selectedTooth)
  const workOnTooth = (data?.procedureTeeth ?? []).filter((p) => p.toothCode === selectedTooth)
  const toothInfo = teeth.find((t) => t.code === selectedTooth)

  const recordColumns: TableProps<ChartFinding>['columns'] = [
    { title: 'Id', key: 'id', width: 100, render: (_, f) => shortId(f.id) },
    { title: 'Tooth', dataIndex: 'toothCode', key: 'tooth', width: 64 },
    { title: 'Surfaces', key: 'surfaces', width: 90, render: (_, f) => f.surfaces ?? 'whole tooth' },
    { title: 'Condition', dataIndex: 'conditionType', key: 'type' },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (value: string) => <Tag color={STATUS_COLOR[value]}>{value}</Tag>,
    },
    { title: 'Severity', key: 'severity', render: (_, f) => f.severity ?? '—' },
    {
      title: 'Charted',
      key: 'charted',
      render: (_, f) => `${clinicTime.format(new Date(f.observedAt))} · ${f.observedByName}`,
    },
    { title: 'Note', dataIndex: 'note', key: 'note', ellipsis: true },
  ]

  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Title level={2}>Clinical record</Title>
        <Paragraph>
          Open the patient&apos;s chart with the doctor and check each item against the tooth and its surfaces.
        </Paragraph>
      </div>

      <Card>
        <Space size="large" align="center" wrap>
          <div>
            <Text strong>Patient</Text>
            <br />
            <Select
              aria-label="Patient"
              style={{ width: 260, marginTop: 4 }}
              placeholder="Choose a patient"
              showSearch
              optionFilterProp="label"
              value={personId}
              loading={patients.isFetching}
              options={(patients.data?.patients ?? []).map((p) => ({ value: p.id, label: p.fullName }))}
              onChange={(value: string) => select({ person: value })}
            />
          </div>
          {data !== undefined && (
            <Descriptions size="small" column={3}>
              <Descriptions.Item label="Patient">{data.patientName}</Descriptions.Item>
              <Descriptions.Item label="Open visit">
                {data.openVisit === null ? (
                  <Text type="secondary">none</Text>
                ) : (
                  <Tag color="purple">
                    {data.openVisit.id} · {data.openVisit.status}
                  </Tag>
                )}
              </Descriptions.Item>
              <Descriptions.Item label="Plans">
                <Link to={`/plans?person=${encodeURIComponent(data.personId)}`}>Treatment plans</Link>
              </Descriptions.Item>
            </Descriptions>
          )}
        </Space>
      </Card>

      {data !== undefined && (
        <>
          <Row gutter={16}>
            <Col xs={24} xl={16}>
              <Card title="Odontogram — 52 teeth (FDI)">
                <div style={{ marginBottom: 12 }}>
                  <ChartLegend />
                </div>
                <ToothChart
                  teeth={teeth}
                  findings={data.findings}
                  procedureTeeth={data.procedureTeeth}
                  selected={selectedTooth}
                  onSelect={chooseTooth}
                />
              </Card>
            </Col>
            <Col xs={24} xl={8}>
              <Card
                title={toothInfo === undefined ? 'Tooth' : `Tooth ${toothInfo.code} — ${toothInfo.name}`}
                style={{ height: '100%' }}
              >
                {toothInfo === undefined ? (
                  <Empty description="Click a tooth on the chart" />
                ) : (
                  <Space orientation="vertical" style={{ width: '100%' }}>
                    <Text type="secondary">
                      {toothInfo.nameVi} · surfaces {toothInfo.validSurfaces}
                    </Text>
                    <Text strong>Findings</Text>
                    {onTooth.length === 0 && <Text type="secondary">Nothing charted on this tooth</Text>}
                    {onTooth.map((f) => (
                      <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ textDecoration: f.status === 'EnteredInError' ? 'line-through' : 'none' }}>
                          {f.conditionType} {f.surfaces ?? 'whole tooth'}
                        </span>
                        <Tag color={STATUS_COLOR[f.status]}>{f.status}</Tag>
                        <Text type="secondary">{shortId(f.id)}</Text>
                      </div>
                    ))}
                    <Text strong>Planned and done work</Text>
                    {workOnTooth.length === 0 && <Text type="secondary">No work linked to this tooth</Text>}
                    {workOnTooth.map((p) => (
                      <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span>
                          {p.service} {p.surfaces ?? ''}
                        </span>
                        <Tag color={STATUS_COLOR[p.procedureStatus]}>{p.procedureStatus}</Tag>
                        {p.addressesConditionId !== null && (
                          <Text type="secondary">treats {shortId(p.addressesConditionId)}</Text>
                        )}
                      </div>
                    ))}
                  </Space>
                )}
              </Card>
            </Col>
          </Row>

          <Card title="Findings on record (append-only)">
            <Paragraph type="secondary">
              Every finding ever charted, including those entered in error — the record shows what was believed at the
              time. Nothing here can be deleted.
            </Paragraph>
            <Table<ChartFinding>
              rowKey="id"
              size="small"
              columns={recordColumns}
              dataSource={data.findings}
              pagination={false}
              onRow={(f) => ({
                style: f.status === 'EnteredInError' ? { opacity: 0.55, textDecoration: 'line-through' } : {},
              })}
            />
          </Card>
        </>
      )}
    </Space>
  )
}
