/**
 * S5's test gate through the real router, the staff guard and the error
 * handler. Codes and fields are asserted at the HTTP edge exactly as the
 * client reads them (`conventions.md` §8).
 */

import { afterEach, describe, expect, it } from 'vitest'

import { createTestApi, type TestApi } from '../../../test/helpers/api.js'
import { planningRoutes } from '../planning/planning.routes.js'
import { clinicalRoutes } from './clinical.routes.js'

const open: TestApi[] = []

function api(): TestApi {
  const created = createTestApi({ routes: { clinic: [planningRoutes, clinicalRoutes] } })
  open.push(created)
  return created
}

afterEach(async () => {
  for (const created of open.splice(0)) await created.close()
})

const get = (t: TestApi, url: string) => t.inject({ method: 'GET', url, as: t.staffId })

interface Chart {
  patientName: string
  openVisit: { id: string } | null
  findings: Array<{ id: string; toothCode: string; surfaces: string | null; status: string; layer: string }>
  procedureTeeth: Array<{ procedureId: string; toothCode: string; addressesConditionId: string | null; planned: boolean }>
}

describe('the chart', () => {
  it('offers all 52 teeth, permanent and primary, with their valid surfaces', async () => {
    const t = api()

    const options = (await get(t, '/api/clinic/clinical-options')).json<{
      teeth: Array<{ code: string; dentition: string; validSurfaces: string }>
    }>()

    expect(options.teeth).toHaveLength(52)
    expect(options.teeth.filter((tooth) => tooth.dentition === 'Primary')).toHaveLength(20)
    expect(options.teeth.find((tooth) => tooth.code === '11')?.validSurfaces).toBe('MIDBL')
    expect(options.teeth.find((tooth) => tooth.code === '37')?.validSurfaces).toBe('MODBL')
  })

  it('draws the patient: findings with mistakes kept, planned work, the open visit', async () => {
    const t = api()

    const chart = (await get(t, '/api/clinic/patients/u-pat03/chart')).json<Chart>()

    expect(chart.patientName).toBe('Phạm Thị Ngọc')
    expect(chart.openVisit).toMatchObject({ id: 'v-06' })
    expect(chart.findings.map((f) => [f.id, f.toothCode, f.status])).toEqual([
      ['tc-10', '34', 'EnteredInError'],
      ['tc-09', '35', 'Monitoring'],
      ['tc-07', '36', 'Active'],
      ['tc-08', '37', 'Active'],
    ])
    // The RCT and the crown are still to do on 36; the filling on 37 is done.
    expect(chart.procedureTeeth.map((p) => [p.procedureId, p.toothCode, p.planned])).toEqual([
      ['pr-07', '36', true],
      ['pr-08', '36', true],
      ['pr-09', '37', false],
    ])
  })

  it('splits existing work from findings, as v_tooth_chart does', async () => {
    const t = api()
    const chart = (await get(t, '/api/clinic/patients/u-pat01/chart')).json<Chart>()
    expect(chart.findings.find((f) => f.id === 'tc-03')).toMatchObject({ toothCode: '16', layer: 'existing' })
    expect(chart.findings.find((f) => f.id === 'tc-04')).toMatchObject({ toothCode: '26', layer: 'finding' })
    expect(chart.openVisit).toBeNull()
  })

  it('404 for a person who is not a patient', async () => {
    const t = api()
    expect((await get(t, '/api/clinic/patients/u-nobody/chart')).statusCode).toBe(404)
  })
})
