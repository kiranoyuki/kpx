import { App as AntApp, ConfigProvider } from 'antd'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { useLanguage } from '../shared/i18n/language'
import { ANTD_LOCALES } from './locale'
import { queryClient } from './queryClient'
import { AppLayout, OlderPage } from './AppLayout'
import { CLINIC_THEME } from './theme'
import './clinic.css'
import { HealthPage } from '../features/system/HealthPage'
import { TodayPage } from '../features/today/TodayPage'
import { PatientsPage } from '../features/people/PatientsPage'
import { PatientPage } from '../features/people/PatientPage'
import { CalendarPage } from '../features/scheduling/CalendarPage'
import { CashierPage } from '../features/cashier/CashierPage'
import { StockPage } from '../features/inventory/StockPage'
import { PricesPage } from '../features/prices/PricesPage'
import { QuestionsPage } from '../features/questions/QuestionsPage'
import { StaffPage, StaffPersonPage } from '../features/staff/StaffPage'
import { LedgerPage } from '../features/ledger/LedgerPage'
import { AppointmentsPage } from '../features/scheduling/AppointmentsPage'
import { ReceptionPage } from '../features/reception/ReceptionPage'
import { ChairsPage } from '../features/chairs/ChairsPage'
import { CollectPage } from '../features/collect/CollectPage'
import { CheckoutPage } from '../features/checkout/CheckoutPage'
import { FollowUpsPage } from '../features/followups/FollowUpsPage'
import { EndOfShiftPage } from '../features/endofshift/EndOfShiftPage'
import { PlansPage } from '../features/planning/PlansPage'
import { PlanPage } from '../features/planning/PlanPage'
import { ClinicalRecordPage } from '../features/clinical/ClinicalRecordPage'
import { BillingPage } from '../features/billing/BillingPage'
import { InventoryPage } from '../features/inventory/InventoryPage'
import { LabPage } from '../features/lab/LabPage'
import { InboxPage } from '../features/notifications/InboxPage'
import { RequestsPage } from '../features/requests/RequestsPage'
import { AttendancePage } from '../features/attendance/AttendancePage'
import { CommissionPage } from '../features/commission/CommissionPage'
import { PayrollPage } from '../features/payroll/PayrollPage'
import type { RouteGroup } from '../shared/api/access'
import { RequireGroup } from '../shared/components/RequireGroup'
import type { ReactNode } from 'react'

/** A page behind its route group: a role that does not reach it is told so (slice S14). */
const behind = (group: RouteGroup, page: ReactNode) => <RequireGroup group={group}>{page}</RequireGroup>

export function App() {
  const language = useLanguage()

  return (
    <ConfigProvider locale={ANTD_LOCALES[language]} theme={CLINIC_THEME}>
      <QueryClientProvider client={queryClient}>
        <AntApp component={false} message={{ maxCount: 1 }}>
        {/* A press on a tooth is an address. Shown late, as the router does by itself, the next press still counted for the tooth before. */}
        <BrowserRouter useTransitions={false}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route index element={behind('desk', <TodayPage />)} />
              <Route path="plans" element={behind('planning', <PlansPage />)} />
              <Route path="plans/:planId" element={behind('planning', <PlanPage />)} />
              <Route path="plans/:planId/record/:tooth?" element={behind('planning', <PlanPage tab="record" />)} />
              <Route path="patients" element={behind('people', <PatientsPage />)} />
              <Route path="patients/:personId/:tab?" element={behind('people', <PatientPage />)} />
              <Route path="patients/:personId/record/:tooth?" element={behind('clinical', <PatientPage />)} />
              <Route path="calendar" element={behind('scheduling', <CalendarPage />)} />
              <Route path="labo" element={behind('lab', <LabPage />)} />
              <Route path="labo/costs" element={behind('lab', <LabPage part="costs" />)} />
              <Route path="labo/prices" element={behind('lab', <LabPage part="prices" />)} />
              <Route path="cashier" element={behind('billing', <CashierPage />)} />
              <Route path="stock" element={behind('inventory', <StockPage />)} />
              <Route path="prices" element={behind('services', <PricesPage />)} />
              <Route path="staff" element={behind('people', <StaffPage />)} />
              <Route path="staff/:staffId" element={behind('people', <StaffPersonPage />)} />
              <Route path="ledger" element={behind('ledger', <LedgerPage />)} />
              <Route path="questions" element={behind('people', <QuestionsPage />)} />
              {/* The detailed pages behind those: linked from them, not in the navigation. */}
              <Route element={<OlderPage />}>
                <Route path="appointments" element={behind('scheduling', <AppointmentsPage />)} />
                <Route path="reception" element={behind('visits', <ReceptionPage />)} />
                <Route path="chairs" element={behind('visits', <ChairsPage />)} />
                <Route path="collect/:visitId" element={behind('billing', <CollectPage />)} />
                <Route path="checkout/:visitId" element={behind('visits', <CheckoutPage />)} />
                <Route path="follow-ups" element={behind('followUps', <FollowUpsPage />)} />
                <Route path="end-of-shift" element={behind('followUps', <EndOfShiftPage />)} />
                <Route path="chart" element={behind('clinical', <ClinicalRecordPage />)} />
                <Route path="billing" element={behind('billing', <BillingPage />)} />
                <Route path="inventory" element={behind('inventory', <InventoryPage />)} />
                <Route path="inbox" element={behind('notifications', <InboxPage />)} />
                <Route path="requests" element={behind('scheduling', <RequestsPage />)} />
                <Route path="attendance" element={behind('attendance', <AttendancePage />)} />
                <Route path="commission" element={behind('payroll', <CommissionPage />)} />
                <Route path="payroll" element={behind('payroll', <PayrollPage />)} />
                <Route path="health" element={<HealthPage />} />
              </Route>
            </Route>
          </Routes>
        </BrowserRouter>
        </AntApp>
      </QueryClientProvider>
    </ConfigProvider>
  )
}
