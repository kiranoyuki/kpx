# KPX — Open Questions

Decisions that cannot be guessed. Corrections in this system are new rows, never edits
(rules 11, 12, 15, 43, 49, 57, 70, 73), so a wrong assumption is expensive to unwind.

Each answer becomes a worked example in the relevant `Design/workflows/*.md` file.

---

## Blocking Phase F — Billing

> **Answered 2026-12-17** (`decisions.md`): 1 — 10% on every service; 3 — never both, the
> larger valid discount wins, and approved discounts expire. 2 — the rounding of the amount
> due is decided (up to the next 1,000đ) but deferred until the accountant says how it is
> printed; S6 bills exact totals until then.

**1. VAT rate per service type.**
§19 records a rate per `service_category` and leaves the figures open. Vietnamese VAT does
not treat medical treatment and cosmetic work alike. Which services carry which rate?

**2. Rounding policy — confirm.**
The design assumes: allocate the invoice discount pro-rata by line value, round **down** to
whole đồng, put the remainder on the **last** line, so the shares sum exactly to the invoice
discount. Correct?

> Implemented as described in `shared/money.ts` `allocate()`, because Phase F cannot be
> written without *some* policy and this is the one §5 states. Changing it is changing one
> function and its table of examples. Still needs confirming — it decides which line a
> stray đồng lands on, on a legal invoice.

**3. Voucher plus approved discount proposal.**
§18 currently forbids stacking — a patient may use a voucher code **or** an approved
`DiscountProposal`, never both. Confirm, or state the precedence.

## Blocking nothing yet, but a live landmine

**10. Should appointments become a bookable slot entity?**
`decisions.md` (2026-09-06) recommends the client sending `slotId` rather than a date and a
time: the front end then does no timezone arithmetic, and the API claims an existing
clinic-defined row transactionally, which closes the double-booking race at the same time.
No slot entity exists. Adopting one changes Phase B1's booking design and Phase P's public
API, so it is a design decision rather than a migration. Blocking Phase B1 if adopted.

*(The 17 `DEFAULT (datetime('now'))` columns are no longer a problem: they write UTC, which
is now correct for an event timestamp. The seed values are what need shifting — staged as
migration step 2 in `decisions.md`.)*

## Blocking Phase P — Patient app

**6. Deployment origin.**
One origin behind a reverse proxy (both apps proxy `/api` to the single API process), or
genuinely separate domains calling the API cross-origin? Patient auth follows from this — a
first-party cookie in the first case, a bearer token plus a CORS allowlist and CSRF thinking
in the second. Both UIs build against a relative `/api` base either way, so this is not
urgent for Phase P, but it **must** be answered before Phase J designs patient auth.

**7. Abuse control on `POST /api/public/booking-requests`.**
The only unauthenticated write in the system. Rate limiting alone, or a phone OTP before a
request is accepted at all? An unverified endpoint means reception's queue is spammable by
anyone who finds the URL.

**8. Phone dedup at request time.**
A request whose phone matches an existing `app_user` — link `person_id` automatically, or
show reception the match and let them decide? `idx_app_user_phone`
(`db/modules/0101_people_access_schema.sql`) is commented "dedup at booking", so the index
exists for this; the policy does not. Automatic linking on a phone number alone will
eventually attach one person's request to another person's record.

**9. Do public service listings show prices?**
A business decision, and it decides whether `GET /api/public/services` reads `price_list` at
all or only `service_category`.

## Blocking Phase H — Payroll

**4. Monthly wage pro-rating.**
§30 leaves this open. When a monthly rate changes mid-period — an intern promoted on the
15th — is the split by calendar days or working days? Hourly staff need no rule.

**5. Commission percentages.**
Per role and per service category, plus: do interns earn commission at all? §4 hints they
may not.

---

## Blocking the visit-operations build — module 12

**11. Notification channel and ownership for a waitlist request.**
The 2026-12-05 ruling says the assistant and manager are notified when a public request
arrives, but not how. In-app only, or Zalo/SMS/email as well? And who owns the request until
it is booked or declined — the assistant, reception, or the manager? Delivery is out of scope,
but the recipient and the queue owner are not.

**12. Deposit policy.**
The schema can hold a deposit, allocate it, refund it and show the remaining balance. It does
not say when a deposit is required, how much it is, whether it is refundable, who approves a
refund, or whether one deposit may be allocated across lines on different invoices. The flow
pages assume the desk checks the deposit before using it; the policy behind that check is not
written down.

**13. Follow-up consent and cadence.**
`chair_choice.contact_agreed` records whether the patient agreed to be contacted about a
"still considering" decision. What happens when it is false — is the task refused, or is a
different contact route allowed? How many attempts before a task is closed, and how long may
it stay open? The schema records attempts and the next attempt time; it does not set the
cadence.

**14. What counts as capacity for a late patient.**
Rule 132 records that a human checked capacity before promising a new time. The check itself
is undefined: doctor free, chair free, assistant free, enough time before the next booking, or
all four? The flow says "kiểm tra còn chỗ" without saying which resource decides it.

**15. How far may a receptionist go in clinical data?**
The ruling allows a receptionist to log or update clinical data with a trail. Transcribing a
doctor's note is clear. Correcting a doctor's finding, changing a tooth number, or marking a
condition `EnteredInError` may not be. Which fields are data-entry and which are clinical
judgment? The audit trail records either, but the authority differs.

**16. Where do operating costs live?**
Rent, electricity, lab fees and marketing are manager-entered operating costs. No expense
entity exists in modules 1–12. Does this need a new module, or are these costs out of the
product for now and left to the accountant's spreadsheet?

**17. Waitlist expiry.**
A public request is a waitlist entry, not a booking. When the requested window passes, does it
expire automatically, stay open until staff decline it, or become a "call back" task? The
answer decides whether `booking_request` needs an expiry column and a scheduled job.

## Answered

*(none yet — move items here with the date and who confirmed)*
