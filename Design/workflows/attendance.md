# Attendance: clocking in and out

**Status:** Draft · **Slice:** S18 · **Rules:** 48–52 · **Ruling:** `decisions.md` 7 (see below)

## In one paragraph

Staff on an **hourly** wage clock in when they start and out when they leave. The
API reads its own clock, to the minute, and works out the total. Staff on a
monthly wage don't clock in, because their pay doesn't depend on it. When a shift
goes wrong, the **manager or accountant** fixes it from the paper timesheet: they
log a shift that was never clocked, or correct one, with a reason. Typical cases
are a forgotten clock-out, or someone who clocked in late. A shift that has been
**paid** is never changed here; the fix for a paid shift is a payroll adjustment
(slice S20).

## Rules

| # | Rule | What happens |
|---|---|---|
| R1 (48) | Only an hourly wage clocks in. | The wage in force that day must be hourly, otherwise `ATT_HOURLY_ONLY`. This also covers a day before the person's first wage. |
| R2 (49) | A paid shift is fixed. | Correcting a shift that is already in a payroll record is refused: `ATT_LOCKED_ONCE_SETTLED`. |
| R3 (50) | The total matches the clocks. | The API works the total out. A timesheet may also state its own total; if that disagrees with its times, `ATT_MINUTES_MATCH`. |
| R4 (51) | So does a corrected total. | The same check on a correction: `ATT_MINUTES_MATCH_ON_CORRECTION`. |
| R5 (52) | No two shifts of one person overlap. | `ATT_NO_OVERLAP`. A shift left open runs on until it is closed, so clocking in twice overlaps, and so does any later timesheet. A shift may start at the minute another ends. |
| R6 | A shift is between a minute and 16 hours. | Longer is a forgotten clock-out: clocking out is refused with `ATT_SHIFT_TOO_LONG`, and the manager corrects the shift instead. |
| R7 | A correction says why. | The note keeps who corrected it, why, and what the times were before. |

## Examples

- **E1, a forgotten clock-out.** Đỗ Văn Nam clocked in at 08:00 on 3 September and never clocked out. On the 4th at 17:00 he can't clock in, because his open shift overlaps (R5). He can't clock out either: 33 hours is too long (R6). Vũ Thị Lan, the accountant, corrects it from the sheet to 08:00–16:00 with a total of 480 and the reason "Forgot to clock out". The note now reads *Corrected by Vũ Thị Lan: Forgot to clock out (was 08:00–open)*. He clocks in at 17:00 and out at 19:00: 120 minutes.
- **E2, a timesheet that disagrees with itself.** A sheet says 08:00–12:30 and "300 minutes". It is refused on the total (R3), because the times give 270.
- **E3, a paid shift.** August's shifts are in the August payroll. Correcting the 3rd of August is refused (R2), and the shift is unchanged.
- **E4, a monthly wage.** The receptionist tries to clock in and is told attendance is for hourly wages only (R1).

## Not decided yet

- How the wage is priced per shift and settled into payroll belongs to S20.
- Which day a shift counts for. The schema keeps a shift's `date` as the UTC day it started. For the clinic's hours, 08:00–19:00, that is also the clinic's day, but a shift starting before 07:00 clinic time would count for the day before.
- `decisions.md` ruling 7 says payroll is out of scope. The slice plan still has S18–S20, and the owner asked for them, so they are built. The ruling should be revisited.
