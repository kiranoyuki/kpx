import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query'

import { clinicQuery, useClinic, type PatientMoney, type PlanEntry, type PlanPageData } from '../../shared/desk/api'
import { isLive } from '../planning/openPlan'

/** The parts of this page appear one after another: what one has just read is not read again for the next. */
const JUST_READ = 5_000

/** The invoices, what is on none yet, and the deposit. Null: not for who sees no money. */
export const usePatientMoney = (personId: string | null) => useQuery({ ...clinicQuery<PatientMoney>(`/desk/patients/${personId ?? ''}`), enabled: personId !== null, staleTime: JUST_READ, retry: 1 })

/** Every plan with work on the record in use, and those of older records that are still open, each with its services. Undefined until all are there. */
export function usePlanPages(personId: string): { data: PlanPageData[] | undefined; waiting: UseQueryResult<unknown> | undefined } {
  const plans = useClinic<{ plans: PlanEntry[] }>(`/patients/${personId}/plans`)
  const all = useQueries({ queries: (plans.data?.plans ?? []).filter((p) => p.record.inUse || isLive(p)).map((p) => ({ ...clinicQuery<PlanPageData>(`/plans/${p.id}`), staleTime: JUST_READ, retry: 1 })) })
  const waiting = plans.data === undefined ? plans : all.find((q) => q.data === undefined)
  return { data: waiting === undefined ? all.flatMap((q) => (q.data === undefined ? [] : [q.data])) : undefined, waiting }
}
