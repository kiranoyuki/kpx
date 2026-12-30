import { InputNumber } from 'antd'
import type { ComponentProps } from 'react'

/** Whole đồng, grouped as it is typed. */
export function MoneyInput(props: ComponentProps<typeof InputNumber<string | number>>) {
  return (
    <InputNumber<string | number>
      min={0} precision={0} style={{ width: '100%' }}
      formatter={(v) => (v === undefined || String(v) === '' ? '' : Number(v).toLocaleString('vi-VN'))}
      // An emptied box is no amount, not 0 đ.
      parser={(v) => (v ?? '').replace(/\D/g, '')}
      {...props}
    />
  )
}
