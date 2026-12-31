import { defineMessages } from '../../shared/i18n/messages'

/** The calendar screen and the booking dialogs every screen opens. */
export const calendarMessages = defineMessages({
  en: {
    title: 'Appointments', working: 'Doctors working: {who}.', nobody: 'No doctor is working.', prev: 'Previous week', next: 'Next week', pick: 'Choose a day', count: '{n} booked', free: 'Free', repair: 'Out of use', removed: 'Removed',
    noChair: 'No chair yet', online: 'Online requests', noRequests: 'No requests waiting.', 'period.Morning': 'morning', 'period.Afternoon': 'afternoon', 'period.Evening': 'evening', 'period.Any': 'any time', byDay: 'Day sheet and change history', allRequests: 'All requests',
    book: 'Book', bookTitle: 'Book an appointment', bookIntro: "Filled with the doctor's nearest free slot.", booked: 'Booked.', about: 'What for', 'f.patient': 'Patient', bookedBy: 'Booked by', minutesShort: '{n} min',
    bookAt: 'Book {time}, {chair}', slot: '{time}, {n} min', slotIntro: '{day}, {time}, {chair}.', nobodyFree: 'No doctor is working and free at {time}. Choose a doctor or change the time.',
    bookRequest: 'Book from the request', requestIntro: '{name}, {phone}. Would like {day}, {period}. Filled with the nearest free slot from that day.', decline: 'Decline', declineTitle: 'Decline the request', declined: 'Request declined.',
    move: 'Reschedule', moved: 'Rescheduled.', movedBy: 'Rescheduled by', cancel: 'Cancel appointment', cancelled: 'Appointment cancelled.', missed: 'No show', missedTitle: 'Patient did not come', missedOk: 'Record no show', missedDone: 'No show recorded.', contacted: 'How they were contacted', seePlan: 'Open the plan', consultation: 'Consultation',
  },
  vi: {
    title: 'Lịch hẹn', working: 'Bác sĩ làm việc: {who}.', nobody: 'Không có bác sĩ làm việc.', prev: 'Tuần trước', next: 'Tuần sau', pick: 'Chọn ngày', count: '{n} lịch', free: 'Trống', repair: 'Đang sửa', removed: 'Đã xoá',
    noChair: 'Chưa xếp ghế', online: 'Yêu cầu đặt lịch online', noRequests: 'Không có yêu cầu nào đang chờ.', 'period.Morning': 'buổi sáng', 'period.Afternoon': 'buổi chiều', 'period.Evening': 'buổi tối', 'period.Any': 'lúc nào cũng được', byDay: 'Bảng ngày và lịch sử thay đổi', allRequests: 'Tất cả yêu cầu',
    book: 'Đặt lịch', bookTitle: 'Đặt lịch hẹn', bookIntro: 'Đã điền sẵn khung trống gần nhất của bác sĩ.', booked: 'Đã đặt lịch.', about: 'Nội dung', 'f.patient': 'Bệnh nhân', bookedBy: 'Lễ tân đặt lịch', minutesShort: '{n} phút',
    bookAt: 'Đặt lịch {time}, {chair}', slot: '{time}, {n} phút', slotIntro: '{day}, {time}, {chair}.', nobodyFree: 'Không có bác sĩ nào làm việc và rảnh lúc {time}. Chọn bác sĩ hoặc đổi giờ.',
    bookRequest: 'Đặt lịch từ yêu cầu', requestIntro: '{name}, {phone}. Muốn đến {day}, {period}. Đã điền khung trống gần nhất từ ngày đó.', decline: 'Từ chối', declineTitle: 'Từ chối yêu cầu', declined: 'Đã từ chối yêu cầu.',
    move: 'Đổi lịch', moved: 'Đã đổi lịch.', movedBy: 'Lễ tân đổi lịch', cancel: 'Huỷ lịch', cancelled: 'Đã huỷ lịch.', missed: 'Không đến', missedTitle: 'Bệnh nhân không đến', missedOk: 'Ghi không đến', missedDone: 'Đã ghi không đến.', contacted: 'Đã liên hệ thế nào', seePlan: 'Xem dịch vụ điều trị', consultation: 'Tư vấn',
  },
})
