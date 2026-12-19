/** What each at-chair choice must and must not carry (slice S9), table-driven. */

import { describe, expect, it } from 'vitest'

import { choiceFieldsRefusal, type ChoiceFields } from './chair-choice.js'

const BLANK: Omit<ChoiceFields, 'choice'> = {
  procedureId: null, patientConsent: false, contactAgreed: false, quotedAmountVnd: null, followUpTaskId: null, note: null,
}
const WORK = { procedureId: 'pr-09', patientConsent: true, quotedAmountVnd: 500_000 }

describe('choiceFieldsRefusal — the required-fields matrix', () => {
  it.each([
    // choice, the fields given, the refusal (null = accepted)
    ['KeepPlan', { note: 'Proceed as planned' }, null],
    ['KeepPlan', {}, { code: 'REQUIRED_FIELD_MISSING', field: 'note' }],
    ['KeepPlan', { note: 'x', quotedAmountVnd: 1 }, { code: 'CHOICE_FIELD_NOT_ALLOWED', field: 'quotedAmountVnd' }],
    ['KeepPlan', { note: 'x', followUpTaskId: 'ft-02' }, { code: 'CHOICE_FIELD_NOT_ALLOWED', field: 'followUpTaskId' }],

    ['AddNow', WORK, null],
    ['AddNow', { ...WORK, note: 'optional' }, null],
    ['AddNow', { ...WORK, procedureId: null }, { code: 'REQUIRED_FIELD_MISSING', field: 'procedureId' }],
    ['AddNow', { ...WORK, patientConsent: false }, { code: 'REQUIRED_FIELD_MISSING', field: 'patientConsent' }],
    ['AddNow', { ...WORK, quotedAmountVnd: null }, { code: 'REQUIRED_FIELD_MISSING', field: 'quotedAmountVnd' }],
    ['AddNow', { ...WORK, quotedAmountVnd: 0 }, null],
    ['AddNow', { ...WORK, followUpTaskId: 'ft-02' }, { code: 'CHOICE_FIELD_NOT_ALLOWED', field: 'followUpTaskId' }],

    ['AnotherDay', { ...WORK, note: 'Book in October' }, null],
    ['AnotherDay', { ...WORK, note: 'Book in October', followUpTaskId: 'ft-02' }, null],
    ['AnotherDay', WORK, { code: 'REQUIRED_FIELD_MISSING', field: 'note' }],
    ['AnotherDay', { ...WORK, note: '   ' }, { code: 'REQUIRED_FIELD_MISSING', field: 'note' }],
    ['AnotherDay', { ...WORK, patientConsent: false, note: 'x' }, { code: 'REQUIRED_FIELD_MISSING', field: 'patientConsent' }],

    ['Considering', { note: 'Thinking about the cost' }, null],
    ['Considering', { note: 'Call me', followUpTaskId: 'ft-02', contactAgreed: true }, null],
    ['Considering', { note: 'Call me', followUpTaskId: 'ft-02' }, { code: 'REQUIRED_FIELD_MISSING', field: 'contactAgreed' }],
    ['Considering', {}, { code: 'REQUIRED_FIELD_MISSING', field: 'note' }],
    ['Considering', { note: 'x', quotedAmountVnd: 1 }, { code: 'CHOICE_FIELD_NOT_ALLOWED', field: 'quotedAmountVnd' }],
  ] as const)('%s with %o → %o', (choice, given, refusal) => {
    expect(choiceFieldsRefusal({ ...BLANK, ...given, choice })).toEqual(refusal)
  })
})
