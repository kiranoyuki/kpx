import { defineMessages } from '../i18n/messages'

/** The header's two switchers: language and the dev-only acting user. */
export const switcherMessages = defineMessages({
  en: {
    'language.label': 'Language',
    'mockAuth.tag': 'mock auth',
    'mockAuth.label': 'Acting user',
    'role.Manager': 'Manager',
    'role.Doctor': 'Doctor',
    'role.Receptionist': 'Receptionist',
    'role.Assistant': 'Assistant',
    'role.Accountant': 'Accountant',
  },
  vi: {
    'language.label': 'Ngôn ngữ',
    'mockAuth.tag': 'đăng nhập giả lập',
    'mockAuth.label': 'Người dùng đang thao tác',
    'role.Manager': 'Quản lý',
    'role.Doctor': 'Bác sĩ',
    'role.Receptionist': 'Lễ tân',
    'role.Assistant': 'Phụ tá',
    'role.Accountant': 'Kế toán',
  },
})
