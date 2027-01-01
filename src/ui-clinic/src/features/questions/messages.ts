import { defineMessages } from '../../shared/i18n/messages'

export const questionMessages = defineMessages({
  en: {
    title: 'Health questions', sub: 'New patients answer these. Each part is one page on their phone.', parts: 'Parts of the form', 'part.Medical': 'Medical history', 'part.Dental': 'Dental history',
    addPart: 'Add a part', addPartTo: 'Add a part to {part}', partName: 'Name of the part', partWhy: 'Each part is one page on the patient\'s phone.', add: 'Add', save: 'Save', rename: 'Rename', renameTitle: 'Rename the part',
    count: '{n} questions', empty: 'This part has no questions. An empty part is not kept when the list is applied.', partCut: 'This part will be deleted with its questions.', keepPart: 'Keep this part',
    cutPart: 'Delete the part', cutPartTitle: 'Delete the part “{title}”?', cutPartWhy: 'Its {n} questions will be deleted too.', cutPartFills: 'They fill in {fills} in the record. Patients will no longer be asked.',
    up: 'Up', down: 'Down', cut: 'Delete', keep: 'Keep', cutTitle: 'Delete “{short}”?', cutQuestion: 'Delete the question', keepIt: 'Keep it',
    cutFills: 'This question fills in {fills} in the record. New forms will not ask it any more, so the doctor has to write that in.', cutAllergy: 'This question fills in {fills} in the record. New forms will not ask it any more, and the red warning will not come from it.',
    'mark.new': 'New', 'mark.changed': 'Changed', 'mark.cut': 'To be deleted',
    'kind.Choice': 'Chooses one', 'kind.Written': 'Written', items: '{n} to choose from', 'choice.Yes': 'Yes', 'choice.No': 'No', 'choice.Unsure': 'Not sure', 'choice.InPerson': 'Tells the doctor in person', 'choice.NotApplicable': 'Does not apply',
    fills: 'Goes into {fills}', 'fills.allergies': 'Allergies', 'fills.medications': 'Medicines', 'fills.conditions': 'Conditions', private: 'Only the doctor and the manager see it',
    waiting: '{n} changes not applied yet', signedStay: 'Signed forms keep the questions they were signed with.', apply: 'Apply to new forms', applied: 'Applied. Forms opened from now on ask these questions.', none: 'The form needs at least one question.',
    drop: 'Drop the changes', dropTitle: 'Drop {n} changes?', dropWhy: 'The list goes back to what patients are asked now.', dropNo: 'Keep them',
    leaveTitle: '{n} changes are not applied', leaveWhy: 'Patients are asked the old questions until the changes are applied.', stay: 'Stay here', leaveApply: 'Apply and leave',
    change: 'Change the questions',
  },
  vi: {
    title: 'Câu hỏi tiền sử', sub: 'Bệnh nhân mới trả lời những câu này. Mỗi phần là một trang trên điện thoại.', parts: 'Các phần của phiếu', 'part.Medical': 'Tiền sử y khoa', 'part.Dental': 'Tiền sử nha khoa',
    addPart: 'Thêm phần', addPartTo: 'Thêm phần vào {part}', partName: 'Tên phần', partWhy: 'Mỗi phần là một trang trên điện thoại của bệnh nhân.', add: 'Thêm', save: 'Lưu', rename: 'Đổi tên phần', renameTitle: 'Đổi tên phần',
    count: '{n} câu', empty: 'Phần này chưa có câu hỏi. Phần trống không được giữ lại khi áp dụng.', partCut: 'Phần này sẽ bị xoá cùng các câu hỏi trong đó.', keepPart: 'Giữ lại phần này',
    cutPart: 'Xoá phần', cutPartTitle: 'Xoá phần “{title}”?', cutPartWhy: '{n} câu hỏi trong phần này cũng bị xoá khỏi phiếu mới.', cutPartFills: 'Có câu điền {fills} vào hồ sơ. Những câu đó sẽ không còn được hỏi.',
    up: 'Lên', down: 'Xuống', cut: 'Xoá', keep: 'Giữ lại', cutTitle: 'Xoá câu “{short}”?', cutQuestion: 'Xoá câu hỏi', keepIt: 'Giữ lại',
    cutFills: 'Câu này điền {fills} vào hồ sơ. Xoá đi thì phiếu mới không hỏi câu này nữa, và bác sĩ phải tự ghi.', cutAllergy: 'Câu này điền {fills} vào hồ sơ. Xoá đi thì phiếu mới không hỏi câu này nữa, và cảnh báo đỏ không tự hiện từ câu này.',
    'mark.new': 'Mới', 'mark.changed': 'Đã sửa', 'mark.cut': 'Sẽ xoá',
    'kind.Choice': 'Chọn một', 'kind.Written': 'Tự viết', items: '{n} mục để chọn', 'choice.Yes': 'Có', 'choice.No': 'Không', 'choice.Unsure': 'Không biết', 'choice.InPerson': 'Nói riêng với bác sĩ', 'choice.NotApplicable': 'Không áp dụng',
    fills: 'Điền vào {fills}', 'fills.allergies': 'Dị ứng', 'fills.medications': 'Thuốc đang dùng', 'fills.conditions': 'Bệnh nền', private: 'Chỉ bác sĩ và quản lý xem',
    waiting: '{n} thay đổi chưa áp dụng', signedStay: 'Phiếu đã ký giữ nguyên câu hỏi cũ.', apply: 'Áp dụng cho phiếu mới', applied: 'Đã áp dụng. Phiếu mở từ bây giờ dùng bộ câu hỏi này.', none: 'Cần ít nhất một câu hỏi.',
    drop: 'Bỏ thay đổi', dropTitle: 'Bỏ {n} thay đổi?', dropWhy: 'Bộ câu hỏi trở lại như bệnh nhân đang được hỏi.', dropNo: 'Giữ lại',
    leaveTitle: '{n} thay đổi chưa áp dụng', leaveWhy: 'Bệnh nhân vẫn được hỏi những câu cũ cho đến khi áp dụng.', stay: 'Ở lại', leaveApply: 'Áp dụng rồi rời trang',
    change: 'Sửa bộ câu hỏi',
  },
})
