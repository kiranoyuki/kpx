import { z } from 'zod'

import { id, isCalendarDate } from '../../platform/http/fields.js'
import { toLocalDate } from '../../shared/time.js'

/** Whole đồng, as many digits as the page lets anyone type. */
const vnd = z.number().int().min(0).max(9_999_999_999)

const day = z.string().trim().refine(isCalendarDate, 'must be a real calendar day (YYYY-MM-DD)').transform(toLocalDate)

export const setPricesBody = z.object({
  effectiveFrom: day.nullable().default(null),
  prices: z.array(z.object({ serviceId: id, unitPriceVnd: vnd })).min(1).max(1000)
    .refine((prices) => new Set(prices.map((p) => p.serviceId)).size === prices.length, 'a service can have one price here'),
})

export const takeBackBody = z.object({ from: day })
