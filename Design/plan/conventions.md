# KPX — Standing Conventions

Rules that apply to every step. Referred to by `checklist.md`; not repeated there.

---

## 1. PR scope

**One reviewable concern = one PR.** A checklist step may take 1–3 PRs; the size rule wins
over keeping a step in one piece.

| | |
|---|---|
| Size | Aim for 100–300 meaningful changed lines, and split before 1,000; generated `schema.d.ts`, lockfiles and proof images do not count |
| Content | One concern. One reason to review it |
| Test | "What became possible or safer after this merge?" must have a one-sentence answer |
| Reviewable in | Under 15 minutes |

The PRs of one task are a stack, each based on the one before, and the title says which part
it is: `[<task> 2/4] …`. How to build, describe, prove and merge them: `pr-process.md`.

Before merge: `/code-review`. On any step touching money or auth: `/security-review` too.

## 2. Structure — the use case is the unit

**Four packages: `db/`, `src/api/`, `src/ui-clinic/`, `src/ui-patient/`.** One database layer,
one API, two front ends — internal and public.

`@kpx/db` owns everything that knows SQLite is underneath: the SQL modules, `connection.ts`,
`tx.ts`, the generated `schema.ts`, and the `better-sqlite3` and `kysely` dependencies
themselves. Consumers import the query surface from it rather than installing `kysely`, which
is what keeps one driver and one `Kysely` class in a tree with no shared lockfile. It is a
`file:` link, so its `dist/` is built by the consumer's `pre*` hooks.

The two UI packages share no code with each other by default; where both need the same
fifty-line fetch wrapper, each keeps its own copy. A shared *UI* package would be a fifth, and
a deliberate decision rather than a reflex. Everything below concerns `src/api/`.

Files are named after the use case, not the module. A module never accumulates a
`scheduling.commands.ts` that grows to forty functions.

```
src/api/
  shared/
    money.ts  clock.ts  ids.ts  errors/
  platform/                        Fastify-facing plumbing, shared by every module
    auth/principal.ts              who is calling; the staff guard
    http/error-handler.ts          AppError → status + error shape
    http/request.ts                parseRequest: zod → 400 with the field
  modules/
    scheduling/
      book-appointment.ts          use case: plain input → plain output
      book-appointment.http.ts     zod schemas + mapping to BookAppointmentInput
      book-appointment.test.ts
      reschedule-appointment.ts
      reschedule-appointment.http.ts
      reschedule-appointment.test.ts
      get-day-sheet.ts             query
      scheduling.repository.ts     shared SQL for the module
      scheduling.routes.ts         registers each .http.ts against a path
      domain/
        booking-window.ts          pure rules, if the module has any
```

Flat files, not a folder per use case — one folder per use case costs more than it returns
at this size. Revisit if a module passes ~15 use cases.

**Zod lives in `.http.ts`, never in the use-case file.** A use case that imports Zod knows
about an HTTP validation library, which is exactly the coupling the boundary exists to
prevent. `book-appointment.ts` must be callable from a test, a script or a future queue
consumer without Zod coming along:

```ts
bookAppointment({ input: { patientId, doctorId, chairId, startsAt }, repo, clock, ids })
```

A Zod schema may *derive or check* the input type. It is never itself the application type.

### Layers

```
HTTP
 └→ *.routes.ts       transport: auth, map errors → status
     └→ *.http.ts     zod parse → plain input
         └→ <use-case>.ts orchestration + THE TRANSACTION
             ├→ domain/   pure rules and calculation
             ├→ shared/   money, clock, ids
             └→ repository → Kysely → SQLite
```

**Simple projections** — a list, a detail view, a report — go straight from a query file to
SQL and return a DTO, skipping commands and domain entirely.

