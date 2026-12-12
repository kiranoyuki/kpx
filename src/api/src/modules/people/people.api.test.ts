/**
 * S1's test gate, through the real router, the real staff guard and the real
 * error handler: 201, a 400 on a bad body, a 409 on a duplicate `national_id`
 * asserting the code, and the list the search screen reads.
 *
 * These inject requests rather than call the use case, because the duplicate
 * path and the guard are properties of the HTTP edge (`routes.ts` + the error
 * handler), not of the command.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { createTestApi, type TestApi } from '../../../test/helpers/api.js'
import { peopleRoutes } from './people.routes.js'

const open: TestApi[] = []

function api(): TestApi {
  const created = createTestApi({ routes: { clinic: [peopleRoutes] } })
  open.push(created)
  return created
}

afterEach(async () => {
  for (const created of open.splice(0)) await created.close()
})

const VALID = {
  fullName: 'S1 Test Patient',
  phone: '0999000111',
  nationalId: '079123456789',
}

async function register(
  testApi: TestApi,
  body: Record<string, unknown> = VALID,
  as: string | undefined = testApi.staffId,
) {
  return testApi.inject({
    method: 'POST',
    url: '/api/clinic/patients',
    as,
    payload: body,
  })
}

describe('POST /api/clinic/patients', () => {
  it('201 with the registered patient, and both rows on disk', async () => {
    const testApi = api()

    const response = await register(testApi)

    expect(response.statusCode).toBe(201)
    expect(response.json()).toEqual({
      id: 'test-1',
      fullName: VALID.fullName,
      phone: VALID.phone,
      nationalId: VALID.nationalId,
      status: 'Active',
      createdAt: '2026-09-04T10:00:00.000Z',
    })

    expect(
      testApi.db.sqlite
        .prepare(
          `SELECT u.id AS user_id, pp.id AS profile_id, u.verified_by, pp.created_by
           FROM app_user u JOIN patient_profile pp ON pp.user_id = u.id
           WHERE u.id = 'test-1'`,
        )
        .get(),
    ).toEqual({
      user_id: 'test-1',
      profile_id: 'test-2',
      verified_by: testApi.staffId,
      created_by: testApi.staffId,
    })
  })

  it('400 VALIDATION_FAILED naming the field when the body is bad', async () => {
    const testApi = api()

    const response = await register(testApi, { fullName: '', phone: '' })

    expect(response.statusCode).toBe(400)
    expect(response.json().error).toMatchObject({ code: 'VALIDATION_FAILED', field: 'fullName' })
  })

  it('400 when the national ID is not 12 digits', async () => {
    const testApi = api()

    const response = await register(testApi, { ...VALID, nationalId: '123' })

    expect(response.statusCode).toBe(400)
    expect(response.json().error).toMatchObject({ code: 'VALIDATION_FAILED', field: 'nationalId' })
  })

  it('409 DUPLICATE_VALUE on a duplicate national ID, against the nationalId field', async () => {
    const testApi = api()
    expect((await register(testApi)).statusCode).toBe(201)

    const response = await register(testApi, { ...VALID, phone: '0999000222' })

    expect(response.statusCode).toBe(409)
    expect(response.json().error).toMatchObject({
      code: 'DUPLICATE_VALUE',
      field: 'nationalId',
    })

    // The refused registration left nothing behind, not even its person row.
    expect(
      testApi.db.sqlite
        .prepare("SELECT count(*) AS n FROM app_user WHERE phone = '0999000222'")
        .get(),
    ).toEqual({ n: 0 })
  })

  it('401 for an anonymous caller, because the route sits under the staff guard', async () => {
    const testApi = api()

    const response = await testApi.inject({
      method: 'POST',
      url: '/api/clinic/patients',
      payload: VALID,
    })

    expect(response.statusCode).toBe(401)
    expect(response.json().error).toMatchObject({ code: 'STAFF_AUTH_REQUIRED' })
  })

  it('401 for a departed doctor who is still a patient', async () => {
    const testApi = api()

    const response = await register(testApi, VALID, testApi.departedStaffId)

    expect(response.statusCode).toBe(401)
    expect(response.json().error).toMatchObject({ code: 'STAFF_AUTH_REQUIRED' })
  })
})

describe('GET /api/clinic/patients', () => {
  it('finds a registered patient by name and by phone', async () => {
    const testApi = api()
    await register(testApi)

    for (const q of ['S1 Test', '000111']) {
      const response = await testApi.inject({
        method: 'GET',
        url: `/api/clinic/patients?q=${encodeURIComponent(q)}`,
        as: testApi.staffId,
      })

      expect(response.statusCode).toBe(200)
      expect(response.json().patients).toEqual([
        {
          id: 'test-1',
          fullName: VALID.fullName,
          phone: VALID.phone,
          nationalId: VALID.nationalId,
          status: 'Active',
          createdAt: '2026-09-04T10:00:00.000Z',
        },
      ])
    }
  })

  it('returns patients only — a provisional booker has no care relationship yet', async () => {
    const testApi = api()

    const response = await testApi.inject({
      method: 'GET',
      url: '/api/clinic/patients',
      as: testApi.staffId,
    })

    const names = response.json().patients.map((p: { fullName: string }) => p.fullName)
    expect(names).toContain('Hoàng Văn Tuấn')
    expect(names).not.toContain('Bùi Thị Hạnh')
    expect(response.json().patients.length).toBeGreaterThan(0)
  })

  it('401 without a staff principal', async () => {
    const testApi = api()

    const response = await testApi.inject({ method: 'GET', url: '/api/clinic/patients' })

    expect(response.statusCode).toBe(401)
    expect(response.json().error).toMatchObject({ code: 'STAFF_AUTH_REQUIRED' })
  })
})
