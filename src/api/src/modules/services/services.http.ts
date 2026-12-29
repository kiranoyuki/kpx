import { z } from 'zod'

import { id, isCalendarDate } from '../../platform/http/fields.js'
import { toLocalDate } from '../../shared/time.js'
import { LEAVES, SCOPES } from './domain/charging.js'

/** Whole đồng, as many digits as the page lets anyone type. */
const vnd = z.number().int().min(0).max(9_999_999_999)

const day = z.string().trim().refine(isCalendarDate, 'must be a real calendar day (YYYY-MM-DD)').transform(toLocalDate)

const groupName = z.string().trim().min(1).max(80)
export const groupBody = z.object({ name: groupName })

/** All of it is sent, when adding and when changing: what is missing is refused, never reset. */
const service = z.object({
  name: z.string().trim().min(1).max(200),
  leaves: z.enum(LEAVES).nullable(),
  isSpecial: z.boolean(),
  // Filed in a group there is, or in a new one of this name: one of the two.
  group: z.union([
    z.object({ groupId: id, newGroup: z.null().default(null) }),
    z.object({ groupId: z.null().default(null), newGroup: groupName }),
  ]),
})
/** Numbers are kept in capitals: "sv000351" is SV000351. */
const code = z.string().trim().toUpperCase().min(1).max(30)

export const addServiceBody = service.extend({ code, toothScope: z.enum(SCOPES), unitPriceVnd: vnd.nullable().default(null) })
export const changeServiceBody = service.extend({ code: code.nullable(), toothScope: z.enum(SCOPES).nullable() })

export const setPricesBody = z.object({
  effectiveFrom: day.nullable().default(null),
  prices: z.array(z.object({ serviceId: id, unitPriceVnd: vnd })).min(1).max(1000)
    .refine((prices) => new Set(prices.map((p) => p.serviceId)).size === prices.length, 'a service can have one price here'),
})

export const takeBackBody = z.object({ from: day })
