import { defineMessages } from '../../shared/i18n/messages'

export const staffMessages = defineMessages({
  en: {
    title: 'Staff', sub: 'The people work is recorded for and paid by. Nobody here has a login, except the manager.', add: 'Add staff', edit: 'Edit', all: 'All staff',
    'col.name': 'Name', 'col.role': 'Role', 'col.status': 'Status', 'col.entries': 'Entries, month {m}', 'col.commission': 'Commission, month {m}', 'col.pay': 'Estimated pay',
    work: 'Recorded work', noWork: 'Nothing recorded yet.', more: 'All {n} entries', payOf: 'Estimated pay, month {m}', hours: '{h} hours × {rate}', monthly: 'Monthly wage', noWage: 'No wage set', commission: 'Commission', total: 'Total', attendance: 'Attendance', payroll: 'Payroll', commissions: 'Commission details',
    find: 'Find a name or a phone number', show: 'Who to show', 'show.working': 'Working', 'show.away': 'On long leave', 'show.left': 'Left', 'show.all': 'Everyone', anyRole: 'Any role', nobody: 'Nobody matches.', elsewhere: '{n} more match outside “{show}”.', showAll: 'Show everyone', sameNumber: 'Same phone number', twin: 'Already on the list with this number: {who}.', twinOf: 'This phone number is also {who}’s.', oddPhone: 'This number has {n} digits, not 10. Please check it.',
    about: 'Details', since: 'Start date', lastDay: 'Last day', email: 'Email', specialty: 'Specialty', licence: 'Licence number', unknown: 'Not recorded', managerIntro: 'The manager’s role does not change.',
    save: 'Save', saved: 'Saved.', intro: 'The role decides which “Record for” box offers this name. It does not give anyone a login.', name: 'Full name', phone: 'Phone number', role: 'Role', status: 'Status', wage: 'Wage (đ)', unit: 'Paid per', 'unit.Monthly': 'Month', 'unit.Hourly': 'Hour',
    wages: 'Wage', changeWage: 'Change the wage', setWage: 'Set the wage', wageSaved: 'Wage saved.', wageNow: 'Now {rate} per {per}, since {from}.', wageOpen: 'Pay before {from} is approved and does not change.', wageFrom: 'Starts on', wholeMonth: 'All of {m} is paid at this wage: a month goes by the wage on its last day.', reason: 'Reason', 'why.probation': 'End of probation', 'why.yearly': 'Yearly raise', startsOn: 'From {from}', 'state.Now': 'In force', 'state.Next': 'Not started yet',
    shift: 'Record a shift', shiftSaved: 'Shift recorded.', from: 'From', until: 'Until',
  },
  vi: {
    title: 'Nhân sự', sub: 'Danh sách để ghi nhận công việc và tính lương. Không ai ở đây có tài khoản đăng nhập, trừ quản lý.', add: 'Thêm nhân sự', edit: 'Sửa', all: 'Tất cả nhân sự',
    'col.name': 'Họ tên', 'col.role': 'Vai trò', 'col.status': 'Tình trạng', 'col.entries': 'Việc tháng {m}', 'col.commission': 'Hoa hồng tháng {m}', 'col.pay': 'Lương tạm tính',
    work: 'Việc đã ghi nhận', noWork: 'Chưa có việc nào.', more: 'Xem cả {n} dòng', payOf: 'Lương tạm tính tháng {m}', hours: '{h} giờ × {rate}', monthly: 'Lương tháng', noWage: 'Chưa đặt lương', commission: 'Hoa hồng', total: 'Tổng', attendance: 'Bảng chấm công', payroll: 'Bảng lương', commissions: 'Chi tiết hoa hồng',
    find: 'Tìm tên hoặc số điện thoại', show: 'Hiện ai', 'show.working': 'Đang làm việc', 'show.away': 'Nghỉ dài hạn', 'show.left': 'Đã nghỉ việc', 'show.all': 'Tất cả', anyRole: 'Mọi vai trò', nobody: 'Không có ai khớp.', elsewhere: 'Còn {n} người khớp không nằm trong “{show}”.', showAll: 'Xem tất cả', sameNumber: 'Trùng số điện thoại', twin: 'Số này đã có trong danh sách: {who}.', twinOf: 'Số điện thoại này cũng là của {who}.', oddPhone: 'Số này có {n} chữ số, không phải 10. Xem lại giúp.',
    about: 'Thông tin', since: 'Ngày vào làm', lastDay: 'Ngày làm cuối', email: 'Email', specialty: 'Chuyên môn', licence: 'Số chứng chỉ hành nghề', unknown: 'Chưa có', managerIntro: 'Vai trò của quản lý không đổi được.',
    save: 'Lưu', saved: 'Đã lưu.', intro: 'Vai trò quyết định tên này hiện ở ô “Ghi nhận cho” nào, không cấp quyền đăng nhập.', name: 'Họ và tên', phone: 'Số điện thoại', role: 'Vai trò', status: 'Tình trạng', wage: 'Lương (đ)', unit: 'Tính theo', 'unit.Monthly': 'Tháng', 'unit.Hourly': 'Giờ',
    wages: 'Mức lương', changeWage: 'Đổi lương', setWage: 'Đặt lương', wageSaved: 'Đã lưu mức lương.', wageNow: 'Đang là {rate} / {per}, từ {from}.', wageOpen: 'Lương trước ngày {from} đã duyệt, không đổi.', wageFrom: 'Áp dụng từ', wholeMonth: 'Cả tháng {m} tính theo mức này, vì lương tháng theo mức của ngày cuối tháng.', reason: 'Lý do', 'why.probation': 'Hết thử việc', 'why.yearly': 'Tăng lương hằng năm', startsOn: 'Từ {from}', 'state.Now': 'Đang áp dụng', 'state.Next': 'Sắp áp dụng',
    shift: 'Chấm công', shiftSaved: 'Đã chấm công.', from: 'Vào ca', until: 'Hết ca',
  },
})
