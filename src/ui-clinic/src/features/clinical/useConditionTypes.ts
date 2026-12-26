import { useClinic } from '../../shared/desk/api'
import type { ClinicalOptions, ConditionType } from './api'

/** The clinic's list by code, in its own order; empty until it has arrived. */
export function useConditionTypes(): ReadonlyMap<string, ConditionType> {
  const options = useClinic<ClinicalOptions>('/clinical-options')
  return new Map((options.data?.conditionTypes ?? []).map((c) => [c.value, c]))
}
