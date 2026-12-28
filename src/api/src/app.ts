import Fastify, { type FastifyInstance } from 'fastify'

import {
  createTransactor,
  readPragmas,
  type SqliteDatabase,
  type Transactor,
} from '@kpx/db'

import { assertStubAuthAllowed } from './platform/auth/principal.js'
import { SystemClock, type Clock } from './shared/clock.js'
import type { PictureFiles } from './platform/files/picture-files.js'
import { UuidIds, type Ids } from './shared/ids.js'
import { registerRouteGroups, type RouteGroups } from './routes.js'
import { registerErrorHandler } from './platform/http/error-handler.js'

/**
 * What the app needs from the outside. Passed in rather than imported, per
 * `conventions.md` §2 — the database handle belongs to whoever opened it
 * (main.ts in production, a test helper under test), so its lifetime is
 * managed in one place and tests need no module mocking.
 */
export interface AppDeps {
  sqlite: SqliteDatabase
  /** Where patients' pictures are kept. */
  pictures: PictureFiles
  /** Must be true while authentication is the X-Acting-User stub. */
  allowStubAuth: boolean
  /** Module routes, by audience. Empty until step 16. */
  routes?: RouteGroups
  /**
   * Request logging. On by default; the test harness turns it off, because a
   * suite that prints a stack trace for every deliberate 401 is a suite nobody
   * reads.
   */
  logger?: boolean
  /** Defaults to SystemClock. Tests pass FixedClock (`conventions.md` §4). */
  clock?: Clock
  /** Defaults to UuidIds. Tests pass SeqIds. */
  ids?: Ids
  /** Proxies trusted to name the caller (`TRUST_PROXY`); absent trusts none. */
  trustProxy?: string
}

/**
 * Resolved by Fastify and unpacked by each routes file, which then passes them
 * to the use case as plain values. No file under `modules/` imports a Fastify
 * type (`conventions.md` §2).
 */
declare module 'fastify' {
  interface FastifyInstance {
    clock: Clock
    ids: Ids
    /**
     * The transaction boundary (`conventions.md` §3). Routes hand this to use
     * cases; they never open a transaction themselves.
     */
    tx: Transactor
    pictures: PictureFiles
  }
}

// Builds a fully configured Fastify instance but never calls listen() — that
// is what makes it testable via fastify.inject() (see app.test.ts) and keeps
// main.ts the only place that binds a port.
export function buildApp(deps: AppDeps): FastifyInstance {
  const app = Fastify({ logger: deps.logger ?? true, trustProxy: deps.trustProxy ?? false })

  // Before anything else: a server that starts while trusting a header anyone
  // can set is worse than one that does not start.
  assertStubAuthAllowed(deps.allowStubAuth)

  app.decorate('clock', deps.clock ?? SystemClock)
  app.decorate('ids', deps.ids ?? UuidIds)
  app.decorate('tx', createTransactor(deps.sqlite))
  app.decorate('pictures', deps.pictures)

  // Registered first, so nothing added later can escape it.
  registerErrorHandler(app)

  // Reports the pragmas rather than asserting them: `foreign_keys` is
  // per-connection and off by default, so the only trustworthy answer is the
  // one read back from this connection. `foreignKeys: false` here means a third
  // of the schema's enforcement is silently off.
  app.get('/api/health', async () => {
    const { foreignKeys, journalMode } = readPragmas(deps.sqlite)
    return { status: 'ok', foreignKeys, journalMode }
  })

  registerRouteGroups(app, deps.sqlite, deps.routes)

  return app
}
