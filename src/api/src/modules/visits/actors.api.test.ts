/**
 * S14's who-did-what on the visit reads: the actor columns already on the
 * rows (`visit.opened_by`, `follow_up_task.created_by`) reach the queue, the
 * checkout and the task, by name, as whoever actually did it.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { createTestApi, type TestApi } from '../../../test/helpers/api.js'
import { CLINIC_ROUTES } from '../../clinic-routes.js'

const open: TestApi[] = []
function api(): TestApi {
  const created = createTestApi({ routes: { clinic: [...CLINIC_ROUTES] } })
  open.push(created)
  return created
}
afterEach(async () => {
  for (const c of open.splice(0)) await c.close()
})

describe('who checked the patient in', () => {
  it('the queue row and the checkout name whoever opened the visit', async () => {
    const t = api()
    const opened = await t.inject({ method: 'POST', url: '/api/clinic/visits', as: 'u-mgr01', payload: { personId: 'u-pat01', reason: 'Loose filling' } })
    const id = opened.json<{ id: string }>().id

    const queue = await t.inject({ method: 'GET', url: '/api/clinic/visit-queue', as: 'u-mgr01' })
    const checkout = await t.inject({ method: 'GET', url: `/api/clinic/visits/${id}/checkout`, as: 'u-mgr01' })

    expect(opened.statusCode).toBe(201)
    const rows = queue.json<{ queue: Array<{ visitId: string; checkedInBy: string }> }>().queue
    expect(rows.find((r) => r.visitId === id)).toMatchObject({ checkedInBy: 'Nguyễn Thị Hương' })
    expect(rows.find((r) => r.visitId === 'v-06')).toMatchObject({ checkedInBy: 'Phạm Thu Hà' })
    expect(checkout.json()).toMatchObject({ visitId: id, checkedInBy: 'Nguyễn Thị Hương' })
  })
})

describe('who opened the follow-up', () => {
  it('a task reads who opened it and when; the queue carries it too', async () => {
    const t = api()
    const made = await t.inject({
      method: 'POST', url: '/api/clinic/follow-up-tasks', as: 'u-mgr01',
      payload: { personId: 'u-pat01', taskType: 'AfterCareCall', title: 'Socket check', doneBy: 'u-ast01', ownerId: 'u-rec01', dueDate: '2026-09-05', dueTime: '10:00' },
    })
    const id = made.json<{ id: string }>().id

    const detail = await t.inject({ method: 'GET', url: `/api/clinic/follow-up-tasks/${id}`, as: 'u-mgr01' })
    const queue = await t.inject({ method: 'GET', url: '/api/clinic/follow-up-tasks', as: 'u-mgr01' })

    expect(detail.json()).toMatchObject({ owner: 'Phạm Thu Hà', openedBy: 'Đỗ Văn Nam', opened: { date: '2026-09-04', time: '17:00' } })
    const row = queue.json<{ tasks: Array<{ id: string; openedBy: string }> }>().tasks.find((task) => task.id === id)
    expect(row?.openedBy).toBe('Đỗ Văn Nam')
  })
})
