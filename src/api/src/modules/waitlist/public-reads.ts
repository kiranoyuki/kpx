/**
 * What the patient app reads without signing in (slice S17): the services the
 * clinic offers, and where a request stands — its status and nothing else.
 * A wrong reference is a 404, never a 403 that would confirm it exists.
 */

import type { Transactor } from '@kpx/db'

import { notFound } from '../../shared/errors/AppError.js'
import { readReference, showReference } from './domain/request.js'
import { servicesForPatients, statusByReference } from './waitlist.repository.js'

export interface PublicService { id: string; name: string; description: string | null; fromPriceVnd: number | null }

export function getServices(tx: Transactor): { services: PublicService[] } {
  return tx.read((t) => ({
    services: servicesForPatients(t).map((s) => ({ id: s.id, name: s.name, description: s.description, fromPriceVnd: s.from_price })),
  }))
}

export function getRequestStatus(tx: Transactor, typed: string): { reference: string; status: string } {
  const reference = readReference(typed)
  return tx.read((t) => {
    const found = statusByReference(t, reference)
    if (found === undefined) throw notFound('REQUEST_REFERENCE_UNKNOWN')
    return { reference: showReference(reference), status: found.status }
  })
}
