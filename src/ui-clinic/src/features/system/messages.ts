import { defineMessages } from '../../shared/i18n/messages'

/**
 * The two health surfaces. The health detail's labels
 * (`status`, `foreignKeys`, `journalMode`) are the API's field names and stay
 * untranslated, like codes.
 */
export const systemMessages = defineMessages({
  en: {
    'health.title': 'Health',
    'health.introBefore': 'Live answer from ',
    'health.introAfter':
      ". Foreign keys off is not a warning: it means a third of the schema's enforcement is silently off.",
    'health.refresh': 'Refresh',
    'health.checking': 'Checking the API…',
    'health.unavailable': 'API unavailable — {code}',
  },
  vi: {
    'health.title': 'Tình trạng hệ thống',
    'health.introBefore': 'Kết quả trực tiếp từ ',
    'health.introAfter':
      '. Khoá ngoại bị tắt không chỉ là một cảnh báo: khi đó khoảng một phần ba các ràng buộc của lược đồ dữ liệu bị tắt mà không hề báo lỗi.',
    'health.refresh': 'Làm mới',
    'health.checking': 'Đang kiểm tra API…',
    'health.unavailable': 'API không khả dụng — {code}',
  },
})
