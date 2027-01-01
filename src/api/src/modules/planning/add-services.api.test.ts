/** Services added from the clinical record, for a patient who may have no plan yet. */

import { describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'

const api = useManagerApi()

const newPlan = { title: 'Điều trị 27/12/2026', doctorId: 'st-doc04', paymentMode: 'PerSession' }
const visit = { serviceCategoryId: 'sc-01' }
const braces = { serviceCategoryId: 'sc-08', materialOptionId: 'mo-orth-cer' }
const add = (t: ManagerApi, person: string, procedures: object[], more: object = {}) => t.post(`/patients/${person}/procedure-batches`, { doneBy: 'u-doc04', newPlan, procedures, ...more })

async function newcomer(t: ManagerApi): Promise<string> {
  const [status, made] = await t.post('/patients', { fullName: 'Nguyễn Văn Mẫu', phone: '0900000001' })
  expect(status).toBe(201)
  return made.id
}
const plansOf = (t: ManagerApi, person: string) =>
  t.rows('SELECT tp.id, tp.title, tp.status, tp.doctor_id, tp.payment_mode FROM treatment_plan tp JOIN patient_profile pp ON pp.id = tp.patient_id WHERE pp.user_id = ? ORDER BY tp.created_at, tp.rowid', person)
const itemsIn = (t: ManagerApi, plan: string) => t.rows('SELECT id FROM treatment_procedure WHERE treatment_plan_id = ? ORDER BY sequence', plan).map((r) => r.id)

describe('adding services from the record', () => {
  it('opens the plan with its first service, for the condition it treats', async () => {
    const t = api()
    const person = await newcomer(t)
    await t.post(`/patients/${person}/findings`, { findings: [{ toothCode: '45', conditionType: 'RetainedRoot' }] })
    const [, chart] = await t.get(`/patients/${person}/chart`)
    const [status, made] = await add(t, person, [{ ...visit, teeth: [{ toothCode: '45', addressesConditionIds: [chart.findings[0].id] }] }])

    expect([status, made.planCreated]).toEqual([201, true])
    expect(plansOf(t, person)).toEqual([{ id: made.planId, title: newPlan.title, status: 'Draft', doctor_id: 'st-doc04', payment_mode: 'PerSession' }])
    expect(itemsIn(t, made.planId)).toEqual([made.procedures[0].id])
    expect(t.rows('SELECT to_status, decided_by FROM plan_decision WHERE treatment_plan_id = ?', made.planId)).toEqual([{ to_status: 'Draft', decided_by: 'u-doc04' }])
    expect(t.rows('SELECT to_status, decided_by FROM procedure_decision WHERE procedure_id = ?', made.procedures[0].id)).toEqual([{ to_status: 'Proposed', decided_by: 'u-doc04' }])
    expect(t.rows('SELECT pt.tooth_code, pc.condition_id FROM procedure_tooth pt JOIN procedure_tooth_condition pc ON pc.procedure_tooth_id = pt.id WHERE pt.procedure_id = ?', made.procedures[0].id)).toEqual([{ tooth_code: '45', condition_id: chart.findings[0].id }])
  })

  it('goes into the plan that is open, so there is never a second one', async () => {
    const t = api()
    const person = await newcomer(t)
    const [, first] = await add(t, person, [visit])
    const [status, second] = await add(t, person, [visit, visit], { newPlan: { ...newPlan, title: 'Not used' } })
    expect([status, second.planCreated, second.planId]).toEqual([201, false, first.planId])
    expect(plansOf(t, person)).toHaveLength(1)
    expect(itemsIn(t, first.planId)).toHaveLength(3)
  })

  it('opens another beside it when that is what was chosen', async () => {
    const t = api()
    const person = await newcomer(t)
    const [, first] = await add(t, person, [visit])
    const [status, second] = await add(t, person, [visit], { newPlan: { ...newPlan, title: 'Tẩy trắng' }, another: true })
    expect([status, second.planCreated]).toEqual([201, true])
    expect(plansOf(t, person).map((p) => p.title)).toEqual([newPlan.title, 'Tẩy trắng'])
    expect([itemsIn(t, first.planId).length, itemsIn(t, second.planId).length]).toEqual([1, 1])
  })

  it('the plan under way comes before a newer one the patient has not agreed to', async () => {
    const t = api()
    const person = await newcomer(t)
    const [, running] = await add(t, person, [visit])
    await t.post(`/plans/${running.planId}/acceptances`, { procedureIds: [running.procedures[0].id], doneBy: person })
    await t.post('/plans', { ...newPlan, personId: person, title: 'Another' })
    expect((await add(t, person, [visit]))[1]).toMatchObject({ planId: running.planId, planCreated: false })
  })

  it('a cancelled plan is not open: a new one is made', async () => {
    const t = api()
    const person = await newcomer(t)
    const [, old] = await add(t, person, [visit])
    await t.post(`/plans/${old.planId}/cancel`, { reason: 'Moved away' })
    const [, made] = await add(t, person, [visit])
    expect(made.planCreated).toBe(true)
    expect(plansOf(t, person).map((p) => p.status)).toEqual(['Cancelled', 'Draft'])
  })

  it('a refused service leaves no plan: a special one needs the doctor\'s justification', async () => {
    const t = api()
    const person = await newcomer(t)
    const [refused, error] = await add(t, person, [visit, braces])
    expect([refused, error.error]).toEqual([422, expect.objectContaining({ code: 'PLAN_SPECIAL_JUSTIFICATION_REQUIRED', field: 'clinicalJustification' })])
    expect(plansOf(t, person)).toEqual([])
    expect((await add(t, person, [visit, { ...braces, clinicalJustification: 'Class II malocclusion.' }]))[0]).toBe(201)
  })

  it('rolls back: a failed first decision leaves neither the plan nor the service', async () => {
    const t = api()
    const person = await newcomer(t)
    const before = t.row('SELECT count(*) AS n FROM treatment_procedure').n
    t.breakWritesTo('procedure_decision')
    expect((await add(t, person, [visit]))[0]).toBe(500)
    expect(plansOf(t, person)).toEqual([])
    expect(t.row('SELECT count(*) AS n FROM treatment_procedure').n).toBe(before)
  })

  it.each([
    ['no such patient', 'u-nobody', newPlan, 422, 'REFERENCED_ROW_MISSING', 'personId'],
    ['no such doctor', 'u-pat02', { ...newPlan, doctorId: 'st-nobody' }, 422, 'REFERENCED_ROW_MISSING', 'doctorId'],
    ['a plan without a name', 'u-pat02', { ...newPlan, title: ' ' }, 400, 'VALIDATION_FAILED', 'newPlan.title'],
  ])('%s is refused by name', async (_, person, plan, status, code, field) => {
    const t = api()
    // u-pat02 has a plan under way; without it, a new one would be needed.
    t.db.sqlite.prepare("UPDATE treatment_plan SET status = 'Cancelled' WHERE id = 'tp-02'").run()
    const [refused, error] = await add(t, person, [visit], { newPlan: plan })
    expect([refused, error.error]).toEqual([status, expect.objectContaining({ code, field })])
  })
})
