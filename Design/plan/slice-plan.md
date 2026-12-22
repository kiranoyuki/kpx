# KPX — Full-stack slice implementation plan

**Task:** kpx-impl-plan · **Date:** 2026-12-05 · **Kind:** planning deliverable (scout report, no code changed)

The captain wants the build cut into slices where **every slice lands with a working
backend and a visible frontend increment, demo-able end-to-end in the Docker sandbox**.
This document is that slice plan: 21 ordered slices (S0–S20), rule traceability for all
139 catalogue rules, per-slice test gates with golden scenarios from the published flow
capture, dependencies, parallelism and sizes.

---

## 1. What I read (evidence)

| Source | Path | Evidence of reading |
|---|---|---|
| Schema modules 01–12 + seeds | `db/modules/*.sql` (21 files, 4,237 lines), `db/build.sh` | all read; module 12 (`1201`, 761 lines) and its seed (`1209`, 386 lines) read in full — they are the operating layer the slices are built around |
| Rule catalogue | `Design/rule-catalogue.md` (255 lines) | all 139 rules: 1–87 (ported triggers), 88–89 (booking), 90–134 (visit ops, stable codes), 135–139 (waitlist) |
| Flow capture (scenario source) | `/home/khoa_le/firstmate/data/kpx-flow-design/kpxflow-capture.md` (171 lines) | verbatim: Bệnh nhân (6 situations), Tiếp tân (TT01–TT08 + 3 practice cases), Trợ thủ (AT01–AT05, four at-chair choices, mid-visit staff change) |
| Plan docs | `Design/plan/conventions.md` (592), `decisions.md` (198), `open-questions.md` (125), `checklist.md` (557), `api-plan.md` (209) | all read; checklist Phase A steps 1–9 ticked `[x]`, steps 10–13 open |
| App scaffold | `src/api/**`, `src/ui-clinic/**` | read: Fastify 5 + `@kpx/db` (better-sqlite3), route groups with staff guard (`src/api/src/routes.ts:36`), error catalogue (`catalogue.ts`, codes with `rule:` numbers), React 19 + Vite 8 + AntD 6 + TanStack Query + React Router (`src/ui-clinic/package.json`), `AppLayout` + two placeholder pages (`src/ui-clinic/src/app/App.tsx`) |

Commands used: `find`, `wc -l`, `cat`, `grep` over the worktree at
`/home/khoa_le/.treehouse/kpx-e091dd/2/kpx` (detached HEAD, clean). Nothing was edited;
this report is the only output.

## 2. Current state found (and two discrepancies worth naming)

- **The stack is already standing.** `@kpx/api` (Fastify + `@kpx/db` via better-sqlite3 +
  Kysely, port 3000) and `@kpx/ui-clinic` (Vite + React + AntD, port 5173, `/api` proxy)
  exist and pass their own tests. Phase A steps 1–9 of `checklist.md` are done: error
  contract (`shared/errors/`), principal stub (`X-Acting-User` + `v_portal_access`),
  test harness, `money.ts`, `clock.ts`/`ids.ts`, `db/tx.ts`. **No `modules/` use cases
  exist yet** (`src/api/src` has no `modules/` directory) — every business slice starts
  from zero on the use-case side, on a proven skeleton.
- **Discrepancy 1 — the sandbox.** The brief describes an `app/` scaffold with a Docker
  compose sandbox "already in flight". The worktree has **no compose file** (searched
  `*docker*`, `compose*`; nothing). The packages run on raw `npm run dev`. Slice 0 below
  closes exactly this gap; it is the only slice whose backend scope includes no rule.
- **Discrepancy 2 — the frontend.** The brief says the framework "has not been chosen",
  but the repo has already committed one: `src/ui-clinic` is Vite + React 19 + **AntD 6**
  with `viVN` wired (`checklist.md` step 2 ticked `[x]`, `App.tsx` wraps
  `ConfigProvider locale={activeLocale}`). The recommendation in §3 therefore *ratifies the
  in-flight choice* rather than proposing something new — but it is still a decision, and
  it is still the captain's to confirm before slice 1, exactly as the brief demands.
- **The old build order is backend-first; this plan is vertical.** `api-plan.md` parks
  the front end until the backend is complete. The captain's intent supersedes that:
  each slice below carries its own UI increment. The backend layering, rule-porting
  order and test conventions of `conventions.md`/`checklist.md` are kept unchanged — only
  the packaging into demo-able slices is new.

## 3. Frontend framework — the single decision for the captain

**Recommendation: keep the in-flight stack — React 19 + Vite + Ant Design 6 (+ TanStack
Query, React Router), Vietnamese via AntD's `viVN` locale.**

Rationale for *this* stack (SQLite + TS backend, desk/chairside views, Vietnamese content):

1. The screens the flows describe are dense internal-tool screens — queue board, day
   sheet, readiness board, per-line payment allocation. AntD's `Table`, `Form`,
   `Descriptions`, `Steps`, `Badge` are built for exactly this and come with
   field-level error display that the error contract (`{ error: { code, message,
   field } }`) already targets (`conventions.md` §8).
2. Vietnamese is a first-class concern: `viVN` locale ships with AntD (date pickers,
   empty states, validation messages), and `catalogue.ts` already reserves `vi:` per
   error code. No other component library gives both for free.
3. It is already running: `AppLayout`, router, query client, Vite `/api` proxy and the
   test setup exist and are the pattern every slice copies. Switching now discards a
   working skeleton and re-debugges the stack `checklist.md` deliberately debugged in
   B0.
4. SQLite + Fastify + Playwright care nothing about the UI framework; there is no
   server-rendering or SEO requirement anywhere in the flows.

**The one alternative (presented, not recommended):** React + Vite + shadcn/ui +
Tailwind — full visual control and a lighter bundle, but every table, form and date
picker is hand-assembled, there is no Vietnamese locale out of the box, and the build
is slower exactly where this product is hardest (data-dense desk views). Choose it only
if the captain wants a bespoke brand identity more than shipping speed.

