/**
 * S12's follow-up routes through the real router: open, attempt, close, read.
 * Codes and fields only (§8). The API's clock is the test clock
 * (2026-09-04 17:00 in the clinic).
 */

import { afterEach, describe, expect, it } from 'vitest'

import { createTestApi, type TestApi } from '../../../test/helpers/api.js'
import { followUpRoutes } from './follow-ups.routes.js'

const open: TestApi[] = []
function api(): TestApi {
  const created = createTestApi({ routes: { clinic: [followUpRoutes] } })
  open.push(created)
  return created
}
afterEach(async () => {
  for (const c of open.splice(0)) await c.close()
})

describe('follow-up tasks (S12)', () => {
  it('open a manual task, try once, reach the patient, complete it; the queue and the task read follow', async () => {
    const testApi = api()
    const post = (url: string, payload: Record<string, unknown>) =>
      testApi.inject({ method: 'POST', url: `/api/clinic${url}`, as: 'u-mgr01', payload })
    const get = (url: string) => testApi.inject({ method: 'GET', url: `/api/clinic${url}`, as: 'u-mgr01' })

    const onLeave = await post('/follow-up-tasks', { personId: 'u-pat01', taskType: 'AfterCareCall', title: 'Socket check', ownerId: 'u-doc02', dueDate: '2026-09-05', dueTime: '10:00' })
    const made = await post('/follow-up-tasks', { personId: 'u-pat01', taskType: 'AfterCareCall', title: 'Socket check', ownerId: 'u-ast01', dueDate: '2026-09-05', dueTime: '10:00' })
    const id = (made.json() as { id: string }).id
    const halfNext = await post(`/follow-up-tasks/${id}/attempts`, { channel: 'Phone', outcome: 'NoAnswer', nextDate: '2026-09-05' })
    const noAnswer = await post(`/follow-up-tasks/${id}/attempts`, { channel: 'Phone', outcome: 'NoAnswer', nextDate: '2026-09-05', nextTime: '09:00' })
    const early = await post(`/follow-up-tasks/${id}/status`, { status: 'Done', outcome: 'Fine' })
    await post(`/follow-up-tasks/${id}/attempts`, { channel: 'Zalo', outcome: 'Reached', note: 'No pain; healing well.', doneBy: 'u-rec01' })
    const done = await post(`/follow-up-tasks/${id}/status`, { status: 'Done', outcome: 'Healing well; no review needed.' })
    const again = await post(`/follow-up-tasks/${id}/attempts`, { channel: 'Phone', outcome: 'Other' })
    const queue = await get('/follow-up-tasks')
    const detail = await get(`/follow-up-tasks/${id}`)

    expect([onLeave.statusCode, onLeave.json().error]).toEqual([422, expect.objectContaining({ code: 'FOLLOW_UP_OWNER_NOT_ACTIVE', field: 'ownerId' })])
    expect(made.statusCode).toBe(201)
    expect([halfNext.statusCode, halfNext.json().error]).toEqual([400, expect.objectContaining({ code: 'VALIDATION_FAILED', field: 'nextTime' })])
    expect([noAnswer.statusCode, noAnswer.json().taskStatus]).toEqual([201, 'InProgress'])
    expect([early.statusCode, early.json().error]).toEqual([409, expect.objectContaining({ code: 'FOLLOW_UP_NEXT_ATTEMPT_PENDING', field: 'status' })])
    expect([done.statusCode, done.json().status]).toEqual([200, 'Done'])
    expect([again.statusCode, again.json().error.code]).toEqual([409, 'FOLLOW_UP_TASK_CLOSED'])
    expect((queue.json() as { tasks: Array<{ id: string }> }).tasks.map((t) => t.id)).not.toContain(id)
    expect(detail.json()).toMatchObject({ status: 'Done', owner: 'Đỗ Văn Nam', attempts: [{ outcome: 'Reached', by: 'Phạm Thu Hà' }, { outcome: 'NoAnswer' }] })
  })
})

describe('the end-of-shift sweep (S12)', () => {
  it('answers the four piles, each row with an owner', async () => {
    const r = await api().inject({ method: 'GET', url: '/api/clinic/end-of-shift', as: 'u-mgr01' })

    expect(r.statusCode).toBe(200)
    const { sweeps } = r.json() as { sweeps: Record<string, Array<{ id: string; owner: string }>> }
    expect(Object.keys(sweeps)).toEqual(['waits', 'payments', 'lab', 'calls'])
    expect(sweeps.lab?.map((row) => row.id)).toEqual(['vw-07', 'ft-03'])
    expect(Object.values(sweeps).flat().every((row) => row.owner !== '')).toBe(true)
  })
})
