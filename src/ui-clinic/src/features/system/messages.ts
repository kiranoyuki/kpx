import { defineMessages } from '../../shared/i18n/messages'

/**
 * Overview, Settings and the two health surfaces. The health detail's labels
 * (`status`, `foreignKeys`, `journalMode`) are the API's field names and stay
 * untranslated, like codes.
 */
export const systemMessages = defineMessages({
  en: {
    'overview.title': 'Overview',
    'overview.body':
      'Placeholder page — exercises the router and the AntD layout. No data fetching happens here yet.',
    'settings.title': 'Settings',
    'settings.body':
      'Second placeholder page — confirms navigation switches routes rather than re-rendering the same screen.',
    'health.title': 'Health',
    'health.introBefore': 'Live answer from ',
    'health.introAfter':
      ". Foreign keys off is not a warning: it means a third of the schema's enforcement is silently off.",
    'health.refresh': 'Refresh',
    'health.checking': 'Checking the API…',
    'health.unavailable': 'API unavailable — {code}',
    'widget.checking': 'API · checking…',
    'widget.healthy': 'API healthy',
    'widget.waiting': 'Waiting for the API',
  },
  vi: {
    'overview.title': 'Tổng quan',
    'overview.body':
      'Trang tạm — dùng để kiểm tra bộ định tuyến và bố cục AntD. Trang này chưa tải dữ liệu nào.',
    'settings.title': 'Cài đặt',
    'settings.body':
      'Trang tạm thứ hai — xác nhận việc điều hướng chuyển sang trang khác chứ không vẽ lại cùng một màn hình.',
    'health.title': 'Tình trạng hệ thống',
    'health.introBefore': 'Kết quả trực tiếp từ ',
    'health.introAfter':
      '. Khoá ngoại bị tắt không chỉ là một cảnh báo: khi đó khoảng một phần ba các ràng buộc của lược đồ dữ liệu bị tắt mà không hề báo lỗi.',
    'health.refresh': 'Làm mới',
    'health.checking': 'Đang kiểm tra API…',
    'health.unavailable': 'API không khả dụng — {code}',
    'widget.checking': 'API · đang kiểm tra…',
    'widget.healthy': 'API hoạt động tốt',
    'widget.waiting': 'Đang chờ API',
  },
})
