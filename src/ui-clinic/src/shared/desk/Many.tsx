import { Select, type SelectProps } from 'antd'
import { useState } from 'react'

/** Several of a list, such as teeth. The list closes after each one, put on or taken off: left open, the Tab key would choose another. */
export function Many({ onChange, ...rest }: Omit<SelectProps<string[]>, 'mode' | 'open' | 'onOpenChange'>) {
  const [open, setOpen] = useState(false)
  return <Select<string[]> {...rest} mode="multiple" open={open} onOpenChange={setOpen} onChange={(all, options) => { onChange?.(all, options); setOpen(false) }} />
}
