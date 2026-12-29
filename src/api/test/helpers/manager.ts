/* eslint-disable @typescript-eslint/no-explicit-any -- a JSON answer; the assertions are its type */
/** The whole clinic app as the manager uses it, for tests of what one login does for everybody. */

import { afterEach } from 'vitest'

import { CLINIC_ROUTES } from '../../src/clinic-routes.js'
import { createTestApi, type TestApi, type TestApiOptions } from './api.js'

export interface ManagerApi extends TestApi {
  /** Status and body, as the manager. */
  get: (path: string) => Promise<[number, any]>
  post: (path: string, payload?: object, key?: string) => Promise<[number, any]>
  del: (path: string) => Promise<[number, any]>
  row: (sql: string, ...params: unknown[]) => any
  rows: (sql: string, ...params: unknown[]) => any[]
  /** Everything written to these tables from now on fails, inside the command's own transaction. */
  breakWritesTo: (table: string, on?: 'INSERT' | 'UPDATE' | 'DELETE') => void
}

export function useManagerApi(): (options?: TestApiOptions) => ManagerApi {
  const open: TestApi[] = []
  afterEach(async () => {
    for (const t of open.splice(0)) await t.close()
  })
  return (options = {}) => {
    const t = createTestApi({ ...options, routes: { ...options.routes, clinic: [...CLINIC_ROUTES] } })
    open.push(t)
    const send = async (method: 'GET' | 'POST' | 'DELETE', path: string, payload?: object, key?: string): Promise<[number, any]> => {
      const r = await t.inject({
        method, url: `/api/clinic${path}`, as: t.staffId, ...(payload === undefined ? {} : { payload }),
        ...(key === undefined ? {} : { headers: { 'idempotency-key': key } }),
      })
      return [r.statusCode, r.json()]
    }
    return {
      ...t,
      get: (path) => send('GET', path),
      post: (path, payload = {}, key) => send('POST', path, payload, key),
      del: (path) => send('DELETE', path),
      row: (sql, ...params) => t.db.sqlite.prepare(sql).get(...params),
      rows: (sql, ...params) => t.db.sqlite.prepare(sql).all(...params),
      breakWritesTo: (table, on = 'INSERT') => {
        t.db.sqlite.exec(`CREATE TEMP TRIGGER break_${table} BEFORE ${on} ON ${table} BEGIN SELECT RAISE(ABORT, 'forced'); END`)
      },
    }
  }
}
