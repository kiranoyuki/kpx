import { describe, expect, it } from 'vitest'

import { formatClinicTime, formatVnd } from '../src/features/billing/api'

describe('billing display', () => {
  it('shows a stored UTC time in clinic wall time, with or without a zone', () => {
    // 03:40 UTC is 10:40 in Hồ Chí Minh City (UTC+7).
    expect(formatClinicTime('2026-09-03 03:40:00')).toBe(formatClinicTime('2026-09-03T03:40:00Z'))
    expect(formatClinicTime('2026-09-03T03:40:00.000Z')).toContain('10:40')
  })

  it('shows đồng the Vietnamese way', () => {
    expect(formatVnd(5_940_000)).toBe('5.940.000 ₫')
  })
})
