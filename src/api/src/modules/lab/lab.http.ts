import { z } from 'zod'

import { blankToUndefined, id, isCalendarDate, optionalId, optionalText } from '../../platform/http/fields.js'
import { toLocalDate } from '../../shared/time.js'
import type { ChangeOrderInput } from './change-order.js'
import { AGAIN_REASONS } from './domain/lab-order.js'
import type { WhichLab } from './new-lab.js'
import type { SendWorkInput } from './send-work.js'

const day = z.string().trim().refine(isCalendarDate, 'must be a real calendar day (YYYY-MM-DD)').transform(toLocalDate)
/** Whole đồng. Left out: not known yet. */
const price = z.preprocess(blankToUndefined, z.number().int().min(0).max(9_999_999_999).optional()).transform((v) => v ?? null)
const words = (max: number) => optionalText(max).transform((v) => v ?? null)
/** One item for one service; several lines can be for the same one. */
const priced = {
  procedureId: id, item: words(100), unit: words(20), priceVnd: price, addToList: z.boolean().default(false),
  units: z.preprocess(blankToUndefined, z.number().int().min(1).max(999).optional()).transform((v) => v ?? null),
}
const prices = z.array(z.object(priced)).max(500).default([])

/** A labo there is, or the name of a new one. */
const lab = { labId: optionalId, labName: optionalText(100), labPhone: words(30) }
const whichLab = (v: { labId?: string | undefined; labName?: string | undefined; labPhone: string | null }): WhichLab =>
  v.labId !== undefined ? { labId: v.labId } : { labName: v.labName ?? '', labPhone: v.labPhone }
const oneLab = (v: { labId?: string | undefined; labName?: string | undefined }): boolean => (v.labId === undefined) !== (v.labName === undefined)
const ONE_LAB = { message: 'one labo, known or new', path: ['labId'] }

export const sendWorkBody = z.object({
  planId: id,
  procedureIds: z.array(id).min(1).max(50).refine((ids) => new Set(ids).size === ids.length, 'each service once'),
  ...lab, shade: words(40), instructions: words(2000), sentOn: day, dueOn: day, prices,
}).refine(oneLab, ONE_LAB).refine((v) => v.prices.every((p) => v.procedureIds.includes(p.procedureId)), { message: 'only for a service that is sent', path: ['prices'] })

export const toSendWork = ({ planId, procedureIds, shade, instructions, sentOn, dueOn, prices: given, ...v }: z.output<typeof sendWorkBody>): SendWorkInput =>
  ({ planId, procedureIds, lab: whichLab(v), shade, instructions, sentOn, dueOn, prices: given })

export const receiveBody = z.object({ returnedOn: day, prices })

export const sendAgainBody = z.object({ reason: z.enum(AGAIN_REASONS), instructions: z.string().trim().min(1).max(2000), sentOn: day, dueOn: day, prices })
export const fitBody = z.object({ fittedOn: day })
export const cancelBody = z.object({ reason: z.string().trim().min(1).max(2000) })

/** All of it is sent, but only the prices that were on the form. */
export const changeOrderBody = z.object({
  ...lab, shade: words(40), dueOn: day,
  prices: z.array(z.object({ number: z.number().int().positive(), ...priced })).max(500).default([]),
}).refine(oneLab, ONE_LAB)

export const toChangeOrder = (orderId: string, { shade, dueOn, prices: given, ...v }: z.output<typeof changeOrderBody>): ChangeOrderInput => ({ orderId, lab: whichLab(v), shade, dueOn, prices: given })

export const findOrdersQuery = z.object({
  show: z.enum(['open', 'done']).default('open'), search: z.string().max(100).default(''), page: z.coerce.number().int().min(1).default(1),
  labId: optionalId.transform((v) => v ?? null),
})

export const labBody = z.object({ name: z.string().trim().min(1).max(100), phone: words(30) })

export const productBody = z.object({ name: z.string().trim().min(1).max(100), unit: words(20), priceVnd: price, note: words(200) })
export const copyBody = z.object({ fromLabId: id })
export const removeProductsBody = z.object({ productIds: z.array(id).min(1).max(500) })

const side = z.preprocess(blankToUndefined, day.optional()).transform((v) => v ?? null)
/** A side left empty has no limit. */
export const costsQuery = z.object({ from: side, to: side }).refine((v) => v.from === null || v.to === null || v.from <= v.to, { message: 'must not be after `to`', path: ['from'] })
