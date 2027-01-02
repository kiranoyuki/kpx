/**
 * The machine-readable source of truth for error wording.
 *
 * `conventions.md` §8: **codes are the contract; messages are presentation.**
 * Rule tests assert `code` and never wording, because wording will change.
 * Every entry carries English and Vietnamese; the error handler sends the one
 * the request's `Accept-Language` asks for (`messageFor`).
 *
 * `Design/rule-catalogue.md` stays the **design document**: its 139 rows and the
 * "needs to look at" column are the specification and the reason each rule
 * exists. It is not machine-synced and no test parses it. A test that scrapes
 * prose Markdown is worse than no test — it fails on formatting and passes on a
 * wrong message.
 *
 * ## Two kinds of entry
 *
 * - **`rule: n`** — one of the 139 numbered rules in `rule-catalogue.md`, ported
 *   into the API. These arrive as their slices land; scheduling's 1, 2, 3, 4, 5, 6
 *   and the appointment-change family 131, 132 and 134 landed with slices S2/S3;
 *   planning's 8 to 14 (7 is derived) with slice S4; the clinical record's
 *   15 to 20 with slices S5.2 to S5.4; billing's 26 to 28 and 30 with slices
 *   S6.2 and S6.3, 21 to 24 with S6.5, and 34
 *   with S6.8 (31 and 33 are derived); visit operations' 90 and 91, and 133
 *   on the cancel path, with slice S7; chair readiness's 97 to 99 with S8.1;
 *   the chair gate's 92 to 94 and the handover's 100 and 101 with S8.3;
 *   the staff change's 102 to 104 with S8.5;
 *   the at-chair choices' 105 to 108 with S9;
 *   deposits' 109 to 114 and payment allocation's 115 to 121 with S10.
 * - **`rule: null`** — a declarative constraint the schema still enforces. These
 *   were never triggers, so they have no rule number. The 67 named `ck_*`
 *   constraints reach here through `constraint-map.ts`.
 */

export interface CatalogueEntry {
  /** Rule number in `Design/rule-catalogue.md`, or null for a schema constraint. */
  rule: number | null
  /** English display text. Never asserted by a test. */
  en: string
  /** Vietnamese display text. Never asserted by a test. */
  vi: string
}

