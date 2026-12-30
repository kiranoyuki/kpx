import { useOpenOrders, type LabOrder } from './api'

/** By booking: the work its patient comes for that will not be there, or that is back for it. Work due in time is not mentioned. */
export function useLabAtVisit(): (visitId: string) => { missing: LabOrder[]; back: LabOrder[] } {
  const orders = useOpenOrders().data?.orders ?? []
  return (visitId) => {
    const own = orders.filter((o) => o.nextVisitId === visitId)
    return { missing: own.filter((o) => o.missesVisit), back: own.filter((o) => o.state === 'Back') }
  }
}
