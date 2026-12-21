# A pay run

**Status:** Draft · **Slice:** S20 (opened in S19.2) · **Rules:** 43–47, 66–72 (72: S20.3) · **Ruling:** `decisions.md` 7 is out of date (see `attendance.md`)

## In one paragraph

A pay run is one staff member's month. The accountant **opens** it as a draft,
and everything the month owes the person is **gathered** into it:

- the commission they earned in it;
- the shifts they worked in it, which fixes those shifts;
- the adjustments raised on or before its last day.

The run's totals are computed from what joined. Commission and adjustments
that arrive while the run is a draft join it as they are written, and
re-gathering picks up a shift logged late. The manager then **approves** the
run (S20.2), and from then on it is fixed. Any correction is a new adjustment,
paid by a later run.

## The totals

| Total | From |
|---|---|
| Hours | the settled shifts' minutes ÷ 60, to two decimals |
| Base pay | a monthly salary: the salary in force on the period's last day, paid whole. An hourly wage: each shift at the rate in force on its own day, rounded to the đồng per shift. |
| Commission | the settled entries |
| Credits, debits | the settled adjustments |
| Net pay | base + commission + credits − debits |

## Rules

| # | Rule | Code |
|---|---|---|
| 43 | A settled adjustment never changes. A wrong one is offset by its opposite. | no update path |
| 44 / 46 | An adjustment settles only into its own staff member's run (on insert / on update). | `ADJ_SETTLES_INTO_OWN_RECORD` / `_ON_UPDATE` |
| 45 / 47 | An adjustment is never paid by a run that closed before it was raised. | `ADJ_SETTLES_NOT_BEFORE_RAISED` / `_ON_UPDATE` |
| 66 | Approved base pay follows from the wage and the hours. | `PAYROLL_BASE_PAY_MISMATCH` |
| 67 | Approved hours match the shifts settled in. | `PAYROLL_HOURS_MISMATCH` |
| 68 | Approved commission matches the entries settled in. | `PAYROLL_COMMISSION_MISMATCH` |
| 69 | Approved credits and debits match the adjustments settled in. | `PAYROLL_ADJUSTMENTS_MISMATCH` |
| 70 | An approved run is fixed, and is neither re-gathered nor approved again. | `PAYROLL_LOCKED_ONCE_APPROVED` |
| 71 | A staff member's pay periods never overlap. | `PAYROLL_NO_OVERLAP` |

## Approving and paying (S20.2)

The **manager** approves the figures they were shown. In the same write,
approval first gathers anything that has arrived since. It then recomputes
every total from the settled rows, and refuses on the first figure that no
longer matches (rules 66–69, in that order). A refusal undoes the gathering
too. Once approved, the run is fixed. Either the accountant or the manager
then marks it **paid**, which only an approved run can be.

## Receptionist bounties (S20.3)

The desk earns a fixed bounty when the desk **closes a visit** that completes one of these:

- **A new patient's first visit.** The receptionist who registered them earns it (cr-05, 100,000).
- **A follow-up they booked** (`appointment.followed_up_by`). The patient came back (cr-06, 50,000).

Each is a performance-log row plus the commission entry that pays it, written in the close's own transaction. If a draft run is open for that day, the entry joins it. A patient's registration and a follow-up appointment each pay once. Only a receptionist earns one (rule 72, `RPL_NOT_A_RECEPTIONIST`): a follow-up booked by a doctor earns nothing, and the visit still closes.

The **receptionist KPI** (`GET /payroll/receptionist-kpi?month`) shows, per receptionist:

- follow-ups booked and follow-ups kept;
- patients registered and first visits completed;
- the bounties those earned.

## Examples

- **E1, the golden case.** The assistant's paid August run recomputes to the seed: 63.5 hours, each day at the rate in force then (45,000/h, then 55,000/h from 16 August). That is 3,252,500 base and 60,000 commission.
- **E2, the assistant's September.** Shifts at-09 and at-10 (17 hours, 935,000) are gathered. at-11 is still open, so it is not gathered yet. Add 320,000 commission and the 500,000 credit adj-02: 1,755,000 net.
- **E3, Dr Minh's September.** 40,000,000 salary, plus 360,000 commission, minus the 1,500,000 charge-back adj-01 for tf-01: 38,860,000.
- **E5, stale figures.** The manager looks at the assistant's September (500,000 credits), and a 100,000 credit is raised before they approve. Approving on 500,000 is refused (`PAYROLL_ADJUSTMENTS_MISMATCH`), and approving on 600,000 succeeds.
- **E4, an offset.** A 300,000 credit raised by mistake and its 300,000 debit leave net pay unchanged. Both stay on the record.

## Not decided yet

- **A shift logged for a month that is already paid** (e.g. 31 August, logged in September) is never gathered: no run covers its day. Today it is paid by raising an adjustment. Should a later run gather it instead?
- **Pro-rating a salary for a part month** (open question 4). The salary is paid whole, as the seed does.
