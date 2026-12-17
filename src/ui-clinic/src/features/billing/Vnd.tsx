import { formatVnd } from './api'

/** An amount in đồng, never broken across lines in a table cell. */
export function Vnd({ amount, strong = false }: { amount: number; strong?: boolean }) {
  return <span style={{ whiteSpace: 'nowrap', fontWeight: strong ? 600 : undefined }}>{formatVnd(amount)}</span>
}
