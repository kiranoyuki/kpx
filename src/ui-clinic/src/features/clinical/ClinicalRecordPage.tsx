/**
 * Clinical record (slice S5, AT03): a patient's 52-tooth chart, the findings
 * charted on it and the work planned against them.
 *
 * Nothing is edited in place. A finding is charted once and, if wrong, marked
 * "entered in error" (rule 15) — it stays in the record table and drops off
 * the chart. Surfaces are written in canonical order (rule 16). Planned work
 * is linked to a tooth and, where there is one, to the finding it treats
 * (rules 17–19). Refusals land on the field the API names.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Empty,
  Form,
  Input,
  Row,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd'
import type { TableProps } from 'antd'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import type { ApiError } from '../../shared/api/client'
import { applyFieldError, errorText, type FieldFor } from '../../shared/forms/fieldErrors'
import { peopleApi } from '../people/api'
import { clinicalApi, type ChartFinding, type ChartProcedure, type ChartProcedureTooth, type PatientChart } from './api'
import { ChartLegend, ToothChart } from './ToothChart'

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

interface FindingValues {
  toothCode: string
  conditionType: string
  surfaces?: string
  severity?: string
  status: string
  note?: string
}

interface LinkValues {
  procedureId: string
  toothCode: string
  surfaces?: string
  addressesConditionId?: string
}

/**
 * The API names a finding's fields by position (`findings.0.surfaces`); this
 * form charts one finding, so `findings.<i>.` is dropped before matching.
 */
const inForm =
  (fields: readonly string[]): FieldFor =>
  (apiField) => {
    const name = apiField.replace(/^findings\.\d+\./, '')
    return fields.includes(name) ? name : undefined
  }

const blank = (value: string | undefined): string | null => (value?.trim() ? value.trim() : null)

/** Seed ids are short (`tc-08`); API ids are UUIDs — show their first 8 characters. */
const shortId = (id: string): string => (id.length > 12 ? id.slice(0, 8) : id)

function procedureLabel(p: ChartProcedure): string {
  const name = p.material === null ? p.service : `${p.service} — ${p.material}`
  return `#${String(p.sequence)} ${name} · ${p.status} · ${p.planTitle}`
}

function findingLabel(f: ChartFinding): string {
  return `${f.toothCode} ${f.surfaces ?? 'whole tooth'} ${f.conditionType} (${shortId(f.id)})`
}

