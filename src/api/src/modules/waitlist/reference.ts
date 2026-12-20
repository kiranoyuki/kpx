/** The reference a requester quotes (slice S17): eight characters, read aloud over the phone. */

import { createHash } from 'node:crypto'

/** No 0/O, 1/I: a reference is read aloud over the phone. */
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'

/**
 * Eight characters derived from the row's id. The id is random in production,
 * so the reference is unguessable (40 bits, and lookups are rate-limited);
 * in tests the ids are sequential, so the reference is stable.
 */
export function referenceFor(id: string): string {
  const bytes = createHash('sha256').update(id).digest()
  let out = ''
  for (let i = 0; i < 8; i += 1) out += ALPHABET[(bytes[i] ?? 0) % 32]
  return out
}
