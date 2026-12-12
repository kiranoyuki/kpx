/**
 * The HTTP boundary for the desk quote: `?today=pr-1,pr-2` names today's
 * items. Absent or empty means nothing is done today.
 */

import { z } from 'zod'

export const quoteProposalQuery = z.object({
  today: z
    .string()
    .optional()
    .transform((value) =>
      (value ?? '')
        .split(',')
        .map((part) => part.trim())
        .filter((part) => part !== ''),
    )
    .pipe(z.array(z.string().max(100)).max(100)),
})