**Reads that make a business decision do not.** Visibility ("may this staff member see this
payroll?"), regulated or financial state ("what is the outstanding balance?", "which price
is effective today?") and anything a user could act on go through the same domain code a
command would use. A `GET` is not a licence to move business logic into SQL.

### The dependency boundary

`shared/` and every `modules/*/domain/` directory may import **nothing** — not Kysely, not
Fastify, not `better-sqlite3`, not `node:*`, not Zod, not another module, not `platform/`.
`domain/` may import `shared/`. Enforced by ESLint `no-restricted-imports`, not by discipline.
`platform/` is the other side of that line: it may import Fastify and Zod, and `shared/`, but
never `modules/`.

That boundary is what makes these files testable with no database, no mocks and no async.

### Dependencies are passed in, never reached for

A use case receives what it needs as a plain object. It must never know those dependencies
came from Fastify.

```ts
// ✓ the use case signature
registerPatient({ input, repo, clock, ids })

// ✗ never
function registerPatient(request: FastifyRequest) { request.clock.now() }
```

```
Fastify request  →  dependency container  →  plain deps object  →  use case
```

Fastify *resolves* `clock`, `ids` and repositories; the routes file unpacks them and calls
the use case. No file under `modules/` may import a Fastify type.

### Zod stops at the boundary

Zod validates untrusted input and then hands over a plain typed value. It is not the domain
model.

```
HTTP JSON  →  zod parse  →  RegisterPatientInput  →  use case  →  domain
```

A use case takes `RegisterPatientInput`, not `z.infer<typeof schema>` threaded through every
layer. Business logic operates on values that are already valid — re-validating downstream
means the boundary did not do its job.

## 3. Transactions

`better-sqlite3` is synchronous and Node is single-threaded, so a sync transaction is
atomic against other requests **in this process**. That property is what replaced the 56
removed triggers — no mutex is needed.

### The deployment invariant this rests on

**Two front ends are not two writers.** `ui-clinic` and `ui-patient` are browsers talking
HTTP to the same API process; nothing about a second web app touches the file. The invariant
below is about *processes writing SQLite*, and it is unchanged. Read it that way before
concluding otherwise.

```
Exactly one application process may write to db/kpx.db.

Every check-then-write invariant in this system — chair and doctor overlap,
FEFO, stock levels, overlapping shifts and pay periods — depends on it.
```

This is an **architectural constraint, not a distributed-concurrency solution.** Two
processes would interleave check and write and the guarantee is gone, without a single test
failing:

```
Process A              Process B
check → free
                       check → free
insert
                       insert          ← both succeed
```

It also means nothing else may write to the file: no hand fixes in a SQL client against the
live database, no scripts run directly against it. The one exception is a data fix from
`db/upgrades/`, run by `db/upgrade.sh` with the API stopped (`deploy/README.md`).

If a second writer ever becomes necessary — horizontal scaling, a cron worker, a blue/green
deploy overlap — the transaction strategy must be revisited first. The options are
`BEGIN IMMEDIATE` around the affected commands, or reinstating those specific triggers.
State it in the deploy notes, not only here.

All writes go through `write()` in `db/tx.ts`. Nothing else opens a transaction.

**A transaction may contain only these:**

```
write()
 ├── read from the database
 ├── evaluate business rules (domain/, shared/)
 ├── write to the database
 └── commit
```

**Never, inside a transaction:**

```
✗ await — of any kind
✗ an HTTP call or external API
✗ sending email or SMS
✗ reading or writing a file
✗ a timer, a queue publish, a cache call
```

One `await` splits the sync block and reopens every check-then-act race. ESLint enforces
this; it is the highest-value guardrail in the repo.

### Kysely builds; better-sqlite3 executes

Kysely's own execute API returns a Promise, so `await qb.execute()` inside a transaction
would trip the rule above on every single query. It is therefore used for what it is good at
— **building typed SQL** — and `.compile()` hands the statement to `better-sqlite3` to run
synchronously:

```ts
write((t) => {
  const rows = t.all(t.qb.selectFrom('appointment').selectAll())   // sync
  t.run(t.qb.insertInto('appointment').values(row))                // sync
})
```

`t.qb` builds and never executes; `all` / `get` / `run` execute. A query builder left
unpassed is a no-op, not a pending Promise. Type safety is kept and the yield is not.
`.execute()` is never called anywhere in the codebase.

**Consequence — the outbox.** Anything that must reach the outside world is *recorded*
inside the transaction and *dispatched* separately. A command that causes a notification
writes the row in its own transaction; it never sends anything itself.

```
command                          dispatcher (separate, resumable)
  └→ write()                       └→ find Pending rows
      ├── the business change          └→ send
      └── the outbox row               └→ mark Sent
      commit
```

Dispatching **after commit in the same request is not sufficient** — the process can crash
between the commit and the send, and the message is lost with no trace that it was owed.
The contract is therefore:

- A pending message **survives a restart**. It lives in the table, not in memory.
- The dispatcher **retries** until it succeeds or is marked failed.
- Delivery is at-least-once, so **dispatch must tolerate being attempted twice.**

Phase I implements the dispatcher. Fixing the contract now means it can be added without
changing any command.

Single writer process. Stated in the deploy notes, not just here.

## 4. Determinism — no ambient state in business logic

Business logic never reaches for the current time or a new id itself. Both are injected.

```ts
interface Clock { now(): Date }          // SystemClock | FixedClock('2026-09-04T10:00:00Z')
interface Ids   { next(): string }       // UuidIds     | SeqIds('app-1', 'app-2', …)
```

Without this, a rule like "cancellation is inside the 24-hour window" can only be tested by
computing the expected answer the same way the code does — which tests nothing. With it:

```
Given now          = 2026-09-04 10:00
And appointment at = 2026-09-05 09:00
Then cancellation is inside the 24-hour window
```

The same applies to ids: a test asserting a created row cannot name it if the id is random.

### Time handling policy

**All clinic scheduling is defined in the clinic's IANA timezone
(`Asia/Ho_Chi_Minh`). Appointment dates and times are clinic-local business
time regardless of where the user is. All system event timestamps — creation,
update and audit — are stored as absolute UTC instants. The API owns timezone
interpretation; front ends must never infer or convert scheduling times from the
device timezone. Server timestamps are authoritative for events; a
client-supplied timestamp is never used as one.**

These are two different kinds of time, and the distinction is the whole rule.

| Kind | Type | Example | Stored as |
|---|---|---|---|
| *when the clinic will see you* | `LocalDate` + `LocalTime` | `2026-09-10`, `10:00` | as written, **never converted** |
| *when something happened* | `Instant` | `2026-09-10T03:30:00.000Z` | UTC |

**Scheduling.** An appointment at 10:00 on 10 September is a fact about the
clinic's day. It is 10:00 whether the patient is in Hanoi or New York, and
converting it to anyone's local time would change what it means. Availability is
offered in clinic time, to everyone, with the zone stated in the contract:

```json
{ "slotId": "slot-789", "date": "2026-09-10", "startTime": "10:00",
  "endTime": "10:30", "timeZone": "Asia/Ho_Chi_Minh" }
```

A patient in New York sees **10:00–10:30 · Vietnam time** and books it. The
front end does no timezone arithmetic, which is what keeps it correct.

**Events.** "When did the patient press Book" is one moment, observed from
wherever they were. Stored UTC, so ordering and causality hold across clients in
different zones, then rendered in clinic time for staff:

```
occurred_at   2026-09-10T03:30:00.000Z      ← stored
clinic UI     10/09/2026 10:30              ← displayed
```

Never convert a stored event timestamp. Convert on the way out.

**The timezone is a name, not an offset.** `Asia/Ho_Chi_Minh`, never `+07:00`.
Vietnam has stayed UTC+7 for decades, but the business rule is "the time at the
clinic in Vietnam", not "seven hours ahead" — the name survives a change of law
and the offset silently would not. `shared/time.ts` looks the offset up through
`Intl`, and a test asserts +7 across the year so a change announces itself.

**Never `datetime('now')` from a query.** It is UTC — correct for an event, but
the API supplies it, not the database. `datetime('now','localtime')` is worse:
the *server's* zone, which is a third answer again.

**A client timestamp is intent, never a record.** A client may say which slot it
wants. When something happened is the server's answer, because a browser's clock
can be wrong, stale, or lying.

**Book a slot, not a time.** Where a slot exists, the client sends `slotId` and
nothing else. The front end does no arithmetic, and the API claims an existing
clinic-defined row transactionally — which closes the double-booking race at the
same time as the timezone one.

Rules of thumb:

- An appointment *is* a LocalDate and a LocalTime. A pay period *runs between*
  LocalDates. Opening hours are LocalTimes. Inventory *expires on* a LocalDate.
- An audit row *happened at* an Instant.
- "Today", "this week", weekday and "which pay period is this in" are answered in
  the clinic timezone, from `clock.now()` — never from the server's zone.
- A LocalDate is never round-tripped through a `Date`. `new Date('2026-09-10')`
  is UTC midnight, which is 07:00 the same day at the clinic, so a period, an
  expiry or a day sheet computed that way shifts by a day for part of every day.

Formatting for display is the UI's job, never the domain's.

## 5. Money

- Integer **đồng**. VND has no minor unit — never `_cents`, never a float.
- Stored columns suffixed `_vnd`.
- Every formula lives in `shared/money.ts` or a module's `domain/`, never inline in a use case.
- Discounts allocate pro-rata across lines **before** VAT, rounded down to whole đồng with
  the remainder on the last line (§18).

### Rates are integers too

An integer amount multiplied by a floating-point rate is still floating-point arithmetic.
Percentages are **basis points** — integers, where 1 bp = 0.01%:

```ts
applyBasisPoints(1_000_000, 1500)   // ✓ 15.00%
applyRate(1_000_000, 0.15)          // ✗ never — 0.15 is not representable
```

| Rate | Basis points |
|---|---|
| 15% | 1500 |
| 7.5% | 750 |
| 0.25% | 25 |

VAT rates, commission rates and discount percentages are all stored and passed as basis
points. Where a rate is genuinely a ratio rather than a percentage, pass it as an explicit
`{ numerator, denominator }` pair — never a decimal.

**Every rounding point is a named policy**, not an inline `Math.round`. Rounding down with
the remainder on the last line is one such policy; a test names it and pins its behaviour.

## 6. Financial history is append-only

**A posted financial record is never edited or deleted to correct history. Corrections are
new, opposing records.**

```
Wrong                          Preferred
Payment      ₫1,000,000        Payment       +₫1,000,000
UPDATE amount = ₫800,000       Adjustment      −₫200,000
                                             ────────────
                               Net             ₫800,000
```

This is already the design's intent — negative `invoice_line` rows carrying `credits_line_id`,
`payment.direction = Out`, `payroll_adjustment` — and rules 11, 12, 15, 30, 43, 49, 57, 70,
73 exist to enforce it. Stating it once means no future schema or endpoint quietly breaks it.

**Consequences to hold on to:** append-only tables are protected by the API exposing **no
update or delete route**, not by triggers. A balance is a sum over rows, never a mutated
field. The golden-ledger test asserts the sum, not any single row.

## 7. Idempotency for money-changing commands

Required before the API accepts real payments. Not needed for `register-patient`.

The sync-transaction property does **not** solve this. A double-clicked "Record payment" is
not a race — the second request runs cleanly after the first and creates a second, perfectly
valid payment. Transactions cannot help; only a stable client-supplied key can.

```
POST /payments   Idempotency-Key: <client-generated uuid>
```

The key is stored with the command's result under a unique constraint. A repeat returns the
first result rather than performing the work again. Applies to `recordPayment`, `refund`,
`issue`, `approve`, `pay`, `settle`.

## 8. Error codes are the contract; messages are presentation

```ts
expect(err.code).toBe('CHAIR_DOUBLE_BOOKED')      // ← what rule tests assert
```

Codes are stable and machine-readable. Messages are display text and **will** change —
Vietnamese is planned. If forty rule tests assert wording, translation breaks forty tests
for no reason.

### One machine-readable source of truth

`shared/errors/catalogue.ts` is authoritative for anything a test or the runtime reads:

```ts
export const CATALOGUE = {
  CHAIR_DOUBLE_BOOKED: {
    rule: 2,
    en: 'chair double-booked: another appointment overlaps this chair',
    vi: null,
  },
} as const
```

`Design/rule-catalogue.md` stays the **design document** — its 89 rows and the "needs to
look at" column are the specification and the reason each rule exists. It is **not**
machine-synced, and no test parses it. Tests that scrape prose Markdown are worse than no
test: they fail on formatting and pass on a wrong message.

So:

- **Rule and API tests assert `code` only.**
- **One test per module** asserts that every code the module can emit exists in
  `CATALOGUE` with non-empty `en` and a `rule` number in the module's range. That test is
  the coverage gate — it counts entries, not prose.
- Wording changes touch `catalogue.ts` and that test alone. Vietnamese is filling in `vi`.
- Keeping `rule-catalogue.md` readable when wording changes is a manual step, and it is
  fine for it to lag; it describes intent, not runtime strings.

Response shape, fixed:

```json
{ "error": { "code": "CHAIR_DOUBLE_BOOKED", "message": "…", "field": "chairId" } }
```

## 9. State changes are verbs, not field edits

Each gets its own use-case file, and its own `domain/` rule file where it has rules. None is
a `PATCH` on a column:

`check-in` · `no-show` · `reschedule` · `cancel` · `accept` · `decline` · `complete` ·
`issue` · `void` · `refund` · `approve` · `settle`

## 10. Two documents describe every workflow

| Document | Answers | Form |
|---|---|---|
| `Design/rule-catalogue.md` | what gets refused, in what words | 89 numbered rules + messages |
| `Design/workflows/<name>.md` | what the arithmetic produces | R-rules + worked E-examples |

```markdown
# Payment Workflow            Status: Draft | Stable

R1  Payment cannot exceed the outstanding balance.   → PAYMENT_EXCEEDS_BALANCE
R2  Payment amount must be positive.                 → PAYMENT_NOT_POSITIVE

E1  balance 500,000 + pay 200,000  → balance 300,000
E2  balance 500,000 + pay 600,000  → rejected (R1)
```

A workflow stays `Draft` until walked through by hand against real use. Only `Stable`
workflows are treated as settled.

**When a requirement changes, in this order:**

```
update the requirement → update the expected examples → watch the tests fail → change code
```

That ordering is the point. It stops docs rotting behind the code.

## 11. Testing

| Level | How many | Runs against | Covers |
|---|---|---|---|
| Domain / shared unit tests | Many | Nothing — pure functions | Every arithmetic and rule edge case |
| Use-case / API tests | Moderate | A fresh seeded SQLite file | Rules, transactions, rollback, response shape |
| Playwright E2E | Few | The browser | One happy path per workflow |

Do not duplicate business edge cases through the browser.

Tests name the rule, never the implementation, and call only the exported use case or
domain function — no mocks, no internals:

```ts
it('61 — no commission on your own treatment', …)
it('E1 — a partial payment reduces the balance by exactly the amount paid', …)
```

**A behaviour-preserving refactor should not require changing a behaviour test.** Fixtures,
helpers, dependency construction and file organisation may legitimately move with a
refactor; the assertions about what the system *does* should not. If they must, either the
behaviour changed or the test was reaching into internals.

### Rollback tests, where they earn their place

Required for **any command that writes more than once, or that carries an atomicity
invariant**:

| Command | Why |
|---|---|
| `register-patient` | `app_user` + `patient_profile` — an orphan user is a real bug |
| `record-payment` | payment + allocation + invoice status + outbox |
| `complete-session` | session + invoice line + commission entries + stock |
| `settle-payroll` | record + adjustments + the lock |
| `consume-stock` | movement + batch remainder + procedure link |

Not required for a single-statement command. Forcing a throw after one `UPDATE` proves that
SQLite has transactions, not that the code is correct.

## 12. Definition of done for a step

- [ ] Workflow doc written first, with worked examples, if the step has business rules
- [ ] Every catalogue rule in range has a test asserting its **code**
- [ ] The module's code→message test covers any new codes
- [ ] Rollback test present if the command writes more than once (§11)
- [ ] Lint clean: no-`await`-in-transaction, and the `shared/` + `domain/` boundaries
- [ ] `/code-review` run, findings resolved
- [ ] Checklist box ticked, with the PR link

## 13. Deliberate shortcuts

Marked `// TODO(step-N):` naming the step that repays them. Currently open:

| Shortcut | Repaid by |
|---|---|
| Stub auth via `X-Acting-User` header | The auth step — after Phase C, before Phase P (`decisions.md`) |
| No idempotency keys | Before Phase F accepts real payments |
| No clinic-hours entity — only per-doctor availability | Phase B1 |
| No patient auth — `/api/patient/*` is not registered at all | The auth step, before Phase P2 |
| Clinic UI signs in as a mock seed user, no login screen | The auth step |
| Public booking requests unverified — rate limit only, no OTP | Phase J |

## 14. Requirement changes

Recorded in `Design/plan/decisions.md`: what changed, why, and which workflow doc and tests
moved with it.

## 15. The audience boundary

Every route belongs to **exactly one** of three groups, and the group decides the principal.

| Group | Principal | Who calls it |
|---|---|---|
| `/api/clinic/*` | `staff` — required | `src/ui-clinic/` |
| `/api/public/*` | `anonymous` | `src/ui-patient/`, logged out |
| `/api/patient/*` | `patient` — required, scoped to self | `src/ui-patient/`, logged in (Phase J) |

```
request → route group → principal resolver → plain principal → use case
```

**A use case never infers its audience from the data it reads.** It receives a principal the
same way it receives `clock` and `ids` (§4), and it is the group that guarantees which kind
arrived. A single handler that branches on "is this caller a patient?" halfway down is the
shape this rule exists to prevent: it puts authorization in the middle of business logic,
where it is invisible to review and untested by the rule tests.

`staff` means **`v_portal_access.staff_portal = 'yes'`**, never "an `app_user` row exists".
The view already encodes that a Departed or OnLeave staff member has no staff portal, and
duplicating that condition in application code is how the two answers drift apart.

### Public routes

`/api/public/*` is the only unauthenticated surface. It has two unauthenticated **writes**:
`POST /api/public/booking-requests`, and the health survey a patient fills in and signs
(`/api/public/health-surveys/:code`, `decisions.md` 2026-12-27). Consequences:

- Rate-limited. Not optional, and not a Phase J item.
- Reads return the minimum that answers the question. A booking-request lookup by reference
  returns its status; it does not return the requester's name, phone or history. A wrong
  reference is a 404, never a 403 that confirms the reference exists.
- No enumerable identifiers. A reference code is looked up, never guessed from a sequence.
- A link that shows who somebody is, as the health survey's does, is random, for one person,
  and short-lived: it answers nothing once signed, or after the clinic day it was made on.

### Reads a patient makes about themselves

Patient-scoped reads make a business decision — "may this person see this row?" — so §2's
rule applies: they go through domain code, not through a `WHERE user_id = ?` bolted onto a
query. Rules 75–78 in `rule-catalogue.md` are the same ownership predicate stated for
notifications; Phase P2 and Phase I share one implementation of it, not two.
