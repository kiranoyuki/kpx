import { defineMessages } from '../i18n/messages'

/** Words every manager screen shares: roles, statuses, payment methods, dialog buttons. */
export const deskMessages = defineMessages({
  en: {
    'role.Doctor': 'Doctor', 'role.Assistant': 'Assistant', 'role.Receptionist': 'Receptionist', 'role.Accountant': 'Cashier', 'role.Patient': 'Patient', 'role.Manager': 'Manager',
    'mark.Doctor': 'Dr', 'mark.Assistant': 'As', 'mark.Receptionist': 'Rc', 'mark.Accountant': 'Ca', 'mark.Patient': 'Pt', 'mark.Manager': 'Mg',
    'plan.Empty': 'No items yet', 'plan.Draft': 'Awaiting patient', 'plan.Active': 'In treatment', 'plan.Completed': 'Completed', 'plan.Cancelled': 'Cancelled',
    'proc.Proposed': 'Awaiting patient', 'proc.Accepted': 'Agreed', 'proc.Scheduled': 'Booked', 'proc.InProgress': 'In progress', 'proc.Completed': 'Done', 'proc.Declined': 'Declined', 'proc.Skipped': 'Not done',
    'appt.Scheduled': 'Booked', 'appt.Confirmed': 'Confirmed', 'appt.InProgress': 'With the doctor', 'appt.Completed': 'Done', 'appt.Cancelled': 'Cancelled', 'appt.NoShow': 'No show',
    'method.Cash': 'Cash', 'method.BankTransfer': 'Transfer', 'method.Card': 'Card', 'method.Other': 'Other', 'method.Deposit': 'From the deposit',
    'staff.Active': 'Working', 'staff.Intern': 'On probation', 'staff.OnLeave': 'On long leave', 'staff.Departed': 'Left',
    'dialog.close': 'Close', 'dialog.recordFor': 'Record for', 'dialog.optional': 'optional', 'dialog.required': 'This cannot be blank.', 'dialog.none': 'Nobody',
    'dialog.manager': 'Manager did it', 'dialog.choosePatient': 'Choose a patient', 'dialog.note': 'Note', 'dialog.reason': 'Reason', 'dialog.other': 'Other', 'dialog.otherWhat': 'Say why', 'dialog.minutes': 'Minutes', 'dialog.date': 'Date', 'dialog.time': 'Time', 'dialog.chair': 'Chair',
    pieces: '{n} pieces', 'part.Abutment': 'abutment', 'part.Pontic': 'pontic', 'area.Upper': 'upper jaw', 'area.Lower': 'lower jaw',
    'area.Sextant1': 'sextant 1 (18–14)', 'area.Sextant2': 'sextant 2 (13–23)', 'area.Sextant3': 'sextant 3 (24–28)', 'area.Sextant4': 'sextant 4 (38–34)', 'area.Sextant5': 'sextant 5 (33–43)', 'area.Sextant6': 'sextant 6 (44–48)',
    'who.nobody': 'Nobody recorded', today: 'Today', loading: 'Loading…', retry: 'Try again', notFound: 'This page was not found', home: 'Back to Today', homePlans: 'Back to Treatment plans', allergy: 'Allergy: {what}', save: 'Save',
  },
  vi: {
    'role.Doctor': 'Bác sĩ', 'role.Assistant': 'Điều dưỡng', 'role.Receptionist': 'Lễ tân', 'role.Accountant': 'Thu ngân', 'role.Patient': 'Bệnh nhân', 'role.Manager': 'Quản lý',
    'mark.Doctor': 'BS', 'mark.Assistant': 'ĐD', 'mark.Receptionist': 'LT', 'mark.Accountant': 'TN', 'mark.Patient': 'BN', 'mark.Manager': 'QL',
    'plan.Empty': 'Chưa có dịch vụ', 'plan.Draft': 'Chờ BN đồng ý', 'plan.Active': 'Đang điều trị', 'plan.Completed': 'Hoàn tất', 'plan.Cancelled': 'Đã huỷ',
    'proc.Proposed': 'Chờ BN quyết định', 'proc.Accepted': 'Đã đồng ý', 'proc.Scheduled': 'Đã đặt lịch', 'proc.InProgress': 'Đang làm', 'proc.Completed': 'Đã xong', 'proc.Declined': 'BN từ chối', 'proc.Skipped': 'Không làm',
    'appt.Scheduled': 'Đã đặt', 'appt.Confirmed': 'Đã xác nhận', 'appt.InProgress': 'Đang khám', 'appt.Completed': 'Đã xong', 'appt.Cancelled': 'Đã huỷ', 'appt.NoShow': 'Không đến',
    'method.Cash': 'Tiền mặt', 'method.BankTransfer': 'Chuyển khoản', 'method.Card': 'Thẻ', 'method.Other': 'Khác', 'method.Deposit': 'Trừ tiền cọc',
    'staff.Active': 'Đang làm', 'staff.Intern': 'Thử việc', 'staff.OnLeave': 'Nghỉ dài hạn', 'staff.Departed': 'Đã nghỉ việc',
    'dialog.close': 'Đóng', 'dialog.recordFor': 'Ghi nhận cho', 'dialog.optional': 'không bắt buộc', 'dialog.required': 'Không được để trống.', 'dialog.none': 'Không có',
    'dialog.manager': 'Quản lý tự làm', 'dialog.choosePatient': 'Chọn bệnh nhân', 'dialog.note': 'Ghi chú', 'dialog.reason': 'Lý do', 'dialog.other': 'Khác', 'dialog.otherWhat': 'Ghi lý do', 'dialog.minutes': 'Số phút', 'dialog.date': 'Ngày', 'dialog.time': 'Giờ', 'dialog.chair': 'Ghế',
    pieces: '{n} cái', 'part.Abutment': 'trụ', 'part.Pontic': 'nhịp', 'area.Upper': 'hàm trên', 'area.Lower': 'hàm dưới',
    'area.Sextant1': 'vùng 1 (18–14)', 'area.Sextant2': 'vùng 2 (13–23)', 'area.Sextant3': 'vùng 3 (24–28)', 'area.Sextant4': 'vùng 4 (38–34)', 'area.Sextant5': 'vùng 5 (33–43)', 'area.Sextant6': 'vùng 6 (44–48)',
    'who.nobody': 'Chưa ghi ai', today: 'Hôm nay', loading: 'Đang tải…', retry: 'Thử lại', notFound: 'Không tìm thấy trang này', home: 'Về Hôm nay', homePlans: 'Về Dịch vụ điều trị', allergy: 'Dị ứng: {what}', save: 'Lưu',
  },
})
