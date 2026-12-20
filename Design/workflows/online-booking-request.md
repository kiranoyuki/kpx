# Online booking request

**Status:** Draft · **Slice:** S17 · **Rules:** 88, 89, 135–139 · **Ruling:** `decisions.md` 3

## In one paragraph

Someone who is not yet signed in asks for an appointment from the patient app:
their name, phone, a day, a part of the day (morning, afternoon or evening), and
optionally a service. That is a **request on a waitlist**, not a booking. It holds
no chair, names no doctor and takes no money. The assistant and the manager are
alerted. A receptionist then either **books** it, which makes a real appointment
through the normal booking path where every booking rule applies, or **declines**
it with a reason. The requester checks on it with the **reference** they were
given, which tells them its status and nothing else.

## Rules

| # | Rule | What happens |
|---|---|---|
| R1 (135) | A request is a window, not a slot. | A doctor, a time or an appointment in the request is refused: `WAITLIST_NOT_APPOINTMENT`. Submitting writes no appointment. |
| R2 (136) | A request holds no chair. | A chair in the request is refused: `WAITLIST_NO_CAPACITY_HOLD`. The table has no chair column. |
| R3 (138) | A request takes no money. | A deposit or payment in the request is refused: `WAITLIST_NO_PAYMENT`. |
| R4 (137) | The assistant and manager are told. | Their alerts are recorded in the same write as the request. If they can't be, the request isn't kept (`WAITLIST_NOTIFY_STAFF`) and the requester is asked to try again. |
| R5 (139) | One open request per phone and window. | A second Pending request for the same phone (however it's written), day and part of the day is refused: `WAITLIST_DUPLICATE`. A declined or booked one doesn't block. |
| R6 | A request is for today up to 90 days ahead. | `WAITLIST_DATE_OUT_OF_RANGE`. |
| R7 (88) | A request is handled once. | Booking or declining a request that is no longer Pending is refused: `BOOKING_REQUEST_ALREADY_HANDLED`. |
| R8 (89) | Booking is one act. | The appointment and the request's change to Booked are saved together. If the booking is refused (say the chair is taken), the request stays Pending. |
| R9 | Declining says why. | A decline without a reason is refused. |
| R10 | The lookup tells nothing about the person. | A known reference answers its status only. An unknown one is a 404, never a 403. |
| R11 | A stranger can't flood it. | Five submissions and thirty lookups per caller per fifteen minutes; then `RATE_LIMITED`. |

## Examples

- **E1, submitted then booked.** Trương Gia Hân asks for the afternoon of 9 September, for a consultation. She gets reference `XXXX-XXXX` (Pending). The assistant and manager each get an alert. Reception books her with Dr Minh at 14:00 in chair 1. The appointment exists, the request reads Booked, and her reference now answers Booked.
- **E2, submitted then declined.** Lưu Quốc Bảo asks for an evening; the clinic closes at 19:00. Reception declines: "We close at 19:00 on weekdays; offered Saturday morning by phone." His reference answers Declined.
- **E3, a second attempt to book.** Reception books a request, then a colleague tries to book the same one: `BOOKING_REQUEST_ALREADY_HANDLED`, and no second appointment exists.
- **E4, the phone matches a patient.** Lan Anh's request carries the phone of an existing patient. The queue shows the match; the receptionist decides whether it's the same person. Nothing links them automatically (`open-questions.md` 8).

## Not decided yet

- Whether a request expires once its day has passed (`open-questions.md` 17). Requests stay open.
- Verifying the phone before a request is kept (OTP, `open-questions.md` 7). Rate limit only for now.
- How the requester is told the outcome. Nothing is delivered (ruling 6); they check their reference, or the clinic phones them.
