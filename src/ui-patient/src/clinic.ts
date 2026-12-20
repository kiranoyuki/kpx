/**
 * The clinic's public details, in one place (slice S17).
 *
 * DEMO VALUES — nothing in the repository records the clinic's real address,
 * hours or map link yet, so the address is an honest placeholder. The phone is the one the seed's reminders already
 * quote; the hours match the seed's "we close at 19:00 on weekdays". Replace
 * this file before launch (`REMAINING_WORK.md`).
 */

export const CLINIC = {
  name: 'KPX Nha khoa',
  phone: '028 3822 1177',
  phoneHref: 'tel:+842838221177',
  email: 'lienhe@kpx.vn',
  /** A placeholder that says so: no address is on record, and a made-up one could send someone to the wrong door. */
  address: { vi: 'Địa chỉ phòng khám sẽ được cập nhật', en: 'The clinic address will be published here' },
  /** No map until there is a real address. */
  mapHref: null as string | null,
  hours: [
    { days: 'weekdays', open: '08:00', close: '19:00' },
    { days: 'saturday', open: '08:00', close: '12:00' },
  ],
} as const
