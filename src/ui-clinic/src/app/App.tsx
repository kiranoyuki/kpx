import { ConfigProvider } from 'antd'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { activeLocale } from './locale'
import { queryClient } from './queryClient'
import { AppLayout } from './AppLayout'
import { HealthPage } from '../pages/HealthPage'
import { OverviewPage } from '../pages/OverviewPage'
import { PatientsPage } from '../pages/PatientsPage'
import { AppointmentsPage } from '../pages/AppointmentsPage'
import { PlansPage } from '../pages/PlansPage'
import { ClinicalRecordPage } from '../pages/ClinicalRecordPage'
import { SettingsPage } from '../pages/SettingsPage'

export function App() {
  return (
    <ConfigProvider locale={activeLocale}>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Routes>
            <Route element={<AppLayout />}>
              <Route index element={<OverviewPage />} />
              <Route path="patients" element={<PatientsPage />} />
              <Route path="appointments" element={<AppointmentsPage />} />
              <Route path="plans" element={<PlansPage />} />
              <Route path="chart" element={<ClinicalRecordPage />} />
              <Route path="health" element={<HealthPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    </ConfigProvider>
  )
}
