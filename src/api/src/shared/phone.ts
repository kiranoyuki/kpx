/** How a phone is compared. It is stored as typed, so both sides go through here. */

/**
 * Digits only, Vietnamese national form: `+84 912 000 201` and `0912.000.201`
 * are the same phone, which is how rule 139 recognises a second request.
 */
export function normalisePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  return digits.startsWith('84') && digits.length >= 11 ? `0${digits.slice(2)}` : digits
}

/** Whether `typed`, any part of a number however it is spaced, is in `phone`. Words are never a phone. */
export function phoneHas(phone: string, typed: string): boolean {
  const part = typed.trim()
  if (!/\d/.test(part) || /[^+\d\s.()-]/.test(part)) return false
  // Part of an international number is too short for `normalisePhone` to recognise.
  const wanted = part.startsWith('+84') ? `0${part.slice(3).replace(/\D/g, '')}` : normalisePhone(part)
  return normalisePhone(phone).includes(wanted)
}