**→ Decision — recorded 2026-12-05, captain's words:** *"Go with the recommended
option. Pick highest library versions."* **Option A is confirmed: React 19 + Vite +
AntD 6.** "Highest library versions" is pinned as policy: slice 0 bumps Node to **26
LTS** (the highest support line — Active LTS to 2029-04-30) and refreshes every
package to its latest published version within its already-newest major (the repo
today sits on react 19.2, antd 6.6, vite 8.2, fastify 5.12, tanstack-query 5.102,
react-router 7.18, typescript 5.9, vitest 5). Within-major updates are permitted at
any slice boundary; major bumps are a fresh captain call.

**Long-term support reality (checked 2026-12-04).** Only Node carries formal LTS, and
the repo pins `>=22 <23` — Node 22 (Jod) is Maintenance LTS and reaches end of life
**2027-04-30, five months out** (Node 24: Apr 2028; Node 26 Active LTS: Apr 2029).
Slice 0 therefore also bumps `engines` to a current LTS line while nothing depends on
the pin. Both framework options ride the same long-lived core (React 19, Vite 8,
Fastify 5, TanStack Query 5, SQLite — public domain, and isolated behind `@kpx/db`).
Option A's long-term cost is AntD's roughly 3-yearly breaking majors with published
migration guides; Option B's is that shadcn code is owned, not depended on — immune to
upstream abandonment, but self-maintained on Radix UI + Tailwind v4. The one
bus-factor dependency either way is `better-sqlite3` (single maintainer, native
rebuild per Node major); the hedge is `node:sqlite`, built into Node 24/26, reachable
without touching app code because the driver lives inside `@kpx/db`.

---

## 4. Slicing principles

1. **Vertical.** Every slice = schema (rarely) + use cases + routes + a UI increment +
   tests, demo-able in the sandbox via `docker compose up`. If a slice cannot be shown
   front-and-back, it is split — that rule produced S11/S12 and S17's two-PR split.
2. **Rules never split, never duplicated.** Each catalogue rule R001–R139 appears in
   exactly one slice (§6 matrix; total = 139, none unplaced, none double-placed). The
   7 derived-value rules (7, 25, 29, 31, 32, 33, 36) land where their owning command
   lands.
3. **The flow capture is the scenario source.** Every slice's service-level golden
   scenario and browser E2E come from the published TT/AT procedures or their three
   practice cases; the module-12 seed (`1209`) is the data shape those scenarios use.
4. **Conventions hold inside slices.** Use-case files with no Zod/Fastify imports,
   `write()` transactions with no `await`, catalogue tests assert `code` only, rollback
   tests for every multi-write command, PR size 100–300 lines — a medium/large slice is
   several dispatches, each still one reviewable concern (`conventions.md` §1).
5. **Open questions stay open.** Slices are shaped so no answer is guessed (§7); every
   plan-level assumption is an explicit line in §8.

---

## 5. The slices

Sizes: **S** small (1–2 dispatches) · **M** medium (2–4) · **L** large (4–7).

### S0 — Sandbox harness *(in flight; no rules)* — **M**

- **Demo outcome:** `docker compose up` in a clean checkout → `ui-clinic` at :5173 with
  AntD layout + nav, a health widget green from `GET /api/health`
  (`foreignKeys:true, journalMode:wal`), and a dev-only mock-user switcher sending
  `X-Acting-User` for a seed staff member. Proves the whole toolchain end to end.
- **Backend scope:** `docker-compose.yml` (api, ui-clinic, db build step — the missing
  file from Discrepancy 1); **bump `engines` from Node 22 (EOL 2027-04-30) to Node 26
  LTS — the highest support line, per the captain's "highest library versions"
  ruling — and refresh each package to its latest published version within its major**
  while nothing depends on the pins; checklist Phase A steps 10–13: ESLint dependency
  boundary, `ui-clinic` fetch wrapper unwrapping the error shape, Playwright configured
  against both dev servers, per-package CI.
- **Frontend scope:** mock-user switcher; health/status surface; nothing else.
- **Rule traceability:** none (Phase A is deliberately rule-free,
  `checklist.md` lines 123–126).
- **Test gate:** Playwright smoke (load app, see nav); test-harness isolation test
  already green; deliberate `await` inside `write()` fails lint.
- **Dependencies:** none. Everything else needs it.

### S1 — Register a patient (Phase B0) *(no rules)* — **S**

- **Demo outcome:** Reception searches patients by name/phone, registers a walk-in
  (name, phone, one identifier), sees them once in the list; a duplicate `national_id`
  shows a readable error against the right field.
- **Backend:** `modules/people/register-patient.ts` (one `write()`: `app_user` +
  `patient_profile`; rollback test — orphan `app_user` is the bug it prevents);
  `GET/POST /api/clinic/patients`.
- **Frontend:** AntD `Table` patient list with search; register `Form` with
  field-level errors from `error.field`.
- **Rule traceability:** none — B0 is the no-cross-entity-invariant slice by design
  (`checklist.md` §Phase B0).
- **Test gate:** 201 / 400 bad body / 409 duplicate; forced mid-transaction failure
  leaves no orphan user. Golden scenario: TT01 "Tìm hồ sơ theo tên và số điện thoại"
  (flow capture §TT01). E2E: open form → register → appears in list.
- **Dependencies:** S0.

### S2 — Appointments & the day sheet *(rules 1–6)* — **M**

- **Demo outcome:** Day sheet by date with ids, chair and doctor columns; book a
  consult into a free chair → row appears; book an overlap in the same chair →
  409 `CHAIR_DOUBLE_BOOKED` shown on the time field; a Departed doctor is refused.
- **Backend:** `get-day-sheet` (ids **and** labels — `v_day_sheet` carries no id,
  `api-plan.md` §3 supersession), `book-appointment` + `domain/chair-overlap.ts`
  (pure predicate: touching ends, containment, identical, zero-length); rules 1, 2,
  4, 5, 6 → codes `CHAIR_NOT_AVAILABLE`, `CHAIR_DOUBLE_BOOKED`,
  `DOCTOR_NOT_BOOKABLE`, `ASSISTANT_NOT_BOOKABLE`, `DOCTOR_DOUBLE_BOOKED`;
  `scheduling.catalogue.test.ts` coverage gate.
- **Frontend:** day-sheet `Table` + `DatePicker`; booking `Form` with
  `DatePicker`/`TimePicker`/`Select`s.
