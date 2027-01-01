/**
 * The clinic's paper form, "Tiền sử y khoa" and "Tiền sử nha khoa": its
 * questions, order and numbers, with the English beside it (`english.ts`). The
 * patient's page and the clinic's page both get their questions from the API.
 *
 * This is version 1, and it never changes: forms signed with it are read with
 * it. The clinic's own lists are later versions, in `health_question_set`.
 * Where the wording differs from the paper, and why: `Design/plan/decisions.md`,
 * 2026-12-27.
 */

export interface Option { value: string; label: string }

export interface Question {
  id: string
  /** As on the paper; its question 18 asks two things, 18a and 18b. */
  number: string
  text: string
  /** The answer in a few words, for the summary and the health record. */
  short: string
  hint: string | null
  /** None: the question is only written, and may be left empty. */
  choices: readonly Option[]
  /** The choice that opens the options and the box. */
  opensOn: string | null
  options: readonly Option[]
  /** What the box asks for; null for no box. */
  detail: string | null
  /** The choices worth the doctor's attention. */
  notice: readonly string[]
  /** For the doctor and the manager only (HIV, mental health, addiction). */
  isPrivate: boolean
}

export interface Page { part: 'Medical' | 'Dental'; title: string; questions: readonly Question[] }

export type HealthField = 'allergies' | 'medications' | 'conditions'

/** What "Có" writes into the clinic's own record: "Cao huyết áp: từ năm 2023". */
export interface RecordRule {
  field: HealthField
  /** Only what they chose and typed, "Penicillin", without the name of the question before it. */
  alone?: true
  /** In place of `short`. */
  name?: string
  /** When they said "Có" and nothing more, in place of "…, chưa nói rõ". */
  unclear?: string
}

/** A question as it is kept: in Vietnamese, with the English where somebody wrote it. */
export interface KeptQuestion extends Question {
  record: RecordRule | null
  /** `options`: the label of each, by its value. */
  en: { text: string | null; short: string | null; detail: string | null; hint: string | null; options: Readonly<Record<string, string>> }
}
export interface KeptPage extends Page { titleEn: string | null; questions: readonly KeptQuestion[] }
/** One version of the whole form. */
export interface QuestionSet { version: number; pages: readonly KeptPage[] }

export const YES: Option = { value: 'Yes', label: 'Có' }
export const NO: Option = { value: 'No', label: 'Không' }
const UNSURE: Option = { value: 'Unsure', label: 'Không biết' }
export const IN_PERSON: Option = { value: 'InPerson', label: 'Nói riêng với bác sĩ' }
const NOT_APPLICABLE: Option = { value: 'NotApplicable', label: 'Không áp dụng' }

export const DESCRIBE = 'Mô tả'
const NOTE = 'Ghi chú'

const ask = (id: string, text: string, short: string, detail: string | null = DESCRIBE, more: Partial<Question> = {}): Question => ({
  id, number: id.slice(1), text, short, detail, hint: null, options: [], opensOn: 'Yes', notice: ['Yes'], isPrivate: false,
  choices: id.startsWith('d') ? [YES, NO, UNSURE] : [YES, NO], ...more,
})
/** May be answered in person: a patient beside their family might otherwise just press "Không". */
const PRIVATE: Partial<Question> = { choices: [YES, NO, IN_PERSON], notice: ['Yes', 'InPerson'], isPrivate: true }
/** The clinic does not record a patient's sex, so the question goes to everyone. */
const WOMEN: Partial<Question> = { choices: [YES, NO, NOT_APPLICABLE] }

