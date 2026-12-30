import { defineMessages } from '../../shared/i18n/messages'

export const labMessages = defineMessages({
  en: {
    title: 'Lab', noneOnPlan: 'Nothing on this plan has been sent to a lab.', totalCost: 'Total cost', shade: 'Shade {shade}', cost: 'Cost', costIs: 'Cost {amount}', noCost: 'Cost not written',
    'state.Late': '{n} days late', 'state.Out': 'At the lab', 'state.OutToday': 'Due today', 'state.Back': 'Back, not fitted yet', 'state.Fitted': 'Fitted {date}', 'state.Cancelled': 'Cancelled',
    'why.First': 'First time', 'why.TryIn': 'Tried in, carry on', 'why.LabFault': "Redo, the lab's mistake", 'why.ClinicFault': "Redo, the clinic's mistake",
    'col.trip': 'Trip', 'col.why': 'Why it was sent', 'col.sent': 'Sent', 'col.due': 'Due', 'col.back': 'Received', notYet: 'Not yet', lateBy: '{n} days late',
    send: 'Send to a lab', sendOk: 'Record as sent', sent: 'Recorded.', services: 'Services to send', noServices: 'Every service of this plan is finished.', alreadyAt: 'Already on an order at {lab}',
    lab: 'Lab', chooseLab: 'Choose a lab', newLab: 'Add a new lab…', labName: 'Name of the new lab', labPhone: 'Phone', shadeField: 'Shade', sentOn: 'Sent on', dueOn: 'The lab delivers on', instructions: 'For the lab', costLater: 'Can be written later', doneBy: 'Sent by',
    receive: 'Received', receiveTitle: 'Received from the lab', receiveOk: 'Record as received', received: 'Recorded.', receiveIntro: '{lab}, sent {sent}, due {due}.', returnedOn: 'Received on', costNotYet: 'Not written when it was sent', receivedBy: 'Received by',
  },
  vi: {
    title: 'Labo', noneOnPlan: 'Kế hoạch này chưa gửi labo lần nào.', totalCost: 'Tổng chi phí', shade: 'Màu {shade}', cost: 'Chi phí', costIs: 'Chi phí {amount}', noCost: 'Chưa ghi chi phí',
    'state.Late': 'Trễ {n} ngày', 'state.Out': 'Đang ở labo', 'state.OutToday': 'Hẹn giao hôm nay', 'state.Back': 'Đã về, chưa gắn', 'state.Fitted': 'Đã gắn {date}', 'state.Cancelled': 'Đã huỷ phiếu',
    'why.First': 'Gửi lần đầu', 'why.TryIn': 'Thử xong, làm tiếp', 'why.LabFault': 'Làm lại, lỗi của labo', 'why.ClinicFault': 'Làm lại, lỗi của phòng khám',
    'col.trip': 'Lần', 'col.why': 'Vì sao gửi', 'col.sent': 'Gửi', 'col.due': 'Hẹn giao', 'col.back': 'Nhận', notYet: 'Chưa', lateBy: 'trễ {n} ngày',
    send: 'Gửi labo', sendOk: 'Ghi đã gửi', sent: 'Đã ghi gửi labo.', services: 'Dịch vụ gửi đi', noServices: 'Không còn dịch vụ nào chưa xong.', alreadyAt: 'Đã có phiếu ở {lab}',
    lab: 'Labo', chooseLab: 'Chọn labo', newLab: 'Thêm labo mới…', labName: 'Tên labo mới', labPhone: 'Số điện thoại', shadeField: 'Màu răng', sentOn: 'Ngày gửi', dueOn: 'Labo hẹn giao', instructions: 'Dặn labo', costLater: 'Có thể ghi sau', doneBy: 'Người gửi',
    receive: 'Đã nhận', receiveTitle: 'Đã nhận từ labo', receiveOk: 'Ghi đã nhận', received: 'Đã ghi nhận hàng.', receiveIntro: '{lab}, gửi {sent}, hẹn giao {due}.', returnedOn: 'Ngày nhận', costNotYet: 'Chưa ghi lúc gửi', receivedBy: 'Người nhận',
  },
})
