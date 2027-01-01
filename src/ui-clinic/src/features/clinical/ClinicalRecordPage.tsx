/**
 * Clinical record (slice S5, AT03): a patient's 52-tooth chart, the findings
 * charted on it, the work planned against those findings, and the sessions
 * worked at the chair.
 *
 * Nothing is edited in place. A finding is charted once and, if wrong, marked
 * "entered in error" (rule 15) — it stays in the record table. Planned work is
 * linked to a tooth and, where there is one, to the finding it treats (rules
 * 17–19). A session starts only on agreed work (rule 20) and completing it
 * moves the procedure along its trail. Refusals land on the field the API
 * names.
 *
 * Slice S13 adds the clinical trail: a drawer with every entry, an "entered
 * by" badge where someone other than the clinician typed, a "dictated by"
 * doctor when completing a session, and correcting a completed session's
 * note with a reason.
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
  Modal,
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

import { useActingUser } from '../../shared/api/actingUser'
import type { ApiError } from '../../shared/api/client'
import { applyFieldError, errorText, type FieldFor } from '../../shared/forms/fieldErrors'
import { list } from '../../shared/desk/entry'
import { typedSearch } from '../../shared/desk/format'
import { useLanguage } from '../../shared/i18n/language'
import { useT, type Translate, type Worded } from '../../shared/i18n/messages'
import { peopleApi } from '../people/api'
import {
  clinicalApi,
  type ChartFinding,
  type ChartProcedure,
  type ChartProcedureTooth,
  type ChartSession,
  type PatientChart,
} from './api'
import { MaterialsModal, type ForProcedure } from '../inventory/MaterialsModal'
import { inventoryMessages } from '../inventory/messages'
import { OverTicks } from './ConditionTicks'
import { CorrectSessionModal, type Correcting } from './CorrectSessionModal'
import { EnteredBy } from './EnteredBy'
import { clinicalMessages } from './messages'
import { endingsOf, overAtFirst } from './teeth'
import { TrailDrawer } from './TrailDrawer'
import { trailMessages } from './trailMessages'
import { ChartLegend, ToothChart } from './ToothChart'

type ClinicalText = typeof clinicalMessages.en
type T = Translate<ClinicalText>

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
  grade?: number
  status: string
  note?: string
}

interface LinkValues {
  procedureId: string
  toothCode: string
  surfaces?: string
  addressesConditionIds?: string[]
}

interface StartValues {
  procedureId: string
  performedBy: string
  assistantId?: string
}

interface CompleteValues {
  progressNote?: string
  nextStepNote?: string
  dictatedBy?: string
  /** The conditions that are over, when it is the last session. */
  treated?: string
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

/** Seed ids are short (`tc-08`); API ids are UUIDs — show their first 8 characters. */
/** A procedure has started once it is Scheduled: from then on it can draw material (rule 41). */
const STARTED: ReadonlySet<string> = new Set(['Scheduled', 'InProgress', 'Completed'])

const shortId = (id: string): string => (id.length > 12 ? id.slice(0, 8) : id)

const blank = (value: string | undefined): string | null => (value?.trim() ? value.trim() : null)

function procedureLabel(t: T, p: ChartProcedure): string {
  const name = p.material === null ? p.service : `${p.service} — ${p.material}`
  return `#${String(p.sequence)} ${name} · ${t.value('procedure', p.status)} · ${p.planTitle}`
}

function findingLabel(t: T, f: ChartFinding): string {
  return `${f.toothCode} ${f.surfaces ?? t('wholeTooth')} ${f.conditionName} (${shortId(f.id)})`
}

