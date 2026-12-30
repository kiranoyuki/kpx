/** Work made by an outside labo: what the API says of it, and what follows from that alone. */

import { useClinic } from '../../shared/desk/api'

export interface Lab {
  id: string
  name: string
  phone: string | null
}

export interface LabOrderItem {
  id: string
  service: string
  serviceVi: string | null
  material: string | null
  toothScope: string
  area: string | null
  quantity: number
  teeth: Array<{ toothCode: string; role: string | null }>
}

export interface LabTrip {
  number: number
  reason: string
  instructions: string | null
  sentOn: string
  dueOn: string
  returnedOn: string | null
  costVnd: number | null
}

export interface LabOrder {
  id: string
  planId: string
  plan: string
  planStatus: string
  personId: string
  patient: string
  lab: Lab
  shade: string | null
  items: LabOrderItem[]
  /** Late is still at the labo, past the day it named. */
  state: 'Late' | 'Out' | 'Back' | 'Fitted' | 'Cancelled'
  daysLate: number
  trips: LabTrip[]
  costVnd: number
  /** A trip has no cost written down yet. */
  costMissing: boolean
  fittedOn: string | null
  cancelReason: string | null
}

export const useLabOrders = ({ planId }: { planId: string }) => useClinic<{ orders: LabOrder[] }>(`/plans/${planId}/lab-orders`)
export const useLabs = () => useClinic<{ labs: Lab[] }>('/labs')

export const isOpenOrder = (o: LabOrder): boolean => ['Late', 'Out', 'Back'].includes(o.state)
/** Every order has a first trip. */
export const lastTrip = (o: LabOrder): LabTrip => o.trips.at(-1) as LabTrip
