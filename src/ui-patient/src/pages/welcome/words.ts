/** What the form says around its questions; the questions themselves come from the API, in the same language. */

import { useLang, type Lang } from '../../i18n'

const vi = {
  loading: 'Đang mở phiếu…',
  hello: (name: string) => `Xin chào, ${name}!`,
  thanksForComing: (clinic: string) => `Cảm ơn bạn đã đến với ${clinic}. Trước khi khám, mời bạn trả lời vài câu hỏi về sức khoẻ, để bác sĩ chọn thuốc và cách điều trị an toàn cho bạn.`,
  mostlyTaps: 'Phần lớn chỉ cần chạm “Có” hoặc “Không”.',
  details: 'Thông tin của bạn', review: 'Xem lại và ký tên',
  Medical: 'Tiền sử y khoa', Dental: 'Tiền sử nha khoa',
  count: (n: number) => `${String(n)} câu`,
  start: 'Bắt đầu', resume: 'Tiếp tục', back: 'Quay lại', next: 'Tiếp', sign: 'Ký và gửi', right: 'Đúng rồi, tiếp tục',
  help: 'Cần giúp đỡ, bạn cứ hỏi lễ tân.',
  answered: (n: number, of: number) => `Đã trả lời ${String(n)}/${String(of)}`,
  range: (from: string, to: string, of: number) => `Câu ${from} đến ${to} trong ${String(of)} câu`,
  areTheseRight: 'Thông tin này đã đúng chưa?',
  name: 'Họ tên', born: 'Ngày sinh', phone: 'Số điện thoại', doctor: 'Bác sĩ điều trị', notKnown: 'Chưa ghi', doctorLater: 'Phòng khám sẽ sắp xếp',
  somethingWrong: 'Có chỗ chưa đúng', whatIsWrong: 'Chỗ nào chưa đúng?', deskWillFix: 'Lễ tân sẽ xem lại giúp bạn.',
  onlyTheDoctor: 'Chỉ bác sĩ và quản lý đọc câu trả lời này.', mayBeEmpty: 'Có thể để trống', pickAll: 'Chọn tất cả mục đúng với bạn',
  notAnswered: 'Bạn chưa trả lời câu này.', stillLeft: (n: number) => `Còn ${String(n)} câu chưa trả lời`,
  checkFirst: 'Xem lại trước khi ký', checkLead: 'Đây là những câu bác sĩ sẽ lưu ý. Bạn có thể quay lại để xem các câu khác.', nothingToNote: 'Không có câu nào cần lưu ý.',
  change: 'Sửa', changeOf: (what: string) => `Sửa: ${what}`,
  oath: 'Tôi xác nhận rằng câu trả lời cho các câu hỏi đã nêu là chính xác với tình trạng sức khoẻ của tôi. Vì bất kỳ sự thay đổi về tình trạng sức khỏe của tôi hoặc loại thuốc tôi dùng có thể ảnh hưởng đến việc điều trị nha khoa, tôi hiểu rõ tầm quan trọng của nó và đồng ý chịu trách nhiệm thông báo cho nha sĩ về bất kỳ thay đổi nào trong bất kỳ cuộc hẹn tiếp theo.',
  signer: 'Người ký', Patient: 'Bệnh nhân', Guardian: 'Cha mẹ, người giám hộ', signerName: 'Họ tên người ký', needSignerName: 'Xin ghi họ tên người ký',
  signHere: 'Ký tên vào khung', signAgain: 'Ký lại', signBox: 'Khung ký tên', needSignature: 'Xin ký tên vào khung', date: (d: string) => `Ngày: ${d}`,
  thanks: 'Cảm ơn bạn!', thanksLead: 'Bác sĩ sẽ đọc câu trả lời trước khi khám. Mời bạn ngồi chờ, chúng tôi sẽ gọi tên bạn.', handBack: 'Nếu đang dùng máy của phòng khám, xin đưa lại cho lễ tân.',
  signedAlready: 'Phiếu này đã được ký', closed: 'Phiếu này không còn mở', closedLead: 'Bạn vui lòng xin lễ tân mã mới.',
  unreachable: (phone: string) => `Không kết nối được tới phòng khám lúc này. Vui lòng thử lại hoặc gọi ${phone}.`, retry: 'Thử lại',
}
type Say = typeof vi

const en: Say = {
  loading: 'Opening the form…',
  hello: (name: string) => `Hello, ${name}!`,
  thanksForComing: (clinic: string) => `Thank you for coming to ${clinic}. Before we see you, please answer a few questions about your health, so the doctor can choose medicines and treatment that are safe for you.`,
  mostlyTaps: 'Most of them only need a tap on “Yes” or “No”.',
  details: 'Your details', review: 'Check and sign',
  Medical: 'Medical history', Dental: 'Dental history',
  count: (n: number) => `${String(n)} questions`,
  start: 'Start', resume: 'Carry on', back: 'Back', next: 'Next', sign: 'Sign and send', right: 'Yes, carry on',
  help: 'If you need help, please ask reception.',
  answered: (n: number, of: number) => `${String(n)} of ${String(of)} answered`,
  range: (from: string, to: string, of: number) => `Questions ${from} to ${to} of ${String(of)}`,
  areTheseRight: 'Are these details right?',
  name: 'Name', born: 'Date of birth', phone: 'Phone number', doctor: 'Your doctor', notKnown: 'Not recorded', doctorLater: 'The clinic will arrange this',
  somethingWrong: 'Something is wrong', whatIsWrong: 'What is wrong?', deskWillFix: 'Reception will look at it for you.',
  onlyTheDoctor: 'Only the doctor and the manager read this answer.', mayBeEmpty: 'You can leave this empty', pickAll: 'Choose all that apply to you',
  notAnswered: 'You have not answered this one.', stillLeft: (n: number) => (n === 1 ? '1 question left to answer' : `${String(n)} questions left to answer`),
  checkFirst: 'Check before you sign', checkLead: 'These are the answers the doctor will notice. You can go back to see the others.', nothingToNote: 'There is nothing to notice.',
  change: 'Change', changeOf: (what: string) => `Change: ${what}`,
  oath: 'I confirm that my answers to the questions above are accurate about my health. Because any change in my health or in the medicines I take can affect dental treatment, I understand how important this is and agree to be responsible for telling the dentist about any change at any later appointment.',
  signer: 'Who is signing', Patient: 'The patient', Guardian: 'A parent or guardian', signerName: 'Name of the person signing', needSignerName: 'Please give the name of the person signing',
  signHere: 'Sign in the box', signAgain: 'Sign again', signBox: 'Signature box', needSignature: 'Please sign in the box', date: (d: string) => `Date: ${d}`,
  thanks: 'Thank you!', thanksLead: 'The doctor will read your answers before seeing you. Please take a seat; we will call your name.', handBack: 'If you are using the clinic’s device, please hand it back to reception.',
  signedAlready: 'This form has been signed', closed: 'This form is no longer open', closedLead: 'Please ask reception for a new code.',
  unreachable: (phone: string) => `We cannot reach the clinic right now. Please try again or call ${phone}.`, retry: 'Try again',
}

const WORDS: Record<Lang, Say> = { vi, en }
export const useSay = (): Say => WORDS[useLang().lang]
