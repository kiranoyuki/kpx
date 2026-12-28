import { describe, expect, it } from 'vitest'

import type { ChartProcedure, PatientChart } from '../src/features/clinical/api'
import { recordName, recordPath } from '../src/features/clinical/records'
import { ofRecord } from '../src/features/clinical/teeth'
import { openPlanOf } from '../src/features/planning/openPlan'
import type { PlanEntry } from '../src/shared/desk/api'

const opened = (...days: string[]) => days.map((day) => ({ openedAt: `${day}T03:00:00.000Z` }))

describe('the clinical records of a patient', () => {
  it('are called by their month, or by their day when two share the month', () => {
    const [old, later, latest] = opened('2026-12-05', '2029-12-05', '2029-12-20')
    const all = [latest, later, old].flatMap((r) => (r === undefined ? [] : [r]))
    expect(all.map((r) => recordName(r.openedAt, all))).toEqual(['20/12/2029', '05/12/2029', '12/2026'])
    expect(recordName(later?.openedAt ?? '', opened('2026-12-05', '2029-12-05'))).toBe('12/2029')
    // The clinic's day, not London's.
    expect(recordName('2026-12-31T18:00:00.000Z', [])).toBe('01/2027')
  })

  it('each have an address, and the one in use has the plain one', () => {
    expect(recordPath('u')).toBe('/patients/u/record')
    expect(recordPath('u', 'cr-1')).toBe('/patients/u/record?record=cr-1')
  })

  it('show only their own work', () => {
    const work = (id: string, onRecord: boolean) => ({ id, onRecord }) as ChartProcedure
    expect(ofRecord({ procedures: [work('old', false), work('new', true)] } as PatientChart).procedures.map((p) => p.id)).toEqual(['new'])
  })

  it('take new services into their own plan, never into one of an older record', () => {
    const plan = (id: string, status: string, inUse: boolean) => ({ id, status, record: { id: 'cr', openedAt: '', inUse } }) as PlanEntry
    expect(openPlanOf([plan('new', 'Draft', true), plan('old', 'Active', false)])?.id).toBe('new')
    expect(openPlanOf([plan('old', 'Active', false)])).toBeUndefined()
  })
})
