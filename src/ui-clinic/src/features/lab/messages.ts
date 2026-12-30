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
    again: 'Send again', againTitle: 'Send back to the lab', againOk: 'Record as sent again', againDone: 'Recorded.', againIntro: '{lab}, sent {n} times so far.', againWhy: 'Why it goes back', againWhat: 'What has to be done', extraCost: 'Extra cost', extraHint: '0 if the lab asks for nothing',
    'reason.TryIn': 'Tried in, carry on with it', 'reason.LabFault': "The lab's mistake", 'reason.ClinicFault': "The clinic's mistake", 'free.TryIn': 'No extra cost.', 'free.LabFault': 'Redone for free, as often as it takes.', 'free.ClinicFault': 'The lab may ask for more.',
    fit: 'Fitted', fitTitle: 'Fitted for the patient', fitOk: 'Record as fitted', fitted: 'Recorded. The order is done.', fittedOn: 'Fitted on', fittedBy: 'Fitted by',
    change: 'Change', changeOf: 'Change the order: {work}', changeTitle: 'Change the lab order', changed: 'Lab order changed.', onTrip: 'Trip {n}', costOfTrip: 'Cost of trip {n}',
    cancel: 'Cancel the order', cancelTitle: 'Cancel the lab order', cancelled: 'Lab order cancelled.', cancelWhy: 'Reason', cancelledFor: 'Cancelled because: {reason}', onlyAgain: 'The plan is completed: work can only be sent again.',
  },
  vi: {
    title: 'Labo', noneOnPlan: 'Kế hoạch này chưa gửi labo lần nào.', totalCost: 'Tổng chi phí', shade: 'Màu {shade}', cost: 'Chi phí', costIs: 'Chi phí {amount}', noCost: 'Chưa ghi chi phí',
    'state.Late': 'Trễ {n} ngày', 'state.Out': 'Đang ở labo', 'state.OutToday': 'Hẹn giao hôm nay', 'state.Back': 'Đã về, chưa gắn', 'state.Fitted': 'Đã gắn {date}', 'state.Cancelled': 'Đã huỷ phiếu',
    'why.First': 'Gửi lần đầu', 'why.TryIn': 'Thử xong, làm tiếp', 'why.LabFault': 'Làm lại, lỗi của labo', 'why.ClinicFault': 'Làm lại, lỗi của phòng khám',
    'col.trip': 'Lần', 'col.why': 'Vì sao gửi', 'col.sent': 'Gửi', 'col.due': 'Hẹn giao', 'col.back': 'Nhận', notYet: 'Chưa', lateBy: 'trễ {n} ngày',
    send: 'Gửi labo', sendOk: 'Ghi đã gửi', sent: 'Đã ghi gửi labo.', services: 'Dịch vụ gửi đi', noServices: 'Không còn dịch vụ nào chưa xong.', alreadyAt: 'Đã có phiếu ở {lab}',
    lab: 'Labo', chooseLab: 'Chọn labo', newLab: 'Thêm labo mới…', labName: 'Tên labo mới', labPhone: 'Số điện thoại', shadeField: 'Màu răng', sentOn: 'Ngày gửi', dueOn: 'Labo hẹn giao', instructions: 'Dặn labo', costLater: 'Có thể ghi sau', doneBy: 'Người gửi',
    receive: 'Đã nhận', receiveTitle: 'Đã nhận từ labo', receiveOk: 'Ghi đã nhận', received: 'Đã ghi nhận hàng.', receiveIntro: '{lab}, gửi {sent}, hẹn giao {due}.', returnedOn: 'Ngày nhận', costNotYet: 'Chưa ghi lúc gửi', receivedBy: 'Người nhận',
    again: 'Gửi lại', againTitle: 'Gửi lại labo', againOk: 'Ghi đã gửi lại', againDone: 'Đã ghi gửi lại labo.', againIntro: '{lab}, đã gửi {n} lần.', againWhy: 'Vì sao gửi lại', againWhat: 'Cần làm gì', extraCost: 'Chi phí thêm', extraHint: 'Để 0 nếu labo không tính',
    'reason.TryIn': 'Thử xong, gửi làm tiếp', 'reason.LabFault': 'Lỗi của labo', 'reason.ClinicFault': 'Lỗi của phòng khám', 'free.TryIn': 'Không thêm chi phí.', 'free.LabFault': 'Làm lại miễn phí, không giới hạn số lần.', 'free.ClinicFault': 'Labo có thể tính thêm tiền.',
    fit: 'Đã gắn', fitTitle: 'Đã gắn cho bệnh nhân', fitOk: 'Ghi đã gắn', fitted: 'Đã ghi. Phiếu này đã xong.', fittedOn: 'Ngày gắn', fittedBy: 'Người gắn',
    change: 'Sửa', changeOf: 'Sửa phiếu: {work}', changeTitle: 'Sửa phiếu labo', changed: 'Đã sửa phiếu labo.', onTrip: 'Lần {n}', costOfTrip: 'Chi phí lần {n}',
    cancel: 'Huỷ phiếu', cancelTitle: 'Huỷ phiếu labo', cancelled: 'Đã huỷ phiếu labo.', cancelWhy: 'Lý do', cancelledFor: 'Lý do huỷ: {reason}', onlyAgain: 'Kế hoạch đã hoàn tất, chỉ gửi làm lại.',
  },
})
