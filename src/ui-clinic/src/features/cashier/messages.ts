import { defineMessages } from '../../shared/i18n/messages'

export const cashierMessages = defineMessages({
  en: {
    title: 'Cashier', owed: 'To collect: {amount}', unpaid: 'Not fully paid', unbilled: 'Not invoiced yet', noUnbilled: 'All finished work has been invoiced.', held: 'Deposits held', noHeld: 'No deposits are held.', paid: 'Fully paid', none: 'No invoices.', details: 'Invoice details, credits and refunds',
    'col.invoice': 'Invoice', 'col.what': 'For', 'col.total': 'Total', 'col.paid': 'Paid', 'col.left': 'Left', settled: 'Settled', off: '{amount} off', credit: 'Credit: {what}', vat: 'including VAT {amount}',
    collect: 'Collect', collected: 'Money recorded.', collectIntro: '{patient}, {number}. Left to collect:', holding: 'Deposit held: {amount}.', amount: 'Amount (đ)', method: 'Method', reference: 'Transaction reference',
    refund: 'Refund', refunded: 'Refund recorded.', refundIntro: '{patient}, refund {amount}.', deposit: 'Take a deposit', deposited: 'Deposit recorded.', 'f.patient': 'Patient',
    bill: 'Create invoice', billed: 'Invoice created.', billIntro: '{patient}, {plan}. {amount} including VAT.', unpriced: 'no price set yet', receipt: 'The invoice keeps today’s prices and discount.',
  },
  vi: {
    title: 'Thu ngân', owed: 'Phải thu {amount}', unpaid: 'Chưa thu đủ', unbilled: 'Chưa lập hoá đơn', noUnbilled: 'Việc đã làm đều đã lập hoá đơn.', held: 'Tiền cọc đang giữ', noHeld: 'Không giữ khoản cọc nào.', paid: 'Đã thu đủ', none: 'Không có hoá đơn nào.', details: 'Chi tiết hoá đơn, điều chỉnh và hoàn tiền',
    'col.invoice': 'Hoá đơn', 'col.what': 'Nội dung', 'col.total': 'Tổng', 'col.paid': 'Đã thu', 'col.left': 'Còn lại', settled: 'Đã đủ', off: 'Giảm {amount}', credit: 'Ghi giảm: {what}', vat: 'đã gồm VAT {amount}',
    collect: 'Thu tiền', collected: 'Đã thu tiền.', collectIntro: '{patient}, {number}. Còn phải thu:', holding: 'Tiền cọc đang giữ {amount}.', amount: 'Số tiền (đ)', method: 'Hình thức', reference: 'Mã giao dịch',
    refund: 'Hoàn tiền', refunded: 'Đã hoàn tiền.', refundIntro: '{patient}, hoàn {amount}.', deposit: 'Nhận cọc', deposited: 'Đã nhận cọc.', 'f.patient': 'Bệnh nhân',
    bill: 'Lập hoá đơn', billed: 'Đã lập hoá đơn.', billIntro: '{patient}, {plan}. {amount} đã gồm VAT.', unpriced: 'chưa có giá', receipt: 'Hoá đơn giữ giá và mức giảm của hôm nay.',
  },
})
