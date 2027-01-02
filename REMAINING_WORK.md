# Remaining work

Work deliberately left out of the slices so far, to come back to. Each item
says where it was deferred and what it would take. Rulings in force live in
`Design/plan/decisions.md`; this file is only the to-do list.

## Notification delivery: SMS and email (deferred from S16)

Notifications are **recorded, not delivered** (`decisions.md`, ruling 6).
Every notification is a row; nothing is sent. Reception sees what is owed in
**Inbox → Owed to patients** and phones the patient when it matters.

To deliver them:

- **Schema.** `notification` has no delivery state. Add a status
  (Pending / Sent / Failed) or a `notification_delivery` table with one row per
  attempt: channel, time, provider reference, error. Prefer the table, since
  `notification` content is immutable (rule 73).
- **Dispatcher.** A worker reads undelivered rows (the outbox that S16 already
  writes inside each command's transaction), sends them, and records the
  outcome. It must retry safely: one notification, one message.
- **Channels.** An SMS provider for Vietnamese numbers and an email provider.
  Choosing between SMS, email, both, or neither depends on what the patient has
  on file (`app_user.phone`, `email`) and on their consent.
- **Wording.** Booking reminders are recorded in English
  (`notifications/appointment-reminder.ts`). Patients need their own language,
  probably from a preferred-language field on the person.
- **Timing.** The reminder is recorded at booking, so it is "owed" from that
  moment. Real reminders go out shortly before the visit (for example the day
  before), which needs a send-after time on the delivery.
- **Changes to the booking.** Rescheduling or cancelling doesn't touch the
  reminder already recorded. Once delivery exists, a change should cancel the
  pending send and record a new one.
- **Staff push.** Pages and alerts reach staff only when they open the inbox
  (the header count refreshes every 30 s). Real-time push to staff is part of
  the same channel work.

## Smaller gaps flagged in this stack

| From | Gap | What it would take |
|---|---|---|
| Labo price lists (2027-01-02) | A labo's list has only today's price: what an item cost before is on the old orders, not on the list. | A row for each price with its first day, as "Bảng giá" has. |
| Labo price lists (2027-01-02) | The same item cannot be compared between labos on one page. | A table with a column for each labo, matched by name. |
| Chairs (2026-12-31) | Nothing on the screens sets a chair to "Đang sửa" or back, so Ghế chỉnh nha stays as it is. | A switch in the chair's own row on Hôm nay, once the owner wants it. |
| Chairs (2026-12-31) | A new chair is an ordinary one: its type (surgery, X-ray) is not asked, and nothing uses it yet. | A choice in the chair's row, when booking starts to look at the type. |
| Chairs (2026-12-31) | Chairs cannot be changed on a phone, where "Các ghế hôm nay" is not shown. | The owner's word, then a short list of chairs at phone width. |
| "Điều trị" (2026-12-31) | A service booked for a later day can be finished today; the booking it had stays on the calendar. It was so on the plan's page too. | Offer to take the booking off when the work is saved. |
| "Điều trị" (2026-12-31) | "Giảm giá" beside the payment opens the plan's window, because a discount needs a reason and an end date. | The owner's word on a quick one, for example 5% or 10% with a usual reason. |
| Several clinical records (2026-12-28) | Two hồ sơ of one patient cannot be laid side by side, and a hồ sơ cannot be printed. | The owner left both out of the first version: a page of its own for each. |
| Pictures (2026-12-28) | The pictures are in a folder on the clinic's one server, and the backup made before an upgrade holds only the database. | Before real patients' pictures: a daily copy of the folder somewhere else, or a private cloud store, and real login. |
| Pictures (2026-12-28) | DICOM films and 3D scans are refused, and patients do not see their pictures on their own site. | The owner's word: they chose pictures only for now. |
| Health form (2026-12-27) | HIV, mental health and addiction are hidden from Lễ tân on the screen only: every request is the manager's. | Real login, then the API leaves them out for anyone but a doctor or the manager. |
| Health form (2026-12-27) | A patient who says their name, birth date or phone is wrong only leaves a note for the desk: a registered patient's details cannot be changed. | A command to correct them, with who did it. |
| Health form (2026-12-27) | A patient who has signed once can be asked again with "Khai lại" (2027-01-01), but nobody is reminded to after some months. | The owner's word on how often, then a line on the card of somebody whose form is older than that. |
| Health form (2027-01-01) | On "Câu hỏi tiền sử", what can be ticked and the names of the parts have no box for English, so a patient who reads English sees new or renamed ones in Vietnamese. | An English box beside each. |
| Health form (2027-01-01) | An applied list cannot be taken back with one press: the earlier lists are kept, but nothing shows them. | A list of the earlier versions with "Dùng lại". |
| Service from the record (2026-12-27) | A plan's name cannot be changed once it is made. The first service makes a plan called "Điều trị" and the day, unless somebody types another name before saving. | A command to rename a plan, and a button for it on the plan. |
| Tooth conditions (2026-12-26) | The previous program also keeps a note for the whole mouth, test results (Cận lâm sàng) and a diagnosis (Chẩn đoán). KPX records by tooth only. | The owner chose to have it later, as its own change. |
| Clinic services (2026-12-26) | The services have no warranty or chair type yet, and the doctor's own implant commission rate still names the retired service. Their prices are Quản lý's to type in (2026-12-28); work done with one that has none cannot be invoiced. | Those columns on the services, and the commission rate, once the owner gives them. |
| Clinic services (2026-12-26) | On the patient's own site a plan item shows its service only, not the tooth, jaw or number of pieces. Two dentures, upper and lower, read the same. | The tooth, place and quantity in `get-patient-plans.ts` and on the portal page. |
| Record in the plan (2026-12-22) | The old chart page, `/chart?person=` (`ClinicalRecordPage.tsx`), still works but nothing links to it. | Remove it, and move what its browser specs check over to the new screen. |
| Manager login (2026-12-22) | Assistant reads Điều dưỡng and Accountant reads Thu ngân: an assumption. | The owner's word; if they are different jobs, two more roles. |
| Manager login (2026-12-22) | Free redo of finished work ("Làm lại miễn phí") was in the prototype but has no command yet. | A command that opens a free procedure against the finished one. |
| S14.3 | Two actions still have no actor recorded: who raised a visit wait (`visit_wait` has no `raised_by`), and who issued an invoice (`invoice` has no `issued_by`). | A column each (schema change), then a badge like the others. |
| S10 | Receipt printing. | A printable receipt view. |
| S15.1 | Rule 38 refuses a movement when on-hand doesn't match the sum of the lots, but there is no tool to fix a drift. | A stock-count correction (an adjustment movement, approved). |
| S15.1 | Stock movements have no idempotency key, so a retried request could record twice. | An idempotency key on receive, consume and write-off. |
| S15.2 | A draw comes from one lot. Taking more than the FEFO lot holds is refused, not split across lots. | Let the API split a draw across lots in FEFO order. |
| S15.2 | Write-off is for expiry only: no damage, loss or recall. | A reason on write-off, approved for non-expiry reasons. |
| S16.1 | The patient portal will need the same ownership check as rules 75–78. | Reuse `modules/people/owner-of.ts`, not a copy. |
| S17.3 | The patient app shows demo clinic details: no address is on record (the page says so), the hours follow the seed's "we close at 19:00", and the email is a guess at the clinic's domain. | Put the real address, map link, hours, phone and email in `src/ui-patient/src/clinic.ts`. |
| S17.1 | Public requests are protected by a rate limit only; no phone verification. The limiter is in memory, so it is per API process. | An OTP before a request is kept (`open-questions.md` 7, step J); a shared store if the API ever runs as more than one process. |
| S17 | Requests never expire, and a requester learns the outcome only by checking their reference or by the clinic phoning them. | `open-questions.md` 17 (expiry) and the delivery channel above. |
| S18–S20 | `decisions.md` ruling 7 still says payroll is out of scope, but S18–S20 build it. | The owner rules: keep payroll and retire ruling 7, or close S18–S20. |
| S19.1 | No "my commission" view for staff. Module 8's header keeps rates and entries from the staff they concern, so only the manager and accountant read commission. | If staff should see their own: a read behind the attendance group and a card on the Commission page. |
| S19.1 | The commission precedence lives in an API function, not the `v_commission_due` view `api-plan.md` suggests, because the schema is frozen. | Nothing, unless a view is wanted for reporting. |
| S19.2, S20.1 | A pay period is a calendar month only. There is no pro-rating of a salary for a part month (open question 4). | Arbitrary period dates on a run; a pro-rating rule once decided. |
| S20.1, S20.2 | Late arrivals for a closed month are never paid automatically. That covers a shift logged for a month already paid, and commission earned for a month already approved (rules 63/65 tie an entry to its month). Today an adjustment pays them. | Decide whether a later run should gather them, which needs a rule change. |
| S20.1 | An open shift (no clock-out) is not gathered, and approval does not refuse while one is open in the period. | A blocker on approval, if wanted. |
| S20.3 | "Booked from a follow-up" is the desk's word, a flag at booking, not a link to the follow-up task or contact attempt. A receptionist cannot see their own KPI. | A booking link on `contact_attempt` (module 12 is open); a KPI read for the receptionist. |
| S20.3 | The API never sets an appointment to Completed, so bounties count a **closed visit** instead. | Set the appointment's status when its visit closes, if the status should mean "attended". |
| Staging | The staging server (`deploy/`) runs the seed with stub auth: anyone with the URL is any staff member. Before real data: real login, a production database that is not the seed (and a way to apply schema changes without a rebuild), backups (Litestream to Cloud Storage), and a ruling on where patient data may live (Decree 13/2023). | The auth step; a migration path for `db/modules`; a backup sidecar in `deploy/compose.yml`. |

## "Nhân sự": what the page leaves out (deferred 2026-12-29)

- **A password for the page.** It is hidden from Lễ tân and Bác sĩ, not locked: the role picker only hides pages
  (`decisions.md`, 2026-12-25). The owner wants the password later.
- **A last day still to come.** `staff_profile` marks someone as left at once, so the last day is recorded on the day
  or after. A day ahead needs something that acts when it comes.
- **Holidays and one-off changes to a doctor's hours.** `doctor_schedule` holds them and Lịch hẹn respects them, but no
  screen writes them.
- **A staff member who is also a patient** is two names unless they were one from the start; nothing links them.