export function ClinicalRecordPage() {
  const queryClient = useQueryClient()
  const t = useT(clinicalMessages)
  const tt = useT(trailMessages)
  const actingUser = useActingUser()
  const language = useLanguage()
  const [params, setParams] = useSearchParams()
  const personId = params.get('person') ?? undefined
  const selectedTooth = params.get('tooth') ?? undefined

  const [notice, setNotice] = useState<Worded<ClinicalText> | undefined>()
  const [pageError, setPageError] = useState<string | undefined>()
  const [completing, setCompleting] = useState<{ procedure: ChartProcedure; session: ChartSession } | undefined>()
  const [correcting, setCorrecting] = useState<Correcting | undefined>()
  const [drawingFor, setDrawingFor] = useState<ForProcedure | undefined>()
  const ti = useT(inventoryMessages)
  const [trailOpen, setTrailOpen] = useState(false)
  const [findingForm] = Form.useForm<FindingValues>()
  const [linkForm] = Form.useForm<LinkValues>()
  const [startForm] = Form.useForm<StartValues>()
  const [completeForm] = Form.useForm<CompleteValues>()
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

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['chart'] }),
      queryClient.invalidateQueries({ queryKey: ['plan'] }),
      queryClient.invalidateQueries({ queryKey: ['trail'] }),
    ])

  // Worded when shown, so a notice follows the language toggle.
  const succeed = async (text: Worded<ClinicalText>['text']) => {
    setNotice({ text })
    setPageError(undefined)
    await refresh()
  }

  const recordFinding = useMutation<{ findings: ChartFinding[] }, ApiError, FindingValues>({
    mutationFn: (values) =>
      clinicalApi.recordFinding(personId ?? '', {
        toothCode: values.toothCode,
        conditionType: values.conditionType,
        surfaces: blank(values.surfaces),
        grade: values.grade ?? null,
        status: values.status,
        note: blank(values.note),
      }),
    onSuccess: async ({ findings }) => {
      const f = findings[0]
      findingForm.resetFields(['conditionType', 'surfaces', 'grade', 'note'])
      await succeed((tr) =>
        tr('notice.charted', {
          condition: options.data?.conditionTypes.find((x) => x.value === f?.conditionType)?.name ?? '',
          tooth: f?.toothCode ?? '',
          surfaces: f?.surfaces ?? '',
          id: shortId(f?.id ?? ''),
        }),
      )
    },
    onError: (error) => {
      if (!applyFieldError(findingForm, error, inForm(['toothCode', 'surfaces', 'conditionType', 'grade']))) {
        setPageError(errorText(error))
      }
    },
  })

  const markInError = useMutation<{ id: string }, ApiError, string>({
    mutationFn: (findingId) => clinicalApi.markEnteredInError(findingId),
    onSuccess: async (done) => succeed((tr) => tr('notice.enteredInError', { id: shortId(done.id) })),
    onError: (error) => setPageError(errorText(error)),
  })

  const linkTooth = useMutation<{ id: string }, ApiError, LinkValues>({
    mutationFn: (values) =>
      clinicalApi.linkTooth(values.procedureId, {
        toothCode: values.toothCode,
        surfaces: blank(values.surfaces),
        addressesConditionIds: values.addressesConditionIds ?? [],
      }),
    onSuccess: async (link) => {
      linkForm.resetFields(['procedureId', 'surfaces', 'addressesConditionIds'])
      await succeed((tr) => tr('notice.linked', { id: shortId(link.id) }))
    },
    onError: (error) => {
      if (!applyFieldError(linkForm, error, inForm(['procedureId', 'toothCode', 'surfaces', 'addressesConditionIds']))) {
        setPageError(errorText(error))
      }
    },
  })

  const unlinkTooth = useMutation<{ id: string; toothCode: string }, ApiError, ChartProcedureTooth>({
    mutationFn: (link) => clinicalApi.unlinkTooth(link.procedureId, link.id),
    onSuccess: async (done) => succeed((tr) => tr('notice.unlinked', { tooth: done.toothCode, id: shortId(done.id) })),
    onError: (error) => setPageError(errorText(error)),
  })

  const startSession = useMutation<{ sessionNumber: number; visitId: string | null; procedureStatus: string }, ApiError, StartValues>({
    mutationFn: (values) =>
      clinicalApi.startSession(values.procedureId, {
        performedBy: values.performedBy,
        assistantId: values.assistantId ?? null,
      }),
    onSuccess: async (started) => {
      startForm.resetFields(['procedureId'])
      await succeed((tr) => {
        const status = tr.value('procedure', started.procedureStatus)
        return started.visitId === null
          ? tr('notice.started', { n: started.sessionNumber, status })
          : tr('notice.startedOnVisit', { n: started.sessionNumber, visit: started.visitId, status })
      })
    },
    onError: (error) => {
      if (!applyFieldError(startForm, error, inForm(['procedureId', 'performedBy', 'assistantId']))) {
        setPageError(errorText(error))
      }
    },
  })

  const completeSession = useMutation<
    { sessionNumber: number; procedureStatus: string; completedSessions: number; plannedSessions: number },
    ApiError,
    CompleteValues
  >({
    mutationFn: (values) => {
      if (completing === undefined) throw new Error('no session open')
      return clinicalApi.completeSession(completing.session.id, {
        progressNote: blank(values.progressNote),
        nextStepNote: blank(values.nextStepNote),
        dictatedBy: values.dictatedBy ?? null,
        treated: list(values.treated),
      })
    },
    onSuccess: async (done) => {
      setCompleting(undefined)
      await succeed((tr) =>
        tr('notice.completed', {
          n: done.sessionNumber,
          done: done.completedSessions,
          planned: done.plannedSessions,
          status: tr.value('procedure', done.procedureStatus),
        }),
      )
    },
  })

  const data: PatientChart | undefined = chart.data
  const isLast = completing !== undefined && completing.procedure.sessions.filter((s) => s.status === 'Completed').length + 1 >= completing.procedure.plannedSessions
  const endings = data !== undefined && isLast ? endingsOf(data, [completing.procedure.id]) : []
  const teeth = options.data?.teeth ?? []
  // Each language leads with its own tooth name; the other one stays beside it on the tooth card.
  const toothName = (tooth: { name: string; nameVi: string }) => (language === 'vi' ? tooth.nameVi : tooth.name)
  const otherToothName = (tooth: { name: string; nameVi: string }) => (language === 'vi' ? tooth.name : tooth.nameVi)
  const toothOptions = teeth.map((tooth) => ({ value: tooth.code, label: `${tooth.code} · ${toothName(tooth)}` }))
  const liveFindings = (data?.findings ?? []).filter((f) => f.status !== 'EnteredInError')
  const onTooth = (data?.findings ?? []).filter((f) => f.toothCode === selectedTooth)
  const workOnTooth = (data?.procedureTeeth ?? []).filter((p) => p.toothCode === selectedTooth)
  const toothInfo = teeth.find((tooth) => tooth.code === selectedTooth)
  const doctors = (options.data?.staff ?? []).filter((s) => s.role === 'Doctor' && s.employmentStatus !== 'Departed')
  const assistants = (options.data?.staff ?? []).filter((s) => s.role === 'Assistant')
  const procedureOptions = (data?.procedures ?? []).map((p) => ({ value: p.id, label: procedureLabel(t, p) }))
  const unlinkable = new Set((data?.procedures ?? []).filter((p) => p.unlinkable).map((p) => p.id))
  // Only planned work on an open plan can take a tooth (the API refuses the rest).
  const linkProcedureOptions = (data?.procedures ?? [])
    .filter((p) => p.linkable)
    .map((p) => ({ value: p.id, label: procedureLabel(t, p) }))

  const recordColumns: TableProps<ChartFinding>['columns'] = [
    { title: t('column.id'), key: 'id', width: 100, render: (_, f) => shortId(f.id) },
    { title: t('column.tooth'), dataIndex: 'toothCode', key: 'tooth', width: 64 },
    { title: t('column.surfaces'), key: 'surfaces', width: 90, render: (_, f) => f.surfaces ?? t('wholeTooth') },
    {
      title: t('column.condition'),
      dataIndex: 'conditionName',
      key: 'type',
    },
    {
      title: t('column.status'),
      dataIndex: 'status',
      key: 'status',
      render: (value: string) => <Tag color={STATUS_COLOR[value]}>{t.value('finding', value)}</Tag>,
    },
    {
      title: t('column.grade'),
      key: 'grade',
      // Entries from before Phân loại keep the word they were given.
      render: (_, f) => f.grade ?? (f.severity === null ? '—' : t.value('severity', f.severity)),
    },
    {
      title: t('column.charted'),
      key: 'charted',
      render: (_, f) => (
        <Space wrap size={4}>
          {`${clinicTime.format(new Date(f.observedAt))} · ${f.observedByName}`}
          <EnteredBy entry={f.lastEntry} />
        </Space>
      ),
    },
    { title: t('column.note'), dataIndex: 'note', key: 'note', ellipsis: true },
  ]

  const sessionColumns: TableProps<ChartProcedure>['columns'] = [
    { title: t('column.plan'), dataIndex: 'planTitle', key: 'plan', ellipsis: true },
    { title: '#', dataIndex: 'sequence', key: 'sequence', width: 44 },
    {
      title: t('column.procedure'),
      key: 'procedure',
      render: (_, p) => (p.material === null ? p.service : `${p.service} — ${p.material}`),
    },
    {
      title: t('column.status'),
      dataIndex: 'status',
      key: 'status',
      render: (value: string) => <Tag color={STATUS_COLOR[value]}>{t.value('procedure', value)}</Tag>,
    },
    {
      title: t('column.teeth'),
      key: 'teeth',
      render: (_, p) =>
        (data?.procedureTeeth ?? [])
          .filter((link) => link.procedureId === p.id)
          .map((link) => `${link.toothCode}${link.surfaces ? ` ${link.surfaces}` : ''}`)
          .join(', ') || '—',
    },
    {
      title: t('column.sessions'),
      key: 'sessions',
      render: (_, p) => (
        <Space wrap size={4}>
          <Text type="secondary">
            {String(p.sessions.filter((s) => s.status === 'Completed').length)}/{String(p.plannedSessions)}
          </Text>
          {p.sessions.map((s) => (
            <Tag key={s.id} color={s.status === 'Completed' ? 'green' : 'cyan'}>
              {t(s.status === 'Completed' ? 'session.done' : 'session.open', { n: s.sessionNumber })}
              {s.visitId === null ? '' : ` · ${s.visitId}`}
            </Tag>
          ))}
          {p.sessions.map((s) => (
            <EnteredBy key={`by-${s.id}`} entry={s.lastEntry} clinician={s.performedByName} />
          ))}
        </Space>
      ),
    },
    {
      title: t('column.atChair'),
      key: 'actions',
      render: (_, p) => {
        const open = p.sessions.find((s) => s.status === 'Scheduled')
        const corrections = p.sessions
          .filter((s) => s.status === 'Completed')
          .map((s) => (
            <Button
              key={s.id}
              size="small"
              aria-label={tt('correct.aria', { n: s.sessionNumber, service: p.service })}
              onClick={() => setCorrecting({ procedure: p, session: s })}
            >
              {tt('correct.button', { n: s.sessionNumber })}
            </Button>
          ))
        return (
          <Space wrap size={4}>
            {STARTED.has(p.status) && (
              <Button size="small" aria-label={ti('materials.aria', { service: p.service })} onClick={() => setDrawingFor({ id: p.id, service: p.service })}>
                {ti('materials.button')}
              </Button>
            )}
            {corrections}
            {open !== undefined && (
          <Button
            size="small"
            type="primary"
            aria-label={t('session.completeAria', { n: open.sessionNumber, service: p.service })}
            onClick={() => {
              // the modal is destroyed on close, so its form starts empty
              completeSession.reset()
              setCompleting({ procedure: p, session: open })
            }}
          >
            {t('session.complete', { n: open.sessionNumber })}
          </Button>
            )}
          </Space>
        )
      },
    },
  ]

  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Title level={2}>{t('title')}</Title>
        <Paragraph>{t('intro')}</Paragraph>
      </div>

      <Card>
        <Space size="large" align="center" wrap>
          <div>
            <Text strong>{t('patient')}</Text>
            <br />
            <Select
              aria-label={t('patient')}
              style={{ width: 260, marginTop: 4 }}
              placeholder={t('choosePatient')}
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
              <Descriptions.Item label={t('patient')}>{data.patientName}</Descriptions.Item>
              <Descriptions.Item label={t('openVisit')}>
                {data.openVisit === null ? (
                  <Text type="secondary">{t('none')}</Text>
                ) : (
                  <Tag color="purple">
                    {data.openVisit.id} · {t.value('visit', data.openVisit.status)}
                  </Tag>
                )}
              </Descriptions.Item>
              <Descriptions.Item label={t('plans')}>
                <Link to={`/patients/${encodeURIComponent(data.personId)}`}>{t('plansLink')}</Link>
              </Descriptions.Item>
            </Descriptions>
          )}
          {data !== undefined && <Button onClick={() => setTrailOpen(true)}>{tt('trail.open')}</Button>}
        </Space>
      </Card>

      {notice !== undefined && <Alert type="success" showIcon closable title={notice.text(t)} onClose={() => setNotice(undefined)} />}
      {pageError !== undefined && <Alert type="error" showIcon closable title={pageError} onClose={() => setPageError(undefined)} />}

      {data !== undefined && (
        <>
          <Row gutter={16}>
            <Col xs={24} xl={16}>
              <Card title={t('odontogram')}>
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
              <Card title={toothInfo === undefined ? t('tooth') : t('toothTitle', { code: toothInfo.code, name: toothName(toothInfo) })} style={{ height: '100%' }}>
                {toothInfo === undefined ? (
                  <Empty description={t('clickTooth')} />
                ) : (
                  <Space orientation="vertical" style={{ width: '100%' }}>
                    <Text type="secondary">
                      {t('toothSubtitle', { name: otherToothName(toothInfo), surfaces: toothInfo.validSurfaces })}
                    </Text>
                    <Text strong>{t('findings')}</Text>
                    {onTooth.length === 0 && <Text type="secondary">{t('nothingCharted')}</Text>}
                    {onTooth.map((f) => (
                      <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ textDecoration: f.status === 'EnteredInError' ? 'line-through' : 'none' }}>
                          {f.conditionName} {f.surfaces ?? t('wholeTooth')}
                        </span>
                        <Tag color={STATUS_COLOR[f.status]}>{t.value('finding', f.status)}</Tag>
                        <Text type="secondary">{shortId(f.id)}</Text>
                        {f.status !== 'EnteredInError' && (
                          <Button
                            size="small"
                            type="link"
                            danger
                            aria-label={t('enteredInErrorFor', { id: f.id })}
                            onClick={() => markInError.mutate(f.id)}
                          >
                            {t('enteredInError')}
                          </Button>
                        )}
                      </div>
                    ))}
                    <Text strong>{t('work')}</Text>
                    {workOnTooth.length === 0 && <Text type="secondary">{t('noWork')}</Text>}
                    {workOnTooth.map((p) => (
                      <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span>
                          {p.service} {p.surfaces ?? ''}
                        </span>
                        <Tag color={STATUS_COLOR[p.procedureStatus]}>{t.value('procedure', p.procedureStatus)}</Tag>
                        {p.addressesConditionIds.map((id) => <Text key={id} type="secondary">{t('treats', { id: shortId(id) })}</Text>)}
                        {unlinkable.has(p.procedureId) && (
                          <Button
                            size="small"
                            type="link"
                            danger
                            aria-label={t('unlinkFor', { id: p.id })}
                            loading={unlinkTooth.isPending && unlinkTooth.variables.id === p.id}
                            onClick={() => unlinkTooth.mutate(p)}
                          >
                            {t('unlink')}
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
              <Card title={t('finding.title')}>
                <Form<FindingValues>
                  form={findingForm}
                  layout="vertical"
                  initialValues={{ status: 'Active', toothCode: selectedTooth }}
                  onFinish={(values) => recordFinding.mutate(values)}
                >
                  <Row gutter={8}>
                    <Col span={8}>
                      <Form.Item label={t('column.tooth')} name="toothCode" rules={[{ required: true, message: t('finding.ruleTooth') }]}>
                        <Select aria-label={t('finding.tooth')} showSearch optionFilterProp="label" options={toothOptions} />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label={t('finding.condition')} name="conditionType" rules={[{ required: true, message: t('finding.ruleCondition') }]}>
                        <Select
                          aria-label={t('finding.condition')}
                          showSearch={typedSearch}
                          options={(options.data?.conditionTypes ?? []).filter((c) => c.offered).map((c) => ({
                            value: c.value,
                            label: c.bySurface ? c.name : t('finding.wholeToothOption', { condition: c.name }),
                          }))}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label={t('finding.surfaces')} name="surfaces" extra={t('finding.surfacesOrder')}>
                        <Input aria-label={t('finding.surfacesAria')} placeholder={t('finding.surfacesExample')} maxLength={5} />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label={t('finding.grade')} name="grade">
                        <Select
                          aria-label={t('finding.grade')}
                          allowClear
                          showSearch
                          optionFilterProp="label"
                          options={[0, 1, 2, 3, 4].map((n) => ({ value: n, label: String(n) }))}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label={t('finding.status')} name="status">
                        <Select
                          aria-label={t('finding.statusAria')}
                          options={(options.data?.chartableStatuses ?? []).map((s) => ({ value: s, label: t.value('finding', s) }))}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label={t('finding.note')} name="note">
                        <Input aria-label={t('finding.noteAria')} />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Button type="primary" htmlType="submit" loading={recordFinding.isPending}>
                    {t('finding.submit')}
                  </Button>
                </Form>
              </Card>
            </Col>
            <Col xs={24} xl={12}>
              <Card title={t('link.title')}>
                <Form<LinkValues>
                  form={linkForm}
                  layout="vertical"
                  initialValues={{ toothCode: selectedTooth }}
                  onFinish={(values) => linkTooth.mutate(values)}
                >
                  <Form.Item label={t('link.procedure')} name="procedureId" rules={[{ required: true, message: t('link.ruleProcedure') }]}>
                    <Select aria-label={t('link.procedureAria')} showSearch optionFilterProp="label" options={linkProcedureOptions} />
                  </Form.Item>
                  <Row gutter={8}>
                    <Col span={8}>
                      <Form.Item label={t('column.tooth')} name="toothCode" rules={[{ required: true, message: t('finding.ruleTooth') }]}>
                        <Select aria-label={t('link.toothAria')} showSearch optionFilterProp="label" options={toothOptions} />
                      </Form.Item>
                    </Col>
                    <Col span={6}>
                      <Form.Item label={t('finding.surfaces')} name="surfaces">
                        <Input aria-label={t('link.surfacesAria')} placeholder={t('finding.surfacesExample')} maxLength={5} />
                      </Form.Item>
                    </Col>
                    <Col span={10}>
                      <Form.Item label={t('link.treats')} name="addressesConditionIds">
                        <Select
                          mode="multiple"
                          aria-label={t('link.treats')}
                          allowClear
                          showSearch
                          optionFilterProp="label"
                          options={liveFindings
                            .filter((f) => f.toothCode === linkToothCode)
                            .map((f) => ({ value: f.id, label: findingLabel(t, f) }))}
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Button type="primary" htmlType="submit" loading={linkTooth.isPending}>
                    {t('link.submit')}
                  </Button>
                </Form>
              </Card>
            </Col>
          </Row>

          <Card title={t('session.title')}>
            <Form<StartValues>
              form={startForm}
              layout="inline"
              style={{ marginBottom: 16, rowGap: 8 }}
              initialValues={{ performedBy: 'st-doc01' }}
              onFinish={(values) => startSession.mutate(values)}
            >
              <Form.Item name="procedureId" rules={[{ required: true, message: t('link.ruleProcedure') }]}>
                <Select
                  aria-label={t('session.procedureAria')}
                  placeholder={t('link.procedure')}
                  style={{ width: 380 }}
                  showSearch
                  optionFilterProp="label"
                  options={procedureOptions}
                />
              </Form.Item>
              <Form.Item name="performedBy" rules={[{ required: true, message: t('session.ruleDoctor') }]}>
                <Select
                  aria-label={t('session.doctor')}
                  style={{ width: 180 }}
                  options={doctors.map((d) => ({ value: d.id, label: d.fullName }))}
                />
              </Form.Item>
              <Form.Item name="assistantId">
                <Select
                  aria-label={t('session.assistant')}
                  placeholder={t('session.assistant')}
                  allowClear
                  style={{ width: 160 }}
                  options={assistants.map((a) => ({ value: a.id, label: a.fullName }))}
                />
              </Form.Item>
              <Button type="primary" htmlType="submit" loading={startSession.isPending}>
                {t('session.start')}
              </Button>
            </Form>
            <Table<ChartProcedure>
              rowKey="id"
              size="small"
              columns={sessionColumns}
              dataSource={data.procedures}
              pagination={false}
              locale={{ emptyText: t('session.empty') }}
            />
          </Card>

          <Card title={t('record.title')}>
            <Paragraph type="secondary">{t('record.intro')}</Paragraph>
            <Table<ChartFinding>
              rowKey="id"
              size="small"
              columns={recordColumns}
              dataSource={data.findings}
              pagination={false}
              onRow={(f) => ({ style: f.status === 'EnteredInError' ? { opacity: 0.55, textDecoration: 'line-through' } : {} })}
            />
          </Card>
        </>
      )}

      <Modal
        open={completing !== undefined}
        title={
          completing === undefined
            ? ''
            : t('complete.title', {
                n: completing.session.sessionNumber,
                planned: completing.procedure.plannedSessions,
                service: completing.procedure.service,
              })
        }
        okText={t('complete.ok')}
        confirmLoading={completeSession.isPending}
        onOk={() => completeForm.submit()}
        onCancel={() => setCompleting(undefined)}
        destroyOnHidden
      >
        <Paragraph type="secondary">
          {isLast ? t('complete.last') : t('complete.notLast')}
        </Paragraph>
        <Form<CompleteValues>
          form={completeForm}
          layout="vertical"
          // Someone other than a doctor is typing the doctor's words: say whose.
          initialValues={{ dictatedBy: completing?.session.performedBy, treated: overAtFirst(endings) }}
          onFinish={(values) => completeSession.mutate(values)}
        >
          <Descriptions size="small" column={2} style={{ marginBottom: 12 }}>
            <Descriptions.Item label={tt('dictation.performer')}>{completing?.session.performedByName}</Descriptions.Item>
            <Descriptions.Item label={tt('dictation.typist')}>{actingUser.name}</Descriptions.Item>
          </Descriptions>
          <Form.Item label={tt('dictation.dictatedBy')} name="dictatedBy" extra={tt('dictation.dictatedByHelp')}>
            <Select
              aria-label={tt('dictation.dictatedBy')}
              allowClear
              options={doctors.map((d) => ({ value: d.id, label: d.fullName }))}
            />
          </Form.Item>
          {endings.length > 0 && <Form.Item name="treated"><OverTicks endings={endings} /></Form.Item>}
          <Form.Item label={t('complete.progress')} name="progressNote">
            <Input.TextArea rows={2} aria-label={t('complete.progress')} />
          </Form.Item>
          <Form.Item label={t('complete.nextStep')} name="nextStepNote">
            <Input.TextArea rows={2} aria-label={t('complete.nextStep')} />
          </Form.Item>
        </Form>
        {completeSession.isError && (
          <Alert type="error" showIcon title={`${completeSession.error.code}: ${completeSession.error.message}`} />
        )}
      </Modal>

      <CorrectSessionModal
        correcting={correcting}
        onClose={() => setCorrecting(undefined)}
        onCorrected={async (n) => {
          setCorrecting(undefined)
          await succeed((tr) => tr('notice.corrected', { n }))
        }}
      />
      <MaterialsModal procedure={drawingFor} onClose={() => setDrawingFor(undefined)} />
      {personId !== undefined && <TrailDrawer personId={personId} open={trailOpen} onClose={() => setTrailOpen(false)} />}
    </Space>
  )
}
