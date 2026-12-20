/**
 * What a notification can be about, and the code for each way the pointer
 * can be wrong (slice S16). The reference is polymorphic, so no foreign key
 * can hold it; these tables are the API's version of `trg_notif_target_exists`
 * (80–87) and `trg_notif_patient_sees_own` (75–78), one code per target type.
 */

export const TARGET_TYPES = [
  'Appointment', 'TreatmentPlan', 'TreatmentProcedure', 'Invoice', 'TreatmentFailure', 'InventoryItem', 'Equipment', 'PayrollRecord',
] as const
export type TargetType = (typeof TARGET_TYPES)[number]

/** Rules 80–87, in catalogue order. */
export const TARGET_MISSING: Readonly<Record<TargetType, string>> = {
  Appointment: 'NOTIF_TARGET_MISSING_APPOINTMENT',
  TreatmentPlan: 'NOTIF_TARGET_MISSING_PLAN',
  TreatmentProcedure: 'NOTIF_TARGET_MISSING_PROCEDURE',
  Invoice: 'NOTIF_TARGET_MISSING_INVOICE',
  TreatmentFailure: 'NOTIF_TARGET_MISSING_FAILURE',
  InventoryItem: 'NOTIF_TARGET_MISSING_INVENTORY_ITEM',
  Equipment: 'NOTIF_TARGET_MISSING_EQUIPMENT',
  PayrollRecord: 'NOTIF_TARGET_MISSING_PAYROLL_RECORD',
}

/** Rules 75–78: the four targets a patient may only hear about if they are theirs. */
export const OTHER_PATIENT: Readonly<Record<'Appointment' | 'Invoice' | 'TreatmentPlan' | 'TreatmentProcedure', string>> = {
  Appointment: 'NOTIF_APPOINTMENT_OTHER_PATIENT',
  Invoice: 'NOTIF_INVOICE_OTHER_PATIENT',
  TreatmentPlan: 'NOTIF_PLAN_OTHER_PATIENT',
  TreatmentProcedure: 'NOTIF_PROCEDURE_OTHER_PATIENT',
}

export const TARGET_TABLE: Readonly<Record<TargetType, string>> = {
  Appointment: 'appointment',
  TreatmentPlan: 'treatment_plan',
  TreatmentProcedure: 'treatment_procedure',
  Invoice: 'invoice',
  TreatmentFailure: 'treatment_failure',
  InventoryItem: 'inventory_item',
  Equipment: 'equipment',
  PayrollRecord: 'payroll_record',
}
