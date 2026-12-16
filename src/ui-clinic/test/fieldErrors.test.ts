import type { FormInstance } from 'antd'
import { describe, expect, it, vi } from 'vitest'

import { ApiError } from '../src/shared/api/client'
import { applyFieldError, errorText, fieldIn } from '../src/shared/forms/fieldErrors'

function fakeForm() {
  const setFields = vi.fn()
  return { form: { setFields } as unknown as FormInstance<unknown>, setFields }
}

const refusal = (field?: string) =>
  new ApiError('APPOINTMENT_CHAIR_OVERLAP', 'chair is taken', 422, field)

describe('applyFieldError', () => {
  it('puts the message on the input the API names', () => {
    const { form, setFields } = fakeForm()

    expect(applyFieldError(form, refusal('time'), fieldIn(['date', 'time']))).toBe(true)
    expect(setFields).toHaveBeenCalledWith([{ name: 'time', errors: ['chair is taken'] }])
  })

  it('maps API names to form names and takes a custom message', () => {
    const { form, setFields } = fakeForm()

    expect(applyFieldError(form, refusal('time'), (f) => ({ time: 'chTime' })[f], 'X: y')).toBe(true)
    expect(setFields).toHaveBeenCalledWith([{ name: 'chTime', errors: ['X: y'] }])
  })

  it.each([[undefined], ['notOnThisForm']])('returns false for field %j and leaves the form alone', (field) => {
    const { form, setFields } = fakeForm()

    expect(applyFieldError(form, refusal(field), fieldIn(['date', 'time']))).toBe(false)
    expect(setFields).not.toHaveBeenCalled()
  })
})

describe('errorText', () => {
  it('leads with the code for an API refusal', () => {
    expect(errorText(refusal())).toBe('APPOINTMENT_CHAIR_OVERLAP: chair is taken')
  })

  it('falls back to the message, then to a generic line', () => {
    expect(errorText(new Error('boom'))).toBe('boom')
    expect(errorText('nope')).toBe('Request failed')
  })
})
