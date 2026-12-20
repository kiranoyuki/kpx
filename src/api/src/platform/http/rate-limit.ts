/**
 * A fixed-window limit per caller address, for the public routes (slice S17).
 * The public surface is the only place a stranger can write or probe, so it is
 * the only place that needs one. The window runs on the injected clock, so a
 * test can step past it instead of sleeping.
 *
 * In memory, per process: right for one API process. More than one process
 * would need a shared store. Verification (an OTP before a request is kept) is
 * `TODO(step-J)`, `open-questions.md` 7.
 *
 * | Code           | Status |
 * |----------------|--------|
 * | `RATE_LIMITED` | 429    |
 */

import type { FastifyRequest } from 'fastify'

import type { Clock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'

export function rateLimit({ limit, windowMs, clock }: { limit: number; windowMs: number; clock: Clock }) {
  const windows = new Map<string, { start: number; count: number }>()
  return async (request: FastifyRequest): Promise<void> => {
    const now = Date.parse(clock.now())
    const key = request.ip
    const current = windows.get(key)
    if (current === undefined || now - current.start >= windowMs) {
      windows.set(key, { start: now, count: 1 })
      // Forget windows that have closed, so the map can't grow without bound.
      if (windows.size > 10_000) for (const [k, w] of windows) if (now - w.start >= windowMs) windows.delete(k)
      return
    }
    current.count += 1
    if (current.count > limit) throw new AppError({ code: 'RATE_LIMITED', status: 429 })
  }
}
