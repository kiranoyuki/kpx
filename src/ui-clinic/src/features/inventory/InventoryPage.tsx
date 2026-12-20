/**
 * Stock (slice S15): each item's on-hand against its reorder threshold, its
 * lots in FEFO order with how near each is to expiry, receiving a delivery
 * and writing an expired lot off. Every state shown is the API's, judged on
 * the clinic's today. Low stock is read here and restocked by staff
 * (`decisions.md`, ruling 5).
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, DatePicker, Form, Input, InputNumber, Modal, Space, Table, Tag, Typography } from 'antd'
import type { TableProps } from 'antd'
import type { Dayjs } from 'dayjs'
import { useState } from 'react'

import type { ApiError } from '../../shared/api/client'
import { applyFieldError, errorText, fieldIn } from '../../shared/forms/fieldErrors'
import { useT, type Translate, type Worded } from '../../shared/i18n/messages'
import { formatClinicTime, formatVnd } from '../billing/api'
import { inventoryApi, LOT_COLOR, STOCK_COLOR, type StockItem, type StockLot } from './api'
import { inventoryMessages, type InventoryText } from './messages'

const { Title, Paragraph } = Typography
type T = Translate<InventoryText>
const RECEIVE_FIELDS = ['lotNumber', 'expiryDate', 'quantity', 'unitCostVnd', 'notes'] as const

interface ReceiveValues { lotNumber: string; expiryDate: Dayjs; quantity: number; unitCostVnd: number; notes?: string }

function ReceiveModal({ item, onClose, onDone }: { item: StockItem | undefined; onClose: () => void; onDone: (n: Worded<InventoryText>) => void }) {
  const t = useT(inventoryMessages)
  const [form] = Form.useForm<ReceiveValues>()
  const receive = useMutation<{ onHand: number }, ApiError, ReceiveValues>({
    mutationFn: (v) => inventoryApi.receive(item?.id ?? '', {
      lotNumber: v.lotNumber.trim(), expiryDate: v.expiryDate.format('YYYY-MM-DD'), quantity: v.quantity, unitCostVnd: v.unitCostVnd,
      notes: v.notes?.trim() || null,
    }),
    onSuccess: (r, v) => {
      if (item === undefined) return
      onDone({ text: (tr) => tr('receive.done', { lot: v.lotNumber.trim(), name: item.name, onHand: r.onHand, unit: item.unit }) })
    },
    onError: (error) => applyFieldError(form, error, fieldIn(RECEIVE_FIELDS)),
  })
  const required = [{ required: true, message: t('receive.required') }]
  return (
    <Modal
      open={item !== undefined}
      title={item === undefined ? '' : t('receive.title', { name: item.name })}
      okText={t('receive.ok')}
      confirmLoading={receive.isPending}
      onOk={() => form.submit()}
      onCancel={onClose}
      destroyOnHidden
    >
      <Form<ReceiveValues> form={form} layout="vertical" onFinish={(v) => receive.mutate(v)}>
        <Form.Item label={t('receive.lot')} name="lotNumber" rules={required}><Input aria-label={t('receive.lot')} /></Form.Item>
        <Form.Item label={t('receive.expiry')} name="expiryDate" rules={required}><DatePicker aria-label={t('receive.expiry')} /></Form.Item>
        <Space>
          <Form.Item label={t('receive.quantity', { unit: item?.unit ?? '' })} name="quantity" rules={required}>
            <InputNumber aria-label={t('receive.quantity', { unit: item?.unit ?? '' })} min={1} precision={0} />
          </Form.Item>
          <Form.Item label={t('receive.cost')} name="unitCostVnd" rules={required}>
            <InputNumber aria-label={t('receive.cost')} min={0} precision={0} style={{ width: 160 }} />
          </Form.Item>
        </Space>
        <Form.Item label={t('receive.notes')} name="notes"><Input aria-label={t('receive.notes')} /></Form.Item>
      </Form>
      {receive.isError && fieldIn(RECEIVE_FIELDS)(receive.error.field ?? '') === undefined && <Alert type="error" showIcon title={errorText(receive.error)} />}
    </Modal>
  )
}

function lotColumns(t: T, item: StockItem, writeOff: (lot: StockLot) => void, pending: boolean): TableProps<StockLot>['columns'] {
  return [
    { title: t('col.lot'), dataIndex: 'lotNumber', key: 'lot' },
    { title: t('col.expires'), dataIndex: 'expiryDate', key: 'expires' },
    { title: t('col.left'), key: 'left', render: (_v, l) => `${l.remaining} ${item.unit}` },
    {
      title: t('col.state'),
      key: 'state',
      render: (_v, l) => (
        <Space size={4}>
          <Tag color={LOT_COLOR[l.state]}>{t(`lot.${l.state}`)}</Tag>
          {l.pickNext && <Tag color="blue">{t('lot.next')}</Tag>}
        </Space>
      ),
    },
    { title: t('col.cost'), key: 'cost', align: 'right', render: (_v, l) => formatVnd(l.unitCostVnd) },
    {
      title: t('col.actions'),
      key: 'actions',
      render: (_v, l) => l.state === 'Expired' && (
        <Button size="small" danger loading={pending} aria-label={t('writeOff.aria', { lot: l.lotNumber })} onClick={() => writeOff(l)}>
          {t('writeOff.button')}
        </Button>
      ),
    },
  ]
}

export function InventoryPage() {
  const t = useT(inventoryMessages)
  const queryClient = useQueryClient()
  const stock = useQuery({ queryKey: ['inventory'], queryFn: inventoryApi.stock })
  const [receiving, setReceiving] = useState<StockItem | undefined>()
  const [notice, setNotice] = useState<Worded<InventoryText> | undefined>()
  const settle = async (n: Worded<InventoryText>) => {
    setNotice(n)
    setReceiving(undefined)
    await queryClient.invalidateQueries({ queryKey: ['inventory'] })
  }
  const writeOff = useMutation<{ writtenOff: number }, ApiError, { item: StockItem; lot: StockLot }>({
    mutationFn: ({ lot }) => inventoryApi.writeOff(lot.id),
    onSuccess: (r, { item, lot }) => settle({ text: (tr) => tr('writeOff.done', { count: r.writtenOff, unit: item.unit, lot: lot.lotNumber }) }),
  })

  const items = stock.data?.items ?? []
  const low = items.filter((i) => i.state !== 'Ok')
  const columns: TableProps<StockItem>['columns'] = [
    { title: t('col.item'), dataIndex: 'name', key: 'name' },
    { title: t('col.onHand'), key: 'onHand', render: (_v, i) => `${i.onHand} ${i.unit}` },
    { title: t('col.reorderAt'), dataIndex: 'reorderAt', key: 'reorderAt' },
    { title: t('col.state'), key: 'state', render: (_v, i) => <Tag color={STOCK_COLOR[i.state]}>{t(`stock.${i.state}`)}</Tag> },
    { title: t('col.vendor'), key: 'vendor', render: (_v, i) => i.vendor ?? '—' },
    { title: t('col.lastRestocked'), key: 'restocked', render: (_v, i) => (i.lastRestocked === null ? '—' : formatClinicTime(i.lastRestocked)) },
    {
      title: t('col.actions'),
      key: 'actions',
      render: (_v, i) => (
        <Button size="small" aria-label={t('receive.aria', { name: i.name })} onClick={() => setReceiving(i)}>{t('receive.button')}</Button>
      ),
    },
  ]

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Title level={2}>{t('title')}</Title>
        <Paragraph>{t('intro')}</Paragraph>
      </div>
      {low.length > 0 && (
        <Alert
          type="warning"
          showIcon
          data-testid="low-stock"
          title={t('low.title')}
          description={low.map((i) => <div key={i.id}>{t('low.item', { name: i.name, onHand: i.onHand, unit: i.unit, reorderAt: i.reorderAt })}</div>)}
        />
      )}
      {notice !== undefined && <Alert type="success" showIcon title={notice.text(t)} />}
      {writeOff.isError && <Alert type="error" showIcon title={errorText(writeOff.error)} />}
      <Table<StockItem>
        rowKey="id"
        size="small"
        loading={stock.isLoading}
        columns={columns}
        dataSource={items}
        pagination={false}
        expandable={{
          expandedRowRender: (item) => (
            <Table<StockLot>
              rowKey="id"
              size="small"
              columns={lotColumns(t, item, (lot) => writeOff.mutate({ item, lot }), writeOff.isPending)}
              dataSource={item.lots}
              pagination={false}
              locale={{ emptyText: t('lots.empty') }}
            />
          ),
        }}
      />
      <ReceiveModal item={receiving} onClose={() => setReceiving(undefined)} onDone={settle} />
    </Space>
  )
}
