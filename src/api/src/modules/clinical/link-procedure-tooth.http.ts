import { z } from 'zod'

import { optionalText } from '../../platform/http/fields.js'
import { addressesConditionIds, optionalSurfaces, toothCode } from './fields.http.js'
import type { LinkProcedureToothInput } from './link-procedure-tooth.js'

export const linkProcedureToothBody = z.object({
  toothCode,
  surfaces: optionalSurfaces,
  addressesConditionIds,
  role: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.enum(['Primary', 'Abutment', 'Pontic']).optional()),
  note: optionalText(1000),
})

export function toLinkProcedureToothInput(
  procedureId: string,
  body: z.infer<typeof linkProcedureToothBody>,
): LinkProcedureToothInput {
  return {
    procedureId,
    toothCode: body.toothCode,
    surfaces: body.surfaces ?? null,
    addressesConditionIds: body.addressesConditionIds,
    role: body.role ?? null,
    note: body.note ?? null,
  }
}
