/**
 * The four at-chair choices and what each one must carry (slice S9). Pure.
 *
 * | Choice        | The clinic's words | Must carry                                   | May carry |
 * |---------------|--------------------|----------------------------------------------|-----------|
 * | `KeepPlan`    | Giữ kế hoạch       | a note                                       | —         |
 * | `AddNow`      | Làm thêm ngay      | the procedure, the patient's consent, a quote | a note   |
 * | `AnotherDay`  | Ngày khác          | procedure, consent, quote and a note         | a follow-up task |
 * | `Considering` | Còn cân nhắc       | a note                                       | a follow-up task, only if the patient agreed to be contacted |
 *
 * This is the `chair_choice` CHECK block (`1201:368–386`) said once, in the
 * order a form is filled in, so the API refuses with a field before the
 * database would refuse without one.
 */

export const CHOICES = ['KeepPlan', 'AddNow', 'AnotherDay', 'Considering'] as const
export type Choice = (typeof CHOICES)[number]

export interface ChoiceFields {
  choice: Choice
  procedureId: string | null
  patientConsent: boolean
  contactAgreed: boolean
  quotedAmountVnd: number | null
  followUpTaskId: string | null
  note: string | null
}

export type ChoiceFieldRefusal = {
  code: 'REQUIRED_FIELD_MISSING' | 'CHOICE_FIELD_NOT_ALLOWED'
  field: keyof Omit<ChoiceFields, 'choice'>
}

const NEEDS_WORK: ReadonlySet<Choice> = new Set(['AddNow', 'AnotherDay'])
const NEEDS_NOTE: ReadonlySet<Choice> = new Set(['KeepPlan', 'AnotherDay', 'Considering'])
const MAY_LINK_TASK: ReadonlySet<Choice> = new Set(['AnotherDay', 'Considering'])

export function choiceFieldsRefusal(f: ChoiceFields): ChoiceFieldRefusal | null {
  const missing = (field: ChoiceFieldRefusal['field']): ChoiceFieldRefusal => ({ code: 'REQUIRED_FIELD_MISSING', field })
  const notAllowed = (field: ChoiceFieldRefusal['field']): ChoiceFieldRefusal => ({ code: 'CHOICE_FIELD_NOT_ALLOWED', field })

  if (NEEDS_WORK.has(f.choice)) {
    if (f.procedureId === null) return missing('procedureId')
    if (!f.patientConsent) return missing('patientConsent')
    if (f.quotedAmountVnd === null) return missing('quotedAmountVnd')
  } else if (f.quotedAmountVnd !== null) {
    return notAllowed('quotedAmountVnd')
  }
  if (NEEDS_NOTE.has(f.choice) && (f.note === null || f.note.trim() === '')) return missing('note')
  if (f.followUpTaskId !== null) {
    if (!MAY_LINK_TASK.has(f.choice)) return notAllowed('followUpTaskId')
    if (f.choice === 'Considering' && !f.contactAgreed) return missing('contactAgreed')
  }
  return null
}
