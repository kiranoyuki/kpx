/**
 * SQL for the manager's cross-module screens (Hôm nay, Bệnh nhân, Thu ngân,
 * Nhân sự). Reads only: every write on those screens is another module's.
 */

import { sql, type Tx } from '@kpx/db'

const OPEN_VISIT = ['Closed', 'LeftWithoutBeingSeen'] as const

export interface OpenVisitRow {
  id: string
  person_id: string
  patient: string
  allergies: string | null
  reason: string
  status: string
  source: string
  arrived_at: string
  appointment_id: string | null
  scheduled_at: string | null
  chair_id: string | null
  chair: string | null
  doctor_user_id: string | null
  doctor: string | null
  assistant_user_id: string | null
  assistant: string | null
  assistant_role: string | null
  desk_note: string | null
  new_issue_reported: number
}

/** Everyone in the clinic now, first come first. The doctor and assistant are the ones they sat down with, else the booked ones. */
export function openVisits(tx: Tx): OpenVisitRow[] {
  const handover = (kind: string, column: string) =>
    sql<string | null>`(select ${sql.ref(column)} from visit_handover h where h.visit_id = v.id and h.kind = ${kind} and h.status = 'Accepted' order by h.accepted_at desc, h.rowid desc limit 1)`
  // A handover may have named an assistant instead: that is not the doctor.
  const seatedDoctor = sql<string | null>`(select u.id from app_user u where u.role = 'Doctor' and u.id = ${handover('ToChair', 'h.to_user_id')})`
  return tx.all<OpenVisitRow>(
    tx.qb
      .selectFrom('visit as v')
      .innerJoin('app_user as p', 'p.id', 'v.person_id')
      .leftJoin('patient_profile as pp', 'pp.user_id', 'v.person_id')
      .leftJoin('health_record as hr', 'hr.patient_id', 'pp.id')
      .leftJoin('appointment as a', 'a.id', 'v.appointment_id')
      .leftJoin('chair as c', 'c.id', 'v.chair_id')
      .leftJoin('staff_profile as sd', 'sd.id', 'a.doctor_id')
      .leftJoin('staff_profile as sa', 'sa.id', 'a.assistant_id')
      .leftJoin('app_user as d', (j) => j.on('d.id', '=', sql<string>`coalesce(${seatedDoctor}, sd.user_id)`))
      .leftJoin('app_user as n', (j) => j.on('n.id', '=', sql<string>`coalesce(${handover('ToChair', 'h.accepted_by')}, sa.user_id)`))
      .select([
        'v.id as id', 'v.person_id as person_id', 'p.full_name as patient', 'hr.allergies as allergies', 'v.reason as reason', 'v.status as status',
        'v.source as source', 'v.arrived_at as arrived_at', 'v.appointment_id as appointment_id', 'a.scheduled_at as scheduled_at',
        'v.chair_id as chair_id', 'c.code as chair', 'd.id as doctor_user_id', 'd.full_name as doctor',
        'n.id as assistant_user_id', 'n.full_name as assistant', 'n.role as assistant_role', 'v.new_issue_reported as new_issue_reported',
      ])
      .select(handover('ToDesk', 'h.actual_work_note').as('desk_note'))
      .where('v.status', 'not in', OPEN_VISIT)
      .orderBy(sql`datetime(v.arrived_at)`).orderBy('v.id'),
  )
}

export interface OpenWaitRow {
  id: string
  visit_id: string
  reason: string
  detail: string | null
  owner_id: string
  owner: string
  owner_role: string
  expected_ready_at: string | null
}

export function openWaits(tx: Tx): OpenWaitRow[] {
  return tx.all<OpenWaitRow>(
    tx.qb.selectFrom('visit_wait as w').innerJoin('visit as v', 'v.id', 'w.visit_id').innerJoin('app_user as o', 'o.id', 'w.owner_id')
      .select(['w.id as id', 'w.visit_id as visit_id', 'w.reason as reason', 'w.detail as detail', 'w.owner_id as owner_id'])
      .select(['o.full_name as owner', 'o.role as owner_role', 'w.expected_ready_at as expected_ready_at'])
      .where('w.resolved_at', 'is', null).where('v.status', 'not in', OPEN_VISIT)
      .orderBy('w.started_at'),
  )
}

