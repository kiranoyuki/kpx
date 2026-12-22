import { defineMessages } from '../shared/i18n/messages'

/** The shell: navigation, who is signed in, and the way in. */
export const shellMessages = defineMessages({
  en: {
    clinic: 'Dental clinic', 'nav.label': 'Main', 'nav.today': 'Today', 'nav.plans': 'Treatment plans', 'nav.patients': 'Patients', 'nav.calendar': 'Appointments', 'nav.cashier': 'Cashier', 'nav.stock': 'Stock', 'nav.staff': 'Staff', 'nav.ledger': 'Record book',
    patientSite: 'See the patient site', signOut: 'Sign out', gate: 'Who are you coming in as?', 'gate.manager': 'Clinic manager', 'gate.patient': 'Patient', 'gate.note': 'Staff do not need an account. The manager records their work.',
  },
  vi: {
    clinic: 'Nha khoa', 'nav.label': 'Chính', 'nav.today': 'Hôm nay', 'nav.plans': 'Kế hoạch điều trị', 'nav.patients': 'Bệnh nhân', 'nav.calendar': 'Lịch hẹn', 'nav.cashier': 'Thu ngân', 'nav.stock': 'Kho vật tư', 'nav.staff': 'Nhân sự', 'nav.ledger': 'Sổ ghi nhận',
    patientSite: 'Xem trang bệnh nhân', signOut: 'Đăng xuất', gate: 'Bạn vào với tư cách nào?', 'gate.manager': 'Quản lý phòng khám', 'gate.patient': 'Bệnh nhân', 'gate.note': 'Nhân viên không cần tài khoản. Quản lý ghi nhận công việc cho họ.',
  },
})
