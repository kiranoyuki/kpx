import { defineMessages } from '../../shared/i18n/messages'

/** The words of "Bảng giá labo". */
export const listMessages = defineMessages({
  en: {
    labs: 'Labs', find: 'Find an item', name: 'Item', unit: 'Unit', price: 'Price', note: 'Note', more: 'What to do', none: '{lab} has no items yet.', noMatch: 'No items match.', noLabs: 'No lab yet. Add one to write its price list.',
    add: '+ Add an item', copy: 'Copy from another lab', copyInto: 'Copy into {lab}', copyFrom: 'Copy from', copyIntro: 'Names, units, prices and notes are copied. An item {lab} already has stays as it is.', copyOk: 'Copy', labWith: '{lab} ({n} items)', copied: 'Items copied: {n}.',
    save: 'Save', close: 'Close', enter: 'Enter saves it and opens the next one.', editOf: 'Change {name}', dropOf: 'Delete {name}', drop: 'Delete', added: '{name} added.', saved: '{name} saved.', dropped: '{name} deleted.', undo: 'Undo', noName: 'Write the name of the item.', noPrice: 'Not written',
    dropLab: 'Delete lab', dropLabAsk: 'Delete {lab}?', dropLabWhy: 'Old orders go on naming the lab, its items and prices.', dropLabList: 'Its price list goes too. Items: {n}.', labKept: '{lab} cannot be deleted yet', labKeptWhy: 'It still has {n} orders to finish. It can be deleted once they are fitted or cancelled.',
  },
  vi: {
    labs: 'Các labo', find: 'Tìm hàng', name: 'Tên hàng', unit: 'ĐVT', price: 'Đơn giá', note: 'Ghi chú', more: 'Việc', none: '{lab} chưa có hàng nào.', noMatch: 'Không có hàng nào khớp.', noLabs: 'Chưa có labo nào. Thêm một labo để ghi bảng giá.',
    add: '+ Thêm hàng', copy: 'Chép từ labo khác', copyInto: 'Chép vào {lab}', copyFrom: 'Chép từ', copyIntro: 'Chép cả tên, đơn vị, giá và ghi chú. Hàng {lab} đã có thì giữ nguyên.', copyOk: 'Chép', labWith: '{lab} ({n} hàng)', copied: 'Đã chép {n} hàng.',
    save: 'Lưu', close: 'Đóng', enter: 'Enter để lưu và thêm hàng tiếp theo.', editOf: 'Sửa {name}', dropOf: 'Xoá {name}', drop: 'Xoá', added: 'Đã thêm {name}.', saved: 'Đã lưu {name}.', dropped: 'Đã xoá {name}.', undo: 'Hoàn tác', noName: 'Nhập tên hàng.', noPrice: 'Chưa ghi',
    dropLab: 'Xoá labo', dropLabAsk: 'Xoá {lab}?', dropLabWhy: 'Các phiếu cũ vẫn ghi tên labo, hàng và giá.', dropLabList: 'Bảng giá {n} hàng của labo này cũng mất.', labKept: 'Chưa xoá được {lab}', labKeptWhy: 'Labo này đang có {n} phiếu chưa xong. Xoá được khi các phiếu đó đã gắn hoặc đã huỷ.',
  },
})
