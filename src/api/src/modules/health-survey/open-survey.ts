/**
 * "Khai tiền sử": reception opens the form for one patient, and gets the code
 * its link carries. Pressed again the same day it is the same form, so a phone
 * already filling it in is not cut off. Nobody has to fill it in: it never
 * holds up a visit.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { addDays, clinicDateOf, instantOfSlot, toLocalTime } from '../../shared/time.js'
import { patientProfileId } from '../people/people.repository.js'
import { VERSION } from './domain/questions.js'
import { insertSurvey, latestSurvey } from './health-survey.repository.js'
import { isOpen } from './find-open-survey.js'

export function openSurvey({ personId, tx, clock, ids, staffId }: { personId: string; tx: Transactor; clock: Clock; ids: Ids; staffId: string }): { code: string } {
  const now = clock.now()
  return tx.write((t) => {
    const patientId = patientProfileId(t, personId)
    if (patientId === undefined) throw notFound('NOT_FOUND')
    const last = latestSurvey(t, personId)
    if (last !== undefined && isOpen(last, now)) return { code: last.code }
    const id = ids.next()
    // An id of its own: random in production, so it cannot be guessed or worked out from the form's.
    const code = ids.next()
    insertSurvey(t, { id, patientId, code, version: VERSION, openedBy: staffId, openedAt: now, expiresAt: instantOfSlot(addDays(clinicDateOf(now), 1), toLocalTime('00:00')) })
    return { code }
  })
}
