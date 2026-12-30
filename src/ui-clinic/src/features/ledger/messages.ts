import { defineMessages } from '../../shared/i18n/messages'

export const ledgerMessages = defineMessages({
  en: {
    title: 'Record book', sub: 'Each line names who did the work. The manager enters them all.', everything: 'All', everyone: 'Everyone', byPerson: 'Filter by person', none: 'Nothing recorded here.', more: 'Show {n} more', older: 'Show older', noMatch: 'No entries match. Try fewer filters.',
    fix: 'Correct person', fixTitle: 'Correct who did this', fixOk: 'Save correction', fixed: 'Correction recorded.', fixIntro: 'The original line is kept.', fixReason: 'Why it changes', kept: 'Recorded. Commission already earned stays with the first name; use a payroll adjustment.', reasonIs: 'Reason: {reason}', risk: 'Risk explained.',
    'Plan.Draft': 'Plan created: {subject}', 'Plan.back': 'Back to awaiting the patient: {subject}', 'Plan.PendingApproval': 'Held for approval: {subject}', 'Plan.Active': 'Treatment started: {subject}', 'Plan.Completed': 'Plan completed: {subject}', 'Plan.Cancelled': 'Plan cancelled: {subject}',
    'Procedure.Proposed': 'Proposed {subject}', 'Procedure.again': 'Proposed again: {subject}', 'Procedure.Accepted': 'Agreed to {subject}', 'Procedure.unbooked': 'Unbooked {subject}', 'Procedure.Scheduled': 'Booked {subject}', 'Procedure.InProgress': 'Started {subject}', 'Procedure.Completed': 'Finished {subject}', 'Procedure.Declined': 'Declined {subject}', 'Procedure.Skipped': 'Deleted {subject}',
    'Session.one': 'Did {subject}', 'Session.many': 'Did {subject}, session {number}/{total}',
    'Payment.In': 'Collected {amount} ({method})', 'Payment.Out': 'Refunded {amount} ({method})', 'Deposit.In': 'Took a deposit of {amount} ({method})', 'Deposit.Out': 'Returned {amount} of the deposit ({method})', 'DepositUse.Applied': 'Used {amount} of the deposit',
    'Appointment.Booked': 'Booked {subject}, {slot}', 'AppointmentChange.Rescheduled': 'Rescheduled {subject} to {slot}', 'AppointmentChange.Cancelled': 'Cancelled {subject}, {slot}', 'AppointmentChange.NoShow': 'Did not come: {slot}', 'AppointmentChange.LateArrival': 'Came late: {slot}', 'AppointmentChange.ChairChanged': 'Moved to another chair',
    CheckIn: 'Checked in: {subject}', 'Handover.ToChair': 'Seated at {detail}', 'Handover.ToDesk': 'Sent to the desk', CheckOut: 'Visit finished: {subject}',
    'Stock.Restocked': 'Received {n} {unit} of {subject}', 'Stock.Consumed': 'Used {n} {unit} of {subject}', 'Stock.Expired': 'Wrote off {n} {unit} of {subject}', 'Stock.Adjusted': 'Adjusted {subject} by {n} {unit}',
    'Contact.Reached': 'Called: {subject}', 'Contact.NoAnswer': 'Called, no answer: {subject}', 'Contact.CallbackRequested': 'Called, call back later: {subject}', 'Contact.other': 'Contacted: {subject}', visit: 'appointment',
    'Lab.Sent': 'Sent to {detail}: {subject}', 'Lab.Returned': 'Received from {detail}: {subject}',
  },
  vi: {
    title: 'Sổ ghi nhận', sub: 'Mỗi dòng ghi người đã làm việc đó. Quản lý là người nhập tất cả.', everything: 'Tất cả', everyone: 'Tất cả mọi người', byPerson: 'Lọc theo người', none: 'Chưa có gì.', more: 'Xem thêm {n} dòng', older: 'Xem thêm', noMatch: 'Không có dòng nào khớp. Thử bỏ bớt bộ lọc.',
    fix: 'Sửa người', fixTitle: 'Sửa người thực hiện', fixOk: 'Lưu đính chính', fixed: 'Đã thêm dòng đính chính.', fixIntro: 'Dòng gốc giữ nguyên.', fixReason: 'Lý do sửa', kept: 'Đã ghi. Hoa hồng đã tính vẫn thuộc người cũ; dùng điều chỉnh lương nếu cần.', reasonIs: 'Lý do: {reason}', risk: 'Đã giải thích rủi ro.',
    'Plan.Draft': 'Tạo kế hoạch: {subject}', 'Plan.back': 'Trở lại chờ BN đồng ý: {subject}', 'Plan.PendingApproval': 'Để chờ duyệt: {subject}', 'Plan.Active': 'Bắt đầu điều trị: {subject}', 'Plan.Completed': 'Hoàn tất kế hoạch: {subject}', 'Plan.Cancelled': 'Huỷ kế hoạch: {subject}',
    'Procedure.Proposed': 'Đề xuất {subject}', 'Procedure.again': 'Đề xuất lại {subject}', 'Procedure.Accepted': 'Đồng ý làm {subject}', 'Procedure.unbooked': 'Bỏ lịch {subject}', 'Procedure.Scheduled': 'Đặt lịch {subject}', 'Procedure.InProgress': 'Bắt đầu làm {subject}', 'Procedure.Completed': 'Làm xong {subject}', 'Procedure.Declined': 'Từ chối {subject}', 'Procedure.Skipped': 'Xoá {subject}',
    'Session.one': 'Đã làm {subject}', 'Session.many': 'Đã làm {subject}, buổi {number}/{total}',
    'Payment.In': 'Thu {amount} ({method})', 'Payment.Out': 'Hoàn {amount} ({method})', 'Deposit.In': 'Nhận cọc {amount} ({method})', 'Deposit.Out': 'Trả lại cọc {amount} ({method})', 'DepositUse.Applied': 'Trừ {amount} từ tiền cọc',
    'Appointment.Booked': 'Đặt lịch {subject}, {slot}', 'AppointmentChange.Rescheduled': 'Đổi lịch {subject} sang {slot}', 'AppointmentChange.Cancelled': 'Huỷ lịch {subject}, {slot}', 'AppointmentChange.NoShow': 'Không đến: {slot}', 'AppointmentChange.LateArrival': 'Đến trễ: {slot}', 'AppointmentChange.ChairChanged': 'Chuyển ghế',
    CheckIn: 'Tiếp nhận: {subject}', 'Handover.ToChair': 'Mời lên {detail}', 'Handover.ToDesk': 'Chuyển ra quầy', CheckOut: 'Kết thúc lượt khám: {subject}',
    'Stock.Restocked': 'Nhập {n} {unit} {subject}', 'Stock.Consumed': 'Xuất {n} {unit} {subject}', 'Stock.Expired': 'Huỷ {n} {unit} {subject}', 'Stock.Adjusted': 'Điều chỉnh {subject}: {n} {unit}',
    'Contact.Reached': 'Đã gọi: {subject}', 'Contact.NoAnswer': 'Gọi không nghe máy: {subject}', 'Contact.CallbackRequested': 'Hẹn gọi lại: {subject}', 'Contact.other': 'Đã liên hệ: {subject}', visit: 'khám',
    'Lab.Sent': 'Gửi {detail}: {subject}', 'Lab.Returned': 'Nhận từ {detail}: {subject}',
  },
})
