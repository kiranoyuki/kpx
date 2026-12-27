import { defineMessages } from '../../shared/i18n/messages'

export const recordMessages = defineMessages({
  en: {
    title: 'Clinical record', open: 'Open record', none: 'Nothing on the record yet.', noPlan: 'This patient has no open plan. Once there is one, this record is inside it.',
    chart: 'Tooth chart', showMilk: 'Show milk teeth', hideMilk: 'Hide milk teeth', 'legend.care': 'Needs treatment', 'legend.watch': 'Watching', 'legend.fixed': 'Restored', 'legend.gone': 'Missing or not erupted', 'legend.planned': 'In this plan',
    tooth: 'Tooth {code}', inPlan: 'in this plan', pick: 'Choose a tooth on the chart to see and record its condition.',
    state: 'Condition', work: 'Treatment', nothingHere: 'Nothing recorded on this tooth.', noWork: 'No item for this tooth yet.', record: 'Record condition', addItem: 'Add item', addToPlan: 'Add to plan', watching: 'Watching', mistake: 'Mistake',
    findings: 'Recorded conditions', 'col.tooth': 'Tooth', 'col.by': 'Recorded', unplanned: 'Not in any plan', noItem: 'No item', showWrong: 'Show {n} marked as mistakes', hideWrong: 'Hide mistakes', resolved: 'Treated', wrong: 'Mistake', noFindings: 'No condition recorded. Choose a tooth to start.',
    sessions: 'Sessions done', noSessions: 'No sessions yet.', nth: 'session {n}/{total}', noNote: 'No note', corrected: 'Corrected', materials: 'Materials: {list}', editNote: 'Edit note', addMaterial: 'Record material',
    recent: 'Recent record entries', 'recent.health': 'Medical history', 'recent.found': 'Recorded: {what}', 'recent.treated': 'Treated: {what}', 'recent.mistake': 'Mistake: {what}', 'recent.started': 'Started: {what}', 'recent.done': 'Did: {what}', 'recent.corrected': 'Corrected: {what}', 'recent.media': 'Film or photo', reasonIs: 'Reason: {reason}',
    onTooth: 'tooth {code}, {what}', recordTitle: 'Record the condition of tooth {code}', recordOk: 'Save to record', recorded: 'Saved to the record.', surfaces: 'Surfaces', grade: 'Class', gradeIs: 'class {grade}', decayLevel: 'How deep the decay is', notStated: 'Not stated', watch: 'Only watch it; no treatment needed yet', examinedBy: 'Examining doctor',
    'surface.M': 'Mesial', 'surface.O': 'Occlusal', 'surface.I': 'Incisal', 'surface.D': 'Distal', 'surface.B': 'Buccal', 'surface.L': 'Lingual',
    mistakeTitle: 'Mark as a mistake', mistakeIntro: 'This stays on the record but leaves the chart: {what}.', mistakeReason: 'What was wrong', mistakeDone: 'Marked as a mistake.',
    noteTitle: 'Correct the session note', noteIntro: '{what}. The old note is kept in the history.', noteOk: 'Save new note', noteDone: 'New note saved.', whatDone: 'What was done', whyNote: 'Why it changes',
    materialTitle: 'Record material used', materialIntro: '{what}. Taken from the lot that expires first.', materialOk: 'Record material', materialDone: 'Material recorded.', material: 'Material', left: '{name}, {n} {unit} left', quantity: 'Quantity',
  },
  vi: {
    title: 'Hồ sơ lâm sàng', open: 'Mở hồ sơ', none: 'Chưa ghi nhận tình trạng nào.', noPlan: 'Bệnh nhân chưa có kế hoạch đang mở. Khi có, hồ sơ này nằm ngay trong kế hoạch.',
    chart: 'Sơ đồ răng', showMilk: 'Hiện răng sữa', hideMilk: 'Ẩn răng sữa', 'legend.care': 'Cần điều trị', 'legend.watch': 'Theo dõi', 'legend.fixed': 'Đã phục hồi', 'legend.gone': 'Mất hoặc chưa mọc', 'legend.planned': 'Có trong kế hoạch này',
    tooth: 'Răng {code}', inPlan: 'có trong kế hoạch này', pick: 'Bấm vào một răng trên sơ đồ để xem và ghi tình trạng.',
    state: 'Tình trạng', work: 'Điều trị', nothingHere: 'Chưa ghi nhận gì trên răng này.', noWork: 'Chưa có hạng mục nào cho răng này.', record: 'Ghi tình trạng', addItem: 'Thêm hạng mục', addToPlan: 'Thêm vào kế hoạch', watching: 'Theo dõi', mistake: 'Ghi nhầm',
    findings: 'Tình trạng đã ghi nhận', 'col.tooth': 'Răng', 'col.by': 'Ghi nhận', unplanned: 'Chưa có trong kế hoạch', noItem: 'Không có hạng mục', showWrong: 'Hiện {n} mục ghi nhầm', hideWrong: 'Ẩn mục ghi nhầm', resolved: 'Đã xử lý', wrong: 'Ghi nhầm', noFindings: 'Chưa ghi nhận tình trạng nào. Bấm vào một răng để bắt đầu.',
    sessions: 'Các buổi đã làm', noSessions: 'Chưa có buổi điều trị nào.', nth: 'buổi {n}/{total}', noNote: 'Không có ghi chú', corrected: 'Đã sửa', materials: 'Vật tư: {list}', editNote: 'Sửa ghi chú', addMaterial: 'Ghi vật tư',
    recent: 'Ghi gần đây trong hồ sơ', 'recent.health': 'Tiền sử bệnh', 'recent.found': 'Ghi nhận: {what}', 'recent.treated': 'Đã xử lý: {what}', 'recent.mistake': 'Ghi nhầm: {what}', 'recent.started': 'Bắt đầu làm: {what}', 'recent.done': 'Đã làm: {what}', 'recent.corrected': 'Đính chính: {what}', 'recent.media': 'Phim, ảnh', reasonIs: 'Lý do: {reason}',
    onTooth: 'răng {code}, {what}', recordTitle: 'Ghi tình trạng răng {code}', recordOk: 'Lưu vào hồ sơ', recorded: 'Đã ghi vào hồ sơ.', surfaces: 'Mặt răng', grade: 'Phân loại', gradeIs: 'phân loại {grade}', decayLevel: 'Mức sâu', notStated: 'Không ghi', watch: 'Chỉ theo dõi, chưa cần điều trị', examinedBy: 'Bác sĩ khám',
    'surface.M': 'Gần', 'surface.O': 'Nhai', 'surface.I': 'Cạnh cắn', 'surface.D': 'Xa', 'surface.B': 'Ngoài', 'surface.L': 'Trong',
    mistakeTitle: 'Đánh dấu ghi nhầm', mistakeIntro: 'Dòng này vẫn nằm trong hồ sơ, chỉ không còn hiện trên sơ đồ: {what}.', mistakeReason: 'Nhầm ở đâu', mistakeDone: 'Đã đánh dấu ghi nhầm.',
    noteTitle: 'Sửa ghi chú buổi điều trị', noteIntro: '{what}. Ghi chú cũ vẫn được giữ trong lịch sử.', noteOk: 'Lưu ghi chú mới', noteDone: 'Đã lưu ghi chú mới.', whatDone: 'Đã làm gì', whyNote: 'Lý do sửa',
    materialTitle: 'Ghi vật tư đã dùng', materialIntro: '{what}. Trừ vào kho, lấy từ lô gần hết hạn trước.', materialOk: 'Ghi vật tư', materialDone: 'Đã ghi vật tư.', material: 'Vật tư', left: '{name}, còn {n} {unit}', quantity: 'Số lượng',
  },
})