export const PAGES: readonly Page[] = [
  { part: 'Medical', title: 'Sức khoẻ chung và tim mạch', questions: [
    ask('m1', 'Bạn cảm thấy sức khoẻ của mình có tốt không?', 'Sức khoẻ không tốt', DESCRIBE, { opensOn: 'No', notice: ['No'] }),
    ask('m2', 'Hiện tại hoặc trong một năm qua bạn có cần chăm sóc sức khoẻ không?', 'Điều trị trong một năm qua', 'Bạn đã điều trị gì?'),
    ask('m3', 'Bạn có đang dùng thuốc gì không, kể cả thuốc tránh thai?', 'Đang dùng thuốc', 'Tên thuốc đang sử dụng'),
    ask('m4', 'Bạn đang có hoặc từng có bất kỳ vấn đề gì về tim mạch hay chảy máu không?', 'Tim mạch hoặc chảy máu'),
    ask('m5', 'Bạn đã từng nghe về tình trạng bạn có tiếng thổi tim không?', 'Tiếng thổi tim'),
    ask('m6', 'Bạn có dùng thuốc kháng sinh để điều trị bệnh tim không?', 'Kháng sinh vì bệnh tim'),
  ] },
  { part: 'Medical', title: 'Bệnh đang có hoặc từng mắc', questions: [
    ask('m7', 'Bạn đang có hoặc từng có tình trạng cao huyết áp không?', 'Cao huyết áp'),
    ask('m8', 'Bạn đã từng được chẩn đoán có dương tính HIV hay AIDS không?', 'HIV/AIDS', DESCRIBE, PRIVATE),
    ask('m9', 'Bạn có bị viêm gan hay bệnh về gan không?', 'Bệnh gan'),
    ask('m10', 'Bạn có từng bị những vấn đề sau hay không?', 'Bệnh từng mắc', 'Bệnh khác', {
      hint: 'Sốt thấp khớp, hen suyễn, rối loạn máu, đái tháo đường, viêm khớp, lao, giang mai, đau tim, bệnh thận, rối loạn miễn dịch hoặc bệnh khác.',
      options: [
        { value: 'RheumaticFever', label: 'Sốt thấp khớp' }, { value: 'Asthma', label: 'Hen suyễn' }, { value: 'BloodDisorder', label: 'Rối loạn máu' },
        { value: 'Diabetes', label: 'Đái tháo đường' }, { value: 'RheumatoidArthritis', label: 'Viêm khớp dạng thấp' }, { value: 'Arthritis', label: 'Viêm khớp' },
        { value: 'Tuberculosis', label: 'Lao' }, { value: 'Syphilis', label: 'Giang mai' }, { value: 'HeartAttack', label: 'Đau tim' },
        { value: 'KidneyDisease', label: 'Bệnh thận' }, { value: 'ImmuneDisorder', label: 'Rối loạn hệ thống miễn dịch' },
      ],
    }),
    ask('m11', 'Bạn có dễ chảy máu không?', 'Dễ chảy máu', NOTE),
  ] },
  { part: 'Medical', title: 'Thuốc và dị ứng', questions: [
    ask('m12', 'Bạn đã từng phản ứng trầm trọng hoặc không đặc hiệu, hoặc có dị ứng với các thuốc sau hay không?', 'Dị ứng thuốc', null, {
      hint: 'Penicillin, Ibuprofen, Aspirin, Codeine, Acetaminophen, Barbiturates.',
      options: [
        { value: 'Penicillin', label: 'Penicillin' }, { value: 'Ibuprofen', label: 'Ibuprofen' }, { value: 'Aspirin', label: 'Aspirin' }, { value: 'Codeine', label: 'Codeine' },
        { value: 'Acetaminophen', label: 'Acetaminophen (Paracetamol, Panadol)' }, { value: 'Barbiturates', label: 'Barbiturates (thuốc an thần, gây ngủ)' },
      ],
    }),
    ask('m13', 'Bạn có đang dùng thuốc nào dưới đây không?', 'Nhóm thuốc đang dùng', 'Thuốc khác', {
      hint: 'Kháng sinh, thuốc tim, chống đông máu, nitroglycerin, aspirin, chống dị ứng, an thần, tránh thai dạng uống, insulin.',
      options: [
        { value: 'Antibiotics', label: 'Kháng sinh' }, { value: 'HeartMedicine', label: 'Thuốc điều trị bệnh tim' }, { value: 'BloodThinner', label: 'Thuốc chống đông máu' },
        { value: 'Nitroglycerin', label: 'Nitroglycerin (đau thắt ngực)' }, { value: 'Aspirin', label: 'Aspirin' }, { value: 'Antihistamine', label: 'Antihistamine (chống dị ứng)' },
        { value: 'Tranquilizers', label: 'Tranquilizers (thuốc an thần)' }, { value: 'OralContraceptive', label: 'Thuốc tránh thai dạng uống' }, { value: 'Insulin', label: 'Insulin' },
      ],
    }),
    ask('m14', 'Bạn có dễ bị ngất không?', 'Dễ ngất'),
    ask('m15', 'Bạn có dị ứng với bất kỳ cái gì không?', 'Dị ứng khác', 'Mô tả, ví dụ: hải sản, găng tay cao su'),
  ] },
  { part: 'Medical', title: 'Thói quen và tình trạng hiện tại', questions: [
    ask('m16', 'Bạn đã từng suy nhược thần kinh hoặc điều trị tâm thần trước đây?', 'Suy nhược thần kinh, tâm thần', DESCRIBE, PRIVATE),
    ask('m17', 'Bạn có nghiện rượu hoặc thuốc?', 'Nghiện rượu hoặc thuốc', null, PRIVATE),
    ask('m18a', 'Phụ nữ: Bạn có đang mang thai?', 'Đang mang thai', NOTE, WOMEN),
    ask('m18b', 'Phụ nữ: Bạn có đang cho con bú?', 'Đang cho con bú', NOTE, WOMEN),
    ask('m19', 'Hiện tại bạn có đang bị đau gì không?', 'Đang đau'),
    ask('m20', 'Bạn có hút thuốc không?', 'Hút thuốc', 'Bao nhiêu điếu mỗi ngày?'),
    ask('m21', 'Bạn có uống rượu không?', 'Uống rượu', 'Có thường xuyên không?'),
  ] },
  { part: 'Dental', title: 'Chăm sóc răng hằng ngày', questions: [
    ask('d1', 'Bạn chải răng có thường xuyên không?', 'Không chải răng thường xuyên', null, { opensOn: null, notice: ['No'] }),
    ask('d2', 'Bạn có sử dụng chỉ nha khoa?', 'Không dùng chỉ nha khoa', null, { opensOn: null, notice: ['No'] }),
    ask('d3', 'Bạn có sử dụng nước súc miệng?', 'Nước súc miệng', 'Loại nào?', { notice: [] }),
    ask('d4', 'Bạn có sử dụng sản phẩm chăm sóc răng miệng tại nhà khác không?', 'Sản phẩm chăm sóc khác', 'Loại nào?', { notice: [] }),
  ] },
  { part: 'Dental', title: 'Răng và nướu', questions: [
    ask('d5', 'Lần gần đây nhất bạn gặp nha sĩ là khi nào?', 'Lần gặp nha sĩ gần nhất', null, {
      opensOn: null, notice: ['Under6Months', 'Under1Year', 'Over1Year', 'Never', 'Unsure'],
      choices: [
        { value: 'Under6Months', label: 'Dưới 6 tháng' }, { value: 'Under1Year', label: '6 tháng đến 1 năm' }, { value: 'Over1Year', label: 'Hơn 1 năm' },
        { value: 'Never', label: 'Chưa từng' }, { value: 'Unsure', label: 'Không nhớ' },
      ],
    }),
    ask('d6', 'Gần đây, răng của bạn có bị đau hoặc khó chịu không?', 'Răng đau, khó chịu', 'Răng nào, đau như thế nào?'),
    ask('d7', 'Nướu của bạn có chảy máu không?', 'Chảy máu nướu'),
    ask('d8', 'Răng của bạn có lung lay không?', 'Răng lung lay'),
    ask('d9', 'Bạn có mang hàm giả toàn phần hoặc bán phần không?', 'Mang hàm giả'),
    ask('d10', 'Bạn đã từng được chẩn đoán có bệnh về nướu răng không?', 'Bệnh nướu'),
    ask('d11', 'Răng của bạn có nhạy cảm với nóng, lạnh, ngọt hay áp lực không?', 'Răng nhạy cảm'),
  ] },
  { part: 'Dental', title: 'Khớp hàm và thói quen', questions: [
    ask('d12', 'Bạn có bất kỳ tiếng kêu lụp cụp ở khớp thái dương hàm không?', 'Khớp hàm kêu lụp cụp'),
    ask('d13', 'Bạn có nghiến răng không?', 'Nghiến răng'),
    ask('d14', 'Bạn có đang mang máng nhai?', 'Mang máng nhai'),
    ask('d15', 'Bạn đã từng điều trị chỉnh nha trước đây?', 'Từng chỉnh nha'),
    ask('d16', 'Bạn có bị khô miệng không?', 'Khô miệng'),
    ask('d17', 'Bạn có bị giắt thức ăn giữa các răng không?', 'Giắt thức ăn'),
  ] },
  { part: 'Dental', title: 'Những lần điều trị trước', questions: [
    ask('d18', 'Bạn có bất kỳ vấn đề hoặc trải nghiệm khó chịu liên quan tới điều trị nha khoa trước đây không?', 'Trải nghiệm khó chịu trước đây'),
    ask('d19', 'Bạn có sợ hãi hoặc lo lắng liên quan tới điều trị nha khoa trước đây không?', 'Sợ hoặc lo lắng'),
    ask('d20', 'Bạn có từng phải điều trị y khoa trước khi điều trị nha khoa trước đây không?', 'Từng phải điều trị y khoa trước'),
    ask('d21', 'Bạn có bất kỳ phản ứng với thuốc tê được sử dụng điều trị nha khoa trước đây không?', 'Phản ứng thuốc tê'),
    ask('d22', 'Bạn có hài lòng với nụ cười của bạn không?', 'Chưa hài lòng với nụ cười', 'Bạn chưa hài lòng ở điểm nào?', { opensOn: 'No', notice: ['No'] }),
    ask('d23', 'Bạn muốn thay đổi những gì về tình trạng sức khỏe răng miệng hiện tại của bạn?', 'Muốn thay đổi', DESCRIBE, { choices: [], opensOn: null, notice: [] }),
  ] },
]

export const QUESTIONS: readonly Question[] = PAGES.flatMap((p) => p.questions)

/** What the paper's questions write into the record. HIV, mental health and addiction never do. */
export const RECORDS: Readonly<Record<string, RecordRule>> = {
  m12: { field: 'allergies', alone: true }, m15: { field: 'allergies', alone: true }, d21: { field: 'allergies', name: 'Thuốc tê' },
  m3: { field: 'medications', alone: true }, m13: { field: 'medications', alone: true, unclear: 'Nhóm thuốc chưa nói rõ' },
  m10: { field: 'conditions', alone: true },
  ...Object.fromEntries(['m4', 'm5', 'm7', 'm9', 'm11', 'm14', 'm18a', 'm18b'].map((id): [string, RecordRule] => [id, { field: 'conditions' }])),
}