/** The plan a person is being treated under: their newest open one, of the clinical record in use before any older one. */
export function openPlanOf(tx: Tx, personId: string): { id: string; title: string } | undefined {
  return tx.get<{ id: string; title: string }>(
    tx.qb.selectFrom('treatment_plan as tp').innerJoin('patient_profile as pp', 'pp.id', 'tp.patient_id').innerJoin('clinical_record as cr', 'cr.id', 'tp.clinical_record_id')
      .select(['tp.id as id', 'tp.title as title'])
      .where('pp.user_id', '=', personId).where('tp.status', 'in', ['Active', 'PendingApproval', 'Draft'])
      .orderBy('cr.number', 'desc').orderBy(sql`case tp.status when 'Active' then 0 else 1 end`).orderBy('tp.created_at', 'desc'),
  )
}

export interface AppointmentRow {
  id: string
  person_id: string
  patient: string
  scheduled_at: string
  duration_minutes: number
  status: string
  chair_id: string | null
  chair: string | null
  doctor_id: string
  doctor: string
  assistant_id: string | null
  assistant: string | null
  notes: string | null
  service: string | null
  service_description: string | null
  plan_id: string | null
  visit_id: string | null
}

function appointmentQuery(tx: Tx) {
  return tx.qb
    .selectFrom('appointment as a')
    .innerJoin('app_user as p', 'p.id', 'a.person_id')
    .innerJoin('staff_profile as sd', 'sd.id', 'a.doctor_id')
    .innerJoin('app_user as d', 'd.id', 'sd.user_id')
    .leftJoin('staff_profile as sa', 'sa.id', 'a.assistant_id')
    .leftJoin('app_user as n', 'n.id', 'sa.user_id')
    .leftJoin('chair as c', 'c.id', 'a.chair_id')
    .leftJoin('appointment_procedure as ap', 'ap.appointment_id', 'a.id')
    .leftJoin('treatment_procedure as pr', 'pr.id', 'ap.procedure_id')
    .leftJoin('service_category as sc', 'sc.id', 'pr.service_category_id')
    .leftJoin('visit as v', 'v.appointment_id', 'a.id')
    .select([
      'a.id as id', 'a.person_id as person_id', 'p.full_name as patient', 'a.scheduled_at as scheduled_at', 'a.duration_minutes as duration_minutes',
      'a.status as status', 'a.chair_id as chair_id', 'c.code as chair', 'a.doctor_id as doctor_id', 'd.full_name as doctor',
      'a.assistant_id as assistant_id', 'n.full_name as assistant', 'a.notes as notes', 'sc.name as service', 'sc.description as service_description',
      'pr.treatment_plan_id as plan_id', 'v.id as visit_id',
    ])
}

/** Appointments from one clinic day up to, not including, another. */
export function appointmentsBetween(tx: Tx, from: string, until: string): AppointmentRow[] {
  return tx.all<AppointmentRow>(
    appointmentQuery(tx).where(sql<boolean>`date(a.scheduled_at) >= ${from}`).where(sql<boolean>`date(a.scheduled_at) < ${until}`)
      .orderBy('a.scheduled_at').orderBy('c.display_order'),
  )
}

export function appointmentsOfPerson(tx: Tx, personId: string): AppointmentRow[] {
  return tx.all<AppointmentRow>(appointmentQuery(tx).where('a.person_id', '=', personId).orderBy('a.scheduled_at', 'desc'))
}

/** Still to come with this person, as the doctor or beside them. */
export function bookedWith(tx: Tx, staffId: string, from: string): AppointmentRow[] {
  return tx.all<AppointmentRow>(
    appointmentQuery(tx).where(sql<boolean>`date(a.scheduled_at) >= ${from}`).where('a.status', 'in', ['Scheduled', 'Confirmed'])
      .where((eb) => eb.or([eb('a.doctor_id', '=', staffId), eb('a.assistant_id', '=', staffId)])).orderBy('a.scheduled_at'),
  )
}

export interface ScheduleRow {
  doctor_id: string
  doctor: string
  start_time: string
  end_time: string
}

export interface InvoiceRow {
  id: string
  number: string | null
  status: string
  issued_at: string | null
  person_id: string
  patient: string
  plan_id: string
  plan: string
  discount: number
  vat: number
  total: number
  balance: number
}

