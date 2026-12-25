/**
 * What a booking request is made of (slice S17), as plain functions: how far
 * ahead it may ask, and the reference the requester quotes.
 */

export const PERIODS = ['Morning', 'Afternoon', 'Evening'] as const
export type Period = (typeof PERIODS)[number]

/** How far ahead a request may ask. Further than this, the desk can't promise anything. */
export const HORIZON_DAYS = 90

/** `H7Q2M4KX` is shown as `H7Q2-M4KX`. */
export const showReference = (code: string): string => `${code.slice(0, 4)}-${code.slice(4)}`

/** Whatever the requester typed back: case, spaces and the dash don't matter. */
export const readReference = (typed: string): string => typed.toUpperCase().replace(/[^0-9A-Z]/g, '')
