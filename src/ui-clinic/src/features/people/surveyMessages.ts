import { defineMessages } from '../../shared/i18n/messages'

export const surveyMessages = defineMessages({
  en: {
    open: 'Health form', reopen: 'Show the form again', title: 'Health form: {patient}', Missing: 'Health form not filled in', Open: 'Filling in the health form, {answered} of {total}', OpenAgain: 'Filling in the health form again', Signed: 'Health form signed at {time}',
    wrong: 'The patient says this is wrong: {note}',
    scan: 'The patient scans this code with their own phone.', only: 'It opens this patient\'s form only, and stops working once signed or at the end of today.', here: 'Open on this device',
    form: 'Health form', see: 'See the form', byPatient: 'Signed by the patient', inEnglish: 'in English', byGuardian: 'Signed by {name} for the patient', when: '{time} on {date}',
    Medical: 'Medical: to notice', Dental: 'Dental: to notice', nothing: 'Nothing to notice.', number: 'Question {n}', inPerson: 'Wants to tell the doctor in person', unclear: 'Said nothing more',
    private: 'Questions {numbers} are for the doctor and the manager only.', privateOne: 'Question {numbers} is for the doctor and the manager only.', dentalNumber: '{n} (dental)', privateCell: 'For the doctor and the manager',
    all: 'See all {n} answers and the signature', less: 'Show less', allOf: 'Every answer: {part}', 'part.Medical': 'medical', 'part.Dental': 'dental', signature: 'Signature', empty: 'Left empty',
    review: 'Gone through with the patient', reviewed: '{name} went through it with the patient, {time} on {date}', waiting: 'The doctor has not gone through it yet', reviewSaved: 'Recorded.', from: 'Health form of {date}.',
    offer: 'Record saved. Ask {patient} to fill in the health form now?', offerTitle: 'New patient',
    again: 'Fill in again', againTitle: 'Fill in again: {patient}', stillCounts: 'The form of {date} still counts until the new one is signed.',
    changes: 'Different from last time ({date}): {n}', noChanges: 'Different from last time ({date})', nothingChanged: 'Nothing has changed.', newQuestion: 'New question',
    times: 'Every form', timesCount: '{n} forms', inUse: 'In use', earlier: 'Earlier form', look: 'See', formOf: 'Health form of {date}', lookOnly: 'An earlier form, only to look at. The record uses a newer one.', back: 'Back to the form in use',
    none: 'This patient has not filled in the form', noneWhy: 'Once it is signed, the allergies, medicines and conditions go into the record by themselves. The patient can be treated without it.',
  },
  vi: {
    open: 'Khai tiền sử', reopen: 'Mở lại phiếu', title: 'Khai tiền sử: {patient}', Missing: 'Chưa khai tiền sử', Open: 'Đang khai tiền sử, {answered}/{total} câu', OpenAgain: 'Đang khai lại tiền sử', Signed: 'Đã khai tiền sử lúc {time}',
    wrong: 'Bệnh nhân báo chưa đúng: {note}',
    scan: 'Bệnh nhân quét mã này bằng điện thoại của họ.', only: 'Mã chỉ mở phiếu của bệnh nhân này, và hết hạn khi ký xong hoặc cuối ngày hôm nay.', here: 'Mở trên máy này',
    form: 'Phiếu khai tiền sử', see: 'Xem phiếu', byPatient: 'Bệnh nhân ký', inEnglish: 'bản tiếng Anh', byGuardian: '{name} ký thay', when: '{time} ngày {date}',
    Medical: 'Y khoa: cần lưu ý', Dental: 'Nha khoa: cần lưu ý', nothing: 'Không có gì cần lưu ý.', number: 'Câu {n}', inPerson: 'Muốn nói riêng với bác sĩ', unclear: 'Không nói rõ thêm',
    private: 'Câu {numbers} chỉ bác sĩ và quản lý xem.', privateOne: 'Câu {numbers} chỉ bác sĩ và quản lý xem.', dentalNumber: '{n} (nha khoa)', privateCell: 'Chỉ bác sĩ và quản lý xem',
    all: 'Xem đủ {n} câu và chữ ký', less: 'Thu gọn', allOf: 'Đủ các câu: {part}', 'part.Medical': 'y khoa', 'part.Dental': 'nha khoa', signature: 'Chữ ký', empty: 'Để trống',
    review: 'Đã xem với bệnh nhân', reviewed: '{name} đã xem với bệnh nhân, {time} ngày {date}', waiting: 'Chờ bác sĩ xem', reviewSaved: 'Đã ghi.', from: 'Phiếu khai ngày {date}.',
    offer: 'Đã lưu hồ sơ. Mời {patient} khai tiền sử luôn?', offerTitle: 'Bệnh nhân mới',
    again: 'Khai lại', againTitle: 'Khai lại: {patient}', stillCounts: 'Phiếu ngày {date} vẫn được dùng cho đến khi phiếu mới được ký.',
    changes: 'Khác với lần trước ({date}): {n} câu', noChanges: 'Khác với lần trước ({date})', nothingChanged: 'Không có gì thay đổi.', newQuestion: 'Câu mới',
    times: 'Các lần khai', timesCount: '{n} phiếu', inUse: 'Đang dùng', earlier: 'Phiếu cũ', look: 'Xem', formOf: 'Phiếu khai tiền sử ngày {date}', lookOnly: 'Phiếu cũ, chỉ để xem. Hồ sơ đang dùng phiếu mới hơn.', back: 'Về phiếu đang dùng',
    none: 'Bệnh nhân này chưa khai', noneWhy: 'Khai xong thì dị ứng, thuốc đang dùng và bệnh nền tự điền vào hồ sơ. Vẫn khám được khi chưa khai.',
  },
})
