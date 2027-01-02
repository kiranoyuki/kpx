# KPX — Decisions

What changed, why, and which workflow docs and tests moved with it
(`conventions.md` §14). Newest first.

---

## 2027-01-02 — A dịch vụ is sent to a labo with the labo's own items, and Bác sĩ sees prices

**Was.** Each dịch vụ on a phiếu labo had one price and nothing that said what the labo made for it. Bác sĩ saw no prices
at all.

**Now.** The owner's rulings, on a mockup:

- **The items are chosen in "Gửi labo".** One dịch vụ can have several, each with a number and a price: 1 khung, 2 attach,
  2 ron. The price comes from "Bảng giá labo" and can be typed over.
- **The same dịch vụ at the same labo again has the items of last time filled in,** at the price the list has today.
- **Bác sĩ sees the price of each dịch vụ on a kế hoạch, and what the labo asks.**
- **A phiếu keeps the items, numbers and prices it was sent with,** whatever changes on the list later. "Sửa" corrects them,
  and "Sổ ghi nhận" says what they are now.
- **A phiếu can go without items.** It then says that a price is missing, and "Đã nhận" asks for both.

Decided while building it, for the owner to change:

- **An item that is not on the list can be typed.** Quản lý and Bác sĩ can add it to the list with one tick; Lễ tân is not
  offered that.
- **An item by the "răng" starts at the teeth of the bridge.** Any other starts at last time's number, or 1.
- **With another labo chosen, the items it has too stay, at its own price.** If it has none of them, its own last time is
  filled in.
- **Bác sĩ still does not see** what a kế hoạch comes to, discounts, invoices, payments, deposits, or "Các labo và chi phí".
- Work made again for the clinic's mistake still has one amount for each dịch vụ, without items.

**Consequences.** This replaces "Bác sĩ is shown no prices" and "There is no price list for each labo to keep" of
2026-12-30, and for these two prices the 2026-12-25 ruling that the doctor sees no money. `lab_trip_price` has a row for each
item (`position`, `item`, `unit`, `units`), and `lab_order_event` has `ItemsChanged`. The upgrade is the one named below.

---

## 2027-01-02 — Each labo has a price list of its own ("Bảng giá labo")

**Was.** KPX knew what a labo asked only from the last time it made the same dịch vụ. What it makes, and for how much, was a
list in the old program.

**Now.** The owner's ruling, on a mockup:

- **"Bảng giá labo", a part of the page Labo.** For each labo: its items, the unit (răng, khung, hàm…), the price and a
  note. A line is changed where it stands, and Enter opens the next one.
- **Quản lý and Bác sĩ write the prices.** Lễ tân does not have this part; the prices are filled in for them when work is
  sent.
- **The lists start empty.** The clinic types them itself. The list in the photo the owner sent is not entered.
- **A labo can be deleted once none of its orders is open.** Its old orders go on naming it, and what it cost stays in "Các
  labo và chi phí".

Decided while building it, for the owner to change:

- **An item without a price says "Chưa ghi";** 0 is a price.
- **A labo has each item once,** however it is typed: "rang su titan" is Răng sứ Titan.
- **"Chép từ labo khác" copies a whole list.** An item the labo already has keeps its own line.
- **Deleting can be undone** for a few seconds: an item comes back in its place, and a labo with its list.
- **A deleted labo takes no more work, not even its own again.** Another labo is put on the order first.
- "Các labo và chi phí" stays with Quản lý and Lễ tân: what the clinic spends in a month is not on Bác sĩ's page.

**Consequences.** This replaces "There is nothing to delete" of 2026-12-30. `lab_product` is new, and `lab.removed_at` keeps a
deleted labo out of sight. Codes `LAB_PRODUCT_NAME_TAKEN`, `LAB_HAS_OPEN_WORK` and `LAB_REMOVED`. A database in use needs
`db/upgrades/2027-01-02-labo-price-lists.sql`; it also makes room for several items for one dịch vụ.

---

## 2027-01-01 — The doctor writes the questions of the health form

**Was.** The 44 questions were the clinic's paper form, fixed in the program. Changing one word needed a new release.

**Now.** The owner's ruling, on a mockup:

- **A page "Câu hỏi tiền sử" for Bác sĩ and Quản lý.** They add, change, delete and move the questions, and the parts they
  stand in. Each part is one page on the patient's phone.
- **One list for every new patient.** Nobody picks questions for one person.
- **It is about the questions, never about the answers.** A signed form keeps the questions it was signed with, and a form
  that is already open on a phone keeps its own too.
- **Nothing changes until "Áp dụng cho phiếu mới" is pressed.** A question to be deleted is only crossed out before that, and
  the form can be tried on a phone first.

Decided while building it, for the owner to change:

- **A question can fill in "Dị ứng", "Thuốc đang dùng" or "Bệnh nền".** Deleting such a question asks first, because the red
  allergy warning no longer comes from it. What it already put in a patient's record stays.
- **A private question never fills in the record,** which everybody can read.
- **Without an English text the patient reads the Vietnamese one.** What can be ticked and the names of the parts have no
  English of their own when they are new or renamed (`REMAINING_WORK.md`).
- **When two people change the list at the same time, the second is told so** and nothing is overwritten.
- A part without questions is not kept once the list is applied. At least one question has to be left.

**Consequences.** Each list that is applied is a row of `health_question_set`, never changed or deleted; the paper form stays
version 1 in the program. A question's id is never used twice, so an old answer cannot become the answer to something else.
Codes `HEALTH_QUESTIONS_CHANGED`, `HEALTH_QUESTIONS_NONE`, `HEALTH_QUESTION_UNKNOWN` and `HEALTH_QUESTION_NO_ITEMS`.

---

## 2027-01-01 — The patient fills the health form in again, from last time's answers

**Was.** A patient could only be given an empty form of 44 questions a second time, and there was no button for it. What the
second form said was added to the health record next to the first: a medicine they had stopped taking, or a pregnancy long
over, stayed there, and the red allergy warning with it.

**Now.** The owner's ruling, on a mockup:

- **"Khai lại" on the patient's "Tiền sử" tab.** The patient gets a code again and the form is filled in with what they said
  last time. They go through it, change what is different and sign.
- **Nobody changes an answer after it is signed.** A new form is the only way, and every form stays as it was signed, to look
  at under "Các lần khai".
- **The doctor sees what is different from last time** before anything else.
- **The last signed form is the one in use.** It takes what the one before it had put in the record out again, and puts its
  own in. Until it is signed, the one before still counts.

Decided while building it, for the owner to change:

- **Words that staff wrote in the record stay.** Only what a form put there itself is taken out. For this each form signed from
  now on keeps what it wrote. Of an older form that is worked out from its answers, and only words that are still there
  exactly as it wrote them are taken out.
- **Private answers (HIV, mental health, addiction) start empty,** since the phone may be in somebody else's hands.
- A question whose words have changed since, or a ticked choice that was renamed, starts empty too: the old answer was given
  to another question.

**Consequences.** One new column, `health_survey.record_added`, and a table for the questions (next entry of this task). The
live database needs the upgrade `2027-01-01-health-questions`. Nobody is reminded to ask again after some months
(`REMAINING_WORK.md`).

---

## 2027-01-01 — A wage is set from the list of "Nhân sự"

**Was.** The list showed only "Lương tạm tính", what this month comes to. What is agreed with someone, and the way to change
it, were on that person's own page, so setting everyone's wage meant opening every page. A wage of 0 was refused.

**Now.** The owner's ruling, on a mockup:

- **A column "Mức lương"** holds what is agreed with each person, by the month or by the hour. Pressing it opens the same
  "Đổi lương" window as on their page, with its first day and its reason.
- **"Đặt lương" stands there while none is set.**
- **0 is accepted,** so a wage can be taken away again. It counts as none set. "Lương tạm tính" is then commission and
  adjustments only.

Decided while building it, for the owner to change:

- A wage that starts on a later day stands under the one in force, with that day.
- Whoever has left keeps their wage in the list, and it cannot be changed there, as on their page.

**Consequences.** No change to the tables. Each change is still a row of its own, and a month whose pay is approved does not
change.

---

## 2026-12-31 — No service stands on a tooth before one is chosen

**Was.** On "Điều trị", a tooth without a service showed the two services that suit it best, with their prices, and one press
added one (2026-12-31, below). They looked like services the tooth already had, and they were only the first two: six suit a
cavity on the chewing and front side of a molar.

**Now.** The owner's ruling, on a mockup:

- **One button, "+ Thêm dịch vụ điều trị", in their place.** The tooth keeps the red "Chưa có dịch vụ". A tooth whose work is
  finished has the same button, where it had a small link.
- **It opens the list of services on the same row.** What suits the condition comes first, under "Hợp với …", and every other
  service after it, under "Dịch vụ khác". Searching looks in both.
- A usual filling takes one press more. "Hoàn tác" still takes the service off again.

Decided while building it, for the owner to change:

- The open list does not close a result being written on another tooth.
- Long names in the list are shown in full. They were cut off, mostly on a phone.

**Consequences.** Screens only. The rest of "Điều trị" stays as it was ruled the same day.

---

## 2026-12-31 — The clinic adds, renames and removes its own chairs

**Was.** The five chairs were the ones the database was made with. Nobody could add one, give it another name or take it
away, and they were listed in the order they were put in.

**Now.** The owner's rulings, on a mockup:

- **"+ Thêm ghế" is under the last chair in "Các ghế hôm nay"**, and the name is typed in place, as a card is added in
  Trello. Pressing a chair's name opens its row to rename or remove it.
- **A chair can be removed only while no patient is in it.** Its bookings to come keep their day, time and doctor, and
  move to "Chưa xếp ghế". The question before removing says how many there are.
- **Chairs are listed by name**, with the numbers in counting order (Ghế 1, Ghế 2, Ghế 10), on every screen.
- Two chairs cannot have the same name. "ghe 1" is Ghế 1.

