/**
 * Every module's routes under `/api/clinic`, each already behind its route
 * group's role guard (`platform/auth/permissions.ts`). One list, so the app
 * and the role-matrix test (`clinic-routes.test.ts`) cannot disagree about
 * what is registered.
 */

import type { GroupedRoutes } from './platform/auth/permissions.js'
import { attendanceRoutes, payrollAttendanceRoutes } from './modules/attendance/attendance.routes.js'
import { billingRoutes } from './modules/billing/billing.routes.js'
import { commissionRoutes } from './modules/commission/commission.routes.js'
import { payrollRoutes } from './modules/payroll/payroll.routes.js'
import { clinicalRoutes } from './modules/clinical/clinical.routes.js'
import { deskRoutes } from './modules/desk/desk.routes.js'
import { healthSurveyRoutes } from './modules/health-survey/health-survey.routes.js'
import { inventoryRoutes } from './modules/inventory/inventory.routes.js'
import { notificationRoutes } from './modules/notifications/notifications.routes.js'
import { waitlistClinicRoutes } from './modules/waitlist/waitlist.clinic-routes.js'
import { ledgerRoutes } from './modules/ledger/ledger.routes.js'
import { labRoutes } from './modules/lab/lab.routes.js'
import { peopleRoutes } from './modules/people/people.routes.js'
import { pictureRoutes } from './modules/pictures/pictures.routes.js'
import { planningRoutes } from './modules/planning/planning.routes.js'
import { schedulingRoutes } from './modules/scheduling/scheduling.routes.js'
import { serviceRoutes } from './modules/services/services.routes.js'
import { followUpRoutes } from './modules/visits/follow-ups.routes.js'
import { visitRoutes } from './modules/visits/visits.routes.js'

export const CLINIC_ROUTES: readonly GroupedRoutes[] = [
  peopleRoutes,
  healthSurveyRoutes,
  schedulingRoutes,
  planningRoutes,
  serviceRoutes,
  labRoutes,
  clinicalRoutes,
  pictureRoutes,
  billingRoutes,
  visitRoutes,
  followUpRoutes,
  inventoryRoutes,
  notificationRoutes,
  waitlistClinicRoutes,
  attendanceRoutes,
  payrollAttendanceRoutes,
  commissionRoutes,
  payrollRoutes,
  ledgerRoutes,
  deskRoutes,
]
