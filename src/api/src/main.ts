import { buildApp } from './app.js'
import { config } from './config.js'
import { openDatabase } from '@kpx/db'
import { billingRoutes } from './modules/billing/billing.routes.js'
import { clinicalRoutes } from './modules/clinical/clinical.routes.js'
import { peopleRoutes } from './modules/people/people.routes.js'
import { planningRoutes } from './modules/planning/planning.routes.js'
import { schedulingRoutes } from './modules/scheduling/scheduling.routes.js'
import { followUpRoutes } from './modules/visits/follow-ups.routes.js'
import { visitRoutes } from './modules/visits/visits.routes.js'

// The one long-lived handle for this process. Opened before the app so a bad
// DATABASE_PATH fails here, at startup, rather than on the first request.
const sqlite = openDatabase(config.databasePath)

const app = buildApp({
  sqlite,
  allowStubAuth: config.allowStubAuth,
  routes: { clinic: [peopleRoutes, schedulingRoutes, planningRoutes, clinicalRoutes, billingRoutes, visitRoutes, followUpRoutes] },
})

async function start(): Promise<void> {
  try {
    await app.listen({ port: config.port, host: config.host })
  } catch (err) {
    app.log.error(err)
    process.exitCode = 1
  }
}

let shuttingDown = false

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) return
  shuttingDown = true

  app.log.info(`Received ${signal}, shutting down`)
  try {
    await app.close()
    process.exitCode = 0
  } catch (err) {
    app.log.error(err)
    process.exitCode = 1
  } finally {
    // After the server, so no request can be mid-query. better-sqlite3 is
    // synchronous, so this also checkpoints and removes the -wal and -shm files.
    sqlite.close()
  }
}

process.on('SIGINT', () => {
  void shutdown('SIGINT')
})
process.on('SIGTERM', () => {
  void shutdown('SIGTERM')
})

void start()
