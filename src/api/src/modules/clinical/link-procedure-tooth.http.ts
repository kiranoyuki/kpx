import { z } from 'zod'

import { optionalId, optionalText } from '../../platform/http/fields.js'
import { optionalSurfaces, toothCode } from './fields.http.js'
import type { LinkProcedureToothInput } from './link-procedure-tooth.js'

export const linkProcedureToothBody = z.object({
  toothCode,
  surfaces: optionalSurfaces,
  addressesConditionId: optionalId,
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
    addressesConditionId: body.addressesConditionId ?? null,
    role: body.role ?? null,
    note: body.note ?? null,
  }
}
