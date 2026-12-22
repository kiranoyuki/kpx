import { defineMessages } from '../../shared/i18n/messages'

export const staffMessages = defineMessages({
  en: {
    title: 'Staff', sub: 'The people work is recorded for and paid by. Nobody here has a login, except the manager.', add: 'Add staff', edit: 'Edit', all: 'All staff',
    'col.name': 'Name', 'col.role': 'Role', 'col.status': 'Status', 'col.entries': 'Entries, month {m}', 'col.commission': 'Commission, month {m}', 'col.pay': 'Estimated pay',
    work: 'Recorded work', noWork: 'Nothing recorded yet.', more: 'All {n} entries', payOf: 'Estimated pay, month {m}', hours: '{h} hours × {rate}', monthly: 'Monthly wage', noWage: 'No wage set', commission: 'Commission', total: 'Total', attendance: 'Attendance', payroll: 'Payroll', commissions: 'Commission details',
    save: 'Save', saved: 'Saved.', intro: 'The role decides which “Record for” box offers this name. It does not give anyone a login.', name: 'Full name', phone: 'Phone number', role: 'Role', status: 'Status', wage: 'Wage (đ)', unit: 'Paid per', 'unit.Monthly': 'Month', 'unit.Hourly': 'Hour',
    shift: 'Record a shift', shiftSaved: 'Shift recorded.', from: 'From', until: 'Until',
  },
  vi: {
    title: 'Nhân sự', sub: 'Danh sách để ghi nhận công việc và tính lương. Không ai ở đây có tài khoản đăng nhập, trừ quản lý.', add: 'Thêm nhân sự', edit: 'Sửa', all: 'Tất cả nhân sự',
    'col.name': 'Họ tên', 'col.role': 'Vai trò', 'col.status': 'Tình trạng', 'col.entries': 'Việc tháng {m}', 'col.commission': 'Hoa hồng tháng {m}', 'col.pay': 'Lương tạm tính',
    work: 'Việc đã ghi nhận', noWork: 'Chưa có việc nào.', more: 'Xem cả {n} dòng', payOf: 'Lương tạm tính tháng {m}', hours: '{h} giờ × {rate}', monthly: 'Lương tháng', noWage: 'Chưa đặt lương', commission: 'Hoa hồng', total: 'Tổng', attendance: 'Bảng chấm công', payroll: 'Bảng lương', commissions: 'Chi tiết hoa hồng',
    save: 'Lưu', saved: 'Đã lưu.', intro: 'Vai trò quyết định tên này hiện ở ô “Ghi nhận cho” nào, không cấp quyền đăng nhập.', name: 'Họ và tên', phone: 'Số điện thoại', role: 'Vai trò', status: 'Tình trạng', wage: 'Lương (đ)', unit: 'Tính theo', 'unit.Monthly': 'Tháng', 'unit.Hourly': 'Giờ',
    shift: 'Chấm công', shiftSaved: 'Đã chấm công.', from: 'Vào ca', until: 'Hết ca',
  },
})