- **Rule traceability:** 1–6.
- **Test gate:** one test per rule asserting its **code**; overlap predicate
  unit-tested with no database. Golden scenario: TT01 "Chọn giờ Việt Nam, bác sĩ,
  ghế/phòng và thời lượng phù hợp… đọc lại ngày, giờ, địa điểm". E2E: book → appears;
  overlap → error visible.
- **Dependencies:** S1. **Parallel:** S3+ can start against the day sheet once its
  read endpoint lands.

### S3 — Appointment changes as history *(rules 131, 132, 134)* — **S**

- **Demo outcome:** Reschedule or cancel a booking from the day sheet → old chair
  shows free immediately; a late patient is moved only after the dialog records the
  capacity check (who checked); each appointment has a change-history drawer;
  re-applying a stale change is refused.
- **Backend:** `reschedule/cancel/mark-no-show/late-arrival/chair-change` use cases,
  each one `write()` writing `appointment_change` + the appointment update together;
  rule 131 `APPOINTMENT_CHAIR_NOT_RELEASED`, 132 `APPOINTMENT_CHANGE_STALE`,
  134 append-only (no update/delete route, `1201:43`).
- **Frontend:** reschedule/cancel dialogs (reason required), late-arrival flow with
  capacity-check checkbox + checker name, history drawer.
- **Rule traceability:** 131, 132, 134. (Rule 133 lands in S7, where visits exist to
  be open — noted here so the family is traceable as a unit.)
- **Test gate:** per-rule code assertions; rollback test (change + appointment update
  are one transaction). Golden scenario: TT01 "Nếu khách đổi hoặc hủy, cập nhật lịch
  và giải phóng ghế; nếu trễ, kiểm tra khả năng tiếp nhận trước khi hứa giờ mới".
  E2E: cancel → chair free on day sheet; late-arrival without capacity check refused.
- **Dependencies:** S2.

### S4 — Treatment planning & the desk quote *(rules 7–14)* — **M**

- **Demo outcome:** A plan page per patient: procedures with sequence/status; a
  proposed procedure becomes Accepted via a decision entry (append-only trail visible);
  the desk quote panel opens the **approved** plan version and shows today's items,
  total, amount due today and future installments (TT04).
- **Backend:** `create-plan`, `propose-procedure`, `record-decision` (rules 8, 9, 10 —
  chain: from-status match, decided_at ordering, legal transitions; rule 7 derives
  `treatment_procedure.status`), material rules 13/14
  (`PROC_MATERIAL_REQUIRED`, `PROC_MATERIAL_WRONG_CATEGORY`); plan moves made by
  the manager alone (`decisions.md`, 2026-12-22: start, hold for approval, return,
  complete, cancel); `quote-proposal` (computes, stores
  nothing); declining requires reason (schema CHECK).
- **Frontend:** plan detail (from `v_plan_detail`), decision trail
  (`v_procedure_trail`), one page with the next step on every item, quote panel with per-item
  amounts and due-today arithmetic. The patient portal shows the same approval states.
- **Rule traceability:** 7–14.
- **Test gate:** per-rule codes; decision chain ordering tests (FixedClock). Golden
  scenario: TT04 "Mở đúng phiên bản kế hoạch bác sĩ đã duyệt… ghi từng phần khách đồng
  ý, hoãn hoặc cần hỏi thêm". E2E: propose → accept → quote shows the item.
- **Dependencies:** S1. **Parallel:** with S2/S3 (different tables).

### S5 — Clinical record: odontogram & sessions *(rules 15–20)* — **L**

- **Demo outcome:** A 52-tooth chart; record a caries on 37 with canonical surfaces;
  plan the filling against that same finding/tooth; start and complete the session at
  the chair. Bad surface sets and cross-patient findings are refused with the right
  code on the right field.
- **Backend:** `record-findings` (15 append-only — no delete route, `EnteredInError`
  instead; 16 surfaces canonical per tooth via `surface_combination`),
  `procedure-tooth` links (17, 18 same patient/tooth; 19 surfaces),
  `start-session`/`complete-session` (20 `SESSION_NEEDS_ACCEPTED`), setting
  `procedure_session.visit_id` when a visit is open (column from `1201:490`).
- **Frontend:** tooth chart component (click tooth → findings/procedures), findings
  form, session panel with status.
- **Rule traceability:** 15–20.
- **Test gate:** per-rule codes; surface-combination validation table-driven. Golden
  scenario: AT03 "Mở kế hoạch hiện hành; cùng bác sĩ đối chiếu hạng mục, răng/vị trí
  và phim liên quan" (flow capture §AT03). E2E: chart finding → link procedure →
  complete session.
- **Dependencies:** S4.

### S6 — Billing core: invoice issue & payment *(rules 21–34)* — **L**

- **Demo outcome:** Draft invoice lists completed sessions as lines; issuing stamps
  the legal serial/number and freezes lines; recording payment moves the balance
  (visible via `v_invoice_balance`); an overpayment or an unbilled Proposed procedure
  is refused by code.
- **Backend:** `open-invoice`, `add-line` (26–28 billable source; 29 price binding;
  25 totals derived), `issue` (21 no lines, 22 discount matches promotion, 23
  promotion redeemable, 24 discount needs a source), `record-payment` (33 settles
  invoice status; 34 refund needs a credit line), 30 lines immutable once issued
  (no route), 31/32 derived re-settlements; **idempotency keys required here**
  (`conventions.md` §7).
- **Frontend:** invoice editor (draft lines from sessions), issue action with printed
  number, payment form (method, reference), balance view.
- **Rule traceability:** 21–34.
- **Test gate:** per-rule codes; rollback test for `record-payment` (payment +
  allocations + status + outbox). Golden scenario: patient journey 01 "Thanh toán phí
  khám và phim còn thiếu. Kết thúc lượt" (flow capture §01). E2E: complete session →
  line → issue → pay → balance zero, status Paid.
- **Dependencies:** S4, S5. **Blocked figures:** VAT/rounding/stacking open questions
  1–3 — seed rates and `money.ts` policy stand until confirmed (§8 A3).

### S7 — Reception: open the visit & the queue *(rules 90, 91, 133)* — **M**

