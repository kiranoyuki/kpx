import { defineMessages } from '../../shared/i18n/messages'

export const todayMessages = defineMessages({
  en: {
    title: 'Today', sub: '{day}, {now}. {n} people in the clinic, {amount} collected.', book: 'Book', receive: 'Check in a patient',
    waiting: 'Waiting', chair: 'In the chair', desk: 'At the desk', noWaiting: 'Nobody is waiting.', noChair: 'The chairs are free.', noDesk: 'Nobody is waiting to pay.',
    late: 'late', expected: '{reason}, expected {time}', left: 'Left to collect', settled: 'Paid in full', plan: 'Plan', arrived: 'Arrived {time}', toBill: 'Not invoiced yet',
    seat: 'Seat', wait: 'Record a wait', waitDone: 'Sorted', toDesk: 'To the desk', collect: 'Collect', bill: 'Create invoice', finish: 'Finish',
    upcoming: 'Still to come today', openCalendar: 'Open the calendar', noUpcoming: 'No more appointments today.', came: 'Arrived', missed: 'No show', board: 'Every follow-up',
    todo: 'Needs attention', noTodo: 'Nothing left to do.', planWaiting: 'Plan awaiting approval: {title}', seePlan: 'Review and approve', request: 'Online request: {what}', logCall: 'Record call', low: 'Running low: {name}', out: 'Out of stock: {name}', stockLeft: '{n} {unit} left, minimum {min}',
    receiveOk: 'Add to the queue', received: 'Added to the queue.', noRecord: 'No record yet?', register: 'Register a new patient', 'f.patient': 'Patient', 'f.reason': 'Reason for coming', cameTitle: 'The patient has arrived', cameIntro: '{patient}, booked for {time}: {what}', visit: 'check-up',
    waitOk: 'Record', waitSaved: 'Recorded.', until: 'Expected by', owner: 'Who is sorting it out', detail: 'Details', resolved: 'Wait resolved.', resolvedNote: 'Sorted.',
    seatOk: 'Seat', seated: 'Seated.', deskOk: 'Send to the desk', atDesk: 'Sent to the desk.', deskIntro: '{patient}. Record the session in the plan; this is only a note for the desk.', deskNote: 'Note for the desk',
    finishTitle: 'Finish the visit', finished: 'Visit finished.', owes: '{patient}. {amount} is still owed; it stays with the cashier.', unbilled: 'Some finished work is not invoiced yet; it stays with the cashier.', call: 'Call back about', due: 'Call on',
    called: 'Call recorded.', result: 'Result', 'result.done': 'Done', 'result.none': 'No answer', 'result.later': 'Call back later', nextCall: 'Call again on', caller: 'Caller', callNote: 'Called.',
    'reason.ChairNotReady': 'Chair not ready', 'reason.MissingSupplies': 'Missing supplies', 'reason.LabNotBack': 'Lab has not delivered', 'reason.PaymentPending': 'Waiting for payment', 'reason.DoctorBusy': 'Doctor is busy', 'reason.NewIssueAssessment': 'New issue to assess', 'reason.Other': 'Other',
  },
  vi: {
    title: 'Hôm nay', sub: '{day}, {now}. {n} người đang ở phòng khám, đã thu {amount}.', book: 'Đặt lịch', receive: 'Tiếp nhận bệnh nhân',
    waiting: 'Đang chờ', chair: 'Trên ghế', desk: 'Ra quầy', noWaiting: 'Không có ai đang chờ.', noChair: 'Các ghế đang trống.', noDesk: 'Không có ai chờ thanh toán.',
    late: 'trễ', expected: '{reason}, dự kiến {time}', left: 'Còn phải thu', settled: 'Đã thanh toán đủ', plan: 'Kế hoạch', arrived: 'Đến {time}', toBill: 'Chưa lập hoá đơn',
    seat: 'Lên ghế', wait: 'Ghi lý do chờ', waitDone: 'Đã xử lý xong', toDesk: 'Ra quầy', collect: 'Thu tiền', bill: 'Lập hoá đơn', finish: 'Kết thúc',
    upcoming: 'Còn hẹn hôm nay', openCalendar: 'Mở lịch', noUpcoming: 'Không còn lịch hẹn nào hôm nay.', came: 'Đã đến', missed: 'Không đến', board: 'Mọi việc theo dõi',
    todo: 'Cần xử lý', noTodo: 'Không còn việc nào.', planWaiting: 'Kế hoạch chờ duyệt: {title}', seePlan: 'Xem và duyệt', request: 'Yêu cầu đặt lịch: {what}', logCall: 'Ghi cuộc gọi', low: 'Sắp hết: {name}', out: 'Đã hết: {name}', stockLeft: 'Còn {n} {unit}, mức tối thiểu {min}',
    receiveOk: 'Đưa vào hàng chờ', received: 'Đã vào hàng chờ.', noRecord: 'Chưa có hồ sơ?', register: 'Đăng ký bệnh nhân mới', 'f.patient': 'Bệnh nhân', 'f.reason': 'Lý do đến', cameTitle: 'Bệnh nhân đã đến', cameIntro: '{patient}, hẹn {time}: {what}', visit: 'khám',
    waitOk: 'Ghi lý do', waitSaved: 'Đã ghi.', until: 'Dự kiến xong', owner: 'Người lo việc này', detail: 'Chi tiết', resolved: 'Đã xử lý lý do chờ.', resolvedNote: 'Đã xử lý.',
    seatOk: 'Lên ghế', seated: 'Đã lên ghế.', deskOk: 'Chuyển ra quầy', atDesk: 'Đã chuyển ra quầy.', deskIntro: '{patient}. Buổi điều trị ghi trong kế hoạch; ở đây chỉ cần dặn quầy.', deskNote: 'Dặn quầy',
    finishTitle: 'Kết thúc lượt khám', finished: 'Đã kết thúc lượt khám.', owes: '{patient}. Còn nợ {amount}, khoản này vẫn nằm ở Thu ngân.', unbilled: 'Còn việc đã làm chưa lập hoá đơn, vẫn nằm ở Thu ngân.', call: 'Cần gọi lại về việc gì', due: 'Ngày gọi',
    called: 'Đã ghi cuộc gọi.', result: 'Kết quả', 'result.done': 'Đã xong', 'result.none': 'Không nghe máy', 'result.later': 'Hẹn gọi lại', nextCall: 'Gọi lại ngày', caller: 'Người gọi', callNote: 'Đã gọi.',
    'reason.ChairNotReady': 'Ghế chưa sẵn sàng', 'reason.MissingSupplies': 'Thiếu vật tư', 'reason.LabNotBack': 'Labo chưa giao', 'reason.PaymentPending': 'Chờ thanh toán', 'reason.DoctorBusy': 'Bác sĩ đang bận', 'reason.NewIssueAssessment': 'Có vấn đề mới cần khám', 'reason.Other': 'Khác',
  },
})