/** Issued invoices with what is still owed (below zero: the clinic owes it back), newest first. */
export function invoices(tx: Tx, where: { personId?: string; planId?: string } = {}): InvoiceRow[] {
  let q = tx.qb
    .selectFrom('invoice as i')
    .innerJoin('v_invoice_balance as b', 'b.invoice_id', 'i.id')
    .innerJoin('patient_profile as pp', 'pp.id', 'i.patient_id')
    .innerJoin('app_user as u', 'u.id', 'pp.user_id')
    .innerJoin('treatment_plan as tp', 'tp.id', 'i.treatment_plan_id')
    .select([
      'i.id as id', 'i.status as status', 'i.issued_at as issued_at', 'pp.user_id as person_id', 'u.full_name as patient',
      'i.treatment_plan_id as plan_id', 'tp.title as plan', 'i.discount_amount as discount', 'i.vat_total as vat', 'i.total as total',
    ])
    .select(sql<string | null>`i.invoice_serial || '-' || i.invoice_number`.as('number'))
    .select(sql<number>`b.balance_due`.as('balance'))
    .where('i.status', '!=', 'Draft')
  if (where.personId !== undefined) q = q.where('pp.user_id', '=', where.personId)
  if (where.planId !== undefined) q = q.where('i.treatment_plan_id', '=', where.planId)
  return tx.all<InvoiceRow>(q.orderBy(sql`datetime(i.issued_at)`, 'desc').orderBy('i.id'))
}

export interface InvoiceLineRow {
  invoice_id: string
  description: string
  line_total: number
  /** The service it is for, whether one session or all of it was billed. */
  procedure_id: string | null
}

export function invoiceLines(tx: Tx, invoiceIds: readonly string[]): InvoiceLineRow[] {
  if (invoiceIds.length === 0) return []
  return tx.all<InvoiceLineRow>(
    tx.qb.selectFrom('invoice_line as l').leftJoin('procedure_session as s', 's.id', 'l.session_id')
      .select(['l.invoice_id', 'l.description', 'l.line_total', sql<string | null>`coalesce(l.procedure_id, s.procedure_id)`.as('procedure_id')])
      .where('l.invoice_id', 'in', [...invoiceIds]).orderBy('l.issued_at').orderBy('l.id'),
  )
}

/** Deposits still held, one row per patient. */
export function heldDeposits(tx: Tx): Array<{ person_id: string; patient: string; remaining: number }> {
  return tx.all<{ person_id: string; patient: string; remaining: number }>(
    tx.qb.selectFrom('v_deposit_balance as b').innerJoin('deposit as d', 'd.id', 'b.deposit_id')
      .innerJoin('patient_profile as pp', 'pp.id', 'd.patient_id').innerJoin('app_user as u', 'u.id', 'pp.user_id')
      .select(['pp.user_id as person_id', 'u.full_name as patient']).select(sql<number>`sum(b.remaining_vnd)`.as('remaining'))
      .groupBy(['pp.user_id', 'u.full_name']).having(sql<boolean>`sum(b.remaining_vnd) > 0`).orderBy('u.full_name'),
  )
}

/** Cash, transfers and cards in, less refunds, plus deposits taken, between two stored-form instants. */
export function collectedBetween(tx: Tx, from: string, until: string): number {
  const row = tx.get<{ n: number | null }>(
    tx.qb.selectFrom(sql<{ n: number }>`(
      select sum(case direction when 'In' then amount else -amount end) as n from payment where datetime(paid_at) >= ${from} and datetime(paid_at) < ${until}
      union all
      select sum(case direction when 'In' then amount_vnd else -amount_vnd end) from deposit where datetime(received_at) >= ${from} and datetime(received_at) < ${until}
    )`.as('x')).select(sql<number>`sum(x.n)`.as('n')),
  )
  return Number(row?.n ?? 0)
}

/** Plans whose finished or agreed work might still need an invoice. */
export function plansWithWork(tx: Tx): Array<{ id: string; payment_mode: string; title: string; person_id: string; patient: string }> {
  return tx.all<{ id: string; payment_mode: string; title: string; person_id: string; patient: string }>(
    tx.qb.selectFrom('treatment_plan as tp').innerJoin('patient_profile as pp', 'pp.id', 'tp.patient_id').innerJoin('app_user as u', 'u.id', 'pp.user_id')
      .select(['tp.id as id', 'tp.payment_mode as payment_mode', 'tp.title as title', 'pp.user_id as person_id', 'u.full_name as patient'])
      // Work done under a plan that was later cancelled is still owed.
      .where('tp.status', 'in', ['Active', 'Completed', 'Cancelled', 'Draft', 'PendingApproval'])
      .orderBy('tp.updated_at', 'desc'),
  )
}

export interface PatientListRow {
  id: string
  full_name: string
  phone: string
}

export interface PatientRow extends PatientListRow {
  patient_id: string
  date_of_birth: string | null
  referral_source: string | null
  allergies: string | null
  current_medications: string | null
  medical_conditions: string | null
}

export function allPatients(tx: Tx): PatientListRow[] {
  return tx.all<PatientListRow>(
    tx.qb.selectFrom('app_user as u').innerJoin('patient_profile as pp', 'pp.user_id', 'u.id')
      .select(['u.id as id', 'u.full_name as full_name', 'u.phone as phone']).orderBy('u.full_name'),
  )
}