- **Demo outcome:** The reception queue board (arrival order, patient, source
  Booked/WalkIn, path, waiting area, blocking reason with owner and expected-clear
  time). Opening a visit for a booked patient or a walk-in puts them on the board
  exactly once; recording a lab wait with an owner shows the blocking reason;
  cancelling an appointment whose visit is still open is refused.
- **Backend:** `open-visit` (90 `VISIT_APPOINTMENT_OTHER_PERSON`, 91
  `VISIT_APPOINTMENT_NOT_ATTENDABLE`; walk-ins get `source='WalkIn'`, no appointment);
  queue read over `v_visit_queue`; `add-visit-wait` / `resolve-visit-wait`
  (reason/owner/expected-clear); rule 133 `APPOINTMENT_CLOSED_VISIT_OPEN` wired into
  the S3 cancel path; `uq_visit_open_person` proven by test.
- **Frontend:** queue board (live via TanStack Query), open-visit form (identity:
  name + one identifier per TT02), wait-ticket form with owner and expected time.
- **Rule traceability:** 90, 91, 133.
- **Test gate:** per-rule codes; second open visit for same person → unique-index
  violation mapped to a clean 409. Golden scenario: TT02 "Hoàn tất khi bệnh nhân
  xuất hiện đúng một lần trên hàng chờ" + the v-08 lab wait (`1209:63`, `vw-07`).
  E2E: walk-in → queue row appears with wait reason.