Decided while building it, for the owner to change:

- A removed chair is kept, out of sight, because past visits name it. A day it was used still shows it, as "Đã xoá".
- Adding the name of a removed chair brings that chair back. Giving that name to another chair leaves the removed one as
  "Ghế 2 (đã xoá)" in old visits.
- Only Quản lý sees the buttons. Like every role in KPX for now, that hides them and guards nothing.
- A chair under repair cannot be sat in either. Before, only booking it was refused.

**Consequences.** No change to the tables: a removed chair has the status `Retired`, which was already there. New:
`POST /chairs`, `POST /chairs/:id`, `DELETE /chairs/:id`, `GET /chairs/:id/bookings` and the code `CHAIR_NAME_TAKEN`.
`chair.display_order` no longer decides the order of a list of chairs.

---

## 2026-12-31 — "Điều trị": the teeth, their services and the money on one tab of the patient

**Was.** A patient's page had a tab for the teeth, one for the services and one for the money, and the services were worked on
the plan's own page. A filling took 22 presses and four pages: record the tooth, add the service in a window, open the plan,
agree, start, record the result, then invoice, then collect.

**Now.** Approved by the owner on a mockup. The same filling takes six presses, all on the patient's page:

- **One tab, "Điều trị", in place of "Tình trạng răng" and "Dịch vụ".** Each row is a tooth, what is wrong with it, and its
  services. The old address of "Dịch vụ" leads there.
