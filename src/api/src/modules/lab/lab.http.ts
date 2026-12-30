import { z } from 'zod'

import { blankToUndefined, id, isCalendarDate, optionalId, optionalText } from '../../platform/http/fields.js'
import { toLocalDate } from '../../shared/time.js'
import type { WhichLab } from './new-lab.js'
import type { SendWorkInput } from './send-work.js'

const day = z.string().trim().refine(isCalendarDate, 'must be a real calendar day (YYYY-MM-DD)').transform(toLocalDate)
/** Whole đồng. Left out: not known yet. */
const cost = z.preprocess(blankToUndefined, z.number().int().min(0).max(9_999_999_999).optional()).transform((v) => v ?? null)
const words = (max: number) => optionalText(max).transform((v) => v ?? null)

/** A labo there is, or the name of a new one. */
const lab = { labId: optionalId, labName: optionalText(100), labPhone: words(30) }
const whichLab = (v: { labId?: string | undefined; labName?: string | undefined; labPhone: string | null }): WhichLab =>
  v.labId !== undefined ? { labId: v.labId } : { labName: v.labName ?? '', labPhone: v.labPhone }
const oneLab = (v: { labId?: string | undefined; labName?: string | undefined }): boolean => (v.labId === undefined) !== (v.labName === undefined)
const ONE_LAB = { message: 'one labo, known or new', path: ['labId'] }

export const sendWorkBody = z.object({
  planId: id,
  procedureIds: z.array(id).min(1).max(50).refine((ids) => new Set(ids).size === ids.length, 'each service once'),
  ...lab, shade: words(40), instructions: words(2000), sentOn: day, dueOn: day, costVnd: cost,
}).refine(oneLab, ONE_LAB)

export const toSendWork = ({ planId, procedureIds, shade, instructions, sentOn, dueOn, costVnd, ...v }: z.output<typeof sendWorkBody>): SendWorkInput =>
  ({ planId, procedureIds, lab: whichLab(v), shade, instructions, sentOn, dueOn, costVnd })

export const receiveBody = z.object({ returnedOn: day, costVnd: cost })