export function getPatient(tx: Tx, personId: string): PatientRow | undefined {
  return tx.get<PatientRow>(
    tx.qb.selectFrom('app_user as u').innerJoin('patient_profile as pp', 'pp.user_id', 'u.id').leftJoin('health_record as h', 'h.patient_id', 'pp.id')
      .select(['u.id as id', 'u.full_name as full_name', 'u.phone as phone', 'pp.id as patient_id', 'u.date_of_birth as date_of_birth'])
      .select(['pp.referral_source as referral_source', 'h.allergies as allergies', 'h.current_medications as current_medications', 'h.medical_conditions as medical_conditions'])
      .where('u.id', '=', personId),
  )
}

export interface StaffRow {
  id: string
  user_id: string
  full_name: string
  phone: string
  role: string
  employment_status: string
  email: string | null
  join_date: string
  end_date: string | null
  specialty: string | null
  license_number: string | null
}

export function allStaff(tx: Tx): StaffRow[] {
  return tx.all<StaffRow>(
    tx.qb.selectFrom('staff_profile as s').innerJoin('app_user as u', 'u.id', 's.user_id')
      .select(['s.id as id', 's.user_id as user_id', 'u.full_name as full_name', 'u.phone as phone', 'u.role as role', 's.employment_status as employment_status'])
      .select(['u.email as email', 's.join_date as join_date', 's.end_date as end_date', 's.specialty as specialty', 's.license_number as license_number'])
      .orderBy(sql`case u.role when 'Manager' then 0 when 'Doctor' then 1 when 'Assistant' then 2 when 'Receptionist' then 3 else 4 end`)
      .orderBy(sql`case s.employment_status when 'Active' then 0 when 'Intern' then 0 when 'OnLeave' then 1 else 2 end`)
      .orderBy('u.full_name'),
  )
}

/** The wage in force on a day, for everyone who has one. */
export function wagesOn(tx: Tx, day: string): Array<{ staff_id: string; wage_type: 'Monthly' | 'Hourly'; rate: number }> {
  return tx.all<{ staff_id: string; wage_type: 'Monthly' | 'Hourly'; rate: number }>(
    tx.qb.selectFrom('wage_rate as w').select(['w.staff_id as staff_id', 'w.wage_type as wage_type', 'w.rate as rate'])
      .where('w.effective_from', '=', (eb) =>
        eb.selectFrom('wage_rate as x').select((e) => e.fn.max<string>('x.effective_from').as('m'))
          .whereRef('x.staff_id', '=', 'w.staff_id').where('x.effective_from', '<=', day)),
  )
}

/** The first wage to start after a day, for everyone who has one coming. */
export function wagesAfter(tx: Tx, day: string): Array<{ staff_id: string; wage_type: 'Monthly' | 'Hourly'; rate: number; effective_from: string }> {
  return tx.all<{ staff_id: string; wage_type: 'Monthly' | 'Hourly'; rate: number; effective_from: string }>(
    tx.qb.selectFrom('wage_rate as w').select(['w.staff_id as staff_id', 'w.wage_type as wage_type', 'w.rate as rate', 'w.effective_from as effective_from'])
      .where('w.effective_from', '=', (eb) =>
        eb.selectFrom('wage_rate as x').select((e) => e.fn.min<string>('x.effective_from').as('m'))
          .whereRef('x.staff_id', '=', 'w.staff_id').where('x.effective_from', '>', day)),
  )
}

/** Everything one person has been paid by, the newest first. */
export function wagesOf(tx: Tx, staffId: string): Array<{ wage_type: 'Monthly' | 'Hourly'; rate: number; effective_from: string; reason: string | null }> {
  return tx.all<{ wage_type: 'Monthly' | 'Hourly'; rate: number; effective_from: string; reason: string | null }>(
    tx.qb.selectFrom('wage_rate').select(['wage_type', 'rate', 'effective_from', 'reason']).where('staff_id', '=', staffId).orderBy('effective_from', 'desc'),
  )
}

/** Minutes worked and what they pay, per hourly staff member, over a range of days. */
export function hoursBetween(tx: Tx, from: string, until: string): Array<{ staff_id: string; minutes: number; pay: number }> {
  return tx.all<{ staff_id: string; minutes: number; pay: number }>(
    tx.qb.selectFrom('v_attendance_priced as p').innerJoin('attendance_log as a', 'a.id', 'p.id').select('a.staff_id as staff_id')
      .select([sql<number>`sum(p.total_minutes)`.as('minutes'), sql<number>`sum(p.pay)`.as('pay')])
      .where('p.date', '>=', from).where('p.date', '<', until).groupBy('a.staff_id'),
  )
}

