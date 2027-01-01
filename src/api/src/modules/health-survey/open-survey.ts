/**
 * "Khai tiền sử": reception opens the form for one patient, and gets the code
 * its link carries. Pressed again the same day it is the same form, so a phone
 * already filling it in is not cut off. Nobody has to fill it in: it never
 * holds up a visit.
 *
 * "Khai lại": for somebody who has signed one before, the new form starts with
 * what they said then. The signed one counts until the new one is signed.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { addDays, clinicDateOf, instantOfSlot, toLocalTime } from '../../shared/time.js'
import { patientProfileId } from '../people/people.repository.js'
import { carriedOver } from './domain/answers.js'
import { isOpen } from './find-open-survey.js'
import { answersOf, insertSurvey, latestSurvey, newestQuestions, questionsOn, signedSurvey } from './health-survey.repository.js'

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
    const set = newestQuestions(t)
    const signed = signedSurvey(t, personId)
    const answers = signed === undefined ? {} : carriedOver(questionsOn(t, signed), answersOf(signed), set)
    insertSurvey(t, { id, patientId, code, version: set.version, answers, openedBy: staffId, openedAt: now, expiresAt: instantOfSlot(addDays(clinicDateOf(now), 1), toLocalTime('00:00')) })
    return { code }
  })
}
