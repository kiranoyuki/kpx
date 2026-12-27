import { defineMessages } from '../../shared/i18n/messages'

export const surveyMessages = defineMessages({
  en: {
    open: 'Health form', reopen: 'Show the form again', title: 'Health form: {patient}', Missing: 'Health form not filled in', Open: 'Filling in the health form, {answered} of {total}', Signed: 'Health form signed at {time}',
    wrong: 'The patient says this is wrong: {note}',
    scan: 'The patient scans this code with their own phone.', only: 'It opens this patient\'s form only, and stops working once signed or at the end of today.', here: 'Open on this device',
    form: 'Health form', see: 'See the form', byPatient: 'Signed by the patient', inEnglish: 'in English', byGuardian: 'Signed by {name} for the patient', when: '{time} on {date}',
    Medical: 'Medical: to notice', Dental: 'Dental: to notice', nothing: 'Nothing to notice.', number: 'Question {n}', inPerson: 'Wants to tell the doctor in person', unclear: 'Said nothing more',
    private: 'Questions 8, 16 and 17 are for the doctor and the manager only.', privateCell: 'For the doctor and the manager',
    all: 'See all 44 answers and the signature', less: 'Show less', allOf: 'Every answer: {part}', 'part.Medical': 'medical', 'part.Dental': 'dental', signature: 'Signature', empty: 'Left empty',
    review: 'Gone through with the patient', reviewed: '{name} went through it with the patient, {time} on {date}', waiting: 'The doctor has not gone through it yet', reviewSaved: 'Recorded.', from: 'Health form of {date}.',
    offer: 'Record saved. Ask {patient} to fill in the health form now?', offerTitle: 'New patient',
  },
  vi: {
    open: 'Khai tiền sử', reopen: 'Mở lại phiếu', title: 'Khai tiền sử: {patient}', Missing: 'Chưa khai tiền sử', Open: 'Đang khai tiền sử, {answered}/{total} câu', Signed: 'Đã khai tiền sử lúc {time}',
    wrong: 'Bệnh nhân báo chưa đúng: {note}',
    scan: 'Bệnh nhân quét mã này bằng điện thoại của họ.', only: 'Mã chỉ mở phiếu của bệnh nhân này, và hết hạn khi ký xong hoặc cuối ngày hôm nay.', here: 'Mở trên máy này',
    form: 'Phiếu khai tiền sử', see: 'Xem phiếu', byPatient: 'Bệnh nhân ký', inEnglish: 'bản tiếng Anh', byGuardian: '{name} ký thay', when: '{time} ngày {date}',
    Medical: 'Y khoa: cần lưu ý', Dental: 'Nha khoa: cần lưu ý', nothing: 'Không có gì cần lưu ý.', number: 'Câu {n}', inPerson: 'Muốn nói riêng với bác sĩ', unclear: 'Không nói rõ thêm',
    private: 'Câu 8, 16 và 17 chỉ bác sĩ và quản lý xem.', privateCell: 'Chỉ bác sĩ và quản lý xem',
    all: 'Xem đủ 44 câu và chữ ký', less: 'Thu gọn', allOf: 'Đủ các câu: {part}', 'part.Medical': 'y khoa', 'part.Dental': 'nha khoa', signature: 'Chữ ký', empty: 'Để trống',
    review: 'Đã xem với bệnh nhân', reviewed: '{name} đã xem với bệnh nhân, {time} ngày {date}', waiting: 'Chờ bác sĩ xem', reviewSaved: 'Đã ghi.', from: 'Phiếu khai ngày {date}.',
    offer: 'Đã lưu hồ sơ. Mời {patient} khai tiền sử luôn?', offerTitle: 'Bệnh nhân mới',
  },
})
