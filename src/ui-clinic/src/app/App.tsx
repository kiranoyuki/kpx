import { ConfigProvider } from 'antd'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { useLanguage } from '../shared/i18n/language'
import { ANTD_LOCALES } from './locale'
import { queryClient } from './queryClient'
import { AppLayout } from './AppLayout'
import { HealthPage } from '../features/system/HealthPage'
import { OverviewPage } from '../features/system/OverviewPage'
import { PatientsPage } from '../features/people/PatientsPage'
import { AppointmentsPage } from '../features/scheduling/AppointmentsPage'
import { ReceptionPage } from '../features/reception/ReceptionPage'
import { ChairsPage } from '../features/chairs/ChairsPage'
import { CollectPage } from '../features/collect/CollectPage'
import { CheckoutPage } from '../features/checkout/CheckoutPage'
import { FollowUpsPage } from '../features/followups/FollowUpsPage'
import { EndOfShiftPage } from '../features/endofshift/EndOfShiftPage'
import { PlansPage } from '../features/planning/PlansPage'
import { ClinicalRecordPage } from '../features/clinical/ClinicalRecordPage'
import { BillingPage } from '../features/billing/BillingPage'
import { InventoryPage } from '../features/inventory/InventoryPage'
import { InboxPage } from '../features/notifications/InboxPage'
import { RequestsPage } from '../features/requests/RequestsPage'
import { AttendancePage } from '../features/attendance/AttendancePage'
import { CommissionPage } from '../features/commission/CommissionPage'
import { PayrollPage } from '../features/payroll/PayrollPage'
import { SettingsPage } from '../features/system/SettingsPage'
import type { RouteGroup } from '../shared/api/access'
import { RequireGroup } from '../shared/components/RequireGroup'
import type { ReactNode } from 'react'

/** A page behind its route group: a role that does not reach it is told so (slice S14). */
const behind = (group: RouteGroup, page: ReactNode) => <RequireGroup group={group}>{page}</RequireGroup>

export function App() {
  const language = useLanguage()

  return (
    <ConfigProvider locale={ANTD_LOCALES[language]}>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Routes>
            <Route element={<AppLayout />}>
              <Route index element={<OverviewPage />} />
              <Route path="patients" element={behind('people', <PatientsPage />)} />
              <Route path="appointments" element={behind('scheduling', <AppointmentsPage />)} />
              <Route path="reception" element={behind('visits', <ReceptionPage />)} />
              <Route path="chairs" element={behind('visits', <ChairsPage />)} />
              <Route path="collect/:visitId" element={behind('billing', <CollectPage />)} />
              <Route path="checkout/:visitId" element={behind('visits', <CheckoutPage />)} />
              <Route path="follow-ups" element={behind('followUps', <FollowUpsPage />)} />
              <Route path="end-of-shift" element={behind('followUps', <EndOfShiftPage />)} />
              <Route path="plans" element={behind('planning', <PlansPage />)} />
              <Route path="chart" element={behind('clinical', <ClinicalRecordPage />)} />
              <Route path="billing" element={behind('billing', <BillingPage />)} />
          <Route path="inventory" element={behind('inventory', <InventoryPage />)} />
          <Route path="inbox" element={behind('notifications', <InboxPage />)} />
          <Route path="requests" element={behind('scheduling', <RequestsPage />)} />
          <Route path="attendance" element={behind('attendance', <AttendancePage />)} />
          <Route path="commission" element={behind('payroll', <CommissionPage />)} />
          <Route path="payroll" element={behind('payroll', <PayrollPage />)} />
              <Route path="health" element={<HealthPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    </ConfigProvider>
  )
}