- **One press adds a service.** The two that suit the condition best are offered beside it, and any other is found by typing.
  (The two offers were replaced by a button the same day, above.)
  "Hoàn tác" takes it off again. What one press cannot say (a bridge, a jaw, a number, a special service's reason) opens the
  window there was before.
- **"BN đồng ý" stays a button of its own,** and has no window. When several wait, one button is for all of them.
- **"Làm xong" starts and finishes the work in one entry.** "Đã làm gì" is filled in from the service and the tooth, and can be
  changed before it is saved. Several finished together are each written down for their own doctor, and nobody is said to
  have helped who was not chosen. The same session is refused a second time, from the plan's page as well.
- **"⋯" has the rest:** BN từ chối, Đặt lịch, Gửi labo, Đổi dịch vụ, Xoá and so on, in the windows of the plan's page.
- One scaling is one row for all the teeth that need it.
- What was finished today stays on its row, so that a mistake is seen.
- **"Thu tiền" stands beside the teeth, in place of the tab "Thanh toán".** It has what is finished and on no invoice yet,
  and what is still owed, which is paid only when it is ticked. One press makes the invoices and takes the money, in one
  entry: either both are saved or neither. "Chỉ lập hoá đơn, thu sau" makes the invoice alone. A part can be paid, in cash,
  by transfer, by card or out of the deposit.
- **The amount pressed is the amount taken.** If it changed on another screen meanwhile, nothing is taken and the new amount
  is shown first.
- A row says "Đã thu" or "Chưa thu đủ" once its work is on an invoice. The invoices are listed under the teeth, closed.
- **A tooth pressed on the chart is examined beside the list,** where "Thu tiền" stands, and the list stays where it is.
  "Lưu" saves what was marked and gives the place back. How much waits to be paid stays in sight above it. "Khám nhiều răng"
  is the exam there was, on a page of its own that stays open after saving (2026-12-27, below).
- **Lễ tân and Quản lý take the money.** Bác sĩ sees which work waits for payment, without amounts.

The plan's own page stays as it was, and so does an older hồ sơ, which is only read.

---

## 2026-12-31 — A service is added on the plan's page too, and every service can be found for a tooth

**Was.** The plan's "Dịch vụ" tab only listed and deleted services; adding was on the clinical record (2026-12-27, below).
With a tooth chosen, the add window left out the services that are not for it, until a box under the list was ticked.

**Now.** The owner's requests, after trying the new look:

- **"+ Thêm dịch vụ" is under the last service of an open plan.** It opens the window of the clinical record, for no tooth
  yet, and the plan stays on the screen. A closed plan, and one of an older hồ sơ, still take nothing more.
- **The add window lists every service, whatever tooth is chosen,** and the search finds them all. What is for the tooth
  comes first, and what suits its condition is still suggested. The box is gone.
- "Không có kế hoạch nào đang mở để gửi thêm" is a footnote in the "Labo" box, not beside its title.
- **A plan's page is headed by the patient's name,** over the plan's, larger, and drawn as the link it is.
- "Tất cả bệnh nhân" and "Tất cả dịch vụ điều trị" are gone from the top of a patient's and a plan's page. The menu leads to
  both lists, and "Mọi bệnh nhân" there shows everyone.

**Consequences.** No change to the API or the database.

---

## 2026-12-30 — A labo's price for each dịch vụ

**Was.** A phiếu labo had one typed cost for each trip (below, the same day).

**Now.** The owner's rulings, on a mockup:

- **Every dịch vụ in a phiếu has a price of its own**, and KPX adds them up. A total is never typed.
- **The last price is filled in**: what that labo asked for the same dịch vụ, in the same material, the last time it was
  sent. It can be typed over. There is no price list for each labo to keep.
- **A cầu răng has the price of one tooth**, and KPX multiplies it by the teeth of the bridge.
- **Work made again because of the clinic's mistake has one amount for each dịch vụ**, for the whole bridge too, or 0.
  After a try-in, or for the labo's own mistake, it stays 0.
- **A price can wait.** The phiếu says how many are missing, and "Đã nhận" asks for them. "Sửa" corrects any price, and
  "Sổ ghi nhận" keeps what the dịch vụ cost before and after.
- Bác sĩ is shown no prices and is asked for none; what they send has its prices missing until someone writes them.

**Consequences.** `lab_trip_price` takes the place of `lab_trip.cost_vnd`, and `lab_order_event` names the dịch vụ whose
cost changed. No clinic had the earlier tables yet, so `db/upgrades/2026-12-30-lab-orders.sql` makes the new ones.
`GET /plans/:id/lab-prices` gives the last prices.

---

## 2026-12-30 — Work sent to a labo ("Labo")

**Was.** KPX kept nothing about work made outside the clinic, except a waiting patient marked by hand as "Labo chưa
giao". A labo's fee was a running cost the manager typed in as a whole (2026-12-05).

**Now.** Each piece of work sent out is an entry, a "phiếu labo". The owner's rulings, on a mockup:

- **It belongs to one kế hoạch and names at least one dịch vụ in it.** There are several labos, all outside the clinic.
  A service is on one open phiếu at a time.
- **It is an entry in the database and nothing more.** Nothing is printed or sent to the labo, and the clinic writes
  down by hand that the work came back.
- **Work can go back as often as it takes**, and each trip is kept: after a try-in, because the labo made a mistake, or
  because the clinic did. The labo mends its own mistake for nothing. For the clinic's mistake it may ask for more.
- **The cost is for bookkeeping.** It is known up front, is kept for each trip and **counts on the day the work was
  sent**. KPX does not record what is paid to a labo. This replaces the ruling of 2026-12-05 for labo fees.
- **It has nothing to do with a doctor's commission**, and there are no warranty cards.
- **Quản lý, Lễ tân and Bác sĩ all work with it. Bác sĩ does not see what it costs.** As with other money, that is only
  hidden on the screen.
- **KPX warns and never blocks.** Work that is late, or still at the labo when its patient is due, is shown. The visit,
  and finishing or cancelling the kế hoạch, go on as the clinic decides.
- **A patient's page has a tab "Labo"**: their orders under the kế hoạch each belongs to. Beside a dịch vụ stands the
  labo its work is at. This is the tab asked for on 2026-12-28.
- **"Labo chưa giao"** is said of the patient's next visit when the labo is late already, or named that day or a later
  one. A visit booked for some other dịch vụ is passed over. It stands on Hôm nay, on the patient's
  appointments and in the calendar ("Chờ labo" there, for want of room). Hôm nay lists every late labo to call.

**Consequences.** Module 15: `lab`, `lab_order`, `lab_order_item`, `lab_trip`, and `lab_order_event`, which only grows
and which "Sổ ghi nhận" reads. Where a phiếu stands follows from its last trip and today, and is not stored
(`lab/domain/lab-order.ts`). `v_ledger` has a file of its own, since it reads the later modules too.
`db/upgrades/2026-12-30-lab-orders.sql` brings a database already in use there; it adds tables and changes nothing
already recorded.

---

## 2026-12-29 — "Nhân sự" keeps everything about the people who work here

**Was.** The page listed everybody, also those who left, and could only add a name, phone, role and wage. The phone
number was never shown. Quản lý could not change their own details.

**Now.** The owner approved a fuller page, still for Quản lý only (hidden from the other roles; a password comes later).

- **It opens on who is working now.** A name without accents or a phone number finds someone; a search says how many
  more match outside what is shown.
- **Job details only:** start date, email, and for a doctor their specialty and licence number. No date of birth,
  CCCD or address: the columns exist, and stay empty.
- **A phone number that is already on the list, or does not have ten digits, is pointed out, never refused.**
- **Quản lý can change their own details**, but not their role or status: it is the one login.
- **A wage is changed apart from the details**, with the day it starts and why, and every wage stays on the page. It
  cannot start before the job, nor in a month whose pay is approved. A monthly wage starts after the shifts already
  recorded by the hour, which it could not pay. A pay run in draft follows it at once.
- **Leaving is its own button**, with the last day: today or before. Appointments still booked with them are listed and
  never stop it; the manager moves them. "Nhận lại" brings someone back. Quản lý can do neither.
- **Deleting is only for a name nothing is recorded for**, added twice or by mistake. Every column pointing at a staff
  member is checked, because several would otherwise be deleted with them without a word. Everyone else is marked as
  left, so their work keeps their name.
- **A doctor's weekly hours are set on their page.** No screen wrote them before, so a doctor added here never showed as
  working in Lịch hẹn, and a booking was always offered tomorrow at 09:00. A day can have a midday break. One-off
  days already recorded, like a holiday, stay as they are and have no screen yet.

**Consequences.** `saveStaff` is now `addStaff` and `editStaff`. Every column already existed, so no database upgrade.

---

## 2026-12-28 — The clinic adds and changes its own services and groups

**Was.** The 294 services and their thirteen groups came with KPX. A new one, or another name, was a change of the
program.

**Now.** Quản lý does it on "Bảng giá", as the owner asked on the mockup:

- **Any service can be changed**, those of the clinic's own list too: its name, number and group, what finished work
  leaves on the tooth chart, and whether choosing it needs a reason. A plan shows the new name; an invoice keeps the
  words it was made with.
- **How a service is counted is settled once a patient has it.** Until then it can change. The clinic chooses one
  thing, "Tính theo", and what the price is multiplied by follows (`services/domain/charging.ts`).
- **"Ngừng dùng" takes a service out of the choice, not out of a plan.** It cannot be given to anyone new. Who has it
  keeps it, and it is invoiced as before, also when the item moves to another tooth. "Dùng lại" puts it back.
- **"Xoá" is for a mistake**: a service added here that no patient has had, or an empty group. Nothing is erased. It
  leaves the list and gives up its number, and what it cost and what was changed stay as they were written.
- **A new service** goes last in its group, has 10% VAT, is not suggested for a condition by itself, and is not on the
  patients' site. Two services may share a name, two groups may not.

**Consequences.** `service_group` is a table, and `service_change` keeps what was changed on a service or a group, by
whom and when. Group names come from the API, in Vietnamese only, like the services.
`db/upgrades/2026-12-28-service-groups.sql` brings a database already in use there, after the one for the price list.

---

## 2026-12-28 — The clinic keeps its own price list ("Bảng giá")

**Was.** The 293 services in use had no price except Khám và tư vấn, and a price could only be put in by hand in the
database. Any service with a price was shown on the patients' own site.

**Now.** Quản lý types the prices in KPX. The owner chose from a mockup:

- **A price is never rewritten.** A new one is a new row that says from which day it counts, who typed it and when.
  Of two for the same day the one typed last counts, which is how a slip is put right. A day that has passed is
  refused.
- **A price that has not started can be taken back.** That is a row as well, and says the day has no price of its own.
  Whatever is in force before it goes on, also when it is changed in the meantime.
- **A new price counts for everything not on an invoice yet**, also for what a patient has already agreed to. An
  invoice keeps the price it was made with.
- **Patients see only Khám và tư vấn, as before.** A service is on their site because it is marked for them
  (`service_category.shown_to_patients`), not because it has a price. The same goes for what they can ask for.

**Consequences.** `price_list` gains `set_at` and `taken_back`; the prices from before have no time and come before any
typed for the same day. `db/upgrades/2026-12-28-price-list.sql` brings a database already in use there. Which price is
in force is decided in one place, `services/domain/prices.ts`, for the price list, a plan and an invoice alike.

---

## 2026-12-28 — Prices include VAT

**Was.** A price was before VAT, and 10% came on top on the invoice: 500.000 was 550.000 to pay. A plan said
"chưa gồm VAT".

**Now.** The owner's answer, given with the mockup of "Bảng giá": VAT is already in the price. 500.000 is what the
patient pays, and 45.455 of it is VAT.

- **On an invoice** VAT is the part of each line, after its discount, that is tax: at 10%, one eleventh. A discount
  comes off what the patient pays, so 100.000 off is 100.000 less.
- **Invoices from before keep every figure**, and are credited the way they were charged. `invoice.vat_included` and
  the same on each line say which kind it is, and both kinds are still checked by the database. The number cannot be
  derived instead: at 10% no whole amount before VAT comes to exactly 50.000.
- **What work is worth to the staff who did it** is its price without the VAT, as it was. Prices that used to have VAT
  added now have it inside, so on the same number the commission is one eleventh less. Nobody earns on a tax; to be
  confirmed with the owner.

**Consequences.** Supersedes how the ruling of 2026-12-17 was applied (the rate stays 10%).
`db/upgrades/2026-12-28-vat-included.sql` brings a database already in use there: issued invoices as they are, open
drafts by the new rule. The figures in the tests of billing and of the desk quote (TT04) moved with it.

---

## 2026-12-28 — "Bệnh nhân" opens on who is in the clinic

**Was.** The page opened on "Mọi bệnh nhân", and "Đang ở phòng khám" had to be pressed each time.

**Now.** It opens on "Đang ở phòng khám" for every role that has the page. The owner asked for it.

- **Pressing "Bệnh nhân" in the menu always comes back to it.** "Mọi bệnh nhân" is the one kept in the address, so
  Back still returns to the list as it was.
- **"Tất cả bệnh nhân" on a patient's page opens everyone**, as it says.
- **A search never says "not found, register them" about someone who only is not here today.** It says how many were
  found among all patients, with "Xem mọi bệnh nhân" beside it. Otherwise the new default would lead to
  registering the same person twice.

**Consequences.** No change to the API or the database. "Dịch vụ điều trị" still opens on "Mọi bệnh nhân".

---

## 2026-12-28 — Bác sĩ has no "Dịch vụ điều trị" in the menu

**Was.** The Bác sĩ role saw four places, and started on the list of every patient's plans (2026-12-25).

**Now.** Three: Bệnh nhân, Lịch hẹn and Sổ ghi nhận. The owner chose Bệnh nhân as the first page.

- **A plan still opens from its patient**, from the list on Bệnh nhân or the tab "Dịch vụ". Its link back leads to
  Bệnh nhân. Only the list is hidden, and its address leads there too.
- **What goes with the list:** finding a plan by the name of its treatment, and the finished and cancelled plans of
  the whole clinic in one place. Quản lý keeps both.

**Consequences.** Only screens. Quản lý and Lễ tân see what they saw. It hides, and locks nothing, as before.

---

## 2026-12-28 — Pictures of a patient's mouth ("Hình ảnh")

**Was.** KPX kept no pictures. A table for them existed, with four rows from the seed that named files nobody had.

**Now.** Photos and X-rays can be added to a patient's hồ sơ lâm sàng, each with a description. The owner chose from
a mockup:

- **Every picture belongs to one hồ sơ**, the one in use when it is added, and is shown grouped by it. The teeth it
  shows can be named, and so can before, during or after the treatment. None of that is needed to save it.
- **Only pictures.** JPG, PNG, WebP and HEIC, up to 25 MB each. Everything else is refused, DICOM and 3D scans
  (STL, PLY, OBJ) too: the X-ray program saves a film as a JPG or PNG, or a screenshot is pasted. What is in the
  file decides, not its name. SVG and GIF are refused as well.
- **Two places.** A tab "Hình ảnh" on the patient's page has all of them, and under the tooth chart are those of the
  hồ sơ shown there. They are dragged in, chosen, or pasted with Ctrl+V, since they come from the X-ray sensor and the
  mouth camera on the clinic's PC. A picture without colour is taken for a film until somebody says otherwise.
- **Nothing is lost.** A correction is a new version and "Ghi nhầm" is a mark with a reason, as for a condition. An
  older hồ sơ is only read, and its pictures with it.

**Where the files are.** In a folder beside the database (`PICTURES_PATH`), not in it. A HEIC is turned into a JPG in
the browser, because Chrome on a PC cannot show one, so the API only ever sees the other three.

**Consequences.** `patient_media` names its `clinical_record`, with who took the picture, what the file was called and
its status; `patient_media_tooth` is new. `db/upgrades/2026-12-28-patient-pictures.sql` brings a database already in
use there, after the one for the clinical records, and takes the four old rows out. A backup of the database is no
longer a backup of everything (`deploy/README.md`). As with conditions, what happens to a picture is told on the
chart ("Ghi gần đây trong hồ sơ"), not in "Sổ ghi nhận". Two pull requests: the database and API, then the screens.

---

## 2026-12-28 — A patient can have several clinical records ("Hồ sơ lâm sàng")

**Was.** One record for each patient, for good. A patient who came back years later with different teeth was
charted on top of the old findings, and a new service went into the old plan if that was still open.

**Now.** A patient can have several, one for each time the whole mouth is looked at afresh. The owner chose from
a mockup:

- **A new hồ sơ starts empty, and so does a new kế hoạch.** Nothing is copied or carried over.
- **Every kế hoạch belongs to one hồ sơ**, the one in use when it is made, and stays with it. A hồ sơ can have
  several kế hoạch, or none. It can also have nothing on it: a healthy mouth, or a patient who only wants their
  teeth whitened.
- **Only the last one is written to.** An older hồ sơ is read. Opening a new one says so first.
- **The old kế hoạch is left alone.** Nothing is moved or closed, and its services can still be done. New
  services go into a kế hoạch of the hồ sơ in use.
- **Back after a year or more, the page suggests a new hồ sơ.** It counts the time between visits, not from the
  last exam, so a patient who comes every six months never sees it. It stays until the next exam.

**What finished work does.** It is drawn on the hồ sơ in use, also when its kế hoạch belongs to an older one. If
the condition it was planned for was found again on that tooth, that is the one it treats. The old hồ sơ is not
touched.

**A patient's first hồ sơ opens by itself**, with the first thing that needs one: a condition, or a kế hoạch.
Nobody has to press anything for it.

**On the screen.** A new hồ sơ is an exam on an empty chart, saved whole. That is the moment the one before it is
locked, not when the exam is opened. A hồ sơ is called by its month, or by its day where two share the month. On
the day one was opened there is no second: "Khám răng" writes on that one.

Services are still added only on the hồ sơ (2026-12-27). The window now lists the open kế hoạch of that hồ sơ and
a new one, and the usual one stays chosen: the one under way, else the newest. "Kế hoạch mới" on the services tab
makes one in the hồ sơ in use. Every kế hoạch on the patient's page and on its own page names its hồ sơ.
On that tab every kế hoạch starts closed; pressing its row shows its services.

**Consequences.** New table `clinical_record` (module 4), named by every `tooth_condition` and `treatment_plan`.
`db/upgrades/2026-12-28-clinical-records.sql` gives each patient of a database already in use one first hồ sơ,
dated by the earliest thing recorded, with all of their conditions and kế hoạch in it. Comparing two hồ sơ, and
printing one, are left for later (`REMAINING_WORK.md`). Three pull requests: the database and API, the hồ sơ on
the screen, the kế hoạch on the screen.

---

## 2026-12-28 — The patient's page has a card on top and tabs

**Was.** Everything about a patient was on one long page, each thing in short. For the teeth, "Mở hồ sơ"
left for the plan's page. The services in a plan, the sessions done and the older entries were on other pages.

**Now.** A card with the name, the phone and four figures (Giá trị dịch vụ, Đã thu, Còn nợ, Tiền cọc đang
giữ), and under it eight tabs, each at its own address.

- **"Tổng quan" is the page as it was**, and is where a patient opens. The signed health form is on it, and
  on Tiền sử.
- **Tiền sử, Tình trạng răng, Dịch vụ, Lịch sử điều trị, Thanh toán, Lịch hẹn and Ghi nhận** show one part
  each, in full.
- **No buttons at the top of the page.** "Kế hoạch mới" is on Dịch vụ, and still only when a plan is open
  already. "Đặt lịch" is on Lịch hẹn.
- **The clinical record stays with the patient.** "Mở hồ sơ" and every tooth open the tab Tình trạng răng,
  which works in the plan that is open. With two open, the chart marks the teeth of both, and a line says
  which one new services go into. The plan's own page keeps its record too.
- **A number on a tab is work that waits there**: conditions without a service on Tình trạng răng, finished
  work without an invoice on Thanh toán.
- **Bác sĩ sees no figures and no Thanh toán**, as everywhere (2026-12-25).

**Consequences.** Only screens: no change to the API or the database. `/patients/:id/record` used to lead
into the open plan (2026-12-22) and now stays where it is. Giá trị dịch vụ leaves cancelled plans out. The
owner wants tabs for Hình ảnh and Labo later (`REMAINING_WORK.md`).

---

## 2026-12-27 — A new patient fills in their own health form ("Khai tiền sử")

**Was.** The clinic asked on paper: 21 medical and 23 dental questions, then a signature. KPX had three
boxes, Dị ứng, Thuốc đang dùng and Bệnh nền, which somebody had to type from that paper.

**Now.** The patient answers on a page of their own, on their phone or on a clinic tablet. The owner chose
from a mockup:

- **Own phone by QR code, or the clinic's tablet.** "Khai tiền sử" on the card in "Hôm nay" shows the code,
  and "Mở trên máy này" opens the same page there. It is also offered right after "Đăng ký bệnh nhân".
- **Eight pages by topic, about six questions each** (fuller medical pages at the owner's word, 2026-12-28), with
  the paper's own questions, numbers and confirmation text. Answers are kept at every page, so a phone that
  was closed carries on.
- **It never holds up a visit.** A first visit with no form says "Chưa khai tiền sử"; "Lên ghế" works as before.
- **HIV, mental health and addiction (medical 8, 16, 17) are for Bác sĩ and Quản lý.** They also have a third
  answer, "Nói riêng với bác sĩ". They are never copied to the health record. On the form, Lễ tân is told
  that there are three answers it does not see. Until there is a real login this only hides them on the
  screen, as the role dropdown does with money (2026-12-25).
- **The doctor reads it on the patient's page.** "Phiếu khai tiền sử" shows the answers worth noticing first,
  and all of them with the signature on request. "Đã xem với bệnh nhân" records who went through it, once;
  the form then stays folded.

**What signing does.** It closes the form for good and fills Dị ứng, Thuốc đang dùng and Bệnh nền, so the red
warning shows at once. What staff had written stays, with the patient's answers after it. The entry in the
clinical trail is the patient's. Filling the form in again makes a new one.

**Where it differs from the paper.** Question 18 is two, pregnant and breastfeeding, with "Không áp dụng",
because KPX does not record a patient's sex. "Lần gần đây nhất bạn gặp nha sĩ" is a list to choose from.
Dental questions also have "Không biết". Everything else is as written, including medical 6, "thuốc kháng
sinh để điều trị bệnh tim": worth checking with a doctor, because the usual question is about antibiotics
taken before dental treatment.

**In English too.** The first screen has "Tiếng Việt" and "English". The Vietnamese is the clinic's form and the
one that counts; the English follows it question by question (`domain/english.ts`) and is for the owner to
check. The form keeps which language was signed. Staff read it in their own language, and what goes on the
health record is always in Vietnamese, with the patient's own words as typed.

**The link.** A random code for one patient. It stops working once signed, or at the end of the clinic day.
Until then whoever has it can read the patient's name, birth date, phone and answers.

**Consequences.** New table `health_survey` (module 14), and `db/upgrades/2026-12-27-health-survey.sql` for a
database in use. A second unauthenticated write, so `conventions.md` §15 changed.

---

## 2026-12-27 — Khám răng lists every marked tooth, and saving does not leave it

**Was.** Under the chart were "Hồ sơ răng 24", for the chosen tooth only, and "Lần khám này", for what was
not saved yet. The notes of the other teeth could only be read on the clinical record. Saving closed the
exam.

**Now.** One list, "Răng đã ghi", has every tooth with something on it, beside a small picture of the tooth.

- **Each condition is a row** with its Phân loại, its note in full, "Chỉ theo dõi" and its services. All of
  them can be changed there, on any tooth. The chosen tooth comes first, the others as the chart runs.
- **A row has its own "Lưu" or "Cập nhật"**, and "Lưu tất cả" saves the rest together. Either way the exam
  stays open, on the same tooth. Only "Đóng" goes back to the record.
- **A line that is refused stays, with the reason.** The other lines are saved.
- **Pressing a condition the tooth already has never writes it twice, and never takes it off.** Its surfaces
  and S level are changed on its row; what is not there at all is still "Ghi nhầm".
- **Every row has "Thêm dịch vụ"**, also a restored tooth. The pictures are only in Khám răng, and the list
  on "Hồ sơ lâm sàng" is as it was.

**Consequences.** No change to the API or the database. A changed row is a correction, as "Sửa" is: a new
line takes the place of the old one, which is kept (rule 15). New lines saved together are still one exam in
the history.

---

## 2026-12-27 — "Đang ở phòng khám" on the lists of plans and of patients

**Was.** Only "Hôm nay" said who is in the clinic, and the Bác sĩ role has no "Hôm nay". On "Dịch vụ điều
trị" and "Bệnh nhân" you had to know the name.

**Now.** Beside the search box of both lists is "Mọi bệnh nhân" or "Đang ở phòng khám", with how many are here.

- **They are the people of "Hôm nay"**: waiting, in the chair and at the desk, in that order, first come first.
  A visit is here until "Kết thúc", also one from an earlier day that nobody closed.
- **One filter, not one for each column.** The owner took those three buttons out. The column is a label
  beside the name, also when everyone is shown.
- **A patient who is here with no open plan is named under the plans**, with the way to their clinical record
  or to their finished plans. A new patient would otherwise be missing from "Dịch vụ điều trị".
- **It works inside the tab and the search**, and is in the address, so Back returns to it.

**Consequences.** No change to the database. `/desk/plans` takes `here`, and both lists say where each patient
is. A patient who gives up waiting still cannot be closed from "Đang chờ" (nothing sets
`LeftWithoutBeingSeen`), so they stay in the filter as they do on "Hôm nay".

---

## 2026-12-27 — "Kế hoạch mới" is gone from the list of plans

**Was.** "Dịch vụ điều trị" had "Kế hoạch mới" at the top, which opened an empty plan for any patient.

**Now.** The list is for finding a plan. The first plan is made with its first service on the patient's
clinical record, and a second one with "Kế hoạch mới" on the patient's own page, as before.

**Consequences.** No change to the API or the database.

---

## 2026-12-27 — Services are deleted on the plan's tab, and added only on the clinical record

**Was.** The "Dịch vụ" tab had a tooth chart, a yellow list of conditions without a service, and the
clinic's whole list to add from. The record had "Thêm dịch vụ" as well, so there were three ways to add.
An item nobody wanted was skipped ("Bỏ qua") and stayed in the list, crossed out.

**Now.** The tab is the list of services: BN đồng ý, BN từ chối, Đặt lịch, Làm ngay and what follows them
are as before, and beside them is "Xoá".

- **The tooth chart, the yellow list and the add form are gone from the tab.** The red number on
  "Hồ sơ lâm sàng" still says how many conditions wait, and an empty plan leads there.
- **The record has "Thêm dịch vụ" beside "Khám răng"** for a service on no tooth in particular, such as an
  examination or a whitening. The window is the same one, and says what the chosen teeth already have.
- **"Xoá" takes the item off the plan and off its tooth.** The reason is one press, or typed. Its
  condition waits for a service again, and the window says so before it is saved.
- **Nothing is erased.** "Xoá" is the step to `Skipped`, as "Bỏ qua" was: the history says who, when and
  why, appointments and invoices follow as before, and finished work cannot be deleted.
- **There is always somewhere to add.** A cancelled or completed plan takes nothing more, so its "Hồ sơ lâm
  sàng" is the patient's own record: a service added there joins the plan that is open, or makes a new one.
- **A cancelled plan still lists what it had.** Cancelling closes its items with the same status, so
  there they are shown, as "Không làm".
- **"Đổi dịch vụ"**, for a condition corrected after its service was chosen, deletes that service and
  opens the add window on the record for the same tooth.

**Consequences.** One service at a time; the window still takes several teeth. "Ghi tình trạng" had its
last button on this tab: conditions are recorded in Khám răng. No change to the API or the database.

---

## 2026-12-27 — A tooth pressed on the clinical record opens Khám răng on it

**Was.** Pressing a tooth showed a small panel under the chart, and "Ghi tình trạng" there recorded one
condition at a time in a window. Khám răng, with everything in it, was behind a button of its own.

**Now.** Pressing a tooth opens Khám răng with that tooth chosen: on the chart, by its number in the
list, and from "Hồ sơ răng 16" elsewhere.

- **What is chosen in the list goes on that tooth at once,** and chosen again it comes off. A condition
  on surfaces waits for its surface. Another tooth pressed is the next one; nothing is carried over.
- **"Ghi cho nhiều răng" lets the tooth go.** Then a condition is chosen first and goes on every tooth
  pressed, as when Khám răng is opened with its button.
- **What the tooth has on record is under the chart,** with Thêm dịch vụ, Sửa, Ghi nhầm and what its
  services need next.
- Until a tooth is pressed the record shows the chart and the lists, and no tooth is chosen for you.
- The browser's Back leaves the tooth. Conditions not saved stay in sight whichever way the page is left
  and come back to, and closing asks first.
- "Ghi tình trạng" is gone from the record. The plan's "Dịch vụ" tab still had it, until the entry above.

**Consequences.** No change to the API or the database.

---

## 2026-12-27 — A service is added on the clinical record, and the first one makes the plan

**Was.** A new patient's record had conditions marked "Chưa có dịch vụ" and nothing to do about them
there. Somebody first had to press "Kế hoạch mới" and fill in an empty plan. With a plan open, "Thêm
dịch vụ" left the record for the plan's page.

**Now.** "Thêm dịch vụ" is beside every condition that waits for one, with or without a plan, and opens
a window on the record: the teeth, the clinic's services with what suits the condition first, and what
the chosen one still needs. After saving, the record is where it was.

- **Without an open plan, one is made when the first service is saved,** both or neither. It is called
  "Điều trị" and the day, led by the doctor who recorded the condition, and paid per session. All three
  can be changed in the window before saving.
- **There is never a second plan by accident.** If one was opened in the meantime, the services go into
  it. Completed and cancelled plans do not count (`POST /patients/:id/procedure-batches`).
- **"Kế hoạch mới" is gone where there is no open plan:** from the clinical record, and from the
  patient's page until they have one. There it is for a second plan. The list of plans kept its own,
  until the entry above.
- **The tab "Dịch vụ" shows only once there is a plan.** Until then the record has no tabs.
- A film, or another service that does not treat the condition, can be added too. The window says that
  the condition still waits after it.

**Consequences.** No database change. `?tooth=` on a plan's address is gone, as nothing leads there now.

---

## 2026-12-26 — "Kế hoạch điều trị" is called "Dịch vụ điều trị"

At the owner's word, in Vietnamese only; the English and the code still say plan.

- The page, its menu entry and every mention of it read **Dịch vụ điều trị**, on the patients' site too.
  There the menu says "Dịch vụ điều trị của tôi", because "Dịch vụ" beside it is the price list.
- What is about the services inside reads **dịch vụ**: "Chưa có dịch vụ", "Thêm dịch vụ", "Dịch vụ đã
  chọn". **"Hạng mục" is gone:** an item of a plan, of an invoice or of a debt is a dịch vụ too.
- On a tooth's record the button at the top shows only when no condition there waits for a service.
  One that waits has the same button beside it, to the same place.
- **"Kế hoạch" stays where the whole of it is meant,** not one service: Kế hoạch mới, Tên kế hoạch,
  Hoàn tất kế hoạch, Huỷ kế hoạch, Giảm giá cho kế hoạch, the count under the list, and their lines in
  the history. "Huỷ dịch vụ" would read as cancelling one service, and it cancels them all.

Entries below this one, and proof images from before it, use the old name.

---

## 2026-12-26 — A plan is made from the clinic's services

**Was.** Nine buttons under the tooth chart, and on the clinical record a dialog of its own.

**Now.** Under the chart is the clinic's list, in its groups, searched by name or number without
accents.

- **What suits the recorded condition comes first** ("Gợi ý"): decay by the cavity its surfaces make
  (xoang I to V), a milk or a wisdom tooth by the services meant for it. Nothing is filled in, and any
  service can still be chosen.
- **A service for one tooth makes an item for each chosen tooth.** A bridge or a partial denture is one
  item for all of them. A service on a jaw or a sextant makes one for each place.
- **One scaling is for every tooth with tartar or plaque,** and finishing it treats them all. In
  general, finished work treats the condition it was planned for, and any other on that tooth that
  needs the same kind of work. A condition on surfaces of its own is a separate cavity, and stays
  open until it has an item too. A film covers nothing.
- **"Thêm vào kế hoạch" on the clinical record** opens the plan with that tooth chosen
  (since 2026-12-27, a window on the record).
- **A whole plan can be made from the record in one go.** What no plan covers yet is listed under the
  chart, one line for each piece of work, with the services that suit it. A service chosen for one
  tooth can be used for the others with the same need, and all are added together, or none. Teeth that
  need a scaling share one line.
- **KPX's eight example services are retired;** Khám và tư vấn stays. Plans that have one keep it, with
  its price. Until the clinic's services have prices, Khám và tư vấn is the only one patients see on
  the services and booking pages.

**Consequences.** A database already in use needs `db/upgrades/2026-12-26-service-picker.sql`, after
the one for the services and together with this release.

---

## 2026-12-26 — The clinic's own 294 services

**Was.** Nine services of KPX's own, with example prices.

**Now.** The 294 services of the clinic's previous program are in `service_category`, with their
numbers (DV00049) and their names, in Vietnamese only.

- **No prices yet,** at the owner's word. A service without one can be planned, agreed to, booked and
  done. It cannot be invoiced (`LINE_PRICE_NOT_SET`), and patients do not see it on the booking page.
- **Each says where it is done:** on a tooth, on several teeth, as a bridge, on a jaw, on a sextant, on
  the whole mouth, or in pieces (a film, a clasp). A plan item now records the jaw or sextant, the
  number of pieces, and which teeth of a bridge are abutments and which are pontics.
- **Each says what it leaves on the tooth** when it is finished: "Đã trám ở PK", "Nội nha PK", "Răng đã
  nhổ", "Chốt PK" and so on. A temporary filling leaves nothing and treats nothing, or the decay under
  it would count as done.
- DV00132 and SV000326 are marked "Ngưng DV" in the clinic's list, so they are kept but not offered.
- DV00190 to DV00193 have the same name. They stay four services, told apart by their number.

**Set later, with the prices:** warranties, which services need the surgical or orthodontic chair, and
the doctor's own commission rate for implants, which still names the old service.

---

## 2026-12-26 — A saved condition can be corrected, and the plan asks about its item

**Was.** "Ghi nhầm" was the only way back: mark the entry as a mistake and record it again. An item
planned for it went on pointing at the mistake.

**Now.**

- **Sửa**, beside Ghi nhầm, opens the entry as it was typed: tooth, condition, surfaces, Phân loại,
  note and "Chỉ theo dõi". Saving writes a new entry in its place. The old one is kept, marked
  Replaced, and can be read under the new one. Only what is on the tooth now can be corrected.
- An item planned for it follows by itself while the tooth, condition and surfaces are the same.
  Otherwise **the plan asks whether the service still suits**: keep it, do it where the condition
  really is, or change the service. The same goes for a condition found again on more surfaces.
- Moving an item drops it, with the reason, and adds the same service for the condition as it is now.
  The patient agreed to something else, so they are asked again. A booking for the old item is
  released, not moved.
- Work already started is not moved. Finishing an item nobody checked does not mark the corrected
  condition as treated.

**Consequences.** `POST /findings/:id/corrections`, `POST /procedures/:id/teeth/:linkId/confirmation`
and `POST /procedures/:id/moves`. New codes: `FINDING_NOT_CURRENT`, `FINDING_ALREADY_ON_TOOTH`,
`FINDING_UNCHANGED`, `PROC_TOOTH_UP_TO_DATE`. No change to the database.

---

## 2026-12-26 — An exam is one pass over the mouth

**Was.** Each condition was a form of its own: choose the tooth, fill it in, save, and start again.

**Now.** In **Khám răng**, choose a condition, press every tooth or surface that has it, go on to the
next, and save once. All of it is saved, or none of it. Until then it is kept for that patient while
another page is looked at, and is not dropped without asking; loading the page again loses it. "Ghi
gần đây" shows an exam as one entry.

---

## 2026-12-26 — The chart is drawn, and a condition is one line on its tooth

**Was.** A tooth was a numbered box, coloured by the most pressing thing on it. The same condition
recorded twice on a tooth was two lines.

**Now.**

- The chart draws every tooth with its roots, the letters of what is on it, and the ring of its five
  surfaces, as in the clinic's previous program. A tooth with nothing to do but something noted has
  its own look, "Chỉ ghi nhận". "Bệnh lý" lists the same lines by condition.
- Ghi tình trạng records on one tooth, or on several chosen in the plan. Surfaces are pressed on the ring.
- **A condition still open on a tooth is one line.** Found again, its surfaces add up and the rest is
  as last said; the line before is kept, marked Replaced. Found again after its treatment is
  finished, it is a new line. With nothing new to say, nothing is written.

**Consequences.** No change to the database beyond the entry below. `POST /patients/:id/findings`
answers with the line as it now stands, which can be one already there.

---

## 2026-12-26 — A tooth can carry any of the clinic's 68 conditions

**Was.** Ghi tình trạng offered 21 conditions fixed in the code, with a Mức độ of nhẹ, trung bình or
nặng. The clinic's previous program has 68, so most of what an exam finds could not be recorded.

**Now.**

- The conditions are a table, `condition_type`: the clinic's 68, each of its own even where two read
  alike, and 8 more that KPX already had. S1 to S4 are a level on Răng sâu (Mức sâu).
- **Phân loại** (0 to 4), as in the previous program, takes the place of Mức độ. An old entry keeps
  the Mức độ it was given.
- Names are in Vietnamese in both languages. The English ones are gone.
- Each condition says what it means for the tooth: to treat, to watch, restored, only noted, or no
  tooth there. The chart, "Chưa có trong kế hoạch" and finished work go by that. A tooth that only
  leans is not work to do.
- Miếng trám and Đã điều trị tuỷ are no longer offered: the clinic's list tells apart what was done
  here (Đã trám ở PK, Nội nha PK) and elsewhere. Finished work still leaves the old two until the
  service list is replaced.

**Consequences.** A database already in use needs `db/upgrades/2026-12-26-tooth-conditions.sql` right
after this release, before anyone opens a patient; it changes no entry. `CONDITION_TYPES` in the code
is gone: an unknown condition is `REFERENCED_ROW_MISSING`, and a level on anything but decay is
`DECAY_LEVEL_NOT_DECAY`.

The whole-mouth exam note is a later change of its own (`REMAINING_WORK.md`).

---

## 2026-12-25 — The plan list is searched and paged; the calendar is pressed to book

**Was.** Kế hoạch điều trị listed every plan at once, treatment name first, with no search. A
booking started from "Đặt lịch", which offered the nearest free slot, and the form went back to the
nearest free slot whenever the patient or the doctor changed.

**Now.**

- One search covers the patient's name, their phone, the plan's name and the services in it, without
  accents. A row found only by a service says which. Items the patient declined or that were skipped
  do not count, except in a cancelled plan.
- Ten plans on a page. The number on each tab counts what the search finds there. The server does
  the searching and sends one page (`GET /desk/plans`).
- The patient's name leads each row and opens the patient; the treatment name under it opens the
  plan. On a patient's own page the treatment name still leads.
- Pressing an empty time on Lịch hẹn opens the booking form with that day, time and chair, and a
  doctor who is working and free then. That time stays, whoever is chosen after.
- It offers 60 minutes, or less when the chair or the doctor is booked sooner. With no doctor free
  the field is empty and must be chosen.
- Times gone by and chairs under repair cannot be pressed. "Đặt lịch" still takes any time typed.

**Unchanged.** No table changes. The booking rules on saving are the same. `GET /plans` still answers
with every plan, for Bệnh nhân.

---

## 2026-12-25 — A role dropdown hides pages; it is not a login

**Was.** The clinic app had one view, the manager's (2026-12-22).

**Now.** A dropdown in the sidebar, and on the way in after signing out, sets the role the app is
looked at as. It is kept per browser tab and starts as Quản lý.

| Role | Sees |
|---|---|
| Quản lý | Every page and feature |
| Lễ tân | Hôm nay, Lịch hẹn; one patient or plan opened from a card, with its money |
| Bác sĩ | Kế hoạch điều trị, Bệnh nhân, Lịch hẹn, Sổ ghi nhận, with no prices, invoices, deposits or payments |

- A detailed page goes with the place that links to it. A hidden address leads to the role's first page.
- Hộp thư and the link to the patient site are the manager's.
- A doctor removing work already billed is told so without the amounts.

**Unchanged.** The API. Every request is still the manager's, and the manager is still the one who
typed each entry. Nothing here protects data: the answers a doctor's screen hides still reach the
browser. Real access control waits for the login step.

---

## 2026-12-25 — Items are added from the tooth chart on the plan

**Was.** "Thêm hạng mục" opened a form where the tooth numbers were typed. Several teeth typed
together became one item, and a filling could be added with no surface.

**Now.** The plan page shows the patient's teeth above its items.

- Pressing teeth opens the form under the chart. **Each tooth becomes an item of its own**, so the
  patient can agree to one and refuse another. They are saved together: all of them or none
  (`POST /plans/:id/procedure-batches`).
- Services that are not for a tooth (Khám và tư vấn, Cạo vôi răng, Niềng răng, Tẩy trắng răng) are
  buttons under the chart. `tooth_scope` decides which kind a service is.
- A condition can be recorded from here too. The form then offers its usual service and surfaces.
- The form asks for at least one surface on each tooth for a filling, because it is priced by surface.
- A closed plan shows its teeth but nothing can be added.

**Unchanged.** No table changes. The clinical record still adds an item for the tooth being read,
one at a time. Older items on several teeth stay as they are.

---

## 2026-12-23 — Only the patient decides on a plan

**Was.** A plan was written as a draft, then the manager pressed "Duyệt và bắt đầu", or parked it
with "Để chờ duyệt" (2026-12-22). A special service could not be booked until that was done.

**Now.** The doctor writes the plan, so nobody has to approve it. The one decision is the patient's.

| From | To | How |
|---|---|---|
| Draft, shown "Chờ BN đồng ý" ("Chưa có hạng mục" while empty) | Active | The patient's first yes to an item, in the same write |
| Active | Completed | Every item finished or skipped |
| Draft, Active | Cancelled | With a reason |

- The `plan_decision` row for Draft → Active names the patient.
- A special service (Implant, Niềng răng) needs the doctor's justification when it is **added**,
  once per plan. One added before this ruling is asked for it when the patient agrees to it, or,
  if they already had, when it is booked or started.
- Routes gone: `/plans/:id/start`, `/hold`, `/return`. Codes gone: `PLAN_EMPTY`, `PLAN_NOT_STARTED`.
- `special_procedure_proposal` is where the justification is kept. A row is filed as `Approved`
  with the login and the time; nobody reviews it, and the patient's site shows only the reason.

**Unchanged.** No table changes. `PendingApproval` stays an allowed value because old
`plan_decision` rows name it, but nothing moves a plan there. Discounts are still the clinic's
decision. Databases already in use need `db/upgrades/2026-12-23-patient-decides.sql` once
(`db/upgrade.sh`), right after the deploy: until then a plan whose items were all agreed under the
old rules stays "Chờ BN đồng ý" and cannot be completed.

---

## 2026-12-22 — The clinical record is read and written inside the treatment plan

**Was.** Hồ sơ lâm sàng sat under Bệnh nhân: a chart on the patient's page and a detailed page
behind it. Turning a finding into plan work meant changing screens and retyping the tooth, and
finishing the work changed nothing on the chart.

**Now.**

- **One place.** A plan has two tabs, Kế hoạch and Hồ sơ lâm sàng. The record shows the whole
  mouth, not only this plan's teeth, so a problem outside the plan is not missed; the plan's own
  teeth are underlined. The patient's page keeps a short list that leads into the open plan. A
  patient with no open plan has the same record at `/patients/:id/record`.
- **Not in any plan.** A finding that needs treatment and has no item is counted on the tab and
  named on the plan. An item covers the finding it names (`procedure_tooth.addresses_condition_id`),
  or whatever is on its tooth when it names none. A reminder only: it stops nothing.
- **The chart follows the work**, as `entities.md` (ToothCondition) already said it should. The
  session that finishes an item charts `service_category.resulting_condition_type` on its teeth and
  marks the findings it treated Resolved, in the same write, each with a trail row. A finding that
  also needs other work waits for it: caries under a root canal and a crown is treated when both
  are done. An extraction ends everything on the tooth. Rule 15 holds: no row is removed.

**Unchanged.** No schema change. Work finished before this ruling left its finding Active; the
screens read it as treated, and no row is rewritten. The older detailed page still answers at
`/chart?person=` but nothing links to it.

---

## 2026-12-22 — The manager is the only staff login; the other roles are bookkeeping

**Was.** Each role signed in and reached its own part of the clinic app (slice S14's matrix,
2026-12-20). A plan was submitted by its lead doctor and approved by a manager (2026-12-21). A
handover was answered by the role it was sent to, and a doctor change by the doctor taking over.

**Now.** The owner wants one person, the manager, to do everything in the clinic app. Bác sĩ,
Lễ tân, Điều dưỡng, Thu ngân and Bệnh nhân stay as names on the record, and **a role never stops
an entry**.

- **Login.** The staff side admits only the manager (`platform/auth/permissions.ts`); any other
  staff member gets 403 `ROLE_NOT_PERMITTED`. The mock-user switcher is gone from the clinic app,
  which opens in Vietnamese. The patient site stays separate and read-only.
- **Whose work it is.** A write takes an optional `doneBy`. Without it the entry is the manager's
  own. The manager stays on the row as the one who typed it, and naming the wrong person is
  corrected by a new `attribution_correction` row, never by an edit. `v_ledger` lists every entry with both
  names; the Sổ ghi nhận page reads it.
- **Kế hoạch điều trị.** The manager makes every move, and each is a `plan_decision` row:

  > The approval step in this table was dropped on 2026-12-23 (above).

  | From | To |
  |---|---|
  | Draft | Active (duyệt và bắt đầu), PendingApproval (để chờ duyệt), Cancelled |
  | PendingApproval | Active, Draft (with a reason), Cancelled |
  | Active | Completed (every item finished or skipped), Cancelled |

  Waiting for approval is a choice, not a gate: a plan with a special service may start straight
  from Draft, and starting records its clinical justification and approves its proposals. A plan
  needs at least one item to start.
- **Rules no longer enforced.** 100 (`HANDOVER_ROLE_MISMATCH`) and 102
  (`STAFF_CHANGE_ROLE_MISMATCH`). Removed codes: `PLAN_NOT_DRAFT`, `PLAN_NOT_LEAD_DOCTOR`,
  `PLAN_NOT_PENDING_APPROVAL`, `PLAN_REVIEW_NOTE_REQUIRED`, `PLAN_SPECIAL_APPROVAL_MISSING`,
  `HANDOVER_NOT_ADDRESSEE`, `HANDOVER_SELF_ACCEPT`, `STAFF_CHANGE_NOT_INCOMING`.
- **Removing invoiced work.** Skipping an item that was billed up front, or cancelling its plan,
  credits the issued invoice in the same write (`billing/credit-removed-work.ts`). Sessions already
  done stay charged, the original line stays (rule 30), and money paid beyond the new total shows
  as owed to the patient.
- **Names.** The stored roles `Assistant` and `Accountant` read Điều dưỡng and Thu ngân. This is
  an assumption: the owner has not confirmed that they are the same jobs.
- **Staff hours.** Nobody else signs in, so nobody clocks in from the app; the manager enters
  shifts.

**Unchanged.** Every rule about the work itself: chair and doctor overlaps, material lots, money,
discounts, the order of statuses. History tables are append-only. The login is still the
`X-Acting-User` stub, so none of this may hold real patients until the auth step.

**A database built before this ruling** has no `plan_decision`, `attribution_correction` or
`v_ledger` and must be rebuilt (`db/modules/1301`, `1309`). The staging one was upgraded in place
on 2026-12-22 instead, because it held entries made since the seed: the new tables and views were
added, and `visit_handover` lost the check that the sender may not accept.

---

## 2026-12-21 — Treatment-plan approval and a demo-only patient approval portal

> Changed by the 2026-12-22 and 2026-12-23 rulings above: nobody approves a plan now; who submits and who approves is no longer checked; the patient portal stands.

**Was.** A new treatment plan stayed `Draft`: no command or screen submitted or activated it.
Special-procedure proposals existed only as seeded rows, and the patient app had no signed-in
records area.

**Now.** The lead doctor (or a manager) submits a non-empty Draft plan. An ordinary plan becomes
`Active` directly. A plan containing special services becomes `PendingApproval` and creates one
pending `SpecialProcedureProposal` per special procedure, with the doctor's clinical justification.
Only a manager reviews it: approval activates the plan; rejection requires a note and returns the
plan to `Draft`, retaining rejected proposals as history. Submission, proposal writes and plan state
changes are transactional, including rollback tests.

The patient app has a read-only `/portal` page showing the signed-in patient's plans, procedure
states, overall plan approval state, and every special-procedure and discount proposal with review
details. `/api/patient/plans` derives ownership from the patient principal; the client supplies no
patient id.

**Mock authentication is not real authentication.** By owner request, the demo patient portal uses
`X-Acting-User`, like the clinic demo. It is available only in development or an explicitly enabled
mock-auth staging build, while the API has `ALLOW_STUB_AUTH=true`. `/api/public/mock-patients`
provides the demo choices. This remains suitable only for seed/test data, never real patients; the
Phase J real-auth requirement is unchanged and must replace this guard before real records go live.

---

## 2026-12-21 — A public staging server runs stub auth on seed data

**Was.** The app ran only on developers' machines. `NODE_ENV=production` turns stub auth
off and the production clinic build hides the mock-user switcher, so a production build
had no way to sign anyone in.

**Now.** The owner wants a server on the internet to try every feature before real login
is built, and accepts that it has no login. `deploy/` runs one on a Google Cloud VM:
seed data, `ALLOW_STUB_AUTH=true` set explicitly, and a clinic app built with
`VITE_KPX_MOCK_AUTH=true` so the switcher shows. Anyone with the URL can act as any staff
member, so it must never hold real patients. The API learns to trust a reverse proxy's
`X-Forwarded-For` (`TRUST_PROXY`, off by default) so the public rate limit still counts
callers one by one behind Caddy.

**Unchanged.** Without either flag, a production build behaves as before: no stub auth,
no switcher. One API process is still the only writer (`conventions.md` §3): the server
runs a single API container. Real data waits for real login and for a production
database that is not the seed (`REMAINING_WORK.md`).

---

## 2026-12-20 — Roles decide which parts of the clinic app a staff member reaches (slice S14)

> Changed by the 2026-12-22 ruling above: only the manager signs in, so the matrix below is history.

**Was.** Any staff member who passed the `v_portal_access` guard could call every
`/api/clinic` route, and the app showed everyone the same navigation.

**Now.** Each module's routes belong to one route group, and a role reaches a group or
it doesn't (`src/api/src/platform/auth/permissions.ts`). A refused call answers **403
`ROLE_NOT_PERMITTED`** (not a catalogue rule). `GET /api/clinic/me` returns the caller's
role and groups, and the app draws its navigation from that.

| Group | Manager | Doctor | Receptionist | Assistant | Accountant |
|---|:-:|:-:|:-:|:-:|:-:|
| people, follow-ups | ✓ | ✓ | ✓ | ✓ | ✓ |
| scheduling, visits, planning, clinical | ✓ | ✓ | ✓ | ✓ | |
| billing | ✓ | | ✓ | | ✓ |
| inventory *(slice S15)* | ✓ | ✓ | ✓ | ✓ | |
| notifications, attendance *(slices S16, S18)* | ✓ | ✓ | ✓ | ✓ | ✓ |
| payroll *(slice S18 onward)* | ✓ | | | | ✓ |

The manager reaches everything (ruling 1 above). The receptionist reaches the clinical
record, and the trail records what they type (ruling 2, slice S13). Money stays with the
desk and the accountant. Follow-ups are an owner's queue, and any role can own a task.

**Unchanged.** Who is staff at all is still `v_portal_access` (401 before any 403).
Field-level limits on what a receptionist may enter (`open-questions.md` 15) are still
open. If the owner sets them, they become a guard on the clinical routes with no schema
change. ~~There are no payroll routes yet (ruling 7), so the matrix has no payroll group.~~
**2026-12-20, slice S18:** the owner asked for the remaining slices, S18–S20, so payroll
routes now exist. `attendance` lets everyone read their own month and clock in (only an
hourly wage can). `payroll` (the manager and accountant) reads anyone's month and logs and
corrects timesheets. Ruling 7 below is therefore out of date and should be revisited.

## 2026-12-17 — Vietnamese is brought forward from Phase J; the clinic app toggles languages

**Was.** `checklist.md` parked Vietnamese in Phase J: `vi` null throughout `catalogue.ts`, and
the clinic app fixed to English with `viVN` wired but unused (`app/locale.ts`).

**Now.** The owner asked for it now. The clinic app has an English / Tiếng Việt toggle in the
header, remembered across reloads (`shared/i18n/language.ts`). Each feature keeps its display
text in a `messages.ts` with both languages side by side (`defineMessages`: `vi` must carry
exactly `en`'s keys). AntD's own text and dayjs follow the toggle. Every catalogue entry carries
`vi`, now required. The API words a refusal from the column `Accept-Language` asks for, and the
app sends the toggle's language on every request.

**Unchanged.** Codes and fields are the same in both languages (`conventions.md` §8). Tests
still assert codes, never wording. English stays the default and reads as before, schema values
included (`InProgress`, `NoShow`). Vietnamese shows labels for them (*Đang điều trị*,
*Không đến*). Seed data (plan titles, service names, notes) is clinic data and is not
translated.

**Follow-ups.** A slice that adds a catalogue code now writes its `vi` too: the open S6
billing branches carry `vi: null` entries and need them filled when they rebase. The tooth
chart hides its jaw labels when the card is narrower than about 1600px, in both languages. This
predates the toggle; the fix is a layout change to the chart and doesn't belong in an i18n PR.

---

## 2026-12-17 — Billing rulings: VAT, rounding, and which discount applies

Answers to `open-questions.md` 1–3, given by the owner before S6 was built.

1. **VAT is 10% on every service.** Was: 0% on everything except whitening, pending the
   accountant. Now: `service_category.vat_rate` is 10 for all nine services
   (`0209_clinic_setup_seed.sql`). Invoices issued before the ruling keep the rate their
   lines were issued at, since an issued line is a snapshot. The desk quote's figures moved
   with it (`planning.api.test.ts`, TT04).
2. **Rounding the amount due — deferred.** The owner wants the final amount the patient pays
   rounded **up** to the next 1,000đ, with lines, discounts and VAT left exact. How that
   rounding shows on the e-invoice is waiting on the accountant, so S6 ships exact totals.
   Adding it later is one invoice column and one rounding step. Which line takes the leftover
   đồng when a discount is split stays as `conventions.md` §5 says (the last line).
3. **A voucher and an approved discount are never used together.** When both could apply,
   the one that takes more đồng off this invoice wins, provided it is still valid and has not
   expired. If they take off the same amount, either is acceptable; the approved discount is
   used, so the voucher is not spent. **Approved discounts expire:** the manager sets the
   expiry date when approving one. It is stored as `discount_proposal.expires_on` (the last
   clinic date it may be used; only an approved proposal has one) and read when an invoice is
   issued (S6.5). The seed's `dp-01` runs to 2026-12-31. No command approves a proposal yet.

**Tests and docs that moved:** the TT04 quote figures (VAT now added); billing's tests are
new in S6.

---

## 2026-12-05 — The three published flows become the operating layer (module 12)

**Was.** The design went from a booked `Appointment` to `ProcedureSession` to `Invoice` and
`Payment`. It had no row for a patient arriving, no way to queue a walk-in, no place for a
deposit held before it belongs to an invoice line, no per-item payment allocation, no chair
readiness or handover, no home for an at-chair "still considering" decision, and no follow-up
task with attempts. The three published pages — Bệnh nhân, Tiếp tân, Trợ thủ — describe all of
that as normal daily work, so the gap was not cosmetic.

**Now.** Module 12 (`db/modules/1201_visit_operations_schema.sql`) adds 13 tables:
`visit`, `visit_wait`, `chair_readiness`, `visit_handover`, `visit_staff_change`,
`follow_up_task`, `contact_attempt`, `chair_choice`, `deposit`, `deposit_allocation`,
`payment_allocation`, `clinical_entry_log`, `appointment_change`. Four columns are added to
existing tables: `payment.timing`, `payment.visit_id`, `procedure_session.visit_id`,
`invoice_line.visit_id`. `v_invoice_balance` is redefined so an allocated deposit counts as
funding. The seed (`1209_visit_operations_seed.sql`) walks every flow case through the
existing people, appointments, sessions, invoices and payments.

**Why module 12.** Module 10 is reserved for `booking_request` (`plan/checklist.md` P1), and
PR #14 is using module 11 for the service/resource scheduling model. Renumbering either would
rewrite a planned phase or an open PR for no behaviour change, so the flow layer takes the
next free number. The module header and `build-plan.md` say so.

**The rulings this change set records.**

1. **The manager may do every role's work.** No separate manager-only workflow is needed for
   reception, chair-side or clinical tasks. Where a manager enters clinical data, the same
   audit trail below applies.
2. **A receptionist may log or update clinical data, with a trail.** `clinical_entry_log` is
   append-only and names the patient, the target record, the action and the person who typed
   it. `ProcedureSession.performedBy` stays the treating clinician: the typist is not the
   performer, and the performer is a clinical fact rather than a data-entry field. The API
   owns the cross-row rules (127–130).
3. **A public booking is a waitlist request, not a confirmed booking.** It holds no chair and
   takes no money; the assistant and manager are notified, and staff turn it into a real
   appointment through the normal booking path. The notification channel is still open
   (`open-questions.md` 11). Module 10 is still planned; only its shape is settled here, and
   rules 135–139 are recorded in the catalogue without a table.
4. **Rent, electricity, lab fees and marketing are operating costs the manager enters at
   discretion.** This change set does not add an expense table; it records the authority and
   leaves the accounting surface to the phase that builds it (`open-questions.md` 16).
5. **Low-stock warnings are read in the app; staff restock.** No automatic purchase order and
   no supplier notification are implied by the warning.
6. **Notifications and reminders are recorded, not delivered.** `notification` already holds
   what should be sent and to whom; delivery, channel and retry stay out of scope. The same
   answer applies to waitlist alerts and follow-up reminders.
7. **Payroll is out of scope.** Module 8 stays as built. The new visit and allocation rows do
   not change commission arithmetic, and no payroll API work is part of this change set.
8. **Money is per item, and timing is explicit.** A payment is allocated to invoice lines;
   `payment.timing` says whether it was taken before or after the chair. A deposit is patient
   money held before it belongs to a line; it becomes funding only through
   `deposit_allocation`. Refunds are new `Out` rows, never edits.
9. **The day has an operating record.** `visit` holds arrival, reason, path, waiting area and
   status; `visit_wait` holds why the patient is waiting, who owns the fix and when it should
   clear; `chair_readiness` is one preparation check per appointment; `visit_handover` carries
   the reception→assistant and assistant→reception tickets; `visit_staff_change` records a
   mid-visit doctor or assistant change and the incoming person's acceptance.
10. **The chair conversation has four outcomes.** Keep the plan, add work now, do it another
    day, or still considering. They are one `chair_choice` row with four values, not four
    procedure statuses. "Still considering" requires a note and, when it opens a follow-up
    task, the patient's agreement to be contacted.
11. **Scheduling changes are history.** `appointment_change` records reschedules,
    cancellations, late arrivals, chair moves, duration changes and no-shows. A reschedule or
    cancellation releases the old chair; a late patient gets a new time only after someone
    records that capacity was checked. A stale change is refused rather than applied over a
    newer one.
12. **No triggers, and no new named `ck_*` constraints.** Every cross-row rule is in
    `rule-catalogue.md` as the API's specification; single-row rules are unnamed inline
    CHECKs. The 65 named constraints, `constraint-map.ts` and its test are unchanged, so the
    flow change does not move the API's constraint count.

**Superseded, not rewritten.** `Design/user-requirements/*.md` are the original interviews and
stay as written. Where they differ from the published flows — the assistant logging progress,
the receptionist following up, the patient booking — the flows and this decision win. The
workflow docs that describe the old shape are cited here rather than edited.

**Verification.** `db/build.sh` builds 56 tables, 46 views and 127 indexes with
`integrity_check = ok` and zero foreign-key errors. The seed exercises the queue, visit and
invoice balances, deposit balances, follow-up queue, all four choices, both handover kinds,
readiness, appointment changes and the clinical trail. `npm run codegen` regenerates
`db/schema.ts`, and `npm test` in `db/` passes 25 tests across 3 files.

---

## 2026-09-06 — Time handling policy: scheduling is business time, events are UTC

**Was:** `conventions.md` §4 said an Instant is stored as ISO-8601 UTC. The schema and seed,
written earlier, store naive clinic wall time in every column and never mention a timezone.
My first answer was to make everything clinic-local and put the offset on the wire; that kept
the views working but treated scheduling and auditing as one problem.

**Now:** they are two problems with two answers.

| Kind | Type | Stored as |
|---|---|---|
| *when the clinic will see you* | `LocalDate` + `LocalTime` | as written, never converted |
| *when something happened* | `Instant` | UTC |

**Why.** An appointment at 10:00 on 10 September is a fact about the clinic's day — 10:00
whether the patient is in Hanoi or New York — so converting it to anyone's zone changes what
it means. "When did the patient press Book" is the opposite: one moment, observed from
wherever they were, and only UTC keeps ordering and causality straight across clients in
different zones. Storing both the same way forces one of them to be wrong.

The timezone is stored as an IANA name rather than `+07:00`. Vietnam has been UTC+7 for
decades, but the business rule is "the time at the clinic in Vietnam", and the name survives a
change of law where an offset silently would not.

**Consequences**

- `shared/time.ts` carries three branded types and no fourth. `toInstant` refuses an
  offset-bearing string rather than normalising it: if one arrives, some layer is passing
  along a client's clock.
- `instantOfSlot(date, time)` derives an absolute moment for reminders, jobs and calendar
  exports. Derived — the business fact stays the date and the time.
- **Book a slot, not a time.** Where a slot exists the client sends `slotId` and nothing else,
  so the front end does no timezone arithmetic and the API claims an existing row
  transactionally — closing the double-booking race and the timezone one together. No slot
  entity exists yet; see below.

**Migration, staged.** `db/modules/**` is unfrozen for this, by decision, but not in one PR:

1. **This PR** — the policy, and `shared/time.ts` matching it. Stops new code writing the
   wrong shape. No schema change.
2. **Audit columns → UTC.** ✅ Done 2026-09-06. 267 event values across 31 columns and 8 seed
   files shifted −7h; 158 scheduling values untouched, verified value by value against a
   snapshot taken first. `DEFAULT (datetime('now'))` is already UTC and is now correct rather
   than a trap.
3. **`appointment.scheduled_at` → `appointment_date` + `start_time`.** Touches 5 views, 3
   indexes and `v_appt_outside_schedule`. Cheapest now, before Phase B1 builds rule 2 and the
   day sheet on top of it.
4. **A slot entity**, if adopted — a design change to Phase B1 and Phase P, not a migration.

---

## 2026-09-05 — Authentication is scheduled between the clinic app and the patient app

**Was:** real authentication lived in Phase J (Hardening), at the end. The stub —
an `X-Acting-User` header — carried everything until then.

**Now:** auth is revisited **after the first version of the clinic app works, and
before any patient portal UI is built.** In phase terms that is after **C**, before
**P**. Phase J keeps the rest of hardening.

**Why.** The clinic app is internal and its users are known, so a header stub is a
tolerable placeholder there. The patient app is on the public internet, and its
authenticated half shows a person their own treatment record. Shipping that behind
a header anyone can set is not a shortcut, it is a data breach. The two apps have
genuinely different deadlines for the same problem, and pretending otherwise
pushed the harder one to the end of the plan.

This mostly ratifies what the plan already implied: Phase P was always the public
half only, and Phase P2 was always blocked on auth. What changes is that auth stops
being the last thing and becomes a scheduled step with a place in the order.

**Consequences**

- Phase P (public patient app: services, address, contact, booking request) is
  unaffected. It needs no auth and can ship before this work.
- Phase P2 (the authenticated patient portal) stays blocked, now on this step
  rather than on all of Phase J.
- `open-questions.md` #6, the deployment origin, becomes blocking for this step
  rather than for Phase J: first-party cookie versus bearer token follows from it.
- Until then the clinic UI signs in with mock users — real rows from the seed,
  chosen in a dev-only switcher, sent as `X-Acting-User`. It exercises the real
  guard, including the refusals, without a login screen existing yet.

**Tests and docs that moved:** none. No behaviour changed, so no test changed. The
step-6 guard already refuses a Departed or OnLeave staff member and already
declines to register `/api/patient/*`.

---

## 2026-09-05 — `ALLOW_STUB_AUTH` defaults to on outside production

**Was:** the API refused to start unless `ALLOW_STUB_AUTH=true` was set explicitly,
in every environment. `.env.example` documented the variable but nothing loaded
`.env`, so a clean clone could not run `npm run dev` at all.

**Now:** `src/api/.env` is loaded if present (Node's own `process.loadEnvFile`, no
dependency), and an unset `ALLOW_STUB_AUTH` means **on outside production, off in
production**. Set explicitly it still means exactly what it says, and a misspelled
value still reads as off.

**Why.** The accident worth preventing is a production deploy still trusting a
header anyone can set — not a developer running the clinic app on a laptop. The
original rule paid for the same protection with friction on every developer, every
day, and friction that everyone routes around stops being protection.

**Tests:** `src/api/src/config.test.ts` pins the default in both directions, since
it is a security decision rather than a convenience.
