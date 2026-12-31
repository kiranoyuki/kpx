/** HTTP shape for a chair: its name, as it is shown everywhere. */

import { z } from 'zod'

export const chairBody = z.object({ name: z.string().trim().min(1).max(40).transform((s) => s.replace(/\s+/g, ' ').normalize('NFC')) })
