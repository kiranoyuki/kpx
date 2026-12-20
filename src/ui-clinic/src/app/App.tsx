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
import { SettingsPage } from '../features/system/SettingsPage'

export function App() {
  const language = useLanguage()

  return (
    <ConfigProvider locale={ANTD_LOCALES[language]}>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Routes>
            <Route element={<AppLayout />}>
              <Route index element={<OverviewPage />} />
              <Route path="patients" element={<PatientsPage />} />
              <Route path="appointments" element={<AppointmentsPage />} />
              <Route path="reception" element={<ReceptionPage />} />
              <Route path="chairs" element={<ChairsPage />} />
              <Route path="collect/:visitId" element={<CollectPage />} />
              <Route path="checkout/:visitId" element={<CheckoutPage />} />
              <Route path="follow-ups" element={<FollowUpsPage />} />
              <Route path="end-of-shift" element={<EndOfShiftPage />} />
              <Route path="plans" element={<PlansPage />} />
              <Route path="chart" element={<ClinicalRecordPage />} />
              <Route path="billing" element={<BillingPage />} />
              <Route path="health" element={<HealthPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    </ConfigProvider>
  )
}
