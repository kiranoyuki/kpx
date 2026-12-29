/**
 * Adding and changing the clinic's services and their groups, over the whole
 * app. Seed facts relied on: `u-pat04` is a patient, the clinic's last number is
 * SV000350, and no patient has any of its own services.
 */

import { describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'
import { waitlistPublicRoutes } from '../waitlist/waitlist.routes.js'

const api = useManagerApi()

const NEW = { name: 'Cắt nướu bằng Laser', code: 'sv000351', group: { groupId: 'Perio' }, toothScope: 'SingleTooth', leaves: null, isSpecial: false, unitPriceVnd: null }
const add = async (t: ManagerApi, more: object = {}): Promise<string> => {
  const [status, body] = await t.post('/services', { ...NEW, ...more })
  expect([status, body]).toEqual([201, { id: expect.any(String) }])
  return body.id
}
const listed = async (t: ManagerApi, id: string) => (await t.get('/prices'))[1].services.find((s: { id: string }) => s.id === id)
const offered = async (t: ManagerApi, id: string) => (await t.get('/planning-options'))[1].services.find((s: { id: string }) => s.id === id)
/** What the form sends when nothing in it was touched. */
const asIs = async (t: ManagerApi, id: string) => {
  const s = await listed(t, id)
  return { name: s.name, code: s.code, group: { groupId: s.group }, toothScope: null, leaves: null, isSpecial: s.isSpecial }
}
const error = ([status, body]: [number, { error?: { code: string; field?: string } }]) => [status, body.error?.code, body.error?.field]
const changes = (t: ManagerApi) => t.rows('SELECT field, was, now, changed_by FROM service_change ORDER BY rowid')
/** Puts a service on a patient's plan. */
const give = async (t: ManagerApi, serviceCategoryId: string, more: object = {}): Promise<string> => {
  const [, plan] = await t.post('/plans', { personId: 'u-pat04', doctorId: 'st-doc01', title: 'Thử', paymentMode: 'Upfront' })
  const [status] = await t.post(`/plans/${plan.id}/procedures`, { serviceCategoryId, ...more })
  expect(status).toBe(201)
  return plan.id
}

describe('POST /services', () => {
  it('adds one that can be chosen at once: last in its group, with 10% VAT and its price from today', async () => {
    const t = api()
    expect((await t.get('/prices'))[1].nextCode).toBe('SV000351')
    const id = await add(t, { unitPriceVnd: 900_000 })
    expect(await listed(t, id)).toEqual({
      id, code: 'SV000351', name: NEW.name, group: 'Perio', toothScope: 'SingleTooth', vatRate: 10, unitPriceVnd: 900_000, next: null, hasHistory: true,
      leaves: null, isSpecial: false, isActive: true, isUsed: false, isAdded: true, onPatientSite: false,
    })
    const [, list] = await t.get('/prices')
    expect([list.services.at(-1).id, list.nextCode]).toEqual([id, 'SV000352'])
    expect(await offered(t, id)).toMatchObject({ code: 'SV000351', group: 'Perio', pricingBasis: 'PerTooth', unitPriceVnd: 900_000, usualWork: null })
  })

  it('counts and leaves what was said', async () => {
    const t = api()
    const crown = await add(t, { leaves: 'Crown' })
    const bridge = await add(t, { code: 'SV000352', toothScope: 'Bridge' })
    const films = await add(t, { code: 'SV000353', toothScope: 'Quantity', leaves: 'Crown' })
    expect([await offered(t, crown), await offered(t, bridge), await offered(t, films)]).toMatchObject([
      { pricingBasis: 'PerTooth', resultingConditionType: 'Crown' },
      { pricingBasis: 'PerTooth', resultingConditionType: 'Bridge' },
      { pricingBasis: 'PerUnit', resultingConditionType: null },
    ])
  })

  it('together with a new group for it, which goes last', async () => {
    const t = api()
    const id = await add(t, { group: { newGroup: 'Laser nha khoa' } })
    const group = (await t.get('/prices'))[1].groups.at(-1)
    expect([group.name, (await listed(t, id)).group]).toEqual(['Laser nha khoa', group.id])
    expect((await t.get('/planning-options'))[1].groups.at(-1)).toEqual(group)
  })

  it('refuses a number another service has, a group there is not, and one that has its name', async () => {
    const t = api()
    expect(error(await t.post('/services', { ...NEW, code: 'dv00049' }))).toEqual([409, 'SERVICE_CODE_TAKEN', 'code'])
    expect(error(await t.post('/services', { ...NEW, group: { groupId: 'nowhere' } }))).toEqual([422, 'REFERENCED_ROW_MISSING', 'groupId'])
    expect(error(await t.post('/services', { ...NEW, group: { newGroup: ' noi  NHA ' } }))).toEqual([409, 'SERVICE_GROUP_NAME_TAKEN', 'newGroup'])
    for (const wrong of [{ name: ' ' }, { code: '' }, { toothScope: 'None' }, { toothScope: 'Quadrant' }, { leaves: 'Caries' }, { unitPriceVnd: -1 }]) {
      expect(error(await t.post('/services', { ...NEW, ...wrong }))).toEqual([400, 'VALIDATION_FAILED', Object.keys(wrong)[0]])
    }
    expect((await t.get('/prices'))[1].services).toHaveLength(295)
  })

  it('rolls back: when its price cannot be written there is no service and no group', async () => {
    const t = api()
    t.breakWritesTo('price_list')
    expect((await t.post('/services', { ...NEW, group: { newGroup: 'Laser' }, unitPriceVnd: 1 }))[0]).toBe(500)
    expect(t.rows("SELECT id FROM service_category WHERE code = 'SV000351'")).toEqual([])
    expect(t.rows("SELECT id FROM service_group WHERE name = 'Laser'")).toEqual([])
  })

  it('patients do not see it on their site', async () => {
    const t = api({ routes: { public: [waitlistPublicRoutes] } })
    await add(t, { unitPriceVnd: 900_000 })
    expect((await t.inject({ method: 'GET', url: '/api/public/services' })).json().services).toHaveLength(1)
  })
})

describe('POST /services/:id', () => {
  it('changes what was changed and keeps what it was, who did it and when', async () => {
    const t = api()
    const id = 'dv00049'
    expect(await t.post(`/services/${id}`, { ...await asIs(t, id), name: 'Cạo vôi răng', group: { groupId: 'Child' }, isSpecial: true })).toEqual([200, { id }])
    expect(await listed(t, id)).toMatchObject({ code: 'DV00049', name: 'Cạo vôi răng', group: 'Child', isSpecial: true, toothScope: 'FullMouth' })
    expect(changes(t)).toEqual([
      { field: 'Name', was: 'Lấy vôi răng và đánh bóng hai hàm (1 lần) - ít', now: 'Cạo vôi răng', changed_by: 'u-mgr01' },
      { field: 'Group', was: 'Perio', now: 'Child', changed_by: 'u-mgr01' },
      { field: 'Special', was: '0', now: '1', changed_by: 'u-mgr01' },
    ])
    // Saved again as it is, nothing is written.
    await t.post(`/services/${id}`, await asIs(t, id))
    expect(changes(t)).toHaveLength(3)
  })

  it('Khám và tư vấn has no number and keeps its English name', async () => {
    const t = api()
    expect((await t.post('/services/sc-01', { ...await asIs(t, 'sc-01'), name: 'Khám tổng quát' }))[0]).toBe(200)
    expect(await listed(t, 'sc-01')).toMatchObject({ code: null, name: 'Khám tổng quát', toothScope: 'None' })
    expect(await offered(t, 'sc-01')).toMatchObject({ name: 'Consultation', nameVi: 'Khám tổng quát' })
    expect(changes(t)).toMatchObject([{ field: 'Name', was: 'Khám và tư vấn', now: 'Khám tổng quát' }])
  })

  it('a service with a number keeps one of its own', async () => {
    const t = api()
    const now = await asIs(t, 'dv00049')
    expect(error(await t.post('/services/dv00049', { ...now, code: null }))).toEqual([422, 'SERVICE_CODE_REQUIRED', 'code'])
    expect(error(await t.post('/services/dv00049', { ...now, code: 'DV00050' }))).toEqual([409, 'SERVICE_CODE_TAKEN', 'code'])
    expect((await t.post('/services/dv00049', { ...now, code: 'dv00049a' }))[0]).toBe(200)
    expect((await listed(t, 'dv00049')).code).toBe('DV00049A')
  })

  it('how it is counted can change until a patient has it; the rest still can', async () => {
    const t = api()
    const now = { ...await asIs(t, 'dv00055'), toothScope: 'FullMouth' }
    expect((await t.post('/services/dv00055', now))[0]).toBe(200)
    expect(await offered(t, 'dv00055')).toMatchObject({ toothScope: 'FullMouth', pricingBasis: 'PerProcedure' })

    const plan = await give(t, 'dv00055')
    expect(await listed(t, 'dv00055')).toMatchObject({ isUsed: true })
    expect(error(await t.post('/services/dv00055', { ...now, toothScope: 'SingleTooth' }))).toEqual([409, 'SERVICE_CHARGE_LOCKED', 'toothScope'])
    expect((await t.post('/services/dv00055', { ...now, name: 'Nạo túi' }))[0]).toBe(200)
    expect((await t.get(`/plans/${plan}`))[1].procedures[0].service).toBe('Nạo túi')
  })

  it('rolls back: when the change cannot be kept the service is as it was', async () => {
    const t = api()
    t.breakWritesTo('service_change')
    expect((await t.post('/services/dv00049', { ...await asIs(t, 'dv00049'), name: 'Khác', group: { newGroup: 'Mới' } }))[0]).toBe(500)
    expect((await listed(t, 'dv00049')).name).toBe('Lấy vôi răng và đánh bóng hai hàm (1 lần) - ít')
    expect(t.rows("SELECT id FROM service_group WHERE name = 'Mới'")).toEqual([])
  })

  it('is a 404 for one there is not, and for KPX’s retired ones', async () => {
    const t = api()
    const body = await asIs(t, 'dv00049')
    for (const id of ['nobody', 'sc-06']) for (const what of ['', '/stop', '/resume', '/remove']) expect((await t.post(`/services/${id}${what}`, body))[0]).toBe(404)
  })
})

describe('stop, use again, remove', () => {
  it('a stopped service cannot be chosen, and who has it keeps it, price and all', async () => {
    const t = api()
    const plan = await give(t, 'dv00049')
    await t.post('/services/dv00049/stop')
    await t.post('/services/dv00049/stop')
    expect([(await listed(t, 'dv00049')).isActive, await offered(t, 'dv00049')]).toEqual([false, undefined])
    await t.post('/prices', { prices: [{ serviceId: 'dv00049', unitPriceVnd: 300_000 }] })
    expect((await t.get(`/plans/${plan}`))[1].procedures).toMatchObject([{ serviceCode: 'DV00049', priceVnd: 300_000 }])

    await t.post('/services/dv00049/resume')
    expect([(await listed(t, 'dv00049')).isActive, (await offered(t, 'dv00049')).id]).toEqual([true, 'dv00049'])
    expect(changes(t).map((c) => [c.field, c.was, c.now])).toEqual([['Active', '1', '0'], ['Active', '0', '1']])
  })

  it('nor put on a plan by a page that was open before: one of several stops them all', async () => {
    const t = api()
    const plan = await give(t, 'dv00049')
    const removed = await add(t)
    await t.post(`/services/${removed}/remove`)
    await t.post('/services/dv00050/stop')
    const items = () => t.rows('SELECT service_category_id AS id FROM treatment_procedure WHERE treatment_plan_id = ?', plan)
    for (const id of ['dv00050', removed]) {
      expect(error(await t.post(`/plans/${plan}/procedures`, { serviceCategoryId: id }))).toEqual([409, 'SERVICE_STOPPED', 'serviceCategoryId'])
    }
    const batch = { doneBy: 'u-doc01', newPlan: { title: 'Thử', doctorId: 'st-doc01', paymentMode: 'Upfront' }, procedures: [{ serviceCategoryId: 'dv00053' }, { serviceCategoryId: 'dv00050' }] }
    expect(error(await t.post('/patients/u-pat04/procedure-batches', batch))[1]).toBe('SERVICE_STOPPED')
    expect(items()).toEqual([{ id: 'dv00049' }])
  })

  it('one added by mistake is taken off, and its number and group are free again', async () => {
    const t = api()
    const id = await add(t, { group: { newGroup: 'Laser' }, unitPriceVnd: 900_000 })
    const { group } = await listed(t, id)
    expect((await t.post(`/services/${id}/remove`))[0]).toBe(200)
    expect([await listed(t, id), await offered(t, id), (await t.get('/prices'))[1].nextCode]).toEqual([undefined, undefined, 'SV000351'])
    expect((await t.post(`/service-groups/${group}/remove`))[0]).toBe(200)
    // Nothing is erased: what it cost and what it was are still there.
    expect(t.rows('SELECT unit_price FROM price_list WHERE service_category_id = ?', id)).toEqual([{ unit_price: 900_000 }])
    expect(changes(t).map((c) => [c.field, c.was, c.now])).toEqual([['Active', '1', '0'], ['Group', group, null], ['Code', 'SV000351', null], ['Active', '1', '0']])
    await add(t)
  })

  it('one of the clinic’s own list, or one a patient has, is not', async () => {
    const t = api()
    expect(error(await t.post('/services/dv00049/remove'))).toEqual([409, 'SERVICE_NOT_REMOVABLE', undefined])
    const id = await add(t, { toothScope: 'FullMouth' })
    await give(t, id)
    expect(error(await t.post(`/services/${id}/remove`))).toEqual([409, 'SERVICE_NOT_REMOVABLE', undefined])
    expect(await listed(t, id)).toMatchObject({ isActive: true })
  })

  it('rolls back: when that cannot be kept the service is still there', async () => {
    const t = api()
    const id = await add(t)
    t.breakWritesTo('service_change')
    expect((await t.post(`/services/${id}/remove`))[0]).toBe(500)
    expect(await listed(t, id)).toMatchObject({ code: 'SV000351', isActive: true })
  })
})

describe('groups', () => {
  const names = async (t: ManagerApi) => (await t.get('/prices'))[1].groups.map((g: { name: string }) => g.name)

  it('the clinic’s thirteen, then those it adds; a new name shows wherever a service is chosen', async () => {
    const t = api()
    expect(await names(t)).toHaveLength(13)
    const [status, { id }] = await t.post('/service-groups', { name: ' Laser ' })
    expect([status, (await names(t)).at(-1)]).toEqual([201, 'Laser'])
    expect((await t.post('/service-groups/Endodontic', { name: 'Chữa tuỷ' }))[0]).toBe(200)
    expect((await t.get('/planning-options'))[1].groups).toContainEqual({ id: 'Endodontic', name: 'Chữa tuỷ' })
    expect(changes(t)).toEqual([{ field: 'Name', was: 'Nội nha', now: 'Chữa tuỷ', changed_by: 'u-mgr01' }])
    // Its own name typed again, in capitals: a change like any other.
    expect((await t.post(`/service-groups/${id}`, { name: 'LASER' }))[0]).toBe(200)
  })

  it('one name, one group, however it is typed', async () => {
    const t = api()
    expect(error(await t.post('/service-groups', { name: 'NHO RANG' }))).toEqual([409, 'SERVICE_GROUP_NAME_TAKEN', 'name'])
    expect(error(await t.post('/service-groups/Child', { name: 'Nhổ  răng' }))).toEqual([409, 'SERVICE_GROUP_NAME_TAKEN', 'name'])
    expect(error(await t.post('/service-groups', { name: ' ' }))).toEqual([400, 'VALIDATION_FAILED', 'name'])
  })

  it('only an empty one can be taken off; its name is free again', async () => {
    const t = api()
    expect(error(await t.post('/service-groups/Whitening/remove'))).toEqual([409, 'SERVICE_GROUP_NOT_EMPTY', undefined])
    const [, { id }] = await t.post('/service-groups', { name: 'Laser' })
    const service = await add(t, { group: { groupId: id } })
    await t.post(`/services/${service}/stop`)
    expect(error(await t.post(`/service-groups/${id}/remove`))).toEqual([409, 'SERVICE_GROUP_NOT_EMPTY', undefined])
    await t.post(`/services/${service}`, { ...await asIs(t, service), group: { groupId: 'Perio' } })
    expect((await t.post(`/service-groups/${id}/remove`))[0]).toBe(200)
    expect(await names(t)).toHaveLength(13)
    expect((await t.post(`/service-groups/${id}`, { name: 'Laser' }))[0]).toBe(404)
    expect((await t.post('/service-groups', { name: 'Laser' }))[0]).toBe(201)
  })

  it('rolls back: when a new name cannot be kept the group has its old one', async () => {
    const t = api()
    t.breakWritesTo('service_change')
    expect((await t.post('/service-groups/Endodontic', { name: 'Chữa tuỷ' }))[0]).toBe(500)
    expect(await names(t)).toContain('Nội nha')
  })
})
