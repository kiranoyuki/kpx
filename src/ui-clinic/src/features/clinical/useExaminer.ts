import { useState } from 'react'

import { usePeople } from '../../shared/desk/api'

/** Who examined: the plan's doctor, or the first one working, until another is chosen. */
export function useExaminer(doctorUserId?: string) {
  const [chosen, choose] = useState<string | undefined>()
  const doctors = usePeople().filter((p) => p.role === 'Doctor' && (p.working || p.userId === doctorUserId))
  const doneBy = chosen ?? doctors.find((p) => p.userId === doctorUserId)?.userId ?? doctors.find((p) => p.working)?.userId
  return { doctors, doneBy, choose }
}
