/**
 * Saving lines of an exam. What the API refuses stays, with why, and holds
 * nothing else back.
 */

import { ApiError } from '../../shared/api/client'
import type { ChartFinding, PatientChart } from './api'
import { differs } from './exam'

type Post = (path: string, body: object) => Promise<unknown>

export interface Saved {
  saved: ReadonlySet<ChartFinding>
  refused: ReadonlyMap<ChartFinding, unknown>
}

const said = ({ toothCode, surfaces, conditionType, status, decayLevel, grade, note }: ChartFinding) =>
  ({ toothCode, surfaces, conditionType, status, decayLevel, grade, note: note?.trim() || null })

/** Which of the lines sent together the refusal is about, if it says. */
const refusedOf = (sent: readonly ChartFinding[], error: unknown): ChartFinding | undefined =>
  error instanceof ApiError ? sent[Number(/^findings\.(\d+)/.exec(error.field ?? '')?.[1] ?? -1)] : undefined

export async function saveExam({ personId, chart, lines, doneBy, post }: { personId: string; chart: PatientChart; lines: readonly ChartFinding[]; doneBy: string | undefined; post: Post }): Promise<Saved> {
  const saved = new Set<ChartFinding>()
  const refused = new Map<ChartFinding, unknown>()

  // New ones go in together, because one exam is one entry on the record.
  let fresh = lines.filter((f) => f.replacesId === null)
  while (fresh.length > 0) {
    try {
      await post(`/patients/${personId}/findings`, { doneBy, findings: fresh.map(said) })
      fresh.forEach((f) => saved.add(f))
      break
    } catch (error) {
      const bad = refusedOf(fresh, error)
      const out = bad === undefined ? fresh : [bad]
      out.forEach((f) => refused.set(f, error))
      fresh = fresh.filter((f) => !out.includes(f))
    }
  }

  for (const f of lines) {
    if (f.replacesId === null) continue
    const was = chart.findings.find((x) => x.id === f.replacesId)
    try {
      // Only spaces were added to its note: there is nothing to say.
      if (was === undefined || differs(was, { ...f, note: said(f).note })) await post(`/findings/${f.replacesId}/corrections`, { doneBy, ...said(f) })
      saved.add(f)
    } catch (error) {
      refused.set(f, error)
    }
  }
  return { saved, refused }
}
