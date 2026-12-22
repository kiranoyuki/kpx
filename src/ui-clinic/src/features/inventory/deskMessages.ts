import { defineMessages } from '../../shared/i18n/messages'

export const stockMessages = defineMessages({
  en: {
    title: 'Stock', item: 'Item', onHand: 'On hand', lots: 'Lots and expiry', min: 'Minimum {n} {unit}', low: 'Running low', out: 'Out of stock', lot: '{lot}: {n}, expires {date}', soon: 'Expiring soon', expired: 'Expired', noLots: 'No lots left', none: 'No stock items.', details: 'Materials, write-offs and movement history',
    receive: 'Receive', receiveTitle: 'Receive: {name}', received: 'Stock received.', use: 'Use', useTitle: 'Use: {name}', used: 'Use recorded.', useIntro: 'Taken from the lot that expires first.', quantity: 'Quantity ({unit})', expiry: 'Expiry date', lotNumber: 'Lot number', cost: 'Unit cost (đ)', forWhom: 'Note',
  },
  vi: {
    title: 'Kho vật tư', item: 'Vật tư', onHand: 'Còn', lots: 'Lô và hạn dùng', min: 'Tối thiểu {n} {unit}', low: 'Sắp hết', out: 'Đã hết', lot: '{lot}: {n}, hạn {date}', soon: 'Sắp hết hạn', expired: 'Đã hết hạn', noLots: 'Không còn lô nào', none: 'Chưa có vật tư nào.', details: 'Định mức, huỷ lô và lịch sử xuất nhập',
    receive: 'Nhập kho', receiveTitle: 'Nhập kho: {name}', received: 'Đã nhập kho.', use: 'Xuất dùng', useTitle: 'Xuất dùng: {name}', used: 'Đã ghi xuất dùng.', useIntro: 'Tự lấy từ lô gần hết hạn trước.', quantity: 'Số lượng ({unit})', expiry: 'Hạn dùng', lotNumber: 'Số lô', cost: 'Đơn giá nhập (đ)', forWhom: 'Dùng cho việc gì',
  },
})
