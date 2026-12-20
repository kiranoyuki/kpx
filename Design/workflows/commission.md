# Commission on a session

**Status:** Draft · **Slice:** S19 · **Rules:** 53–61 · **Ruling:** `decisions.md` 7 (see the attendance doc)

## In one paragraph

The doctor who performs a session and the assistant who helps each earn a share
of what the session is worth, its `billable_amount`. They earn it once two
things are true: the work is **completed**, and its value is **bound by an
issued invoice**. A draft line can still be taken off, and an entry's facts
never change, so a draft is not enough. Whichever of the two happens second,
completing the session or issuing the invoice, writes the entries in its own
transaction. Nobody earns on free rework the clinic owes, or on their own
treatment.

## Which rate

Most specific first (module 8):

1. this staff member's contract rate for the service category;
2. the role's rate for the category;
3. the role's catch-all.

Within a tier, the rate most recently in force wins. A percentage is rounded to the nearest đồng.

## Rules

| # | Rule | Code |
|---|---|---|
| 53 | The amount is what the rule pays on the base. | `CE_AMOUNT_NOT_PER_RULE` |
| 54 | The rule was in force on the day it was earned. | `CE_RULE_NOT_YET_IN_FORCE` |
| 55 | The base is the session's value. | `CE_BASE_NOT_SESSION_VALUE` |
| 56 | The rule is the one the precedence picks. | `CE_NOT_APPLICABLE_RULE` |
| 57 | An entry's facts never change; only its settlement does. | no update path |
| 58–60 | The staff member worked a completed session that is not free rework. | `CE_MUST_HAVE_WORKED*` |
| 61 | Not on their own treatment. | `CE_NOT_OWN_TREATMENT` |

## Settling into a pay period (S19.2)

A pay period is a calendar month for one staff member, and it starts as a **draft**. When the accountant opens one, every pending entry the person earned that month joins it, and the commission total and net pay follow. An entry earned while the period is still a draft joins as it is written. Hours, base pay and adjustments are gathered in S20, which also approves the period.

| # | Rule | Code |
|---|---|---|
| 62 / 64 | An entry settles only into its own staff member's record (on insert / on update). | `CE_SETTLES_INTO_OWN_RECORD` / `_ON_UPDATE` |
| 63 / 65 | It settles only into the period it was earned in. | `CE_SETTLES_WITHIN_PERIOD` / `_ON_UPDATE` |
| 71 | A staff member's pay periods never overlap. | `PAYROLL_NO_OVERLAP` |

## Examples

- **E1, the golden case (`ps-09`).** Dr Minh's three-surface filling is worth 2,400,000. He earns 15% (360,000) at the doctor catch-all, and the assistant 5% (120,000).
- **E2, completed, then invoiced.** Dr Minh completes the root canal `ps-05`. Nothing is earned while it sits on a draft invoice. When the invoice is issued, both earn in the issue's transaction.
- **E3, a contract rate.** On the implant fixture `ps-03`, Dr Minh's contract rate of 22% beats the doctor implant rate of 20% and the doctor catch-all of 15%.
- **E5, the assistant's September.** Opening it gathers ce-08, ce-10, ce-12 and ce-14: 320,000. Dr Minh's ce-13 stays pending until his own period is opened.
- **E4, free rework.** The removal of the retained fragment (`pr-13`, remedy for tf-01) earns nobody anything.

## Not decided yet

- A "my commission" view for staff. Module 8's header keeps rates and entries from the staff they concern, so only the payroll group reads them for now.
- A precedence view, `v_commission_due`, as `api-plan.md` suggests. The schema is frozen (`checklist.md`), so the precedence lives in one API function, `commission/domain/commission.ts`.
