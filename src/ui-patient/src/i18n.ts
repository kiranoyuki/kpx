/**
 * Vietnamese first, English second (slice S17): the patient app's words, and
 * the language the API should answer in. The choice is remembered per browser.
 */

import { createContext, useContext } from 'react'

export type Lang = 'vi' | 'en'
const KEY = 'kpx.patient.language'

export const savedLang = (): Lang => (localStorage.getItem(KEY) === 'en' ? 'en' : 'vi')
export const saveLang = (lang: Lang): void => localStorage.setItem(KEY, lang)

const vi = {
  'nav.home': 'Trang chủ', 'nav.services': 'Dịch vụ', 'nav.book': 'Đặt lịch', 'nav.check': 'Kiểm tra yêu cầu', 'nav.visit': 'Địa chỉ', 'nav.contact': 'Liên hệ',
  'home.title': 'Nha khoa gần bạn, lịch hẹn theo ý bạn',
  'home.lead': 'Gửi yêu cầu đặt lịch trong một phút. Phòng khám sẽ chọn bác sĩ và giờ phù hợp rồi gọi lại cho bạn.',
  'home.book': 'Gửi yêu cầu đặt lịch', 'home.check': 'Tôi đã có mã yêu cầu',
  'services.title': 'Dịch vụ', 'services.from': 'từ {price}', 'services.note': 'Giá tham khảo; bác sĩ báo giá chính xác sau khi khám.',
  'visit.title': 'Địa chỉ & giờ mở cửa', 'visit.map': 'Xem bản đồ', 'hours.weekdays': 'Thứ Hai – Thứ Sáu', 'hours.saturday': 'Thứ Bảy', 'hours.sunday': 'Chủ nhật', 'hours.closed': 'Nghỉ',
  'contact.title': 'Liên hệ', 'contact.lead': 'Có câu hỏi trước khi đặt lịch? Gọi hoặc gửi email cho phòng khám.', 'contact.phone': 'Điện thoại', 'contact.email': 'Email',
  'book.title': 'Gửi yêu cầu đặt lịch',
  'book.lead': 'Đây là yêu cầu, chưa phải lịch hẹn: phòng khám sẽ chọn bác sĩ và giờ, rồi liên hệ với bạn. Không cần đặt cọc.',
  'field.name': 'Họ và tên', 'field.phone': 'Số điện thoại', 'field.email': 'Email (không bắt buộc)', 'field.date': 'Ngày mong muốn', 'field.period': 'Buổi',
  'field.service': 'Dịch vụ (không bắt buộc)', 'field.note': 'Ghi chú cho phòng khám', 'field.required': 'Vui lòng điền mục này',
  'period.Morning': 'Buổi sáng', 'period.Afternoon': 'Buổi chiều', 'period.Evening': 'Buổi tối',
  'book.submit': 'Gửi yêu cầu', 'book.done': 'Đã nhận yêu cầu của bạn',
  'book.reference': 'Mã yêu cầu của bạn là {reference}. Hãy lưu lại mã này để kiểm tra trạng thái.', 'book.again': 'Gửi yêu cầu khác',
  'check.title': 'Kiểm tra yêu cầu', 'check.lead': 'Nhập mã bạn nhận được khi gửi yêu cầu.', 'check.field': 'Mã yêu cầu', 'check.submit': 'Kiểm tra',
  'status.Pending': 'Đang chờ phòng khám xử lý.', 'status.Booked': 'Đã đặt lịch. Phòng khám sẽ liên hệ để xác nhận giờ khám.',
  'status.Declined': 'Phòng khám chưa sắp xếp được lịch theo yêu cầu này. Vui lòng gọi {phone} để chọn thời gian khác.', 'status.Withdrawn': 'Yêu cầu đã được rút lại.',
  'error.unreachable': 'Không kết nối được tới phòng khám lúc này. Vui lòng thử lại hoặc gọi {phone}.',
}
const en: typeof vi = {
  'nav.home': 'Home', 'nav.services': 'Services', 'nav.book': 'Book', 'nav.check': 'Check my request', 'nav.visit': 'Find us', 'nav.contact': 'Contact',
  'home.title': 'A dentist near you, at a time that suits you',
  'home.lead': 'Send a booking request in a minute. The clinic picks the doctor and the time, then calls you back.',
  'home.book': 'Request an appointment', 'home.check': 'I already have a reference',
  'services.title': 'Services', 'services.from': 'from {price}', 'services.note': 'Prices are a guide; the doctor quotes exactly after the examination.',
  'visit.title': 'Address & opening hours', 'visit.map': 'Open the map', 'hours.weekdays': 'Monday – Friday', 'hours.saturday': 'Saturday', 'hours.sunday': 'Sunday', 'hours.closed': 'Closed',
  'contact.title': 'Contact', 'contact.lead': 'A question before you book? Call or email the clinic.', 'contact.phone': 'Phone', 'contact.email': 'Email',
  'book.title': 'Request an appointment',
  'book.lead': 'This is a request, not yet an appointment: the clinic chooses the doctor and the time, then gets in touch. No deposit is needed.',
  'field.name': 'Full name', 'field.phone': 'Phone', 'field.email': 'Email (optional)', 'field.date': 'Preferred day', 'field.period': 'Time of day',
  'field.service': 'Service (optional)', 'field.note': 'A note for the clinic', 'field.required': 'Please fill this in',
  'period.Morning': 'Morning', 'period.Afternoon': 'Afternoon', 'period.Evening': 'Evening',
  'book.submit': 'Send request', 'book.done': 'Your request is in',
  'book.reference': 'Your reference is {reference}. Keep it to check where your request stands.', 'book.again': 'Send another request',
  'check.title': 'Check my request', 'check.lead': 'Enter the reference you were given when you sent your request.', 'check.field': 'Reference', 'check.submit': 'Check',
  'status.Pending': 'Waiting for the clinic.', 'status.Booked': 'Booked. The clinic will be in touch to confirm the time.',
  'status.Declined': 'The clinic could not fit this request. Please call {phone} to find another time.', 'status.Withdrawn': 'This request was withdrawn.',
  'error.unreachable': 'The clinic can’t be reached right now. Please try again, or call {phone}.',
}

export type Key = keyof typeof vi
const WORDS: Record<Lang, typeof vi> = { vi, en }

export const words = (lang: Lang) => (key: Key, values: Record<string, string | number> = {}): string =>
  WORDS[lang][key].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? `{${name}}`))

export const LangContext = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: 'vi', setLang: () => undefined })
export const useLang = () => useContext(LangContext)
export const useWords = () => words(useLang().lang)