- **Dependencies:** S1, S2 (S3 for rule 133's cancel path).

### S8 — Chair readiness & the two handovers *(rules 92, 93, 94, 97–104)* — **M/L**

- **Demo outcome:** The assistant's readiness board: one row per booked appointment,
  Preparing/Ready/Blocked with blocker reason, owner and ETA. "Báo ghế sẵn sàng" →
  reception hands the patient over (ToChair ticket) → assistant accepts → visit turns
  `InChair`. A blocked chair shows in the reception queue as a wait. A mid-visit
  doctor change is a ticket the incoming doctor accepts. A new-issue patient cannot
  reach the chair until a doctor has assessed.
- **Backend:** `set-chair-readiness` (97 `READINESS_CHAIR_MISMATCH`, 98
  `READINESS_APPOINTMENT_CLOSED`, 99 `READINESS_OWNER_NOT_ACTIVE`), `send-to-chair` /
  `accept-handover` (100 `HANDOVER_ROLE_MISMATCH`, 101 `HANDOVER_DECLINED_FINAL` —
  decline kept, new ticket raised), `request-staff-change` (102
  `STAFF_CHANGE_ROLE_MISMATCH`, 103 `STAFF_CHANGE_INCOMING_NOT_BOOKABLE`, 104
  `STAFF_CHANGE_VISIT_CLOSED`), and the visit transition gates 92
  `VISIT_CHAIR_NOT_READY`, 93 `VISIT_TO_CHAIR_NOT_ACCEPTED`, 94
  `VISIT_NEW_ISSUE_NOT_ASSESSED`.
- **Frontend:** readiness board (`v_chair_readiness`), handover accept/decline
  actions, staff-change form, queue badge linking waits to readiness.
- **Rule traceability:** 92, 93, 94, 97, 98, 99, 100, 101, 102, 103, 104.
- **Test gate:** per-rule codes; self-accept refused (`accepted_by <> from_user_id`,
  `1201:226`). Golden scenario: practice case "Tái khám đã trả đủ, ghế còn bận" —
  fully-paid follow-up, chair busy, desk relays expected wait from the readiness board
  (flow capture §practice cases); AT01 handover point "Báo tiếp tân 'Ghế sẵn sàng'".
  E2E: readiness Ready → ToChair accepted → `InChair`; blocked readiness → queue shows
  the wait.
- **Dependencies:** S7, S2. **Parallel:** S4–S6 work can proceed alongside.

### S9 — The four at-chair choices *(rules 105–108)* — **M**

- **Demo outcome:** A chairside panel with the four choices, each with exactly the
  fields its branch requires (schema CHECKs, `1201:368–386`): Giữ kế hoạch (note) ·
  Làm thêm ngay (procedure + patient consent + quote) · Ngày khác (procedure + consent
  + quote + note) · Còn cân nhắc (note, optional contact agreement). Attempting to
  bill deferred work on today's invoice is refused by code.
- **Backend:** `record-chair-choice` (105 `CHOICE_PROCEDURE_OTHER_PATIENT`, 106
  `CHOICE_TASK_OTHER_PATIENT`, 107 `CHOICE_VISIT_CLOSED`); 108
  `CHOICE_FUTURE_WORK_BILLED_TODAY` wired into the S6 add-line path.
- **Frontend:** chairside choice panel (four buttons → conditional forms), choices
  history on the visit (`v_chair_choice`).
- **Rule traceability:** 105, 106, 107, 108.
- **Test gate:** per-rule codes; each choice's required-fields matrix table-driven.
  Golden scenario: flow capture "Bốn lựa chọn tại ghế" (§at-chair choices) +
  second half of "Thu trước và thu sau trong cùng một lượt" (AddNow 500,000đ recorded
  with consent before the work). E2E: record AddNow with quote → appears on the visit;
  bill the deferred AnotherDay item today → 409.
- **Dependencies:** S8, S4, S5.

### S10 — Deposits & per-item payment allocation, collect before the chair *(rules 109–121)* — **L**

- **Demo outcome:** The TT04A collect screen: itemized due list — exam/film charges +
  the installment due today − payments already made − deposits allocated to exactly
  those items (read `v_invoice_balance` + `v_deposit_balance`). Reception collects
  2,300,000đ pre-chair with method and `timing='PreChair'`, receipt issued; deposits
  panel shows held/allocated/refunded/remaining per deposit; a partial refund is a new
  `Out` row.
- **Backend:** `take-deposit` (112 `DEPOSIT_PLAN_OTHER_PATIENT`), `refund-deposit`
  (110 `DEPOSIT_REFUND_EXCEEDS_BALANCE`, 113 `DEPOSIT_REFUND_NOT_ORIGINAL`),
  `allocate-deposit` (109 `DEPOSIT_ALLOCATION_EXCEEDS_BALANCE`, 111
  `DEPOSIT_LINE_OTHER_PATIENT`, 114 `DEPOSIT_ALLOCATION_EXCEEDS_LINE`),
  `allocate-payment` (115 `PAYMENT_ALLOCATION_EXCEEDS_PAYMENT`, 116
  `PAYMENT_ALLOCATION_EXCEEDS_LINE`, 117 `PAYMENT_LINE_OTHER_INVOICE`, 118
  `REFUND_NOT_ALLOCATABLE`, 119 `PAYMENT_VISIT_MISMATCH`), `record-payment` grown to
  require timing (120 `PAYMENT_TIMING_MISMATCH`, 121 `PAYMENT_TIMING_REQUIRED`);
  `compute-due-today` use case; idempotency keys on the money commands.
- **Frontend:** collect screen (per-line application inputs, live remaining), deposit
  list + allocate dialog, refund form.
- **Rule traceability:** 109–121.
- **Test gate:** per-rule codes; rollback tests (payment + allocations; deposit
  refund + balance). Golden scenario: the flow capture's arithmetic case, first half —
  "Phim 300.000đ + đợt điều trị 3.000.000đ − cọc áp dụng 1.000.000đ → thu 2.300.000đ
  trước ghế" (§practice cases), plus seed dep-01/dep-02 part-refund shape
  (`1209:269–286`). E2E: collect pre-chair → visit balance drops by exactly the amount.
- **Dependencies:** S6, S7, S4. **Parallel:** S8/S9 can land before or after this
  slice; the flow order (collect → hand over) is preserved in the demo script by using
  the fully-paid case for S8.

### S11 — End-of-visit handover, reconcile & close *(rules 95, 96)* — **M**

- **Demo outcome:** The desk sees the ToDesk ticket (actual work, deferred, extra,
  next-visit and follow-up notes — AT04's one shared ticket), accepts it, collects the
  post-chair extra (500,000đ, `timing='PostChair'`), and closes the visit when the
  balance is zero. Closing with an open wait or unaccepted handover → 409
  `VISIT_CLOSE_BLOCKED`; closing with a balance and no agreed follow-up → 409
  `VISIT_CLOSE_BALANCE`. The patient leaves from the chair; `left_chair_at` is real.
- **Backend:** `send-to-desk` (ToDesk content CHECKs from `1201:196–244`),
  `accept-to-desk`, `collect-post-chair` (reuses S10 machinery with
  `timing='PostChair'`), `close-visit` gated by 95 and 96; a minimal
  `open-follow-up-task` path (source `VisitClose`) so rule 96's "agreed follow-up" is
  satisfiable — its own integrity rules land in S12.
- **Frontend:** desk checkout screen: handover content card, balance panel
  (`v_visit_balance`), post-chair collect, close button with refusal reasons surfaced.
- **Rule traceability:** 95, 96.
- **Test gate:** per-rule codes; rollback not needed (single-statement close) but
  gate-order tests are. Golden scenario: TT07 "Đối chiếu thực tế với tiền đã thu…
  Khi đã dặn dò, số dư bằng 0 và không còn việc trực tiếp, cho khách về từ ghế" +
  AT04's handover point. E2E: the whole journey — accept ToDesk (seed h-08 shape),
  collect extra, close.
- **Dependencies:** S8, S9, S10.

### S12 — Follow-up tasks & the end-of-shift sweep *(rules 122–126)* — **M**

- **Demo outcome:** The follow-up queue (overdue first, owner, due, last attempt,
  next attempt — `v_follow_up_queue`). A NoAnswer phone attempt records the attempt
  and schedules the next one; a task completes only with an outcome; a
  "still considering" task opens only when the patient agreed to contact. An
  end-of-shift screen sweeps: open waits, unconfirmed payments, lab items outstanding,
  open calls — each row shows a result or an owner plus the next due time.
- **Backend:** `open-follow-up-task` full workflow (124
  `FOLLOW_UP_PATIENT_MISMATCH`, 125 `FOLLOW_UP_OWNER_NOT_ACTIVE`, 126
  `FOLLOW_UP_CONSIDERING_NO_CHOICE`), `log-contact-attempt` (122
  `FOLLOW_UP_TASK_CLOSED`), `transition-task` (123
  `FOLLOW_UP_NEXT_ATTEMPT_PENDING`); end-of-shift read assembling the four sweeps.
- **Frontend:** follow-up queue, task detail with attempt form (channel/outcome/next
  time), end-of-shift checklist screen.
- **Rule traceability:** 122, 123, 124, 125, 126.
- **Test gate:** per-rule codes; attempt matrix (Reached needs note; NoAnswer needs
  next time — CHECKs at `1201:339–346`). Golden scenario: TT08 "Nếu chưa liên hệ
  được, ghi lần thử và thời điểm thử tiếp. Cuối ca rà hàng chờ, thanh toán chưa xác
  nhận, việc chờ labo và các cuộc gọi còn mở" + seed ft-02 with ca-02/ca-03
  (NoAnswer → Zalo → callback requested, `1209:230–233`). E2E: attempt → reschedule →
  complete with outcome.
- **Dependencies:** S11 (task creation at close), S9 (Considering choice).

### S13 — Clinical audit trail, with dedicated assertions *(rules 127–130)* — **S/M**

- **Demo outcome:** A receptionist transcribes a doctor's dictated session note at
  the chair; the patient's record shows the note **and** the trail: who typed it,
  when, what changed and why (`v_clinical_entry_trail`). Changing
  `procedure_session.performed_by` is refused — the performer is a clinical fact, not
  a data-entry field.
- **Backend:** every clinical write (health record, tooth condition, session, media)
  commits its `clinical_entry_log` row in the same transaction (127
  `CLINICAL_ENTRY_LOG_REQUIRED` enforced by the write path, asserted by test), 128
  `CLINICAL_LOG_ENTITY_OTHER_PATIENT`, 129 append-only (no update/delete route), 130
  `CLINICAL_PERFORMER_IMMUTABLE`.
- **Frontend:** trail drawer per patient; "entered by" badge on clinical records;
  transcription form (dictated-by doctor + typist identity from principal).
- **Rule traceability:** 127, 128, 129, 130.
- **Test gate:** per-rule codes; **dedicated assertion set**: a test per clinical
  entity type proving no write path exists without a log row, and no route mutates the
  log. Golden scenario: decisions ruling 2 ("A receptionist may log or update clinical
  data, with a trail", `decisions.md` line 37) walked as seed cel-03
  (`1209:323–327`). E2E: transcribe → trail visible with typist named.
- **Dependencies:** S5. **Parallel:** with the flow slices after S5.

### S14 — Role permissions & who-logged-what *(structural; no catalogue rules)* — **S/M**

> Replaced by `decisions.md`, 2026-12-22: only the manager signs in, and roles are
> names on the record. The who-logged-what half stands.

- **Demo outcome:** The mock-user switcher becomes role-aware: as Assistant, billing
  and payroll routes are absent from nav and answer 403; as Receptionist, clinical
  transcription is available **and** the trail records it; as Manager everything is
  available (decision 1). Every detail screen shows who did what — `opened_by`,
  `checked_by`, `received_by`, `allocated_by`, `decided_by` are already on the rows;
  the UI surfaces them.
- **Backend:** per-role authorization matrix inside `/api/clinic` (the api-plan §4
  step-3 matrix, structural — `v_portal_access` remains the portal gate from Phase A
  step 6); 403 codes for role mismatch (not catalogue rules; codes live in
  `catalogue.ts` with `rule: null`).
- **Frontend:** role-aware nav; actor badges on visit/invoice/task/wait details.
- **Rule traceability:** none by number — this slice is the authorization surface the
  catalogue rules sit inside. (Receptionist KPI bounty rule 72 stays with payroll, S20.)
- **Test gate:** matrix test — each role × each route group answers allow/refuse;
  audit-trail still records a receptionist's clinical write. Golden scenario: the
  mid-visit staff-change practice's accountability shape ("Ghi người nhận", flow
  capture §mid-visit) generalized. E2E: switch role → nav and refusals change.
- **Dependencies:** S13 (trail), S7–S12 surfaces. **Parallel:** can run alongside
  S15+.

### S15 — Inventory: FEFO & expiry *(rules 35–42)* — **M**

- **Demo outcome:** Stock list with on-hand vs reorder threshold; receive a batch
  (starts empty, a Restocked log fills it); consume composite at the chair linked to
  the started procedure — the oldest unexpired lot is chosen; forcing a newer lot →
  FEFO refusal; consuming an expired lot → write-off required; low-stock view flags
  items (read in-app, staff restock — decision 5).
- **Backend:** `receive-stock` (35 `BATCH_STARTS_EMPTY`), `consume-stock` (36 derived
  quantities, 37 `LOG_BATCH_WRONG_ITEM`, 38 `LOG_QUANTITY_CHAIN`, 39 `FEFO_OLDER_LOT_OPEN`,
  40 `LOT_EXPIRED`, 41/42 `PROCEDURE_NOT_STARTED`), low-stock read; rollback test
  (movement + batch remainder + procedure link).
- **Frontend:** stock table, receive form, chairside consume (linked to the open
  session), low-stock alerts.
- **Rule traceability:** 35–42.
- **Test gate:** per-rule codes; FEFO predicate unit-tested pure. Golden scenario:
  AT01 "Đối chiếu bộ dụng cụ, tình trạng bao gói, vật liệu, thiết bị và sản phẩm labo
  với nhu cầu của ca" + AT05 instrument cycle. E2E: consume → lot remainder and
  on-hand move; wrong-lot attempt refused.
- **Dependencies:** S5 (procedure link). **Parallel:** with the flow slices.

### S16 — Notifications: recorded, not delivered *(rules 73–87)* — **M**

- **Demo outcome:** Staff inbox (`v_inbox`) listing reminders/alerts; a booked
  appointment writes its reminder row inside the booking transaction (outbox contract,
  `conventions.md` §3); mark-read works once (cannot un-read); a notification to a
  Departed staff member or a missing target is refused by code. No delivery: rows
  record what should be sent (decision 6).
- **Backend:** `send` (74 `NOTIF_TO_DEPARTED`, 75–78 `NOTIF_*_OTHER_PATIENT` —
  ownership predicate shared with the future patient portal, one implementation,
  `conventions.md` §15), `mark-read` (79 `NOTIF_READ_ONE_WAY`), target-existence
  family 80–87 (`NOTIF_TARGET_MISSING_*`), 73 immutable (no route); dispatcher stub
  (finds Pending, marks Sent — delivery stays out of scope).
- **Frontend:** inbox with unread badge, mark-read action.
- **Rule traceability:** 73–87.
- **Test gate:** per-rule codes (one per target type for 80–87). Golden scenario:
  decision 6 + module 9 header ("DELIVERY IS OUT OF SCOPE", `0901:9`). E2E: book →
  reminder row in inbox → mark read.
- **Dependencies:** S2. **Parallel:** with the flow slices. **Note:** the notification
  *channel* (open question 11) is deliberately not answered here and blocks nothing.

### S17 — Public booking as a waitlist request *(rules 88, 89, 135–139)* — **L**

- **Demo outcome:** The patient app (new `src/ui-patient/`, port 5174, public layout
  with no Sider): services/address/contact screens, a booking-request form, and a
  "check my request" lookup by reference code returning **status only**. The clinic
  app gains a pending-requests table: reception books a request through the S2 use
  case → the appointment carries all booking rules and the request flips to Booked
  atomically; decline requires a reason. A wrong reference is a 404, never a 403.
  The request never held a chair and never took money.
- **Backend:** module-10 schema `1001_booking_request_schema.sql` (the scheduled
  freeze exception, `checklist.md` step P1) with `reference_code` unique; public
  `POST /api/public/booking-requests` rate-limited (135 `WAITLIST_NOT_APPOINTMENT`,
  136 `WAITLIST_NO_CAPACITY_HOLD`, 138 `WAITLIST_NO_PAYMENT`, 139
  `WAITLIST_DUPLICATE`); staff notification rows written in the same transaction (137
  `WAITLIST_NOTIFY_STAFF`, via S16); `GET /api/public/booking-requests/:reference`
  (status only); clinic `GET /api/clinic/booking-requests?status=Pending`,
  `book-from-request` (88 `BOOKING_REQUEST_ALREADY_HANDLED`; 89 atomicity —
  appointment + status in one `write()`, rollback test), `decline-request`.
- **Frontend:** ui-patient skeleton + four public screens; clinic pending-requests
  table with Book/Decline and the phone-match hint (open question 8 shown, not
  auto-linked).
- **Rule traceability:** 88, 89, 135, 136, 137, 138, 139.
- **Test gate:** per-rule codes; rollback test for `book-from-request` (failed booking
  leaves the request Pending); security review on the public surface (first
  unauthenticated write). Golden scenario: decision 3 ("A public booking is a waitlist
  request, not a confirmed booking", `decisions.md` line 42) + checklist step P6's
  cross-app E2E: submit on patient app → clinic queue → book → reference reads
  Booked.
- **Dependencies:** S2 (booking rules), S16 (137), S1. **Planned around:** open
  questions 7 (abuse control — rate limit only, OTP marked `TODO(step-J)`), 8 (phone
  dedup — show the match, no auto-link), 9 (prices — shown until the captain rules),
  17 (expiry — requests stay open; no auto-expiry job).

### S18 — Attendance: clock in, clock out *(rules 48–52)* — **S**

- **Demo outcome:** A shift log: clock in/out for an hourly staff member; total
  minutes are derived and must match; an overlapping shift for the same person is
  refused; a paid shift is immutable (corrections are payroll adjustments).
- **Backend:** `clock-in`/`clock-out` (48 `ATT_HOURLY_ONLY`, 50/51
  `ATT_MINUTES_MATCH`, 52 `ATT_NO_OVERLAP`), 49 `ATT_LOCKED_ONCE_SETTLED` (no edit
  path once paid).
- **Frontend:** shift form + list per staff member.
- **Rule traceability:** 48, 49, 50, 51, 52.
- **Test gate:** per-rule codes; minutes-match table-driven. Golden scenario: none in
  the three flows (staff-side); test gate is the rule set + a worked E-example in
  `Design/workflows/attendance.md`. E2E: clock in → out → shift listed.
- **Dependencies:** S0 only. **Parallel:** anytime; independent track.

### S19 — Commission entries *(rules 53–65)* — **M**

- **Demo outcome:** Completing a billable session (S5) creates the commission entry
  automatically, resolved most-specific-first from `v_commission_due` (the one place
  the precedence lives, `api-plan.md` §2); a "my commission" view per staff member;
  free rework and own-treatment entries are refused by code.
- **Backend:** `complete-session` grows to insert entries (53/54
  `CE_AMOUNT_NOT_PER_RULE`, 55 `CE_BASE_NOT_SESSION_VALUE`, 56
  `CE_NOT_APPLICABLE_RULE`, 58/59/60 `CE_MUST_HAVE_WORKED*`, 61
  `CE_NOT_OWN_TREATMENT`, 57 immutable facts, 62–65 `CE_SETTLES_*` period checks); a
  minimal `open-payroll-run` so entries have a period to settle into (its overlap
  rule 71 is asserted in S20).
- **Frontend:** my-commission table (staff, rule, base, amount).
- **Rule traceability:** 53–65.
- **Test gate:** per-rule codes; precedence resolution tested once, through the view.
  Golden scenario: none in the flows; the golden case is the seed commission shape
  over session ps-09. E2E: complete a session → entry appears for the working staff.
- **Dependencies:** S5, S6, S18. **Blocked figures:** open questions 4–5 (§8 A9).

### S20 — Payroll settlement, approval & the receptionist KPI *(rules 43–47, 66–72)* — **M/L**

- **Demo outcome:** A payroll run per staff period: attendance, commission entries and
  adjustments gathered; approve recomputes every total from the linked rows and
  refuses a mismatch; an approved run is immutable — corrections are new offsetting
  adjustments; overlapping periods are refused. A receptionist KPI view credits
  completed follow-up bookings (`followed_up_by`), and only a receptionist earns that
  bounty.
- **Backend:** `raise-adjustment` (44/45, 46/47 `ADJ_SETTLES_*`, 43
  `ADJ_LOCKED_ONCE_SETTLED` — offset instead), `approve-payroll` (66–69
  `PAYROLL_*_MISMATCH` family, 70 `PAYROLL_LOCKED_ONCE_APPROVED`, 71
  `PAYROLL_NO_OVERLAP`), `log-receptionist-performance` (72
  `RPL_NOT_A_RECEPTIONIST`).
- **Frontend:** payroll run screen (period, gathered rows, computed totals, approve),
  adjustment form, receptionist KPI panel.
- **Rule traceability:** 43, 44, 45, 46, 47, 66, 67, 68, 69, 70, 71, 72.
- **Test gate:** per-rule codes; approve recomputation tests; settlement-lock tests.
  Golden scenario: none in the flows; golden case is the accountant's run
  (`Design/user-requirements/accountant.md` context). E2E: gather → approve → totals
  match; post-approve edit refused → offset accepted.
- **Dependencies:** S18, S19. **Blocked figures:** open questions 4–5 (§8 A9).

---

## 6. Rule traceability matrix (all 139, each exactly once)

| Slice | Rules | Count |
|---|---|---|
| S2 appointments | 1–6 | 6 |
| S3 appointment changes | 131, 132, 134 | 3 |
| S4 planning & quote | 7–14 | 8 |
| S5 clinical record | 15–20 | 6 |
| S6 billing core | 21–34 | 14 |
| S7 visit open & queue | 90, 91, 133 | 3 |
| S8 readiness & handover | 92, 93, 94, 97–104 | 11 |
| S9 at-chair choices | 105–108 | 4 |
| S10 deposits & allocation | 109–121 | 13 |
| S11 reconcile & close | 95, 96 | 2 |
| S12 follow-up & end-of-shift | 122–126 | 5 |
| S13 clinical audit trail | 127–130 | 4 |
| S15 inventory | 35–42 | 8 |
| S16 notifications | 73–87 | 15 |
| S17 public waitlist | 88, 89, 135–139 | 7 |
| S18 attendance | 48–52 | 5 |
| S19 commission entries | 53–65 | 13 |
| S20 payroll & KPI | 43–47, 66–72 | 12 |
| **Total** | | **139** |

Zero-rule slices by design: **S0** (toolchain), **S1** (B0's no-invariant slice),
**S14** (the authorization surface the rules live inside). No rule is recorded as
"already satisfied by an earlier module": the catalogue is explicit that the API owns
all of them (`rule-catalogue.md` header), `catalogue.ts` already carries the codes with
English wording, and no use case exists yet. The seven derived-value rules (7, 25, 29,
31, 32, 33, 36) sit in the slices of the commands that must write those values (S4,
S6, S15). **No rule is unplaced.**

## 7. Open questions the plan routes around (never guesses)

| Open question (`open-questions.md`) | Slice affected | How the plan proceeds without the answer |
|---|---|---|
| 1 VAT per service · 2 rounding · 3 voucher stacking | S6 | seed `vat_rate` per category and `money.ts` `allocate()` stand; changing either later is one function + its examples |
| 4 wage pro-rating · 5 commission figures | S18–S20 | seed `wage_rate`/`commission_rule` figures stand; payroll slices sit last and can be deferred whole without touching the flow path |
| 6 deployment origin | none now | both UIs already use relative `/api`; blocks only the later auth step, which this plan does not schedule |
| 7 booking-request abuse control | S17 | rate limit only, OTP marked `TODO(step-J)` per `checklist.md` §13 |
| 8 phone dedup at request time | S17 | reception sees the match, decides; no auto-link |
| 9 public price display | S17 | prices shown; flipping to names-only is a one-line read change |
| 10 slot entity | S2 | book-by-slot **not** adopted; if adopted it changes S2's design and is a captain decision, flagged here rather than guessed |
| 11 notification channel & waitlist ownership | S16, S17 | rows record what should be sent (decision 6); delivery/channel and request-owner stay open; nothing downstream depends on either |
| 12 deposit policy | S10 | mechanics only (hold/allocate/refund/balance); when-required and approval policy added later without schema change |
| 13 follow-up consent & cadence | S12 | attempts and next-times are recorded; cadence and no-consent handling stay manual |
| 14 capacity definition for late arrival | S3 | the check is a recorded human judgment (`capacity_checked` + checker); the definition is not hardcoded |
| 15 receptionist clinical authority limits | S13 | everything is allowed with a trail (ruling 2); field-level limits, if the captain sets them, become a route guard in S14 with no schema change |
| 16 operating costs | none | out of the plan by ruling 4; no slice touches it |
| 17 waitlist expiry | S17 | requests stay open; no expiry column or scheduled job until answered |

## 8. Assumptions (explicit, each load-bearing)

- **A1** The Docker compose sandbox lands as the brief states; today no compose file
  exists, so S0 includes writing it. If compose is already being authored elsewhere,
  S0 shrinks to checklist steps 10–13.
- **A2** The React + Vite + AntD scaffold is the baseline to ratify, not replace (§3).
  Replacing it after S0 would re-plan S1's UI work only; backend slices are unaffected.
- **A3** Billing figures (VAT rates, rounding, no-stacking) follow the seed and
  `money.ts` until open questions 1–3 are confirmed.
- **A4** Deposit *mechanics* ship in S10 with no deposit *policy* (open question 12).
- **A5** Follow-up cadence is staff-judged until open question 13 is answered.
- **A6** Late-arrival capacity is a recorded human check, not a computed predicate
  (open question 14).
- **A7** Waitlist requests do not auto-expire; no scheduled job is in any slice.
- **A8** Notifications are recorded, never delivered (decision 6); no slice blocks on a
  channel.
- **A9** Payroll figures come from the seed tables until open questions 4–5 are
  answered; S18–S20 are ordered last so deferring them never blocks the flow path.
- **A10** Module 10 (`booking_request`) is added in S17 as the one remaining scheduled
  schema-freeze exception (`checklist.md` step P1); module 11 (PR in flight elsewhere)
  is untouched by every slice.
- **A11** Auth stays the `X-Acting-User` stub throughout this plan (the role switcher went
  with the 2026-12-22 ruling); the real-auth step is scheduled by `decisions.md` (2026-09-05) after the
  clinic app works and before any patient portal *records* — S17's public surface needs
  no auth by design.
- **A12** Delivery stays per-slice local branches merged on the captain's word; no PR
  or branch strategy is chosen here (out of scope by the brief).

## 9. Dispatch pacing

**Critical path (the captain's demo arc, in flow order):**
S0 → S1 → S2 → S4 → S5 → S6 → S7 → S8 → S9 → S10 → S11 → S12 → S13 → S14 → S17.

**Parallel-safe tracks:**
- S3 any time after S2 (independent of the clinical chain).
- S15 (inventory) after S5; S16 (notifications) after S2 — both alongside the flow
  slices.
- S18 anytime after S0; S19 after S6+S18; S20 last.
- S13 after S5 can run parallel to S7–S12; S14 wants S13's trail but nothing later.

**Size mix:** 6 small · 9 medium · 6 large. A large slice is 4–7 dispatches under the
100–300-line PR rule (`conventions.md` §1) — the captain can pace merges per dispatch
while the demo gate stays at slice level.

## 10. Closing summary

- **21 slices** (S0–S20), every one demo-able in the sandbox with a working backend
  and a visible frontend increment; the eight slices the brief named as minimum are
  all present as distinct slices (S7 queue, S8 readiness/handover, S9 four choices,
  S10 deposits & per-item allocation, S11+S12 reconcile/follow-up, S13 audit trail,
  S17 waitlist, S14 role permissions).
- **All 139 catalogue rules placed, exactly once each** (§6); no rule unplaced; no
  rule double-placed; the seven derived-value rules ride their owning commands.
- **Frontend recommendation:** keep React 19 + Vite + **AntD 6** (already scaffolded,
  `viVN` locale, internal-tool components, error-contract alignment); one alternative
  offered (shadcn/ui + Tailwind) — **confirmed by the captain on 2026-12-05** with the
  directive to pin the highest library versions (Node 26 LTS at slice 0; §3).
- **Rules the plan could not place: none.** What the plan could not *answer* — the 17
  open questions — it routes around with recorded assumptions (§7, §8); none blocks a
  slice's demo gate.
- **Gaps found while scouting, for firstmate's attention:** no Docker compose file
  exists yet (S0's core deliverable), and the old `api-plan.md` build order is
  backend-first — superseded here by the captain's vertical-slice intent, with all
  `conventions.md`/`checklist.md` standards preserved inside each slice.
