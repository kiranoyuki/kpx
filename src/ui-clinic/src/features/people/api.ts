/** The people endpoints the clinic app calls (slice S1). */

import { apiFetch, jsonBody } from '../../shared/api/client'

export interface Patient {
  id: string
  fullName: string
  phone: string
  nationalId: string | null
  status: string
  createdAt: string
}

export interface RegisterPatientBody {
  fullName: string
  phone: string
  nationalId?: string
}

export const peopleApi = {
  /** `q` filters by name, phone or national ID; `''` lists everyone. */
  patients: (q: string) =>
    apiFetch<{ patients: Patient[] }>(`/api/clinic/patients?q=${encodeURIComponent(q)}`),
  register: (body: RegisterPatientBody) => apiFetch<Patient>('/api/clinic/patients', jsonBody(body)),
}