export const CATALOGUE = {
  // ---- Transport and translation (shared/errors) ----------------------------
  CONSTRAINT_VIOLATED: { rule: null, en: 'the data breaks a rule the schema enforces', vi: 'dữ liệu vi phạm một ràng buộc của lược đồ' },
  REFERENCED_ROW_MISSING: { rule: null, en: 'that record refers to something that does not exist', vi: 'bản ghi này tham chiếu tới một mục không tồn tại' },
  DUPLICATE_VALUE: { rule: null, en: 'that value is already in use', vi: 'giá trị này đã được sử dụng' },
  REQUIRED_FIELD_MISSING: { rule: null, en: 'a required field was left empty', vi: 'một trường bắt buộc đang bị bỏ trống' },
  VALIDATION_FAILED: { rule: null, en: 'the request could not be read', vi: 'không đọc được yêu cầu' },
  NOT_FOUND: { rule: null, en: 'no such route', vi: 'không có đường dẫn này' },
  INTERNAL: { rule: null, en: 'internal server error', vi: 'lỗi máy chủ nội bộ' },
  STAFF_AUTH_REQUIRED: { rule: null, en: 'this endpoint is for clinic staff', vi: 'chức năng này chỉ dành cho nhân viên phòng khám' },
  PATIENT_AUTH_REQUIRED: { rule: null, en: 'sign in to view your treatment plans', vi: 'vui lòng đăng nhập để xem dịch vụ điều trị của bạn' },
  /** Slice S14 — the caller is staff, but their role does not work in this part of the clinic (`platform/auth/permissions.ts`) */
  ROLE_NOT_PERMITTED: { rule: null, en: 'your role does not have access to this part of the clinic', vi: 'vai trò của bạn không được truy cập phần này của phòng khám' },

  // ---- Scheduling rules 1-6 (module 3; slice S2) -----------------------------
  /** Rule 1 — `trg_appt_chair_available` */
  CHAIR_NOT_AVAILABLE: { rule: 1, en: 'chair is not Available', vi: 'ghế không ở trạng thái Sẵn sàng' },
  /** Rule 2 — `trg_appt_chair_overlap_ins` */
  CHAIR_DOUBLE_BOOKED: { rule: 2, en: 'chair double-booked: another appointment overlaps this chair', vi: 'trùng lịch ghế: một lịch hẹn khác đã chiếm ghế này trong khoảng thời gian đó' },
  /** Rule 4 — `trg_appt_doctor_bookable` (1/2) */
  DOCTOR_NOT_BOOKABLE: { rule: 4, en: 'doctor is not currently bookable (OnLeave or Departed)', vi: 'bác sĩ hiện không thể nhận lịch (đang nghỉ phép hoặc đã nghỉ việc)' },
  /** Rule 5 — `trg_appt_doctor_bookable` (2/2) */
  ASSISTANT_NOT_BOOKABLE: { rule: 5, en: 'assistant is not currently bookable (OnLeave or Departed)', vi: 'điều dưỡng hiện không thể nhận lịch (đang nghỉ phép hoặc đã nghỉ việc)' },
  /** Rule 6 — `trg_appt_doctor_overlap_ins` */
  DOCTOR_DOUBLE_BOOKED: { rule: 6, en: 'doctor double-booked: another appointment overlaps this doctor', vi: 'trùng lịch bác sĩ: bác sĩ đã có một lịch hẹn khác trong khoảng thời gian đó' },
  /** Rule 3 — `trg_appt_chair_overlap_upd` */
  CHAIR_DOUBLE_BOOKED_ON_RESCHEDULE: { rule: 3, en: 'chair double-booked on reschedule: another appointment overlaps this chair', vi: 'trùng lịch ghế khi dời lịch: một lịch hẹn khác đã chiếm ghế này trong khoảng thời gian đó' },
  /** Rule 131 — appointment change must release the old chair */
  APPOINTMENT_CHAIR_NOT_RELEASED: { rule: 131, en: 'the old chair was not released', vi: 'ghế cũ chưa được giải phóng' },
  /** Rule 132 — the appointment moved since this change was prepared */
  APPOINTMENT_CHANGE_STALE: { rule: 132, en: 'the appointment has moved since this change was prepared', vi: 'lịch hẹn đã thay đổi kể từ khi thao tác này được chuẩn bị' },
  /** Rule 133 — an appointment cannot close while its visit is still open (slice S7) */
  APPOINTMENT_CLOSED_VISIT_OPEN: { rule: 133, en: 'the patient is in the clinic on this appointment; close their visit before cancelling it or marking a no-show', vi: 'bệnh nhân đang có mặt tại phòng khám theo lịch hẹn này; hãy đóng lượt khám trước khi huỷ lịch hoặc đánh dấu không đến' },
  /** Rule 134 — appointment changes are history; there is no edit path */
  APPOINTMENT_CHANGE_APPEND_ONLY: { rule: 134, en: 'appointment changes are history; add a new change instead', vi: 'các thay đổi lịch hẹn là lịch sử; hãy thêm một thay đổi mới thay vì sửa' },
  /** Late arrival promised a new time without the recorded capacity check (open question 14) */
  APPOINTMENT_CAPACITY_NOT_CHECKED: { rule: null, en: 'check reception capacity, and record who checked, before promising a new time', vi: 'hãy kiểm tra khả năng tiếp nhận của lễ tân và ghi lại người đã kiểm tra trước khi hẹn giờ mới' },

  // ---- Treatment planning rules 7-14 (module 4; slice S4) --------------------
  // Rule 7 (`trg_decision_applies`) derives treatment_procedure.status and
  // refuses nothing. Rules 11/12 (append-only decision log) are kept by the
  // API exposing no update or delete route; their codes name the rule, as
  // rule 134's does for appointment changes.
  /** Rule 8 — `trg_decision_chain` (1/3) */
  DECISION_FROM_STATUS_MISMATCH: { rule: 8, en: "from_status does not match the procedure's current status", vi: 'trạng thái ban đầu (from_status) không khớp với trạng thái hiện tại của thủ thuật' },
  /** Rule 9 — `trg_decision_chain` (2/3) */
  DECISION_BEFORE_PREVIOUS: { rule: 9, en: 'decided_at is earlier than the previous decision on this procedure', vi: 'thời điểm quyết định (decided_at) sớm hơn quyết định trước đó của thủ thuật này' },
  /** Rule 10 — `trg_decision_chain` (3/3) */
  DECISION_ILLEGAL_TRANSITION: { rule: 10, en: 'illegal status transition', vi: 'chuyển trạng thái không hợp lệ' },
  /** Rule 11 — `trg_decision_no_delete`: no delete route exists */
  DECISION_APPEND_ONLY_NO_DELETE: { rule: 11, en: 'procedure_decision is append-only: it cannot be deleted', vi: 'nhật ký quyết định (procedure_decision) chỉ được thêm: không thể xoá' },
  /** Rule 12 — `trg_decision_no_update`: no update route exists */
  DECISION_APPEND_ONLY_NO_UPDATE: { rule: 12, en: 'procedure_decision is append-only: it cannot be updated', vi: 'nhật ký quyết định (procedure_decision) chỉ được thêm: không thể sửa' },
  /** Rule 13 — `trg_proc_material_required` (1/2) */
  PROC_MATERIAL_REQUIRED: { rule: 13, en: 'this service requires a material choice', vi: 'dịch vụ này bắt buộc chọn vật liệu' },
  /** Rule 14 — `trg_proc_material_required` (2/2) */
  PROC_MATERIAL_WRONG_CATEGORY: { rule: 14, en: 'material does not belong to this service category', vi: 'vật liệu không thuộc nhóm dịch vụ này' },

  // ---- Clinical record rules 15-20 (module 5; slice S5) ----------------------
  // Rule 15 (append-only findings) is kept by the API exposing no delete route;
  // a wrong finding is marked EnteredInError instead.
  /** Rule 15 — `trg_cond_no_delete`: no delete route exists */
  FINDING_APPEND_ONLY_NO_DELETE: { rule: 15, en: 'tooth_condition is append-only: mark it EnteredInError instead', vi: 'tình trạng răng (tooth_condition) chỉ được thêm: hãy đánh dấu Ghi nhầm thay vì xoá' },
  /** Rule 16 — `trg_cond_surfaces_valid` */
  FINDING_SURFACES_INVALID: { rule: 16, en: "surfaces are not a canonical subset of this tooth's valid surfaces", vi: 'các mặt răng không phải là tập con theo thứ tự chuẩn của các mặt hợp lệ của răng này' },
  /** Rule 17 — `trg_ptooth_condition_same_patient` (1/2) */
  FINDING_OTHER_PATIENT: { rule: 17, en: 'that finding belongs to a different patient', vi: 'tình trạng đó thuộc về một bệnh nhân khác' },
  /** Rule 18 — `trg_ptooth_condition_same_patient` (2/2) */
  FINDING_OTHER_TOOTH: { rule: 18, en: 'that finding is on a different tooth', vi: 'tình trạng đó nằm trên một răng khác' },
  /** Rule 19 — `trg_ptooth_surfaces_valid` */
  PROC_TOOTH_SURFACES_INVALID: { rule: 19, en: "surfaces are not a canonical subset of this tooth's valid surfaces", vi: 'các mặt răng không phải là tập con theo thứ tự chuẩn của các mặt hợp lệ của răng này' },
  /** Rule 20 — `trg_session_needs_accepted` */
  SESSION_NEEDS_ACCEPTED: { rule: 20, en: 'cannot open a session on a procedure that is not at least Accepted', vi: 'không thể mở buổi điều trị cho thủ thuật chưa được chấp nhận' },
  /** A procedure's teeth change only while it is planned work (clinical/domain/tooth-links.ts) */
  PROC_TOOTH_PROCEDURE_CLOSED: { rule: null, en: 'that procedure is no longer planned work (Completed, Declined or Skipped)', vi: 'thủ thuật đó không còn là công việc dự kiến (đã Hoàn tất, Đã từ chối hoặc Bỏ qua)' },
  /** ...and only while its plan is open */
  PROC_TOOTH_PLAN_CLOSED: { rule: null, en: "that procedure's plan is Completed or Cancelled", vi: 'kế hoạch của thủ thuật đó đã Hoàn tất hoặc Đã huỷ' },
  /** Once work has started at the chair, the teeth it is done on are part of the record */
  PROC_TOOTH_WORK_STARTED: { rule: null, en: 'work on this procedure has started; its teeth are part of the record', vi: 'thủ thuật này đã bắt đầu thực hiện; các răng của nó đã thuộc về hồ sơ' },

  // ---- Billing rules 21-34 (module 6; slice S6) -------------------------------
  // 25, 29, 31, 32 and 33 are derived values: no refusal, so no code.
  /** Rule 21 — `trg_invoice_issue_validates` (1/4) */
  INVOICE_NO_LINES: { rule: 21, en: 'an invoice with no lines cannot be issued', vi: 'không thể phát hành hoá đơn chưa có dòng nào' },
  /** Rule 22 — `trg_invoice_issue_validates` (2/4) */
  DISCOUNT_MISMATCH: { rule: 22, en: 'the discount does not match what the voucher or approved discount gives today', vi: 'khoản giảm giá không khớp với mức mà phiếu giảm giá hoặc giảm giá đã duyệt cho hôm nay' },
  /** Rule 23 — `trg_invoice_issue_validates` (3/4) */
  PROMOTION_NOT_REDEEMABLE: { rule: 23, en: 'that voucher cannot be used today: inactive, out of its dates, or used up', vi: 'không thể dùng phiếu giảm giá đó hôm nay: chưa kích hoạt, ngoài thời hạn hoặc đã hết lượt' },
  /** Rule 24 — `trg_invoice_issue_validates` (4/4) */
  DISCOUNT_NEEDS_SOURCE: { rule: 24, en: 'a discount needs a source: a voucher or an approved discount', vi: 'giảm giá cần có nguồn: một phiếu giảm giá hoặc một giảm giá đã duyệt' },
  /** Rule 34 — `trg_refund_needs_determination` */
  REFUND_NEEDS_CREDIT: { rule: 34, en: 'a refund requires a credit line on this invoice', vi: 'chỉ được hoàn tiền khi hoá đơn này có dòng ghi giảm' },
  /** Rule 26 — `trg_line_billable_source` (1/3) */
  LINE_SESSION_NOT_COMPLETED: { rule: 26, en: 'only a Completed session may be billed', vi: 'chỉ buổi điều trị đã Hoàn tất mới được tính tiền' },
  /** Rule 27 — `trg_line_billable_source` (2/3) */
  LINE_PROCEDURE_NOT_BILLABLE: { rule: 27, en: 'a Declined or Proposed procedure can never be billed', vi: 'thủ thuật Đã từ chối hoặc mới Đề xuất không bao giờ được tính tiền' },
  /** Rule 28 — `trg_line_billable_source` (3/3) */
  LINE_FREE_REWORK: { rule: 28, en: 'free rework is non-billable: it exists because the clinic was at fault', vi: 'làm lại miễn phí không được tính tiền: việc này phát sinh do lỗi của phòng khám' },
  /** Rule 30 — `trg_line_immutable_once_issued` */
  LINE_IMMUTABLE_ONCE_ISSUED: { rule: 30, en: 'invoice lines are immutable once the invoice leaves Draft', vi: 'các dòng hoá đơn không thể thay đổi khi hoá đơn không còn là Nháp' },
  /** One draft per plan at a time (billing/open-invoice.ts) */
  INVOICE_DRAFT_EXISTS: { rule: null, en: 'this plan already has a draft invoice; add to it or issue it first', vi: 'kế hoạch này đã có một hoá đơn nháp; hãy thêm vào hoá đơn đó hoặc phát hành nó trước' },
  /** Lines are added, and an invoice issued, only while it is a draft */
  INVOICE_NOT_DRAFT: { rule: null, en: 'this invoice has already been issued', vi: 'hoá đơn này đã được phát hành' },
  /** A draft is not yet an invoice, and a voided one is closed: neither takes payment */
  INVOICE_NOT_PAYABLE: { rule: null, en: 'only an issued invoice can take a payment', vi: 'chỉ hoá đơn đã phát hành mới nhận thanh toán' },
  /** A payment may not exceed the balance still due */
  PAYMENT_EXCEEDS_BALANCE: { rule: null, en: 'that is more than the balance still due on this invoice', vi: 'số tiền đó lớn hơn số còn phải trả của hoá đơn này' },
  /** The desk sends the total it showed; it is another by now (billing/settle-work.ts) */
  BILL_TOTAL_CHANGED: { rule: null, en: 'the amount to invoice has changed since it was shown; check the new amount and try again', vi: 'số tiền cần lập hoá đơn đã thay đổi so với lúc hiển thị; hãy xem lại số tiền mới rồi thử lại' },
  /** A draft's lines are taken off, not credited */
  INVOICE_NOT_ISSUED: { rule: null, en: 'only an issued invoice is credited; take a line off a draft instead', vi: 'chỉ ghi giảm trên hoá đơn đã phát hành; với hoá đơn nháp, hãy bỏ dòng đó ra' },
  /** A credit line is not itself credited */
  LINE_NOT_CREDITABLE: { rule: null, en: 'that line is a credit; only a charge can be credited', vi: 'dòng đó là dòng ghi giảm; chỉ dòng tính tiền mới được ghi giảm' },
  /** A charge is credited once */
  LINE_ALREADY_CREDITED: { rule: null, en: 'that line has already been credited', vi: 'dòng đó đã được ghi giảm' },
  /** Never refund more than the patient paid beyond the invoice total */
  REFUND_EXCEEDS_OWED: { rule: null, en: 'that is more than the patient is owed on this invoice', vi: 'số tiền đó lớn hơn số phòng khám còn nợ bệnh nhân trên hoá đơn này' },
  /** No promotion has the voucher code entered */
  PROMOTION_NOT_FOUND: { rule: null, en: 'no voucher has that code', vi: 'không có phiếu giảm giá nào mang mã đó' },
  /** A money-changing request must carry a key, so a repeat is not done twice (conventions §7) */
  IDEMPOTENCY_KEY_REQUIRED: { rule: null, en: 'send an Idempotency-Key header with this request', vi: 'hãy gửi kèm tiêu đề Idempotency-Key với yêu cầu này' },
  /** The key was already used for a different request */
  IDEMPOTENCY_KEY_REUSED: { rule: null, en: 'that Idempotency-Key was already used for a different request', vi: 'Idempotency-Key đó đã được dùng cho một yêu cầu khác' },
  /** A line bills work on the invoice's own plan */
  LINE_OTHER_PLAN: { rule: null, en: "that work belongs to a different treatment plan from this invoice's", vi: 'công việc đó thuộc một dịch vụ điều trị khác với hoá đơn này' },
  /** Work is billed once */
  LINE_ALREADY_BILLED: { rule: null, en: 'that work is already on an invoice', vi: 'công việc đó đã có trên một hoá đơn' },
  /** No price in force for the service and material on the billing date */
  LINE_PRICE_NOT_SET: { rule: null, en: 'that service has no price in force; set one in the price list first', vi: 'dịch vụ đó chưa có giá đang áp dụng; hãy đặt giá trong bảng giá trước' },
  /** A price counts from a day that has not passed: what was charged before was right at the time */
  PRICE_DATE_PAST: { rule: null, en: 'a price can only start today or later', vi: 'giá chỉ áp dụng được từ hôm nay trở đi' },
  /** Only a price that has not started can be taken back; one that counts is followed by another */
  PRICE_IN_FORCE: { rule: null, en: 'that price already counts; set a new one instead', vi: 'giá này đã áp dụng; hãy đặt giá mới' },
  /** The pricing basis counts teeth or surfaces and none are linked */
  LINE_QUANTITY_UNKNOWN: { rule: null, en: 'that service is priced per tooth or surface, and the procedure has none linked', vi: 'dịch vụ đó tính giá theo răng hoặc theo mặt răng, nhưng thủ thuật chưa gắn răng nào' },
  /** A session numbered past the procedure's planned sessions has no share of the price */
  LINE_SESSION_BEYOND_PLAN: { rule: null, en: 'that session is beyond the planned sessions, so it has no price', vi: 'buổi điều trị đó vượt quá số buổi dự kiến nên không có giá' },
  /** A finding already marked EnteredInError cannot be marked again, or treated */
  FINDING_ENTERED_IN_ERROR: { rule: null, en: 'that finding was entered in error and is no longer on the record', vi: 'tình trạng đó đã bị đánh dấu ghi nhầm và không còn trong hồ sơ' },
  /** Only what is on the tooth now can be corrected; a replaced line is history */
  FINDING_NOT_CURRENT: { rule: null, en: 'that finding has been treated, replaced or marked as a mistake; look at the chart again', vi: 'tình trạng đó đã được xử lý, đã thay bằng dòng mới hoặc đã bị đánh dấu ghi nhầm; hãy xem lại sơ đồ răng' },
  /** A clinical record is only read once the patient has a later one */
  RECORD_NOT_IN_USE: { rule: null, en: 'the patient has a newer clinical record, so this one can only be read; look at the page again', vi: 'bệnh nhân đã có hồ sơ lâm sàng mới hơn nên hồ sơ này chỉ còn để xem; hãy xem lại trang' },
  /** What a file holds decides, not its name */
  PICTURE_NOT_A_PICTURE: { rule: null, en: 'KPX only takes pictures: JPG, PNG, WebP or HEIC', vi: 'KPX chỉ nhận ảnh: JPG, PNG, WebP hoặc HEIC' },
  PICTURE_TOO_LARGE: { rule: null, en: 'a picture can be 25 MB at most', vi: 'mỗi ảnh tối đa 25 MB' },
  PICTURE_TAKEN_LATER: { rule: null, en: 'a picture cannot have been taken after today', vi: 'ngày chụp không thể sau hôm nay' },
  /** What was corrected or marked as a mistake is history */
  PICTURE_NOT_CURRENT: { rule: null, en: 'that picture has been corrected or marked as a mistake; look at the page again', vi: 'hình ảnh đó đã được sửa hoặc đã bị đánh dấu ghi nhầm; hãy xem lại trang' },
  PICTURE_UNCHANGED: { rule: null, en: 'nothing was changed', vi: 'chưa có gì thay đổi' },
  /** A plan's work treats what was found on the record it was made in */
  FINDING_OTHER_RECORD: { rule: null, en: 'that finding is on another clinical record than this plan', vi: 'tình trạng đó nằm ở hồ sơ lâm sàng khác với kế hoạch này' },
  /** A condition still open on a tooth is one line */
  FINDING_ALREADY_ON_TOOTH: { rule: null, en: 'that tooth already has this condition; correct that entry instead', vi: 'răng này đã có tình trạng đó; hãy sửa dòng đó thay vì ghi thêm một dòng trùng' },
  /** A correction says something else than the entry does */
  FINDING_UNCHANGED: { rule: null, en: 'nothing was changed', vi: 'chưa có gì thay đổi' },
  /** A service done on a jaw or a sextant says which one */
  PROC_AREA_REQUIRED: { rule: null, en: 'choose where this service is done', vi: 'hãy chọn vị trí làm dịch vụ này' },
  PROC_AREA_INVALID: { rule: null, en: 'this service is not done there', vi: 'dịch vụ này không làm ở vị trí đó' },
  /** Only a service counted in pieces has a quantity */
  PROC_QUANTITY_INVALID: { rule: null, en: 'this service has no quantity', vi: 'dịch vụ này không tính theo số lượng' },
  /** Moving an item follows a corrected finding, and none of its findings was corrected */
  PROC_TOOTH_UP_TO_DATE: { rule: null, en: 'this item is already for the condition as it is recorded', vi: 'dịch vụ này đã đúng với tình trạng đang ghi' },
  /** Only a Scheduled (open) session can be completed */
  SESSION_NOT_OPEN: { rule: null, en: 'that session is already closed', vi: 'buổi điều trị đó đã đóng' },
  /** One open session per procedure: complete the open one before starting another */
  SESSION_ALREADY_OPEN: { rule: null, en: 'this procedure already has an open session; complete it first', vi: 'thủ thuật này đang có một buổi điều trị mở; hãy hoàn tất buổi đó trước' },
  /** The screen says how many sessions it saw done; it is another number by now (clinical/record-session.ts) */
  SESSION_ALREADY_RECORDED: { rule: null, en: 'this session has been saved already; look at what is recorded now', vi: 'buổi này đã được lưu rồi; hãy xem lại nội dung đã ghi' },

  // ---- Visit operations rules 90-96 (module 12; slice S7) -------------------
  /** Rule 90 — a booked visit must be for the person the appointment is for */
  VISIT_APPOINTMENT_OTHER_PERSON: { rule: 90, en: 'that appointment belongs to a different person', vi: 'lịch hẹn này thuộc về một người khác' },
  /** Rule 91 — a cancelled or no-show appointment cannot be attended */
  VISIT_APPOINTMENT_NOT_ATTENDABLE: { rule: 91, en: 'that appointment was cancelled or marked no-show', vi: 'lịch hẹn này đã bị huỷ hoặc được đánh dấu là không đến' },
  /** A person is on one open queue at a time (`uq_visit_open_person`) */
  VISIT_ALREADY_OPEN: { rule: null, en: 'this person already has an open visit; they are on the queue', vi: 'người này đang có một lượt khám chưa đóng; họ đã có trên hàng chờ' },
  /** An appointment is attended by one visit (`visit.appointment_id` is unique) */
  VISIT_APPOINTMENT_ALREADY_USED: { rule: null, en: 'a visit has already been opened for that appointment', vi: 'lịch hẹn này đã được mở lượt khám' },
  /** A wait belongs to a visit that is still open (slice S7.3) */
  VISIT_NOT_OPEN: { rule: null, en: 'that visit is closed; nobody is waiting on it', vi: 'lượt khám này đã đóng; không còn ai chờ trong lượt này' },
  /** A wait is cleared once; the first resolution stands (slice S7.3) */
  VISIT_WAIT_ALREADY_RESOLVED: { rule: null, en: 'that wait has already been resolved', vi: 'lý do chờ này đã được giải quyết' },

  /** Rule 92 — a booked visit goes into the chair only when its chair check is Ready */
  VISIT_CHAIR_NOT_READY: { rule: 92, en: 'the chair is not ready for this appointment', vi: 'ghế chưa sẵn sàng cho lịch hẹn này' },
  /** Rule 93 — someone at the chair must have accepted the patient */
  VISIT_TO_CHAIR_NOT_ACCEPTED: { rule: 93, en: 'the chair handover has not been accepted', vi: 'việc bàn giao bệnh nhân lên ghế chưa được chấp nhận' },
  /** Rule 94 — a new issue is assessed by a doctor before the chair */
  VISIT_NEW_ISSUE_NOT_ASSESSED: { rule: 94, en: 'the new issue has not been assessed by a doctor', vi: 'vấn đề mới chưa được bác sĩ đánh giá' },
  /** Only a visit still waiting can be sent to the chair (slice S8.3) */
  VISIT_NOT_WAITING: { rule: null, en: 'that patient is already in the chair or past it', vi: 'bệnh nhân này đã lên ghế hoặc đã qua bước đó' },
  /** A new issue is assessed by someone still working here (slice S8.3) */
  ASSESSOR_NOT_DOCTOR: { rule: null, en: 'the assessment must be owned by someone who is working now', vi: 'việc đánh giá phải do một người đang làm việc phụ trách' },

  // ---- Closing the visit, rules 95-96 (module 12; slice S11) ----------------
  /** Rule 95 — nothing still waiting, and the desk has accepted the chair's handover */
  VISIT_CLOSE_BLOCKED: { rule: 95, en: 'the visit still has an open blocker or an unaccepted desk handover', vi: 'lượt khám vẫn còn việc đang chờ hoặc phiếu bàn giao về quầy chưa được nhận' },
  /** Rule 96 — money still owed needs someone owning its collection */
  VISIT_CLOSE_BALANCE: { rule: 96, en: 'the visit still has an unpaid balance and no agreed follow-up', vi: 'lượt khám vẫn còn số dư chưa thanh toán và chưa có việc theo dõi đã thống nhất' },
  /** Only a patient still in the chair is handed back to the desk (slice S11) */
  VISIT_NOT_IN_CHAIR: { rule: null, en: 'that patient is not in the chair', vi: 'bệnh nhân này không ở trên ghế' },
  /** A visit closes from checkout, once the patient has left the chair (slice S11) */
  VISIT_NOT_AT_CHECKOUT: { rule: null, en: 'the patient has not left the chair yet', vi: 'bệnh nhân chưa rời ghế' },

  // ---- Follow-up rules 122-126 (module 12; slice S12) ------------------------
  /** Rule 122 — a closed task takes no more attempts */
  FOLLOW_UP_TASK_CLOSED: { rule: 122, en: 'that follow-up task is already closed', vi: 'việc theo dõi này đã đóng' },
  /** Rule 123 — a task does not close while its next attempt is still scheduled */
  FOLLOW_UP_NEXT_ATTEMPT_PENDING: { rule: 123, en: 'the next attempt is still scheduled; complete or cancel it first', vi: 'lần liên hệ tiếp theo vẫn đang được lên lịch; hãy hoàn tất hoặc huỷ nó trước' },
  /** Rule 124 — a task on a visit is for that visit's patient */
  FOLLOW_UP_PATIENT_MISMATCH: { rule: 124, en: 'that task belongs to a different patient than the visit', vi: 'việc này thuộc về một bệnh nhân khác với lượt khám' },
  /** Rule 125 — a task is owned by someone working now */
  FOLLOW_UP_OWNER_NOT_ACTIVE: { rule: 125, en: 'the task owner is not currently working', vi: 'người phụ trách việc này hiện không làm việc' },
  /** Rule 126 — a still-considering task follows a recorded still-considering choice */
  FOLLOW_UP_CONSIDERING_NO_CHOICE: { rule: 126, en: "record the patient's still-considering choice before opening the task", vi: 'hãy ghi nhận lựa chọn còn cân nhắc của bệnh nhân trước khi mở việc' },
  /** The next attempt is planned for later than now (`contact_attempt` CHECK) */
  FOLLOW_UP_NEXT_ATTEMPT_PAST: { rule: null, en: 'the next attempt must be later than now', vi: 'lần liên hệ tiếp theo phải sau thời điểm hiện tại' },
  /** A task already started is not started again (slice S12) */
  FOLLOW_UP_ALREADY_IN_PROGRESS: { rule: null, en: 'that task is already in progress', vi: 'việc này đang được thực hiện' },

  // ---- Chair readiness rules 97-99 (module 12; slice S8.1) ------------------
  /** Rule 97 — the readiness check is for the appointment's own chair */
  READINESS_CHAIR_MISMATCH: { rule: 97, en: 'the readiness check is for a different chair than the appointment', vi: 'việc kiểm tra sẵn sàng đang dành cho một ghế khác với ghế của lịch hẹn' },
  /** Rule 98 — a cancelled or no-show appointment has no chair to prepare */
  READINESS_APPOINTMENT_CLOSED: { rule: 98, en: 'that appointment is cancelled or no-show', vi: 'lịch hẹn này đã bị huỷ hoặc được đánh dấu là không đến' },
  /** Rule 99 — whoever owns a blocker must be working now */
  READINESS_OWNER_NOT_ACTIVE: { rule: 99, en: 'the blocker owner is not currently working', vi: 'người phụ trách xử lý vướng mắc hiện không làm việc' },

  // ---- Handover rules 100-101 (module 12; slice S8.3) -----------------------
  /** Rule 100 — not enforced since 2026-12-22: a role is bookkeeping, so nobody is refused by it */
  HANDOVER_ROLE_MISMATCH: { rule: 100, en: 'that user does not hold the role this handover was sent to', vi: 'người dùng này không giữ vai trò mà việc bàn giao được gửi tới' },
  /** Rule 101 — a declined ticket stays declined; raise a new one */
  HANDOVER_DECLINED_FINAL: { rule: 101, en: 'a declined handover cannot be re-opened; raise a new ticket', vi: 'phiếu bàn giao đã bị từ chối không thể mở lại; hãy tạo phiếu mới' },
  /** A ticket to a named person is theirs to answer (slice S8.3) */
  /** Nobody accepts their own handover (`accepted_by <> from_user_id`) */
  /** Only a Pending ticket can be answered (slice S8.3) */
  HANDOVER_NOT_PENDING: { rule: null, en: 'that handover has already been answered', vi: 'phiếu bàn giao này đã được trả lời' },
  /** One pending ticket per visit and kind (`uq_handover_pending`) */
  HANDOVER_ALREADY_PENDING: { rule: null, en: 'this patient already has a handover waiting for an answer', vi: 'bệnh nhân này đã có một phiếu bàn giao đang chờ trả lời' },

  // ---- Staff change rules 102-104 (module 12; slice S8.5) -------------------
  /** Rule 102 — not enforced since 2026-12-22, for the same reason as rule 100 */
  STAFF_CHANGE_ROLE_MISMATCH: { rule: 102, en: 'that staff member does not hold the role being handed over', vi: 'nhân viên này không giữ vai trò đang được bàn giao' },
  /** Rule 103 — the incoming person is working now */
  STAFF_CHANGE_INCOMING_NOT_BOOKABLE: { rule: 103, en: 'the incoming staff member is not currently bookable', vi: 'nhân viên nhận bàn giao hiện không thể nhận lịch' },
  /** Rule 104 — a closed visit has nobody left to hand over */
  STAFF_CHANGE_VISIT_CLOSED: { rule: 104, en: 'the visit is already closed', vi: 'lượt khám đã đóng' },
  /** Nobody hands over to themselves (`from_staff_id <> to_staff_id`) */
  STAFF_CHANGE_SAME_PERSON: { rule: null, en: 'the incoming person must be someone else', vi: 'người nhận bàn giao phải là người khác' },
  /** One pending change per visit and role (`uq_staff_change_pending`) */
  STAFF_CHANGE_ALREADY_PENDING: { rule: null, en: 'a change for this role is already waiting for an answer', vi: 'đã có một yêu cầu đổi người cho vai trò này đang chờ trả lời' },
  /** Only the person taking over answers (slice S8.5) */
  /** A change is answered once (slice S8.5) */
  STAFF_CHANGE_NOT_PENDING: { rule: null, en: 'that change has already been answered', vi: 'yêu cầu đổi người này đã được trả lời' },

  // ---- At-chair choice rules 105-108 (module 12; slice S9) ------------------
  /** Rule 105 — the choice is about this patient's own work */
  CHOICE_PROCEDURE_OTHER_PATIENT: { rule: 105, en: 'that procedure belongs to a different patient', vi: 'thủ thuật này thuộc về bệnh nhân khác' },
  /** Rule 106 — and links this patient's own follow-up */
  CHOICE_TASK_OTHER_PATIENT: { rule: 106, en: 'that follow-up task belongs to a different patient', vi: 'việc theo dõi này thuộc về bệnh nhân khác' },
  /** Rule 107 — choices are made while the patient is still here */
  CHOICE_VISIT_CLOSED: { rule: 107, en: 'the visit is already closed', vi: 'lượt khám đã đóng' },
  /** Rule 108 — deferred today, so not billed today (enforced on the add-line path) */
  CHOICE_FUTURE_WORK_BILLED_TODAY: { rule: 108, en: 'work the patient deferred cannot be charged today', vi: 'công việc bệnh nhân đã hẹn ngày khác không thể tính tiền hôm nay' },
  /** A field this choice does not carry (`chair_choice` CHECKs, `1201:368–386`) */
  CHOICE_FIELD_NOT_ALLOWED: { rule: null, en: 'this choice does not take that field', vi: 'lựa chọn này không có trường đó' },

  // ---- Deposit rules 109-114 (module 12; slice S10) ---------------------------
  /** Rule 109 — a deposit applies only what it still holds */
  DEPOSIT_ALLOCATION_EXCEEDS_BALANCE: { rule: 109, en: 'the deposit does not have enough left for this allocation', vi: 'tiền cọc không còn đủ để áp dụng khoản này' },
  /** Rule 110 — a refund returns only what the deposit still holds */
  DEPOSIT_REFUND_EXCEEDS_BALANCE: { rule: 110, en: 'the refund is larger than the deposit balance', vi: 'số tiền hoàn lớn hơn số dư tiền cọc' },
  /** Rule 111 — a deposit pays only its own patient's lines */
  DEPOSIT_LINE_OTHER_PATIENT: { rule: 111, en: 'that invoice line belongs to a different patient', vi: 'dòng hoá đơn này thuộc về bệnh nhân khác' },
  /** Rule 112 — a deposit is held against its own patient's plan */
  DEPOSIT_PLAN_OTHER_PATIENT: { rule: 112, en: 'that treatment plan belongs to a different patient', vi: 'dịch vụ điều trị này thuộc về bệnh nhân khác' },
  /** Rule 113 — a refund points at the money received */
  DEPOSIT_REFUND_NOT_ORIGINAL: { rule: 113, en: 'a refund must point at the original deposit, not at another refund', vi: 'khoản hoàn phải gắn với khoản cọc gốc, không gắn với một khoản hoàn khác' },
  /** Rule 114 — a line is never funded beyond what it is owed */
  DEPOSIT_ALLOCATION_EXCEEDS_LINE: { rule: 114, en: 'the line is already settled; the deposit cannot be applied to it', vi: 'dòng này đã được thanh toán đủ; không thể áp dụng tiền cọc' },

  // ---- Payment allocation rules 115-121 (module 12; slice S10) ---------------
  /** Rule 115 — a payment settles no more than it is */
  PAYMENT_ALLOCATION_EXCEEDS_PAYMENT: { rule: 115, en: 'the allocations add up to more than the payment', vi: 'tổng các khoản phân bổ lớn hơn số tiền thanh toán' },
  /** Rule 116 — a line is never funded beyond what it is owed */
  PAYMENT_ALLOCATION_EXCEEDS_LINE: { rule: 116, en: 'the line is already settled; the payment cannot be applied to it', vi: 'dòng này đã được thanh toán đủ; không thể áp dụng khoản thanh toán' },
  /** Rule 117 — a payment settles its own invoice's lines */
  PAYMENT_LINE_OTHER_INVOICE: { rule: 117, en: 'that line is on a different invoice', vi: 'dòng này thuộc một hoá đơn khác' },
  /** Rule 118 — a refund reverses money, it settles nothing */
  REFUND_NOT_ALLOCATABLE: { rule: 118, en: 'a refund is not applied to a line; it reverses money already received', vi: 'khoản hoàn tiền không áp dụng cho dòng; nó hoàn lại tiền đã thu' },
  /** Rule 119 — a payment settles its own visit's charges */
  PAYMENT_VISIT_MISMATCH: { rule: 119, en: 'the payment is linked to a different visit than the lines it settles', vi: 'khoản thanh toán gắn với lượt khám khác với các dòng nó thanh toán' },
  /** Rule 120 — before the chair is for work not yet done, after for work done */
  PAYMENT_TIMING_MISMATCH: { rule: 120, en: 'the payment timing does not match when the chair work happened', vi: 'thời điểm thu tiền không khớp với lúc làm việc tại ghế' },
  /** Rule 121 — money in says whether it was taken before or after the chair */
  PAYMENT_TIMING_REQUIRED: { rule: 121, en: 'record whether the money was taken before or after the chair', vi: 'ghi rõ tiền được thu trước hay sau khi lên ghế' },

  // ---- Clinical audit trail rules 127-130 (module 12; slice S13) -------------
  /** Rule 127 — every clinical write commits its trail row; kept by the write path, proved by `clinical-trail.api.test.ts` */
  CLINICAL_ENTRY_LOG_REQUIRED: { rule: 127, en: 'clinical data entered by another user needs an audit entry', vi: 'dữ liệu lâm sàng do người khác nhập cần có một dòng nhật ký' },
  /** Rule 128 — a trail row names the patient its record belongs to */
  CLINICAL_LOG_ENTITY_OTHER_PATIENT: { rule: 128, en: 'that clinical record belongs to a different patient', vi: 'hồ sơ lâm sàng này thuộc về bệnh nhân khác' },
  /** Rule 129 — append-only: no update or delete route exists for the trail */
  CLINICAL_LOG_APPEND_ONLY: { rule: 129, en: 'the clinical audit trail is append-only', vi: 'nhật ký lâm sàng chỉ được ghi thêm, không được sửa hay xoá' },
  /** Rule 130 — the typist never becomes the performer */
  CLINICAL_PERFORMER_IMMUTABLE: { rule: 130, en: 'the treating clinician is a clinical fact, not a data-entry field', vi: 'bác sĩ điều trị là dữ kiện lâm sàng, không phải trường nhập liệu' },
  /** A correction says why (`clinical_entry_log` CHECK: Corrected needs a reason) */
  CLINICAL_CORRECTION_NEEDS_REASON: { rule: null, en: 'say why the record is being corrected', vi: 'hãy ghi rõ lý do sửa hồ sơ' },
  /** A correction changes something */
  CLINICAL_CORRECTION_EMPTY: { rule: null, en: 'the correction does not change anything', vi: 'nội dung sửa không thay đổi gì' },
  /** Only a completed session's record is corrected; an open one is completed instead */
  SESSION_NOT_COMPLETED: { rule: null, en: 'only a completed session can be corrected; complete it instead', vi: 'chỉ buổi điều trị đã hoàn tất mới được sửa; hãy hoàn tất buổi này' },

  // ---- Inventory rules 35-42 (module 7; slice S15) ---------------------------
  /** Rule 35 — `openBatch` is the one batch writer; a Restocked movement fills it */
  BATCH_STARTS_EMPTY: { rule: 35, en: 'a new batch starts with quantity_remaining = 0; record a Restocked log to fill it', vi: 'lô hàng mới bắt đầu với số còn lại bằng 0; hãy ghi một lần nhập kho để làm đầy lô' },
  /** Rule 37 — a movement's lot belongs to its item */
  LOG_BATCH_WRONG_ITEM: { rule: 37, en: 'that batch belongs to a different item', vi: 'lô hàng này thuộc về một vật tư khác' },
  /** Rule 38 — the on-hand snapshot chain; refused when on-hand has drifted from the lots */
  LOG_QUANTITY_CHAIN: { rule: 38, en: 'quantity_after does not match quantity_on_hand + quantity_delta', vi: 'số lượng sau không khớp với tồn kho cộng số thay đổi' },
  /** Rule 39 — `trg_log_fefo`; the predicate is `domain/stock.ts` `fefoBlocker` */
  FEFO_OLDER_LOT_OPEN: { rule: 39, en: 'an older unexpired lot still has stock: FEFO requires opening that one first', vi: 'một lô cũ hơn còn hạn vẫn còn hàng: theo FEFO phải dùng lô đó trước' },
  /** Rule 40 — `trg_log_no_expired_consumption` */
  LOT_EXPIRED: { rule: 40, en: 'that lot has expired: it must be written off, not used', vi: 'lô này đã hết hạn: phải xuất huỷ, không được sử dụng' },
  /** Rule 41 — checked on the one movement writer, `recordMovement` */
  PROCEDURE_NOT_STARTED: { rule: 41, en: 'that procedure has not started: it cannot have consumed anything', vi: 'thủ thuật này chưa bắt đầu: không thể đã tiêu hao vật tư' },
  /** Rule 42 — kept by structure: no code updates `inventory_log`, so the link set at rule 41 never changes */
  LOG_PROCEDURE_LINK_FIXED: { rule: 42, en: 'a movement names its procedure when it is recorded; the link is not changed afterwards', vi: 'một lần xuất kho ghi thủ thuật ngay khi ghi nhận; liên kết này không được thay đổi sau đó' },
  /** FEFO found nothing to pick: every lot is empty or expired */
  NO_USABLE_LOT: { rule: null, en: 'no lot of this item is in date and in stock', vi: 'không có lô nào của vật tư này còn hạn và còn hàng' },
  /** Only a lot past its date is written off as expired */
  LOT_NOT_EXPIRED: { rule: null, en: 'that lot is still in date: use it, do not write it off', vi: 'lô này vẫn còn hạn: hãy sử dụng, không xuất huỷ' },
  /** Nothing left to write off */
  LOT_EMPTY: { rule: null, en: 'that lot holds nothing', vi: 'lô này không còn gì' },
  /** A lot cannot give more than it holds */
  STOCK_INSUFFICIENT: { rule: null, en: 'that lot does not hold that many', vi: 'lô hàng này không còn đủ số lượng đó' },
  /** One row per lot number printed on the box (`UNIQUE (inventory_item_id, lot_number)`) */
  BATCH_LOT_DUPLICATE: { rule: null, en: 'that lot number has already been received for this item', vi: 'số lô này đã được nhập cho vật tư này' },
  /** `inventory_item.name` is unique; compared without case or spacing */
  ITEM_NAME_TAKEN: { rule: null, en: 'the stock list already has an item with this name', vi: 'kho đã có vật tư tên này' },

  // ---- The clinic's services and their groups ("Bảng giá") --------------------
  /** `service_category.code` is unique, stopped services included */
  SERVICE_CODE_TAKEN: { rule: null, en: 'another service already has this number', vi: 'mã này đã có dịch vụ khác dùng' },
  /** A service that has a number keeps one */
  SERVICE_CODE_REQUIRED: { rule: null, en: 'a service needs its number', vi: 'dịch vụ phải có mã' },
  /** What a patient has was planned, and may be priced, by how it is counted */
  SERVICE_CHARGE_LOCKED: { rule: null, en: 'a patient already has this service, so how it is charged cannot change', vi: 'bệnh nhân đã có dịch vụ này nên không đổi cách tính được' },
  /** One of the clinic's own list, or one a patient has: it is stopped, not removed */
  SERVICE_NOT_REMOVABLE: { rule: null, en: 'only a service added here that no patient has had can be removed; stop using it instead', vi: 'chỉ xoá được dịch vụ thêm ở đây mà chưa bệnh nhân nào có; hãy ngừng dùng' },
  /** Chosen on a page that was open when the clinic stopped it */
  SERVICE_STOPPED: { rule: null, en: 'the clinic no longer uses this service; choose another one', vi: 'phòng khám đã ngừng dùng dịch vụ này; hãy chọn dịch vụ khác' },
  /** Compared without case, accents or spacing */
  SERVICE_GROUP_NAME_TAKEN: { rule: null, en: 'there is already a group with this name', vi: 'đã có nhóm này' },
  /** Stopped services are still in their group */
  SERVICE_GROUP_NOT_EMPTY: { rule: null, en: 'there are still services in this group, stopped ones included', vi: 'nhóm này vẫn còn dịch vụ, kể cả dịch vụ đã ngừng' },

  // ---- Work at an outside labo (module 15; decisions.md, 2026-12-30) ---------
  /** Compared without case, accents or spacing */
  LAB_NAME_TAKEN: { rule: null, en: 'there is already a lab with this name', vi: 'đã có labo này' },
  /** Within one labo's list, compared the same way */
  LAB_PRODUCT_NAME_TAKEN: { rule: null, en: 'this lab already has an item with this name', vi: 'labo này đã có hàng tên này' },
  LAB_HAS_OPEN_WORK: { rule: null, en: 'this lab still has orders that are not fitted or cancelled', vi: 'labo này còn phiếu chưa gắn hoặc chưa huỷ' },
  /** Chosen on a page that was open when it was deleted, or its own work sent again */
  LAB_REMOVED: { rule: null, en: 'this lab was deleted; choose another lab on the order', vi: 'labo này đã bị xoá; hãy chọn labo khác cho phiếu' },
  LAB_ITEM_NOT_OPEN: { rule: null, en: 'one of these services is finished or belongs to another plan; look at the page again', vi: 'có dịch vụ đã xong hoặc thuộc kế hoạch khác; hãy xem lại trang' },
  /** One open order for each service: the work is made once */
  LAB_ITEM_ALREADY_SENT: { rule: null, en: 'one of these services is already on a lab order that is still open', vi: 'có dịch vụ đang nằm trên một phiếu labo chưa xong' },
  /** The button pressed was for a step the order has left */
  LAB_ORDER_MOVED_ON: { rule: null, en: 'this lab order has changed since the page was opened; look at the page again', vi: 'phiếu labo này đã thay đổi từ lúc mở trang; hãy xem lại trang' },
  /** Going on after a try-in is part of the first cost, and a labo mends its own mistake for nothing */
  LAB_REDO_FREE: { rule: null, en: "only work redone for the clinic's own mistake can cost more", vi: 'chỉ khi làm lại do lỗi của phòng khám mới có thêm chi phí' },
  LAB_DAY_AFTER_TODAY: { rule: null, en: 'this day is still to come', vi: 'ngày này chưa tới' },
  LAB_DAY_TOO_EARLY: { rule: null, en: 'this day is before the last step of the order', vi: 'ngày này sớm hơn bước trước của phiếu' },
  LAB_DUE_BEFORE_SENT: { rule: null, en: 'the lab cannot deliver before the work is sent', vi: 'ngày hẹn giao phải từ ngày gửi trở đi' },

  // ---- Notification rules 73-87 (module 9; slice S16) ------------------------
  /** Rule 73 — kept by structure: `markRead` is the only update, and it touches only the read state */
  NOTIF_CONTENT_IMMUTABLE: { rule: 73, en: 'a sent notification is a record of what was sent: only its read state may change', vi: 'thông báo đã gửi là bản ghi những gì đã gửi: chỉ trạng thái đã đọc được thay đổi' },
  /** Rule 74 — no page or announcement to someone Departed or OnLeave */
  NOTIF_TO_DEPARTED: { rule: 74, en: 'that staff member has left the clinic', vi: 'nhân viên này đã rời phòng khám' },
  /** Rules 75–78 — a patient hears only about their own records (`modules/people/owner-of.ts`) */
  NOTIF_APPOINTMENT_OTHER_PATIENT: { rule: 75, en: 'that appointment belongs to another patient', vi: 'lịch hẹn này thuộc về bệnh nhân khác' },
  NOTIF_INVOICE_OTHER_PATIENT: { rule: 76, en: 'that invoice belongs to another patient', vi: 'hoá đơn này thuộc về bệnh nhân khác' },
  NOTIF_PLAN_OTHER_PATIENT: { rule: 77, en: 'that treatment plan belongs to another patient', vi: 'dịch vụ điều trị này thuộc về bệnh nhân khác' },
  NOTIF_PROCEDURE_OTHER_PATIENT: { rule: 78, en: 'that procedure belongs to another patient', vi: 'thủ thuật này thuộc về bệnh nhân khác' },
  /** Rule 79 — kept by structure: no route un-reads, and `markRead` only ever sets read */
  NOTIF_READ_ONE_WAY: { rule: 79, en: 'a notification cannot be un-read', vi: 'không thể đánh dấu thông báo là chưa đọc' },
  /** Rules 80–87 — the polymorphic pointer names a row that exists, one code per target type */
  NOTIF_TARGET_MISSING_APPOINTMENT: { rule: 80, en: 'the appointment this notification refers to does not exist', vi: 'lịch hẹn mà thông báo này nhắc tới không tồn tại' },
  NOTIF_TARGET_MISSING_PLAN: { rule: 81, en: 'the treatment plan this notification refers to does not exist', vi: 'dịch vụ điều trị mà thông báo này nhắc tới không tồn tại' },
  NOTIF_TARGET_MISSING_PROCEDURE: { rule: 82, en: 'the procedure this notification refers to does not exist', vi: 'thủ thuật mà thông báo này nhắc tới không tồn tại' },
  NOTIF_TARGET_MISSING_INVOICE: { rule: 83, en: 'the invoice this notification refers to does not exist', vi: 'hoá đơn mà thông báo này nhắc tới không tồn tại' },
  NOTIF_TARGET_MISSING_FAILURE: { rule: 84, en: 'the treatment failure this notification refers to does not exist', vi: 'ca điều trị thất bại mà thông báo này nhắc tới không tồn tại' },
  NOTIF_TARGET_MISSING_INVENTORY_ITEM: { rule: 85, en: 'the inventory item this notification refers to does not exist', vi: 'vật tư mà thông báo này nhắc tới không tồn tại' },
  NOTIF_TARGET_MISSING_EQUIPMENT: { rule: 86, en: 'the equipment this notification refers to does not exist', vi: 'thiết bị mà thông báo này nhắc tới không tồn tại' },
  NOTIF_TARGET_MISSING_PAYROLL_RECORD: { rule: 87, en: 'the payroll record this notification refers to does not exist', vi: 'bảng lương mà thông báo này nhắc tới không tồn tại' },

  // ---- Booking requests: rules 88, 89, 135-139 (module 10; slice S17) -------
  /** Rule 88 — a request is booked or declined once */
  BOOKING_REQUEST_ALREADY_HANDLED: { rule: 88, en: 'this booking request has already been handled', vi: 'yêu cầu đặt lịch này đã được xử lý' },
  /** Rule 89 — atomicity, not a refusal: the appointment and the request's new status commit together */
  BOOKING_REQUEST_BOOKED_TOGETHER: { rule: 89, en: 'the appointment and the request it came from are saved together, or not at all', vi: 'lịch hẹn và yêu cầu tạo ra nó được lưu cùng nhau, hoặc không lưu gì cả' },
  /** Rule 135 — a request names a window, never a slot */
  WAITLIST_NOT_APPOINTMENT: { rule: 135, en: 'a booking request is a waitlist entry: the clinic chooses the doctor and the time', vi: 'yêu cầu đặt lịch là danh sách chờ: phòng khám sẽ chọn bác sĩ và giờ khám' },
  /** Rule 136 */
  WAITLIST_NO_CAPACITY_HOLD: { rule: 136, en: 'a booking request cannot reserve a chair', vi: 'yêu cầu đặt lịch không thể giữ ghế' },
  /** Rule 137 — the alerts to the assistant and manager are recorded with the request */
  WAITLIST_NOTIFY_STAFF: { rule: 137, en: 'the clinic could not be told about this request, so it was not kept; please try again', vi: 'không thể báo cho phòng khám về yêu cầu này nên yêu cầu chưa được lưu; vui lòng thử lại' },
  /** Rule 138 */
  WAITLIST_NO_PAYMENT: { rule: 138, en: 'a booking request cannot take a deposit or payment', vi: 'yêu cầu đặt lịch không thể nhận tiền cọc hay thanh toán' },
  /** Rule 139 */
  WAITLIST_DUPLICATE: { rule: 139, en: 'there is already an open request for this phone on that day and time of day', vi: 'đã có một yêu cầu đang chờ cho số điện thoại này vào buổi đó' },
  WAITLIST_DATE_OUT_OF_RANGE: { rule: null, en: 'choose a day from today up to 90 days ahead', vi: 'hãy chọn một ngày từ hôm nay đến 90 ngày tới' },
  REQUEST_REFERENCE_UNKNOWN: { rule: null, en: 'no request has that reference', vi: 'không có yêu cầu nào mang mã này' },
  RATE_LIMITED: { rule: null, en: 'too many requests from here; please wait a few minutes', vi: 'quá nhiều yêu cầu từ đây; vui lòng đợi vài phút' },
  // ---- The patient's health survey (`decisions.md`, 2026-12-27) --------------
  HEALTH_SURVEY_LINK_UNKNOWN: { rule: null, en: 'this link is no longer open; please ask reception for a new one', vi: 'đường dẫn này không còn mở; bạn vui lòng xin lễ tân mã mới' },
  HEALTH_SURVEY_SIGNED: { rule: null, en: 'this form has already been signed', vi: 'phiếu này đã được ký' },
  HEALTH_SURVEY_ANSWER_UNKNOWN: { rule: null, en: 'that is not one of the answers to this question', vi: 'đây không phải là câu trả lời của câu hỏi này' },
  HEALTH_SURVEY_INCOMPLETE: { rule: null, en: 'please answer every question before signing', vi: 'vui lòng trả lời hết các câu hỏi trước khi ký' },
  HEALTH_QUESTIONS_CHANGED: { rule: null, en: 'somebody else has changed the questions since you opened this page; please reload it', vi: 'bộ câu hỏi vừa được người khác sửa; vui lòng tải lại trang' },
  HEALTH_QUESTIONS_NONE: { rule: null, en: 'the form needs at least one question', vi: 'phiếu cần ít nhất một câu hỏi' },
  HEALTH_QUESTION_NO_ITEMS: { rule: null, en: 'please add something to choose from', vi: 'vui lòng thêm ít nhất một mục để chọn' },
  HEALTH_QUESTION_UNKNOWN: { rule: null, en: 'that question is not in the form any more; please reload the page', vi: 'câu hỏi này không còn trong phiếu; vui lòng tải lại trang' },
  HEALTH_SURVEY_REVIEWED: { rule: null, en: 'somebody has already gone through this form with the patient', vi: 'phiếu này đã được xem với bệnh nhân' },
  // ---- Pay adjustments (slice S20): rules 43–47 -----------------------------
  ADJ_LOCKED_ONCE_SETTLED: { rule: 43, en: 'a settled adjustment is immutable: raise an offsetting one instead', vi: 'khoản điều chỉnh đã quyết toán không thể sửa: hãy tạo một khoản bù trừ' },
  ADJ_SETTLES_INTO_OWN_RECORD: { rule: 44, en: 'that payroll record belongs to a different staff member', vi: 'bảng lương đó thuộc về một nhân viên khác' },
  ADJ_SETTLES_NOT_BEFORE_RAISED: { rule: 45, en: 'that adjustment was raised after this pay period closed', vi: 'khoản điều chỉnh đó được tạo sau khi kỳ lương này đã kết thúc' },
  ADJ_SETTLES_INTO_OWN_RECORD_ON_UPDATE: { rule: 46, en: 'that payroll record belongs to a different staff member', vi: 'bảng lương đó thuộc về một nhân viên khác' },
  ADJ_SETTLES_NOT_BEFORE_RAISED_ON_UPDATE: { rule: 47, en: 'that adjustment was raised after this pay period closed', vi: 'khoản điều chỉnh đó được tạo sau khi kỳ lương này đã kết thúc' },
  // ---- Commission entries (slice S19): rules 53–61 -------------------------
  CE_AMOUNT_NOT_PER_RULE: { rule: 53, en: 'commission amount does not match the rule it cites', vi: 'số tiền hoa hồng không khớp với quy tắc được áp dụng' },
  CE_RULE_NOT_YET_IN_FORCE: { rule: 54, en: 'that rule was not yet in force when the commission was earned', vi: 'quy tắc đó chưa có hiệu lực vào lúc phát sinh hoa hồng' },
  CE_BASE_NOT_SESSION_VALUE: { rule: 55, en: "the commission base must equal the session's billable amount", vi: 'cơ sở tính hoa hồng phải bằng giá trị tính tiền của buổi điều trị' },
  CE_NOT_APPLICABLE_RULE: { rule: 56, en: 'that is not the rule that applies to this staff member and this work', vi: 'đó không phải quy tắc áp dụng cho nhân viên này và công việc này' },
  CE_FACTS_IMMUTABLE: { rule: 57, en: 'a commission entry records work done: only its settlement may change', vi: 'bút toán hoa hồng ghi nhận công việc đã làm: chỉ được thay đổi phần quyết toán' },
  CE_MUST_HAVE_WORKED: { rule: 58, en: 'that staff member did not work this session', vi: 'nhân viên này không tham gia buổi điều trị này' },
  CE_MUST_HAVE_WORKED_COMPLETED: { rule: 59, en: 'commission is earned on completed work only', vi: 'hoa hồng chỉ phát sinh trên công việc đã hoàn thành' },
  CE_MUST_HAVE_WORKED_NO_FREE_REWORK: { rule: 60, en: 'free rework earns no commission: the clinic was at fault', vi: 'làm lại miễn phí không có hoa hồng: lỗi thuộc về phòng khám' },
  CE_NOT_OWN_TREATMENT: { rule: 61, en: 'no commission on your own treatment: the staff member is the patient', vi: 'không có hoa hồng trên việc điều trị cho chính mình: nhân viên là bệnh nhân' },
  CE_SETTLES_INTO_OWN_RECORD: { rule: 62, en: 'that payroll record belongs to a different staff member', vi: 'bảng lương đó thuộc về một nhân viên khác' },
  CE_SETTLES_WITHIN_PERIOD: { rule: 63, en: 'that commission was not earned inside this pay period', vi: 'khoản hoa hồng đó không phát sinh trong kỳ lương này' },
  CE_SETTLES_INTO_OWN_RECORD_ON_UPDATE: { rule: 64, en: 'that payroll record belongs to a different staff member', vi: 'bảng lương đó thuộc về một nhân viên khác' },
  CE_SETTLES_WITHIN_PERIOD_ON_UPDATE: { rule: 65, en: 'that commission was not earned inside this pay period', vi: 'khoản hoa hồng đó không phát sinh trong kỳ lương này' },
  // ---- Pay runs (slice S19.2): rule 71 --------------------------------------
  PAYROLL_BASE_PAY_MISMATCH: { rule: 66, en: 'base_pay does not follow from the wage rate and the hours logged', vi: 'lương cơ bản không khớp với mức lương và số giờ đã ghi nhận' },
  PAYROLL_HOURS_MISMATCH: { rule: 67, en: 'total_hours_worked does not match the attendance settled into this record', vi: 'tổng giờ công không khớp với chấm công đã quyết toán vào bảng lương này' },
  PAYROLL_COMMISSION_MISMATCH: { rule: 68, en: 'commission_total does not equal the entries settled into this record', vi: 'tổng hoa hồng không bằng các khoản đã quyết toán vào bảng lương này' },
  PAYROLL_ADJUSTMENTS_MISMATCH: { rule: 69, en: 'credits and debits do not equal the adjustments settled into this record', vi: 'các khoản cộng và trừ không bằng các khoản điều chỉnh đã quyết toán vào bảng lương này' },
  PAYROLL_LOCKED_ONCE_APPROVED: { rule: 70, en: 'an approved payroll record is immutable: raise a new adjustment instead', vi: 'bảng lương đã duyệt không thể sửa: hãy tạo một khoản điều chỉnh mới' },
  // ---- Receptionist bounties (slice S20.3): rule 72 -------------------------
  RPL_NOT_A_RECEPTIONIST: { rule: 72, en: 'only a receptionist earns a receptionist performance bounty', vi: 'chỉ lễ tân mới được thưởng theo hiệu suất lễ tân' },
  PAYROLL_NOT_APPROVED: { rule: null, en: 'only an approved pay run can be paid', vi: 'chỉ kỳ lương đã duyệt mới được chi trả' },
  PAYROLL_NO_OVERLAP: { rule: 71, en: 'that pay period overlaps another already recorded for this staff member', vi: 'kỳ lương đó trùng với một kỳ lương khác đã ghi nhận cho nhân viên này' },
  // ---- Attendance (slice S18): rules 48–52 ---------------------------------
  ATT_HOURLY_ONLY: { rule: 48, en: 'attendance prices hourly wages: this staff member is not on one', vi: 'chấm công chỉ áp dụng cho lương theo giờ: nhân viên này không hưởng lương theo giờ' },
  ATT_LOCKED_ONCE_SETTLED: { rule: 49, en: 'this shift has already been paid: correct it with a payroll adjustment', vi: 'ca làm này đã được trả lương: hãy điều chỉnh qua bảng lương' },
  ATT_MINUTES_MATCH: { rule: 50, en: 'the total minutes do not match the clock-in and clock-out times', vi: 'tổng số phút không khớp với giờ vào và giờ ra' },
  ATT_MINUTES_MATCH_ON_CORRECTION: { rule: 51, en: 'the corrected total minutes do not match the corrected clock times', vi: 'tổng số phút sau sửa không khớp với giờ vào và giờ ra sau sửa' },
  ATT_NO_OVERLAP: { rule: 52, en: 'that shift overlaps one already logged for this staff member', vi: 'ca làm này trùng với một ca đã ghi của nhân viên này' },
  ATT_NO_OPEN_SHIFT: { rule: null, en: 'there is no open shift to clock out of', vi: 'không có ca nào đang mở để chấm giờ ra' },
  ATT_SHIFT_TOO_SHORT: { rule: null, en: 'a shift lasts at least a minute', vi: 'một ca làm phải dài ít nhất một phút' },
  ATT_SHIFT_TOO_LONG: { rule: null, en: 'a shift over 16 hours is a forgotten clock-out: ask the manager to correct it', vi: 'ca làm dài hơn 16 giờ là do quên chấm giờ ra: hãy nhờ quản lý sửa lại' },
  ATT_SHIFT_ENDS_BEFORE_START: { rule: null, en: 'the clock-out time must be after the clock-in time', vi: 'giờ ra phải sau giờ vào' },
  ATT_CORRECTION_NEEDS_REASON: { rule: null, en: 'a correction needs a reason', vi: 'việc sửa ca làm cần có lý do' },
  /** Reception passes the reason on, so a decline without one is refused (slice S17) */
  BOOKING_REQUEST_DECLINE_NEEDS_REASON: { rule: null, en: 'a declined request needs a reason', vi: 'yêu cầu bị từ chối cần có lý do' },

  /** A doctor's week (`people/set-weekly-hours.ts`) */
  SCHEDULE_DOCTORS_ONLY: { rule: null, en: 'weekly hours are for doctors', vi: 'giờ làm việc hằng tuần chỉ dành cho bác sĩ' },
  SCHEDULE_OVERLAP: { rule: null, en: 'two stretches of the same day overlap', vi: 'hai khoảng giờ trong cùng một ngày bị trùng nhau' },
  /** Leaving, coming back and deleting (`people/leave-staff.ts`, `delete-staff.ts`) */
  MANAGER_STAYS: { rule: null, en: 'the manager is the one login: they cannot leave or be deleted', vi: 'quản lý là tài khoản đăng nhập duy nhất nên không thể cho nghỉ hay xoá' },
  STAFF_LAST_DAY_AHEAD: { rule: null, en: 'the last day cannot be after today; record it when it comes', vi: 'ngày làm cuối không thể sau hôm nay; hãy ghi khi đến ngày' },
  STAFF_HAS_NOT_LEFT: { rule: null, en: 'this person still works here', vi: 'người này vẫn đang làm việc' },
  STAFF_HAS_RECORDS: { rule: null, en: 'something is recorded for this person, so they can only be marked as left', vi: 'đã có việc ghi cho người này, nên chỉ có thể cho nghỉ việc' },
  /** Changing a wage (`people/set-wage.ts`): rules 48 and 70 are what the last two keep true */
  WAGE_BEFORE_START: { rule: null, en: 'a wage cannot start before the day they started here', vi: 'mức lương không thể áp dụng trước ngày vào làm' },
  WAGE_MONTH_APPROVED: { rule: null, en: 'pay for that day is already approved; choose a later first day', vi: 'lương của ngày này đã duyệt; hãy chọn ngày áp dụng muộn hơn' },
  WAGE_SHIFTS_RECORDED: { rule: null, en: 'shifts from that day on are recorded by the hour; start the monthly wage after the last one', vi: 'đã chấm công theo giờ từ ngày đó; hãy áp dụng lương tháng sau ca cuối cùng' },
  /** `app_user.email` is unique across staff and patients */
  EMAIL_TAKEN: { rule: null, en: 'someone else already has this email address', vi: 'email này đã có người khác dùng' },

  // ---- The 65 named ck_* constraints, in schema module order ----------------
  /** `ck_user_cccd_12_digits` */
  CCCD_MUST_BE_12_DIGITS: { rule: null, en: 'national ID must be exactly 12 digits', vi: 'số CCCD phải gồm đúng 12 chữ số' },
  /** `ck_user_active_is_verified` */
  ACTIVE_PERSON_NEEDS_VERIFICATION: { rule: null, en: 'an Active person must record who verified them and when', vi: 'người ở trạng thái Đang hoạt động phải ghi rõ ai đã xác minh và vào lúc nào' },
  /** `ck_user_provisional_unverified` */
  PROVISIONAL_PERSON_CANNOT_BE_VERIFIED: { rule: null, en: 'a Provisional person cannot carry verification details', vi: 'người ở trạng thái Tạm thời không được mang thông tin xác minh' },
  /** `ck_staff_departed_has_end_date` */
  DEPARTED_STAFF_NEEDS_END_DATE: { rule: null, en: 'an end date belongs to a Departed staff member, and only to one', vi: 'ngày kết thúc chỉ dành cho nhân viên đã nghỉ việc, và nhân viên đã nghỉ việc phải có ngày này' },
  /** `ck_staff_end_after_join` */
  STAFF_END_BEFORE_JOIN: { rule: null, en: 'employment cannot end before it began', vi: 'thời gian làm việc không thể kết thúc trước khi bắt đầu' },
  /** `ck_tooth_code_matches_parts` */
  TOOTH_CODE_MISMATCH: { rule: null, en: 'a tooth code must be its quadrant followed by its position', vi: 'mã răng phải gồm số góc phần tư rồi đến vị trí' },
  /** `ck_tooth_dentition_quadrant` */
  TOOTH_QUADRANT_WRONG_FOR_DENTITION: { rule: null, en: 'permanent teeth sit in quadrants 1-4, primary teeth in 5-8', vi: 'răng vĩnh viễn nằm ở góc phần tư 1-4, răng sữa ở 5-8' },
  /** `ck_tooth_primary_position` */
  PRIMARY_TOOTH_POSITION_OUT_OF_RANGE: { rule: null, en: 'a primary tooth has positions 1-5', vi: 'răng sữa chỉ có vị trí 1-5' },
  /** `ck_tooth_anterior_matches_position` */
  TOOTH_ANTERIOR_MISMATCH: { rule: null, en: 'anterior is positions 1-3; anything further back is posterior', vi: 'răng trước là vị trí 1-3; xa hơn là răng sau' },
  /** `ck_tooth_surfaces_match_anterior` */
  TOOTH_SURFACES_WRONG_FOR_POSITION: { rule: null, en: 'anterior teeth have surfaces MIDBL and posterior teeth MODBL', vi: 'răng trước có các mặt MIDBL và răng sau có các mặt MODBL' },
  /** `ck_service_scope_vs_basis` */
  SERVICE_SCOPE_BASIS_MISMATCH: { rule: null, en: 'a service with no tooth scope must be priced per procedure or per quadrant', vi: 'dịch vụ không gắn với răng phải tính giá theo thủ thuật hoặc theo góc phần tư' },
  /** `ck_service_none_leaves_nothing` */
  SERVICE_NONE_LEAVES_NO_CONDITION: { rule: null, en: 'a service with no tooth scope cannot leave a resulting condition', vi: 'dịch vụ không gắn với răng không thể để lại tình trạng răng' },
  /** `ck_promo_percentage_max_100` */
  PROMOTION_PERCENTAGE_ABOVE_100: { rule: null, en: 'a percentage promotion cannot exceed 100%', vi: 'khuyến mãi theo phần trăm không thể vượt quá 100%' },
  /** `ck_promo_window` */
  PROMOTION_WINDOW_INVERTED: { rule: null, en: 'a promotion cannot end before it starts', vi: 'khuyến mãi không thể kết thúc trước khi bắt đầu' },
  /** `ck_sched_end_after_start` */
  SCHEDULE_END_BEFORE_START: { rule: null, en: 'a schedule block cannot end before it starts', vi: 'khung lịch làm việc không thể kết thúc trước khi bắt đầu' },
  /** `ck_sched_one_mode` */
  SCHEDULE_NEEDS_ONE_MODE: { rule: null, en: 'a schedule block is either a recurring weekday or a one-off date, never both', vi: 'khung lịch làm việc hoặc lặp lại theo thứ trong tuần, hoặc là một ngày riêng lẻ, không thể là cả hai' },
  /** `ck_appt_selfbooked_is_online` */
  SELF_BOOKED_MUST_BE_ONLINE: { rule: null, en: 'an appointment with no creator must be an online self-booking', vi: 'lịch hẹn không có người tạo phải là lịch bệnh nhân tự đặt trực tuyến' },
  PLAN_ILLEGAL_TRANSITION: { rule: null, en: 'the plan cannot go there from its current status', vi: 'không thể chuyển kế hoạch từ trạng thái hiện tại sang trạng thái này' },
  PLAN_CLOSED: { rule: null, en: 'the plan is Completed or Cancelled; nothing on it changes any more', vi: 'kế hoạch đã Hoàn tất hoặc Đã huỷ nên không thay đổi được nữa' },
  PLAN_HAS_OPEN_WORK: { rule: null, en: 'the plan still has items that are not finished', vi: 'kế hoạch vẫn còn dịch vụ chưa xong' },
  /** `ck_plan_decision_reason` */
  PLAN_REASON_REQUIRED: { rule: null, en: 'say why', vi: 'hãy ghi lý do' },
  BOOKING_NEEDS_ACCEPTED: { rule: null, en: 'only an agreed, unfinished item can be booked', vi: 'chỉ đặt lịch được cho dịch vụ bệnh nhân đã đồng ý và chưa xong' },
  DISCOUNT_ALREADY_EXPIRED: { rule: null, en: 'the last day of the discount is already past', vi: 'ngày cuối áp dụng giảm giá đã qua' },
  /** `ck_attribution_changes_person` */
  ATTRIBUTION_UNCHANGED: { rule: null, en: 'that person is already on this entry', vi: 'dòng này đang ghi đúng người đó rồi' },
  /** Compared without case, accents or spacing; a removed chair's name is free again */
  CHAIR_NAME_TAKEN: { rule: null, en: 'there is already a chair with this name', vi: 'đã có ghế tên này' },
  CHAIR_OCCUPIED: { rule: null, en: 'someone is in that chair now', vi: 'ghế này đang có người' },
  PLAN_SPECIAL_JUSTIFICATION_REQUIRED: { rule: null, en: 'a special procedure needs a clinical justification', vi: 'thủ thuật đặc biệt cần có căn cứ lâm sàng' },
  /** `ck_plan_dates` */
  PLAN_END_BEFORE_START: { rule: null, en: 'a treatment plan cannot be estimated to end before it starts', vi: 'dịch vụ điều trị không thể dự kiến kết thúc trước khi bắt đầu' },
  /** `ck_proc_completed_has_date` */
  PROCEDURE_COMPLETED_NEEDS_DATE: { rule: null, en: 'a completion date belongs to a Completed procedure, and only to one', vi: 'ngày hoàn tất chỉ dành cho thủ thuật đã Hoàn tất, và thủ thuật đã Hoàn tất phải có ngày này' },
  /** `ck_decision_reason_required` */
  DECISION_NEEDS_REASON: { rule: null, en: 'declining or skipping a procedure requires a reason', vi: 'từ chối hoặc bỏ qua một thủ thuật phải có lý do' },
  /** `ck_discount_pct_max_100` */
  DISCOUNT_PERCENTAGE_ABOVE_100: { rule: null, en: 'a percentage discount cannot exceed 100%', vi: 'giảm giá theo phần trăm không thể vượt quá 100%' },
  /** `ck_discount_reviewed` */
  DISCOUNT_REVIEW_STATE_MISMATCH: { rule: null, en: 'a Pending discount proposal has no reviewer; a reviewed one names both reviewer and time', vi: 'đề xuất giảm giá đang Chờ duyệt không có người duyệt; đề xuất đã duyệt phải ghi cả người duyệt và thời điểm' },
  /** `ck_special_reviewed` */
  SPECIAL_REVIEW_STATE_MISMATCH: { rule: null, en: 'a Pending special-procedure proposal has no reviewer; a reviewed one names both reviewer and time', vi: 'đề xuất thủ thuật đặc biệt đang Chờ duyệt không có người duyệt; đề xuất đã duyệt phải ghi cả người duyệt và thời điểm' },
  /** `ck_cond_resolved_has_date` */
  CONDITION_RESOLVED_NEEDS_DATE: { rule: null, en: 'a resolved date belongs to a Resolved condition, and only to one', vi: 'ngày xử lý xong chỉ dành cho tình trạng Đã xử lý, và tình trạng Đã xử lý phải có ngày này' },
  /** `ck_cond_decay_level` — S1 to S4 say how deep decay is */
  DECAY_LEVEL_NOT_DECAY: { rule: null, en: 'only decay has a level from S1 to S4', vi: 'chỉ răng sâu mới có mức S1 đến S4' },
  /** `condition_type.by_surface` is 0 */
  WHOLE_TOOTH_CONDITION_HAS_SURFACES: { rule: null, en: 'a whole-tooth condition cannot name surfaces', vi: 'tình trạng toàn bộ răng không được ghi mặt răng' },
  /** `ck_session_completed_has_time` */
  SESSION_COMPLETED_NEEDS_TIME: { rule: null, en: 'a completion time belongs to a Completed session, and only to one', vi: 'thời điểm hoàn tất chỉ dành cho buổi điều trị đã Hoàn tất, và buổi đã Hoàn tất phải có thời điểm này' },
  /** `ck_failure_resolved_complete` */
  FAILURE_RESOLUTION_INCOMPLETE: { rule: null, en: 'a Resolved failure needs its fault, its remedy, and who determined them and when', vi: 'sự cố Đã xử lý phải ghi nguyên nhân lỗi, cách khắc phục, người xác định và thời điểm' },
  /** `ck_inv_one_discount_source` */
  INVOICE_TWO_DISCOUNT_SOURCES: { rule: null, en: 'an invoice takes a voucher or an approved proposal, never both', vi: 'hoá đơn chỉ nhận một phiếu giảm giá hoặc một đề xuất đã duyệt, không thể cả hai' },
  /** `ck_inv_number_only_when_issued` */
  INVOICE_NUMBER_STATE_MISMATCH: { rule: null, en: 'a Draft invoice has no number; an issued one needs number, serial and issue time', vi: 'hoá đơn Nháp chưa có số; hoá đơn đã phát hành cần số, ký hiệu và thời điểm phát hành' },
  /** `ck_inv_total` */
  INVOICE_TOTAL_MISMATCH: { rule: null, en: 'invoice total must equal subtotal minus discount plus VAT', vi: 'tổng hoá đơn phải bằng tạm tính trừ giảm giá cộng thuế GTGT' },
  /** `ck_line_one_source` */
  LINE_NEEDS_ONE_SOURCE: { rule: null, en: 'an invoice line bills either a session or a procedure, never both', vi: 'một dòng hoá đơn tính tiền cho một buổi điều trị hoặc một thủ thuật, không thể cả hai' },
  /** `ck_line_vat_after_discount` */
  LINE_VAT_MISCOMPUTED: { rule: null, en: 'VAT is computed on the line total after its discount, never before', vi: 'thuế GTGT được tính trên thành tiền của dòng sau giảm giá, không bao giờ trước đó' },
  /** `ck_line_discount_within` */
  LINE_DISCOUNT_EXCEEDS_TOTAL: { rule: null, en: 'a line discount cannot exceed the line total', vi: 'giảm giá của dòng không thể vượt quá thành tiền của dòng' },
  /** `ck_line_total_is_price_times_qty` */
  LINE_TOTAL_MISMATCH: { rule: null, en: 'line total must be unit price times quantity, negated on a credit line', vi: 'thành tiền của dòng phải bằng đơn giá nhân số lượng, mang dấu âm trên dòng ghi giảm' },
  /** `ck_equip_retired_has_date` */
  EQUIPMENT_RETIRED_NEEDS_DATE: { rule: null, en: 'a retirement date belongs to Retired equipment, and only to it', vi: 'ngày ngừng sử dụng chỉ dành cho thiết bị đã Ngừng sử dụng, và chỉ cho thiết bị đó' },
  /** `ck_batch_remaining_within` */
  BATCH_REMAINING_EXCEEDS_RECEIVED: { rule: null, en: 'a batch cannot hold more than it received', vi: 'một lô hàng không thể còn nhiều hơn số đã nhận' },
  /** `ck_batch_not_born_expired` */
  BATCH_ALREADY_EXPIRED: { rule: null, en: 'a batch cannot expire on or before the day it arrived', vi: 'một lô hàng không thể hết hạn vào hoặc trước ngày nhận' },
  /** `ck_log_sign_matches_type` */
  LOG_SIGN_WRONG_FOR_TYPE: { rule: null, en: 'a restock adds stock; consumption, expiry and write-off remove it', vi: 'nhập kho làm tăng tồn; tiêu hao, hết hạn và xuất huỷ làm giảm tồn' },
  /** `ck_supply_one_owner` */
  SUPPLY_NEEDS_ONE_OWNER: { rule: null, en: 'a supply line belongs to a procedure or an instruction set, never both', vi: 'một dòng vật tư thuộc về một thủ thuật hoặc một bộ hướng dẫn, không thể cả hai' },
  /** `ck_pay_period` */
  PAY_PERIOD_INVERTED: { rule: null, en: 'a pay period cannot end before it starts', vi: 'kỳ lương không thể kết thúc trước khi bắt đầu' },
  /** `ck_pay_approved` */
  PAYROLL_APPROVAL_STATE_MISMATCH: { rule: null, en: 'a Draft payroll record has no approver; any other status needs one', vi: 'bảng lương Nháp chưa có người duyệt; mọi trạng thái khác đều cần người duyệt' },
  /** `ck_pay_paid` */
  PAYROLL_PAID_STATE_MISMATCH: { rule: null, en: 'a paid date belongs to a Paid payroll record, and only to one', vi: 'ngày chi trả chỉ dành cho bảng lương Đã chi trả, và bảng lương Đã chi trả phải có ngày này' },
  /** `ck_pay_net` */
  PAYROLL_NET_MISMATCH: { rule: null, en: 'net pay must equal base plus commission plus credits minus debits', vi: 'lương thực nhận phải bằng lương cơ bản cộng hoa hồng cộng các khoản cộng trừ các khoản trừ' },
  /** `ck_att_closed_together` */
  ATTENDANCE_CLOSE_INCOMPLETE: { rule: null, en: 'clock-out and total minutes are recorded together or not at all', vi: 'giờ ra và tổng số phút phải được ghi cùng nhau hoặc cùng để trống' },
  /** `ck_att_out_after_in` */
  ATTENDANCE_OUT_BEFORE_IN: { rule: null, en: 'a shift cannot clock out before it clocked in', vi: 'ca làm không thể chấm giờ ra trước giờ vào' },
  /** `ck_att_date_is_clock_in` */
  ATTENDANCE_DATE_MISMATCH: { rule: null, en: 'a shift is dated by the day it clocked in', vi: 'ca làm được tính theo ngày chấm giờ vào' },
  /** `ck_rule_pct_max_100` */
  COMMISSION_PERCENTAGE_ABOVE_100: { rule: null, en: 'a percentage commission cannot exceed 100%', vi: 'hoa hồng theo phần trăm không thể vượt quá 100%' },
  /** `ck_rule_one_scope` */
  COMMISSION_RULE_TWO_SCOPES: { rule: null, en: 'a commission rule scopes to a service category or an event type, never both', vi: 'quy tắc hoa hồng áp dụng cho một nhóm dịch vụ hoặc một loại sự kiện, không thể cả hai' },
  /** `ck_rule_recep_event` */
  RECEPTIONIST_RULE_HAS_SERVICE: { rule: null, en: 'a receptionist commission rule cannot scope to a service category', vi: 'quy tắc hoa hồng của lễ tân không thể áp dụng cho một nhóm dịch vụ' },
  /** `ck_rule_clinical` */
  CLINICAL_RULE_HAS_EVENT: { rule: null, en: 'only a receptionist commission rule may scope to an event type', vi: 'chỉ quy tắc hoa hồng của lễ tân mới được áp dụng cho một loại sự kiện' },
  /** `ck_rpl_followup_has_appt` */
  FOLLOWUP_NEEDS_APPOINTMENT: { rule: null, en: 'a successful follow-up must name the appointment it produced', vi: 'một lần gọi tái khám thành công phải ghi rõ lịch hẹn mà nó tạo ra' },
  /** `ck_ce_source` */
  COMMISSION_ENTRY_SOURCE_MISMATCH: { rule: null, en: 'a commission entry cites a completed session or a receptionist event, never both', vi: 'một khoản hoa hồng dẫn chiếu một buổi điều trị đã hoàn tất hoặc một sự kiện của lễ tân, không thể cả hai' },
  /** `ck_ce_settled` */
  COMMISSION_ENTRY_SETTLEMENT_MISMATCH: { rule: null, en: 'a Pending commission entry has no payroll record; a settled one needs one', vi: 'khoản hoa hồng Chờ xử lý chưa gắn bảng lương; khoản đã quyết toán phải có bảng lương' },
  /** `ck_adj_reason` */
  ADJUSTMENT_NEEDS_REASON: { rule: null, en: 'a payroll adjustment requires a reason', vi: 'điều chỉnh lương phải có lý do' },
  /** `ck_adj_settled` */
  ADJUSTMENT_SETTLEMENT_MISMATCH: { rule: null, en: 'a Pending adjustment has no payroll record; a settled one needs one', vi: 'khoản điều chỉnh Chờ xử lý chưa gắn bảng lương; khoản đã quyết toán phải có bảng lương' },
  /** `ck_notif_title` */
  NOTIFICATION_NEEDS_TITLE: { rule: null, en: 'a notification requires a title', vi: 'thông báo phải có tiêu đề' },
  /** `ck_notif_body` */
  NOTIFICATION_NEEDS_BODY: { rule: null, en: 'a notification requires a body', vi: 'thông báo phải có nội dung' },
  /** `ck_notif_recipient` */
  NOTIFICATION_NEEDS_ONE_RECIPIENT: { rule: null, en: 'a notification goes to one person or one role, never both and never neither', vi: 'thông báo gửi tới một người hoặc một vai trò, không thể cả hai và cũng không thể không có' },
  /** `ck_notif_target` */
  NOTIFICATION_TARGET_INCOMPLETE: { rule: null, en: 'a related entity needs both its type and its id', vi: 'đối tượng liên quan cần có cả loại và mã' },
  /** `ck_notif_read` */
  NOTIFICATION_READ_STATE_MISMATCH: { rule: null, en: 'a read notification needs a read time, and an unread one must not have it', vi: 'thông báo đã đọc cần có thời điểm đọc, còn thông báo chưa đọc thì không được có' },
  /** `ck_notif_broadcast_unread` */
  BROADCAST_CANNOT_BE_READ: { rule: null, en: 'a broadcast has no single reader, so it cannot be marked read', vi: 'thông báo chung không có một người đọc duy nhất nên không thể đánh dấu đã đọc' },
  /** `ck_notif_page_is_direct` */
  PAGE_NEEDS_RECIPIENT: { rule: null, en: 'a Page goes to a named person', vi: 'tin nhắn gọi (Page) phải gửi tới một người cụ thể' },
  /** `ck_notif_announce_is_broad` */
  ANNOUNCEMENT_NEEDS_ROLE: { rule: null, en: 'an Announcement goes to a role', vi: 'thông báo chung (Announcement) phải gửi tới một vai trò' },
  /** `ck_notif_not_self` */
  NOTIFICATION_TO_SELF: { rule: null, en: 'a notification cannot be sent to its own sender', vi: 'không thể gửi thông báo cho chính người gửi' },
  /** `ck_notif_read_after_sent` */
  NOTIFICATION_READ_BEFORE_SENT: { rule: null, en: 'a notification cannot be read before it was sent', vi: 'thông báo không thể được đọc trước khi được gửi' },
} as const satisfies Record<string, CatalogueEntry>

export type ErrorCode = keyof typeof CATALOGUE

/** The languages the catalogue speaks. */
export type Language = 'en' | 'vi'

/** A code's wording in `language`, or undefined if the code is not catalogued. */
export function messageFor(code: string, language: Language = 'en'): string | undefined {
  return (CATALOGUE as Record<string, CatalogueEntry | undefined>)[code]?.[language]
}

/** Whether a code has an entry. Used by each module's coverage test (§8). */
export function isCatalogued(code: string): boolean {
  return messageFor(code) !== undefined
}
