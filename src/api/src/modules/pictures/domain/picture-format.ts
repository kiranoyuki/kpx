/**
 * What a file is by its first bytes, whatever it is called. The clinic takes
 * pictures and nothing else (`decisions.md`, 2026-12-28): no DICOM, no 3D scan,
 * and no SVG or GIF. An iPhone's HEIC is made a JPG in the browser before it is
 * sent, since Chrome on a PC cannot show one.
 */

export const PICTURE_FORMATS = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const
export type PictureFormat = keyof typeof PICTURE_FORMATS

/** 25 MB, as the page says. */
export const MOST_BYTES = 25_000_000

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const JPG = [0xff, 0xd8, 0xff]
const text = (bytes: Uint8Array, from: number, to: number): string => String.fromCharCode(...bytes.subarray(from, to))

export function pictureFormat(bytes: Uint8Array): PictureFormat | null {
  if (JPG.every((byte, i) => bytes[i] === byte)) return 'jpg'
  if (PNG.every((byte, i) => bytes[i] === byte)) return 'png'
  return text(bytes, 0, 4) === 'RIFF' && text(bytes, 8, 12) === 'WEBP' ? 'webp' : null
}
