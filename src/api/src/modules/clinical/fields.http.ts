/**
 * Zod pieces the clinical `.http.ts` files share. HTTP boundary only — no use
 * case imports this (`conventions.md` §2).
 */

import { z } from 'zod'

export const id = z.string().trim().min(1).max(100)

export const idParam = z.object({ id })