export function ClinicalRecordPage() {
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const personId = params.get('person') ?? undefined
  const selectedTooth = params.get('tooth') ?? undefined

  const [notice, setNotice] = useState<string | undefined>()
  const [pageError, setPageError] = useState<string | undefined>()
  const [findingForm] = Form.useForm<FindingValues>()
  const [linkForm] = Form.useForm<LinkValues>()
  const linkToothCode = Form.useWatch('toothCode', linkForm)

  const patients = useQuery({
    queryKey: ['patients', 'chart-options'],
    queryFn: () => peopleApi.patients(''),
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
    findingForm.setFieldValue('toothCode', code)
    linkForm.setFieldValue('toothCode', code)
  }

  const succeed = async (message: string) => {
    setNotice(message)
    setPageError(undefined)
    await queryClient.invalidateQueries({ queryKey: ['chart'] })
  }

  const recordFinding = useMutation<{ findings: ChartFinding[] }, ApiError, FindingValues>({
    mutationFn: (values) =>
      clinicalApi.recordFinding(personId ?? '', {
        toothCode: values.toothCode,
        conditionType: values.conditionType,
        surfaces: blank(values.surfaces),
        severity: values.severity ?? null,
        status: values.status,
        note: blank(values.note),
      }),
    onSuccess: async ({ findings }) => {
      const f = findings[0]
      findingForm.resetFields(['conditionType', 'surfaces', 'severity', 'note'])
      await succeed(`Charted ${f?.conditionType ?? 'finding'} on ${f?.toothCode ?? ''} ${f?.surfaces ?? ''} (${shortId(f?.id ?? '')})`)
    },
    onError: (error) => {
      if (!applyFieldError(findingForm, error, inForm(['toothCode', 'surfaces', 'conditionType', 'severity']))) {
        setPageError(errorText(error))
      }
    },
  })

  const linkTooth = useMutation<{ id: string }, ApiError, LinkValues>({
    mutationFn: (values) =>
      clinicalApi.linkTooth(values.procedureId, {
        toothCode: values.toothCode,
        surfaces: blank(values.surfaces),
        addressesConditionId: values.addressesConditionId ?? null,
      }),
    onSuccess: async (link) => {
      linkForm.resetFields(['procedureId', 'surfaces', 'addressesConditionId'])
      await succeed(`Planned work linked to the tooth (${shortId(link.id)})`)
    },
    onError: (error) => {
      if (!applyFieldError(linkForm, error, inForm(['procedureId', 'toothCode', 'surfaces', 'addressesConditionId']))) {
        setPageError(errorText(error))
      }
    },
  })

  const unlinkTooth = useMutation<{ id: string; toothCode: string }, ApiError, ChartProcedureTooth>({
    mutationFn: (link) => clinicalApi.unlinkTooth(link.procedureId, link.id),
    onSuccess: async (done) => succeed(`Work taken off tooth ${done.toothCode} (${shortId(done.id)})`),
    onError: (error) => setPageError(errorText(error)),
  })

  const markInError = useMutation<{ id: string }, ApiError, string>({
    mutationFn: (findingId) => clinicalApi.markEnteredInError(findingId),
    onSuccess: async (done) => succeed(`${shortId(done.id)} marked as entered in error — it stays on the record`),
    onError: (error) => setPageError(errorText(error)),
  })

  const data: PatientChart | undefined = chart.data
  const teeth = options.data?.teeth ?? []
  const onTooth = (data?.findings ?? []).filter((f) => f.toothCode === selectedTooth)
  const workOnTooth = (data?.procedureTeeth ?? []).filter((p) => p.toothCode === selectedTooth)
  const toothInfo = teeth.find((t) => t.code === selectedTooth)
  const toothOptions = teeth.map((t) => ({ value: t.code, label: `${t.code} · ${t.name}` }))
  const liveFindings = (data?.findings ?? []).filter((f) => f.status !== 'EnteredInError')
  // Only planned work on an open plan can take a tooth (the API refuses the rest).
  const unlinkable = new Set((data?.procedures ?? []).filter((p) => p.unlinkable).map((p) => p.id))
  const procedureOptions = (data?.procedures ?? [])
    .filter((p) => p.linkable)
    .map((p) => ({ value: p.id, label: procedureLabel(p) }))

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
          Open the patient&apos;s chart with the doctor: check each item against the tooth and its surfaces, chart
          what you find, and plan the work against that finding.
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

      {notice !== undefined && <Alert type="success" showIcon closable title={notice} onClose={() => setNotice(undefined)} />}
      {pageError !== undefined && <Alert type="error" showIcon closable title={pageError} onClose={() => setPageError(undefined)} />}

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
                        {f.status !== 'EnteredInError' && (
                          <Button
                            size="small"
                            type="link"
                            danger
                            aria-label={`Entered in error ${f.id}`}
                            onClick={() => markInError.mutate(f.id)}
                          >
                            Entered in error
                          </Button>
                        )}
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
                        {unlinkable.has(p.procedureId) && (
                          <Button
                            size="small"
                            type="link"
                            danger
                            aria-label={`Unlink ${p.id}`}
                            loading={unlinkTooth.isPending && unlinkTooth.variables.id === p.id}
                            onClick={() => unlinkTooth.mutate(p)}
                          >
                            Unlink
                          </Button>
                        )}
                      </div>
                    ))}
                  </Space>
                )}
              </Card>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col xs={24} xl={12}>
              <Card title="Chart a finding">
                <Form<FindingValues>
                  form={findingForm}
                  layout="vertical"
                  initialValues={{ status: 'Active', toothCode: selectedTooth }}
                  onFinish={(values) => recordFinding.mutate(values)}
                >
                  <Row gutter={8}>
                    <Col span={8}>
                      <Form.Item label="Tooth" name="toothCode" rules={[{ required: true, message: 'Choose a tooth' }]}>
                        <Select aria-label="Finding tooth" showSearch optionFilterProp="label" options={toothOptions} />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="Condition" name="conditionType" rules={[{ required: true, message: 'Choose a condition' }]}>
                        <Select
                          aria-label="Condition"
                          showSearch
                          options={(options.data?.conditionTypes ?? []).map((c) => ({
                            value: c.value,
                            label: c.wholeTooth ? `${c.value} (whole tooth)` : c.value,
                          }))}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="Surfaces" name="surfaces" extra="Canonical order: M O/I D B L">
                        <Input aria-label="Finding surfaces" placeholder="e.g. MO" maxLength={5} />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="Severity" name="severity">
                        <Select aria-label="Severity" allowClear showSearch options={(options.data?.severities ?? []).map((s) => ({ value: s, label: s }))} />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="Status" name="status">
                        <Select aria-label="Finding status" options={(options.data?.chartableStatuses ?? []).map((s) => ({ value: s, label: s }))} />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="Note" name="note">
                        <Input aria-label="Finding note" />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Button type="primary" htmlType="submit" loading={recordFinding.isPending}>
                    Chart finding
                  </Button>
                </Form>
              </Card>
            </Col>
            <Col xs={24} xl={12}>
              <Card title="Plan work against a tooth">
                <Form<LinkValues>
                  form={linkForm}
                  layout="vertical"
                  initialValues={{ toothCode: selectedTooth }}
                  onFinish={(values) => linkTooth.mutate(values)}
                >
                  <Form.Item label="Procedure" name="procedureId" rules={[{ required: true, message: 'Choose a procedure' }]}>
                    <Select aria-label="Link procedure" showSearch optionFilterProp="label" options={procedureOptions} />
                  </Form.Item>
                  <Row gutter={8}>
                    <Col span={8}>
                      <Form.Item label="Tooth" name="toothCode" rules={[{ required: true, message: 'Choose a tooth' }]}>
                        <Select aria-label="Link tooth" showSearch optionFilterProp="label" options={toothOptions} />
                      </Form.Item>
                    </Col>
                    <Col span={6}>
                      <Form.Item label="Surfaces" name="surfaces">
                        <Input aria-label="Link surfaces" placeholder="e.g. MO" maxLength={5} />
                      </Form.Item>
                    </Col>
                    <Col span={10}>
                      <Form.Item label="Treats finding" name="addressesConditionId">
                        <Select
                          aria-label="Treats finding"
                          allowClear
                          showSearch
                          optionFilterProp="label"
                          options={liveFindings
                            .filter((f) => f.toothCode === linkToothCode)
                            .map((f) => ({ value: f.id, label: findingLabel(f) }))}
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Button type="primary" htmlType="submit" loading={linkTooth.isPending}>
                    Link to tooth
                  </Button>
                </Form>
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
