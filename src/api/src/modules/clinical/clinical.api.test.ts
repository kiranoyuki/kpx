/**
 * S5's test gate through the real router, the staff guard and the error
 * handler. Codes and fields are asserted at the HTTP edge exactly as the
 * client reads them (`conventions.md` §8).
 *
 * The golden scenario is AT03 (flow capture §AT03): "Mở kế hoạch hiện hành;
 * cùng bác sĩ đối chiếu hạng mục, răng/vị trí và phim liên quan" — open the
 * current plan, chart the finding on the tooth, plan the filling against that
 * same finding, and record the work at the chair until the doctor confirms it.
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

const post = (t: TestApi, url: string, payload: unknown) =>
  t.inject({ method: 'POST', url, as: t.staffId, payload: payload as Record<string, unknown> })
const get = (t: TestApi, url: string) => t.inject({ method: 'GET', url, as: t.staffId })
const del = (t: TestApi, url: string) => t.inject({ method: 'DELETE', url, as: t.staffId })

interface Chart {
  patientName: string
  openVisit: { id: string } | null
  findings: Array<{ id: string; toothCode: string; surfaces: string | null; status: string; layer: string }>
  procedureTeeth: Array<{ procedureId: string; toothCode: string; addressesConditionIds: [string] | null; planned: boolean }>
  procedures: Array<{
    id: string
    status: string
    sessions: Array<{ id: string; status: string; visitId: string | null }>
  }>
}

describe('AT03 — chart, plan against the finding, work at the chair', () => {
  it('caries on 37 → composite filling on that finding → accepted → session started and completed', async () => {
    const t = api()

    // Open the current plan: tp-03 is the approved (Active) plan for Phạm Thị Ngọc.
    expect((await get(t, '/api/clinic/plans/tp-03')).json()).toMatchObject({ status: 'Active' })

    // Chart the finding.
    const charted = await post(t, '/api/clinic/patients/u-pat03/findings', {
      findings: [{ toothCode: '37', surfaces: 'mo', conditionType: 'Caries', decayLevel: 2, grade: '1' }],
    })
    expect(charted.statusCode).toBe(201)
    const finding = charted.json<{ findings: Array<{ id: string; surfaces: string }> }>().findings[0]
    expect(finding?.surfaces).toBe('MO')

    // Plan the filling and link it to that same finding and tooth.
    const proposed = await post(t, '/api/clinic/plans/tp-03/procedures', {
      serviceCategoryId: 'sc-03',
      materialOptionId: 'mo-fill-std',
    })
    const procedureId = proposed.json<{ id: string }>().id
    const linked = await post(t, `/api/clinic/procedures/${procedureId}/teeth`, {
      toothCode: '37',
      surfaces: 'MO',
      addressesConditionIds: [finding?.id],
    })
    expect(linked.statusCode).toBe(201)

    // The patient agrees at the desk (S4).
    expect(
      (await post(t, `/api/clinic/procedures/${procedureId}/decisions`, { fromStatus: 'Proposed', toStatus: 'Accepted' }))
        .statusCode,
    ).toBe(201)

    // At the chair: start, then the doctor confirms the work done.
    const started = await post(t, `/api/clinic/procedures/${procedureId}/sessions`, {
      performedBy: 'st-doc01',
      assistantId: 'st-ast01',
    })
    expect(started.statusCode).toBe(201)
    const session = started.json<{ id: string; sessionNumber: number; visitId: string; procedureStatus: string }>()
    expect(session).toMatchObject({ sessionNumber: 1, visitId: 'v-06', procedureStatus: 'InProgress' })

    const completed = await post(t, `/api/clinic/sessions/${session.id}/complete`, {
      progressNote: 'MO composite on 37, shade A2.',
    })
    expect(completed.statusCode).toBe(200)
    expect(completed.json()).toMatchObject({ status: 'Completed', procedureStatus: 'Completed' })

    // The record: the finding, now treated, the work against it, the session on the visit.
    const chart = (await get(t, '/api/clinic/patients/u-pat03/chart')).json<Chart>()
    expect(chart.findings.find((f) => f.id === finding?.id)).toMatchObject({ toothCode: '37', layer: 'Care', status: 'Resolved' })
    expect(chart.procedureTeeth.find((p) => p.procedureId === procedureId)).toMatchObject({
      toothCode: '37',
      addressesConditionIds: [finding?.id],
      planned: false,
    })
    expect(chart.procedures.find((p) => p.id === procedureId)?.sessions).toEqual([
      expect.objectContaining({ id: session.id, status: 'Completed', visitId: 'v-06' }),
    ])

    // And the trail shows every step the chair took.
    const trail = (await get(t, `/api/clinic/procedures/${procedureId}/decisions`)).json<{
      decisions: Array<{ fromStatus: string | null; toStatus: string }>
    }>()
    expect(trail.decisions.map((d) => `${d.fromStatus ?? '—'}→${d.toStatus}`)).toEqual([
      '—→Proposed',
      'Proposed→Accepted',
      'Accepted→Scheduled',
      'Scheduled→InProgress',
      'InProgress→Completed',
    ])
  })
})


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
      ['tc-08', '37', 'Resolved'],
    ])
    // The RCT and the crown are still to do on 36; the filling on 37 is done.
    expect(chart.procedureTeeth.map((p) => [p.procedureId, p.toothCode, p.planned])).toEqual([
      ['pr-07', '36', true],
      ['pr-08', '36', true],
      ['pr-09', '37', false],
    ])
  })

  it('says what each finding means for the tooth, and keeps the old severity of an old entry', async () => {
    const t = api()
    const chart = (await get(t, '/api/clinic/patients/u-pat01/chart')).json<Chart>()
    expect(chart.findings.find((f) => f.id === 'tc-03')).toMatchObject({ toothCode: '16', conditionName: 'Miếng trám', layer: 'Fixed' })
    expect(chart.findings.find((f) => f.id === 'tc-04')).toMatchObject({ toothCode: '26', conditionName: 'Răng sâu', layer: 'Care', severity: 'Mild', grade: null })
    expect(chart.openVisit).toBeNull()
  })

  it('404 for a person who is not a patient', async () => {
    const t = api()
    expect((await get(t, '/api/clinic/patients/u-nobody/chart')).statusCode).toBe(404)
  })
})

it('a session completed with nothing said to be over leaves the finding open', async () => {
  const t = api()
  const { findings } = (await post(t, '/api/clinic/patients/u-pat03/findings', { findings: [{ toothCode: '47', conditionType: 'Caries', surfaces: 'O' }] })).json<{ findings: Array<{ id: string }> }>()
  await post(t, '/api/clinic/procedures/pr-08/teeth', { toothCode: '47', addressesConditionIds: [findings[0]?.id] })
  const status = async () => (await get(t, '/api/clinic/patients/u-pat03/chart')).json<Chart>().findings.find((f) => f.id === findings[0]?.id)?.status
  // Two sessions: what is said at the first is not the end of the work.
  for (const treated of [[findings[0]?.id], []]) {
    const { id } = (await post(t, '/api/clinic/procedures/pr-08/sessions', { performedBy: 'st-doc01' })).json<{ id: string }>()
    expect((await post(t, `/api/clinic/sessions/${id}/complete`, { treated })).statusCode).toBe(200)
    expect(await status()).toBe('Active')
  }
  expect((await post(t, '/api/clinic/sessions/ps-05/complete', { treated: 'tc-07' })).statusCode).toBe(400)
})

describe('charting findings', () => {
  it('201 charts the finding, upper-casing the surfaces as typed, and it is on the chart', async () => {
    const t = api()

    const charted = await post(t, '/api/clinic/patients/u-pat03/findings', {
      findings: [{ toothCode: '37', surfaces: 'b', conditionType: 'Caries', decayLevel: 2, grade: '1' }],
    })

    expect(charted.statusCode).toBe(201)
    const finding = charted.json<{ findings: Array<{ id: string; surfaces: string }> }>().findings[0]
    expect(finding).toMatchObject({ surfaces: 'B', decayLevel: 2, grade: 1 })
    const chart = (await get(t, '/api/clinic/patients/u-pat03/chart')).json<Chart>()
    expect(chart.findings.find((f) => f.id === finding?.id)).toMatchObject({ toothCode: '37', status: 'Active' })
  })

  it('16 — 422 FINDING_SURFACES_INVALID on findings.0.surfaces', async () => {
    const t = api()
    const response = await post(t, '/api/clinic/patients/u-pat03/findings', {
      findings: [{ toothCode: '37', surfaces: 'DOM', conditionType: 'Caries' }],
    })
    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ error: { code: 'FINDING_SURFACES_INVALID', field: 'findings.0.surfaces' } })
  })

  it.each([['decayLevel', 5], ['grade', 5], ['grade', -1]])('400 VALIDATION_FAILED: %s cannot be %i', async (field, value) => {
    const t = api()
    const response = await post(t, '/api/clinic/patients/u-pat03/findings', {
      findings: [{ toothCode: '37', conditionType: 'Caries', [field]: value }],
    })
    expect(response.statusCode).toBe(400)
    expect(response.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED', field: `findings.0.${field}` } })
  })

  it('15 — a mistaken finding is marked, not removed', async () => {
    const t = api()
    const response = await post(t, '/api/clinic/findings/tc-09/entered-in-error', {})
    expect(response.statusCode).toBe(200)
    expect(t.db.sqlite.prepare("SELECT status FROM tooth_condition WHERE id = 'tc-09'").get()).toEqual({
      status: 'EnteredInError',
    })
  })

  it('409 FINDING_ENTERED_IN_ERROR marking it twice', async () => {
    const t = api()
    const response = await post(t, '/api/clinic/findings/tc-10/entered-in-error', {})
    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({ error: { code: 'FINDING_ENTERED_IN_ERROR' } })
  })

  // Rule 15: tooth_condition is append-only. The API keeps it so by
  // registering no route that could change or remove a finding.
  it.each([
    ['DELETE', '/api/clinic/findings/tc-07'],
    ['PUT', '/api/clinic/findings/tc-07'],
    ['PATCH', '/api/clinic/findings/tc-07'],
    ['DELETE', '/api/clinic/patients/u-pat03/findings'],
  ] as const)('15 — %s %s does not exist', async (method, url) => {
    const t = api()

    const response = await t.inject({ method, url, as: t.staffId, payload: { status: 'Resolved' } })

    expect(response.statusCode).toBe(404)
    expect(t.db.sqlite.prepare("SELECT status FROM tooth_condition WHERE id = 'tc-07'").get()).toEqual({
      status: 'Active',
    })
  })
})

describe('planning work against a tooth', () => {
  it('201 links the crown to 37 against a new caries there; the chart draws it as planned', async () => {
    const t = api()
    // a fresh finding: the seed's caries on 37 (tc-08) is already treated by the Completed filling
    const charted = await post(t, '/api/clinic/patients/u-pat03/findings', {
      findings: [{ toothCode: '37', surfaces: 'B', conditionType: 'Caries' }],
    })
    const caries = charted.json<{ findings: { id: string }[] }>().findings[0]?.id

    const linked = await post(t, '/api/clinic/procedures/pr-08/teeth', {
      toothCode: '37',
      surfaces: 'B',
      addressesConditionIds: [caries],
    })

    expect(linked.statusCode).toBe(201)
    const chart = (await get(t, '/api/clinic/patients/u-pat03/chart')).json<Chart>()
    expect(chart.procedureTeeth.find((p) => p.procedureId === 'pr-08' && p.toothCode === '37')).toMatchObject({
      addressesConditionIds: [caries],
      planned: true,
    })
  })

  it('17 — 422 FINDING_OTHER_PATIENT on addressesConditionIds', async () => {
    const t = api()
    const response = await post(t, '/api/clinic/procedures/pr-08/teeth', { toothCode: '46', addressesConditionIds: ['tc-01'] })
    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ error: { code: 'FINDING_OTHER_PATIENT', field: 'addressesConditionIds' } })
  })

  it('18 — 422 FINDING_OTHER_TOOTH on addressesConditionIds', async () => {
    const t = api()
    const response = await post(t, '/api/clinic/procedures/pr-08/teeth', { toothCode: '47', addressesConditionIds: ['tc-08'] })
    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ error: { code: 'FINDING_OTHER_TOOTH', field: 'addressesConditionIds' } })
  })

  it('19 — 422 PROC_TOOTH_SURFACES_INVALID on surfaces', async () => {
    const t = api()
    const response = await post(t, '/api/clinic/procedures/pr-08/teeth', { toothCode: '37', surfaces: 'ODM' })
    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ error: { code: 'PROC_TOOTH_SURFACES_INVALID', field: 'surfaces' } })
  })

  it('409 DUPLICATE_VALUE on toothCode for a second row on the same tooth', async () => {
    const t = api()
    const response = await post(t, '/api/clinic/procedures/pr-08/teeth', { toothCode: '36' })
    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({ error: { code: 'DUPLICATE_VALUE', field: 'toothCode' } })
  })

  it('422 PROC_TOOTH_PROCEDURE_CLOSED on procedureId: the Completed filling takes no new tooth', async () => {
    const t = api()
    const response = await post(t, '/api/clinic/procedures/pr-09/teeth', { toothCode: '38', surfaces: 'O' })
    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ error: { code: 'PROC_TOOTH_PROCEDURE_CLOSED', field: 'procedureId' } })
  })

  it('unlink takes the tooth off the chart; a closed procedure keeps its link', async () => {
    const t = api()
    const linked = (await post(t, '/api/clinic/procedures/pr-08/teeth', { toothCode: '47' })).json<{ id: string }>()

    const unlinked = await del(t, `/api/clinic/procedures/pr-08/teeth/${linked.id}`)
    expect(unlinked.statusCode).toBe(200)
    const chart = (await get(t, '/api/clinic/patients/u-pat03/chart')).json<Chart>()
    expect(chart.procedureTeeth.some((p) => p.toothCode === '47')).toBe(false)

    const refused = await del(t, '/api/clinic/procedures/pr-09/teeth/pt-06')
    expect(refused.statusCode).toBe(422)
    expect(refused.json()).toMatchObject({ error: { code: 'PROC_TOOTH_PROCEDURE_CLOSED', field: 'procedureId' } })
  })

  it("404 unlinking a link that does not exist, or another procedure's", async () => {
    const t = api()
    expect((await del(t, '/api/clinic/procedures/pr-08/teeth/pt-nope')).statusCode).toBe(404)
    expect((await del(t, '/api/clinic/procedures/pr-08/teeth/pt-04')).statusCode).toBe(404)
  })
})

describe('sessions at the chair', () => {
  it('lists each procedure with its sessions; the RCT on 36 has ps-05 booked ahead', async () => {
    const t = api()
    const chart = (await get(t, '/api/clinic/patients/u-pat03/chart')).json<Chart>()
    expect(chart.procedures.find((p) => p.id === 'pr-07')?.sessions).toEqual([
      expect.objectContaining({ id: 'ps-05', status: 'Scheduled' }),
    ])
  })

  it('20 — 422 SESSION_NEEDS_ACCEPTED on procedureId', async () => {
    const t = api()
    const response = await post(t, '/api/clinic/procedures/pr-04/sessions', { performedBy: 'st-doc01' })
    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ error: { code: 'SESSION_NEEDS_ACCEPTED', field: 'procedureId' } })
  })

  it('409 SESSION_ALREADY_OPEN on procedureId while ps-05 is open', async () => {
    const t = api()
    const response = await post(t, '/api/clinic/procedures/pr-07/sessions', { performedBy: 'st-doc01' })
    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({ error: { code: 'SESSION_ALREADY_OPEN', field: 'procedureId' } })
  })

  it('409 SESSION_NOT_OPEN completing a session already completed', async () => {
    const t = api()
    const response = await post(t, '/api/clinic/sessions/ps-01/complete', {})
    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({ error: { code: 'SESSION_NOT_OPEN' } })
  })
})

describe('the chart inside a treatment plan', () => {
  it('an item is proposed against a finding, and the finding must be on that tooth', async () => {
    const t = api()
    const propose = (toothCode: string) =>
      post(t, '/api/clinic/plans/tp-03/procedures', { serviceCategoryId: 'sc-05', teeth: [{ toothCode, addressesConditionIds: ['tc-07'] }] })

    expect((await propose('37')).json()).toMatchObject({ error: { code: 'FINDING_OTHER_TOOTH', field: 'addressesConditionIds' } })
    const { id } = (await propose('36')).json() as { id: string }
    const chart = (await get(t, '/api/clinic/patients/u-pat03/chart')).json() as Chart
    expect(chart.procedureTeeth).toContainEqual(expect.objectContaining({ procedureId: id, toothCode: '36', addressesConditionIds: ['tc-07'] }))
  })

  it('the chart names each service in Vietnamese and lists what the work used', async () => {
    const chart = (await get(api(), '/api/clinic/patients/u-pat03/chart')).json() as { procedures: Array<{ id: string; serviceVi: string; materials: unknown[] }> }
    const filling = chart.procedures.find((p) => p.id === 'pr-09')
    expect(filling?.serviceVi).toBe('Trám răng')
    expect(filling?.materials).toContainEqual(expect.objectContaining({ quantity: 2 }))
  })

  it('why a finding was a mistake is kept on the trail, and is optional', async () => {
    const t = api()
    expect((await post(t, '/api/clinic/findings/tc-09/entered-in-error', { reason: 'Wrong tooth' })).statusCode).toBe(200)
    expect((await post(t, '/api/clinic/findings/tc-08/entered-in-error', {})).statusCode).toBe(200)
    const { entries } = (await get(t, '/api/clinic/patients/u-pat03/clinical-trail')).json() as { entries: Array<{ entityId: string; reason: string | null }> }
    expect(entries.find((e) => e.entityId === 'tc-09')?.reason).toBe('Wrong tooth')
    expect(entries.find((e) => e.entityId === 'tc-08')?.reason).toBeNull()
  })
})
