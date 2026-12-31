import { defineMessages } from '../../shared/i18n/messages'

export const payMessages = defineMessages({
  en: {
    title: 'Take payment', deposit: 'Take a deposit', nothing: 'Nothing to collect yet. Finished services show here.', allDone: 'Nothing left to collect today.', pick: 'Tick what the patient pays now.',
    session: '{what}, session {n}/{total}', unpriced: 'No price', discount: 'Discount', discountOn: 'Discount, {plan}', off: 'Discount {percent}%', offPlain: 'Discount', owedFrom: 'Still owed from {date}', open: '{n} services not finished', toPay: 'To collect', withVat: 'including VAT',
    method: 'Method', amount: 'Amount received', held: 'Deposit held: {amount}', reference: 'Transaction reference, optional', leaves: 'Leaves {amount} owed.', tooMuch: 'More than there is to collect.', take: 'Collect {amount}', alongside: 'The invoice is made at the same time.', only: 'Only make the invoice, collect later',
    paid: 'Collected {amount}, {method}', billed: 'Invoice made, not paid yet', numbers: 'Invoice {numbers}', left: 'Still owed: {amount}', changed: '{why} The new amount is shown now.',
    made: 'Invoices made', rowPaid: 'Paid', rowOwed: 'Not fully paid',
    desk: 'Front desk', ready: 'Finished and waiting for payment: {n}', seesIt: 'The front desk sees them on this page and takes the payment.', nothingReady: 'Nothing is waiting for payment. A service shows here, and at the front desk, once it is finished.',
  },
  vi: {
    title: 'Thu tiền', deposit: 'Nhận cọc', nothing: 'Chưa có gì để thu. Dịch vụ làm xong sẽ hiện ở đây.', allDone: 'Không còn gì để thu hôm nay.', pick: 'Đánh dấu khoản nợ mà bệnh nhân trả hôm nay.',
    session: '{what}, buổi {n}/{total}', unpriced: 'Chưa có giá', discount: 'Giảm giá', discountOn: 'Giảm giá, {plan}', off: 'Giảm {percent}%', offPlain: 'Giảm giá', owedFrom: 'Còn nợ ngày {date}', open: '{n} dịch vụ chưa làm xong', toPay: 'Phải thu', withVat: 'đã gồm VAT',
    method: 'Hình thức', amount: 'Số tiền nhận', held: 'Đang giữ cọc {amount}', reference: 'Mã giao dịch, không bắt buộc', leaves: 'Còn nợ lại {amount}.', tooMuch: 'Nhiều hơn số phải thu.', take: 'Thu {amount}', alongside: 'Hoá đơn được lập cùng lúc.', only: 'Chỉ lập hoá đơn, thu sau',
    paid: 'Đã thu {amount}, {method}', billed: 'Đã lập hoá đơn, chưa thu tiền', numbers: 'Hoá đơn {numbers}', left: 'Còn nợ {amount}', changed: '{why} Số tiền mới đang hiện ở đây.',
    made: 'Hoá đơn đã lập', rowPaid: 'Đã thu', rowOwed: 'Chưa thu đủ',
    desk: 'Quầy thu tiền', ready: 'Đã xong, chờ thu tiền: {n}', seesIt: 'Lễ tân mở bệnh nhân này là thấy ngay để thu tiền.', nothingReady: 'Chưa có gì chờ thu tiền. Dịch vụ nào làm xong, quầy thấy ngay dịch vụ đó.',
  },
})
