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
  'nav.home': 'Trang chủ', 'nav.services': 'Dịch vụ', 'nav.book': 'Đặt lịch', 'nav.check': 'Kiểm tra yêu cầu', 'nav.visit': 'Địa chỉ', 'nav.contact': 'Liên hệ', 'nav.portal': 'Kế hoạch điều trị',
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
  'portal.title': 'Kế hoạch điều trị của tôi', 'portal.signInLead': 'Chọn một hồ sơ mô phỏng để xem dữ liệu thử nghiệm của bệnh nhân đó.', 'portal.mock': 'Đăng nhập mô phỏng',
  'portal.patient': 'Bệnh nhân', 'portal.choosePatient': 'Chọn bệnh nhân', 'portal.noPatients': 'Không có bệnh nhân mô phỏng', 'portal.signIn': 'Đăng nhập mô phỏng', 'portal.signOut': 'Đăng xuất',
  'portal.lead': 'Xem kế hoạch và quyết định phê duyệt của bạn. Trang này chỉ để xem.', 'portal.readOnly': 'Chỉ xem', 'portal.loading': 'Đang tải kế hoạch điều trị…',
  'portal.signedInAs': 'Đang xem hồ sơ của {name}.', 'portal.empty': 'Bạn chưa có kế hoạch điều trị nào.',
  'portal.unavailable': 'Cổng bệnh nhân cần đăng nhập thật. Bản dựng này không bật đăng nhập mô phỏng.',
  'portal.overall': 'Trạng thái phê duyệt chung', 'portal.doctor': 'Bác sĩ phụ trách', 'portal.payment': 'Hình thức thanh toán', 'portal.updatedAt': 'Cập nhật',
  'portal.procedures': 'Các thủ thuật', 'portal.noProcedures': 'Chưa có thủ thuật nào.', 'portal.material': 'Vật liệu', 'portal.noMaterial': 'Không dùng vật liệu',
  'portal.approvals': 'Yêu cầu phê duyệt', 'portal.noApprovals': 'Không có yêu cầu phê duyệt nào.', 'portal.approvalKind': 'Loại phê duyệt',
  'portal.reason': 'Lý do', 'portal.reviewNote': 'Nhận xét khi duyệt', 'portal.reviewedBy': 'Người duyệt', 'portal.reviewedAt': 'Thời điểm duyệt', 'portal.notReviewed': 'Chưa được duyệt',
  'portal.plan.Draft': 'Bản nháp', 'portal.plan.PendingApproval': 'Chờ phê duyệt', 'portal.plan.Active': 'Đang thực hiện', 'portal.plan.Completed': 'Hoàn tất', 'portal.plan.Cancelled': 'Đã huỷ',
  'portal.approval.Pending': 'Đang chờ', 'portal.approval.Approved': 'Đã duyệt', 'portal.approval.Rejected': 'Đã từ chối',
  'portal.kind.SpecialProcedure': 'Thủ thuật đặc biệt', 'portal.kind.Discount': 'Giảm giá',
  'portal.payment.Upfront': 'Trả trước toàn bộ', 'portal.payment.PerSession': 'Theo từng buổi',
  'portal.procedure.Proposed': 'Đề xuất', 'portal.procedure.Accepted': 'Đã chấp nhận', 'portal.procedure.Declined': 'Đã từ chối', 'portal.procedure.Scheduled': 'Đã lên lịch',
  'portal.procedure.InProgress': 'Đang thực hiện', 'portal.procedure.Completed': 'Hoàn tất', 'portal.procedure.Skipped': 'Bỏ qua',
  'error.unreachable': 'Không kết nối được tới phòng khám lúc này. Vui lòng thử lại hoặc gọi {phone}.',
}
const en: typeof vi = {
  'nav.home': 'Home', 'nav.services': 'Services', 'nav.book': 'Book', 'nav.check': 'Check my request', 'nav.visit': 'Find us', 'nav.contact': 'Contact', 'nav.portal': 'Treatment plans',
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
  'portal.title': 'My treatment plans', 'portal.signInLead': 'Choose a mock patient to view that patient’s test records.', 'portal.mock': 'Mock sign-in',
  'portal.patient': 'Patient', 'portal.choosePatient': 'Choose a patient', 'portal.noPatients': 'No mock patients available', 'portal.signIn': 'Mock sign-in', 'portal.signOut': 'Sign out',
  'portal.lead': 'View your plans and approval decisions. This page is read-only.', 'portal.readOnly': 'Read-only', 'portal.loading': 'Loading treatment plans…',
  'portal.signedInAs': 'Viewing records for {name}.', 'portal.empty': 'You do not have any treatment plans yet.',
  'portal.unavailable': 'The patient portal requires real authentication. Mock sign-in is not enabled in this build.',
  'portal.overall': 'Overall approval state', 'portal.doctor': 'Lead doctor', 'portal.payment': 'Payment mode', 'portal.updatedAt': 'Updated',
  'portal.procedures': 'Procedures', 'portal.noProcedures': 'No procedures yet.', 'portal.material': 'Material', 'portal.noMaterial': 'No material',
  'portal.approvals': 'Approval requests', 'portal.noApprovals': 'No approval requests.', 'portal.approvalKind': 'Approval type',
  'portal.reason': 'Reason', 'portal.reviewNote': 'Review note', 'portal.reviewedBy': 'Reviewed by', 'portal.reviewedAt': 'Reviewed at', 'portal.notReviewed': 'Not reviewed yet',
  'portal.plan.Draft': 'Draft', 'portal.plan.PendingApproval': 'Pending approval', 'portal.plan.Active': 'Active', 'portal.plan.Completed': 'Completed', 'portal.plan.Cancelled': 'Cancelled',
  'portal.approval.Pending': 'Pending', 'portal.approval.Approved': 'Approved', 'portal.approval.Rejected': 'Rejected',
  'portal.kind.SpecialProcedure': 'Special procedure', 'portal.kind.Discount': 'Discount',
  'portal.payment.Upfront': 'Upfront', 'portal.payment.PerSession': 'Per session',
  'portal.procedure.Proposed': 'Proposed', 'portal.procedure.Accepted': 'Accepted', 'portal.procedure.Declined': 'Declined', 'portal.procedure.Scheduled': 'Scheduled',
  'portal.procedure.InProgress': 'In progress', 'portal.procedure.Completed': 'Completed', 'portal.procedure.Skipped': 'Skipped',
  'error.unreachable': 'The clinic can’t be reached right now. Please try again, or call {phone}.',
}

export type Key = keyof typeof vi
const WORDS: Record<Lang, typeof vi> = { vi, en }

export const words = (lang: Lang) => (key: Key, values: Record<string, string | number> = {}): string =>
  WORDS[lang][key].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? `{${name}}`))

export const LangContext = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: 'vi', setLang: () => undefined })
export const useLang = () => useContext(LangContext)
export const useWords = () => words(useLang().lang)
