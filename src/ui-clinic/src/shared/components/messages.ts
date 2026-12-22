import { defineMessages } from '../i18n/messages'

/** A page the signed-in role does not reach (slice S14). */
export const accessMessages = defineMessages({
  en: {
    'forbidden.title': 'Not part of your role',
    'forbidden.body': 'As {role} you do not work in this part of the clinic. Ask the manager if you need it.',
    'role.Manager': 'Manager',
    'role.Doctor': 'Doctor',
    'role.Receptionist': 'Receptionist',
    'role.Assistant': 'Assistant',
    'role.Accountant': 'Accountant',
  },
  vi: {
    'forbidden.title': 'Không thuộc vai trò của bạn',
    'forbidden.body': 'Với vai trò {role}, bạn không làm việc ở phần này của phòng khám. Hãy hỏi quản lý nếu bạn cần.',
    'role.Manager': 'Quản lý',
    'role.Doctor': 'Bác sĩ',
    'role.Receptionist': 'Lễ tân',
    'role.Assistant': 'Điều dưỡng',
    'role.Accountant': 'Thu ngân',
  },
})

/** The language toggle. */
export const switcherMessages = defineMessages({
  en: {
    'language.label': 'Language',
  },
  vi: {
    'language.label': 'Ngôn ngữ',
  },
})
