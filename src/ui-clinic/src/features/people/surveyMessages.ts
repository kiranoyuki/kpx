import { defineMessages } from '../../shared/i18n/messages'

export const surveyMessages = defineMessages({
  en: {
    open: 'Health form', reopen: 'Show the form again', title: 'Health form: {patient}', Missing: 'Health form not filled in', Open: 'Filling in the health form, {answered} of {total}', Signed: 'Health form signed at {time}',
    wrong: 'The patient says this is wrong: {note}',
    scan: 'The patient scans this code with their own phone.', only: 'It opens this patient\'s form only, and stops working once signed or at the end of today.', here: 'Open on this device',
    offer: 'Record saved. Ask {patient} to fill in the health form now?', offerTitle: 'New patient',
  },
  vi: {
    open: 'Khai tiền sử', reopen: 'Mở lại phiếu', title: 'Khai tiền sử: {patient}', Missing: 'Chưa khai tiền sử', Open: 'Đang khai tiền sử, {answered}/{total} câu', Signed: 'Đã khai tiền sử lúc {time}',
    wrong: 'Bệnh nhân báo chưa đúng: {note}',
    scan: 'Bệnh nhân quét mã này bằng điện thoại của họ.', only: 'Mã chỉ mở phiếu của bệnh nhân này, và hết hạn khi ký xong hoặc cuối ngày hôm nay.', here: 'Mở trên máy này',
    offer: 'Đã lưu hồ sơ. Mời {patient} khai tiền sử luôn?', offerTitle: 'Bệnh nhân mới',
  },
})