export interface CommissionRow {
  staff_id: string
  amount: number
  commission_base: number
  earned_at: string
  patient: string | null
  service: string | null
}

export function commissionBetween(tx: Tx, from: string, until: string): CommissionRow[] {
  return tx.all<CommissionRow>(
    tx.qb.selectFrom('commission_entry as c')
      .leftJoin('procedure_session as s', 's.id', 'c.session_id').leftJoin('treatment_procedure as pr', 'pr.id', 's.procedure_id')
      .leftJoin('service_category as sc', 'sc.id', 'pr.service_category_id').leftJoin('treatment_plan as tp', 'tp.id', 'pr.treatment_plan_id')
      .leftJoin('patient_profile as pp', 'pp.id', 'tp.patient_id').leftJoin('app_user as u', 'u.id', 'pp.user_id')
      .select(['c.staff_id as staff_id', 'c.amount as amount', 'c.commission_base as commission_base', 'c.earned_at as earned_at'])
      .select(['u.full_name as patient', 'sc.name as service'])
      .where(sql<boolean>`datetime(c.earned_at) >= ${from}`).where(sql<boolean>`datetime(c.earned_at) < ${until}`)
      .orderBy('c.earned_at', 'desc'),
  )
}

export function adjustmentsBetween(tx: Tx, from: string, until: string): Array<{ staff_id: string; direction: 'Credit' | 'Debit'; amount: number; reason: string }> {
  return tx.all<{ staff_id: string; direction: 'Credit' | 'Debit'; amount: number; reason: string }>(
    tx.qb.selectFrom('payroll_adjustment').select(['staff_id', 'direction', 'amount', 'reason'])
      .where(sql<boolean>`datetime(created_at) >= ${from}`).where(sql<boolean>`datetime(created_at) < ${until}`).orderBy('created_at'),
  )
}

/** The doctors rostered on a day: a one-off entry for the date replaces the weekday's. Someone no longer a doctor keeps their hours, unused. */
export function rosterOn(tx: Tx, date: string, weekday: number): ScheduleRow[] {
  return tx.all<ScheduleRow>(
    tx.qb.selectFrom('doctor_schedule as ds').innerJoin('staff_profile as s', 's.id', 'ds.doctor_id').innerJoin('app_user as u', 'u.id', 's.user_id')
      .select(['ds.doctor_id as doctor_id', 'u.full_name as doctor', 'ds.start_time as start_time', 'ds.end_time as end_time'])
      .where('ds.is_available', '=', 1).where('s.employment_status', 'in', ['Active', 'Intern']).where('u.role', '=', 'Doctor')
      .where((eb) => eb.or([
        eb('ds.date', '=', date),
        eb.and([
          eb('ds.day_of_week', '=', weekday),
          eb.not(eb.exists(eb.selectFrom('doctor_schedule as o').select('o.id').whereRef('o.doctor_id', '=', 'ds.doctor_id').where('o.date', '=', date))),
        ]),
      ]))
      .orderBy('u.full_name').orderBy('ds.start_time'),
  )
}

export function lowStock(tx: Tx): Array<{ id: string; name: string; unit: string; on_hand: number; reorder_at: number }> {
  return tx.all<{ id: string; name: string; unit: string; on_hand: number; reorder_at: number }>(
    tx.qb.selectFrom('inventory_item').select(['id', 'name', 'unit', 'quantity_on_hand as on_hand', 'reorder_threshold as reorder_at'])
      .whereRef('quantity_on_hand', '<=', 'reorder_threshold').orderBy('quantity_on_hand').orderBy('name'),
  )
}

export function dueFollowUps(tx: Tx, until: string): Array<{ id: string; title: string; person_id: string; patient: string; phone: string; due_at: string }> {
  return tx.all<{ id: string; title: string; person_id: string; patient: string; phone: string; due_at: string }>(
    tx.qb.selectFrom('follow_up_task as f').innerJoin('patient_profile as pp', 'pp.id', 'f.patient_id').innerJoin('app_user as u', 'u.id', 'pp.user_id')
      .select(['f.id as id', 'f.title as title', 'pp.user_id as person_id', 'u.full_name as patient', 'u.phone as phone', 'f.due_at as due_at'])
      .where('f.status', 'in', ['Open', 'InProgress']).where(sql<boolean>`datetime(f.due_at) < ${until}`).orderBy('f.due_at'),
  )
}
