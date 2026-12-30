/** A labo the clinic has not used before, added in the caller's `write()`: most often while sending the first work there. */

import type { Tx } from '@kpx/db'

import { conflict } from '../../shared/errors/AppError.js'
import { plain } from '../../shared/text.js'
import { insertLab, labs } from './lab.repository.js'

/** One the clinic has, or the name and phone of a new one. */
export type WhichLab = { labId: string } | { labName: string; labPhone: string | null }

/** However it is typed: "labo an phu" is Labo An Phú. */
export function refuseTakenName(t: Tx, name: string, field: string, self?: string): void {
  if (labs(t).some((l) => l.id !== self && plain(l.name) === plain(name))) throw conflict('LAB_NAME_TAKEN', undefined, field)
}

export function addNewLab(t: Tx, lab: { name: string; phone: string | null }, field: string, { id, by, at }: { id: string; by: string; at: string }): string {
  refuseTakenName(t, lab.name, field)
  insertLab(t, { id, name: lab.name, phone: lab.phone, by, at })
  return id
}
