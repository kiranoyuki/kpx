/**
 * Draw material at the chair (slice S15), from a started procedure on the
 * clinical record: what the procedure has used so far, and a draw. With no
 * lot chosen the API picks by FEFO; a lot chosen by hand that is not next,
 * or is past its date, is refused with the API's reason.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Form, Input, InputNumber, List, Modal, Select, Space, Typography } from 'antd'
import { useState } from 'react'

import type { ApiError } from '../../shared/api/client'
import { Actor } from '../../shared/components/Actor'
import { applyFieldError, errorText, fieldIn } from '../../shared/forms/fieldErrors'
import { useT, type Worded } from '../../shared/i18n/messages'
import { formatClinicTime } from '../billing/api'
import { inventoryApi } from './api'
import { inventoryMessages, type InventoryText } from './messages'

const FIELDS = ['batchId', 'quantity', 'notes'] as const

interface DrawValues { itemId: string; batchId?: string; quantity: number; notes?: string }

export interface ForProcedure { id: string; service: string }

export function MaterialsModal({ procedure, onClose }: { procedure: ForProcedure | undefined; onClose: () => void }) {
  const t = useT(inventoryMessages)
  const queryClient = useQueryClient()
  const [form] = Form.useForm<DrawValues>()
  const [notice, setNotice] = useState<Worded<InventoryText> | undefined>()
  const itemId = Form.useWatch('itemId', form)
  const stock = useQuery({ queryKey: ['inventory'], queryFn: inventoryApi.stock, enabled: procedure !== undefined })
  const used = useQuery({
    queryKey: ['materials', procedure?.id],
    queryFn: () => inventoryApi.materials(procedure?.id ?? ''),
    enabled: procedure !== undefined,
  })
  const item = stock.data?.items.find((i) => i.id === itemId)
  const next = item?.lots.find((l) => l.pickNext)

  const draw = useMutation<{ lotNumber: string }, ApiError, DrawValues>({
    mutationFn: (v) => inventoryApi.consume(v.itemId, {
      batchId: v.batchId ?? null, quantity: v.quantity, procedureId: procedure?.id ?? null, notes: v.notes?.trim() || null,
    }),
    onSuccess: async (r, v) => {
      const drawn = stock.data?.items.find((i) => i.id === v.itemId)
      setNotice({ text: (tr) => tr('draw.done', { quantity: v.quantity, unit: drawn?.unit ?? '', item: drawn?.name ?? '', lot: r.lotNumber }) })
      form.resetFields()
      await queryClient.invalidateQueries({ queryKey: ['inventory'] })
      await queryClient.invalidateQueries({ queryKey: ['materials', procedure?.id] })
    },
    onError: (error) => applyFieldError(form, error, fieldIn(FIELDS)),
  })

  return (
    <Modal
      open={procedure !== undefined}
      title={procedure === undefined ? '' : t('materials.title', { service: procedure.service })}
      okText={t('draw.ok')}
      confirmLoading={draw.isPending}
      onOk={() => form.submit()}
      onCancel={onClose}
      afterOpenChange={(open) => {
        if (!open) {
          draw.reset()
          setNotice(undefined)
        }
      }}
      destroyOnHidden
      width={640}
    >
      <List
        size="small"
        header={<Typography.Text strong>{t('materials.used')}</Typography.Text>}
        dataSource={used.data?.materials ?? []}
        locale={{ emptyText: t('materials.none') }}
        renderItem={(m) => (
          <List.Item data-testid="material">
            <span>{t('materials.line', { quantity: m.quantity, unit: m.unit, item: m.item, lot: m.lotNumber })}</span>
            <Actor>{t('materials.by', { name: m.by, at: formatClinicTime(m.at) })}</Actor>
          </List.Item>
        )}
        style={{ marginBottom: 16 }}
      />
      {notice !== undefined && <Alert type="success" showIcon title={notice.text(t)} style={{ marginBottom: 12 }} />}
      <Form<DrawValues> form={form} layout="vertical" initialValues={{ quantity: 1 }} onFinish={(v) => draw.mutate(v)}>
        <Form.Item label={t('draw.item')} name="itemId" rules={[{ required: true, message: t('receive.required') }]}>
          <Select
            aria-label={t('draw.item')}
            showSearch
            optionFilterProp="label"
            options={(stock.data?.items ?? []).filter((i) => i.onHand > 0).map((i) => ({ value: i.id, label: `${i.name} · ${i.onHand} ${i.unit}` }))}
            onChange={() => form.setFieldValue('batchId', undefined)}
          />
        </Form.Item>
        <Space align="start">
          <Form.Item label={t('draw.lot')} name="batchId">
            <Select
              aria-label={t('draw.lot')}
              allowClear
              style={{ width: 300 }}
              placeholder={next === undefined ? '' : t('draw.fefo', { lot: next.lotNumber })}
              options={(item?.lots ?? []).map((l) => ({ value: l.id, label: `${l.lotNumber} · ${l.expiryDate} · ${l.remaining}` }))}
            />
          </Form.Item>
          <Form.Item label={t('draw.quantity')} name="quantity" rules={[{ required: true, message: t('receive.required') }]}>
            <InputNumber aria-label={t('draw.quantity')} min={1} precision={0} />
          </Form.Item>
        </Space>
        <Form.Item label={t('draw.notes')} name="notes"><Input aria-label={t('draw.notes')} /></Form.Item>
      </Form>
      {draw.isError && fieldIn(FIELDS)(draw.error.field ?? '') === undefined && <Alert type="error" showIcon title={errorText(draw.error)} />}
    </Modal>
  )
}
