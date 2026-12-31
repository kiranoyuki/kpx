import { defineMessages } from '../../shared/i18n/messages'

/** Adding, renaming and removing a chair on "Hôm nay". */
export const chairMessages = defineMessages({
  en: {
    add: 'Add a chair', name: 'Name of the chair', type: 'Type a name for the chair', save: 'Save', edit: 'Rename or remove {chair}',
    added: '{name} added.', renamed: '{was} is now called {name}.', removed: '{chair} removed.', left: 'Appointments without a chair now: {n}.',
    remove: 'Remove chair', sits: '{patient} is in the chair, so it cannot be removed yet.', ask: 'Remove {chair}?', keep: 'Keep it',
    nothingBooked: 'This chair has no appointments.', booked: 'Appointments: {n} ({split}). They keep their day and time and move to “No chair yet”.', today: '{n} today', later: '{n} on other days',
  },
  vi: {
    add: 'Thêm ghế', name: 'Tên ghế', type: 'Nhập tên ghế', save: 'Lưu', edit: 'Đổi tên hoặc xoá {chair}',
    added: 'Đã thêm {name}.', renamed: 'Đã đổi tên {was} thành {name}.', removed: 'Đã xoá {chair}.', left: '{n} lịch hẹn chưa xếp ghế.',
    remove: 'Xoá ghế', sits: '{patient} đang ở trên ghế, chưa xoá được.', ask: 'Xoá {chair}?', keep: 'Không xoá',
    nothingBooked: 'Ghế này không có lịch hẹn nào.', booked: '{n} lịch hẹn ({split}) giữ nguyên ngày giờ, chuyển sang “Chưa xếp ghế”.', today: '{n} hôm nay', later: '{n} ngày khác',
  },
})
