/**
 * What the browser does with a file before it is sent: says no to what is not a
 * picture, makes an iPhone's HEIC a JPG, since Chrome on a PC cannot show one, and
 * makes the small copy the lists show. The API checks the file again.
 */

/** As the API has it. */
const MOST_BYTES = 25_000_000
const ENDINGS = ['jpg', 'jpeg', 'jfif', 'png', 'webp', 'heic', 'heif']
/** What the file chooser offers. What is in the file decides, not its name. */
export const ACCEPT = ENDINGS.map((ending) => `.${ending}`).join()
/** The longest side of the small copy, in pixels. */
const SMALL = 640

/** Why a file is not taken: which words, and what goes in them. */
export interface Refusal { no: 'no.film' | 'no.scan' | 'no.kind' | 'no.other' | 'no.inside' | 'no.size' | 'no.broken'; with?: Record<string, string> }
/** `looksLikeFilm`: it has no colour, as what the X-ray sensor makes. */
export interface Prepared { file: File; small: Blob; looksLikeFilm: boolean }

export const sizeOf = (bytes: number): string => (bytes >= 1e6 ? `${(bytes / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB` : `${String(Math.max(1, Math.round(bytes / 1e3)))} KB`)

/** What a file is by its first twelve bytes, whatever it is called. */
export function kindOf(head: Uint8Array): 'picture' | 'heic' | null {
  const text = String.fromCharCode(...head)
  if (text.startsWith('\xff\xd8\xff') || text.startsWith('\x89PNG') || (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP')) return 'picture'
  return text.slice(4, 8) === 'ftyp' && /^(hei|hev|mif1|msf1)/.test(text.slice(8, 12)) ? 'heic' : null
}

const endingOf = (name: string): string => (name.includes('.') ? name.split('.').at(-1) ?? '' : '').toLowerCase()

function notAPicture(name: string): Refusal {
  const ending = endingOf(name)
  if (['dcm', 'dicom'].includes(ending)) return { no: 'no.film' }
  if (['stl', 'ply', 'obj', 'mtl'].includes(ending)) return { no: 'no.scan' }
  if (ENDINGS.includes(ending)) return { no: 'no.inside', with: { ending } }
  return ending === '' ? { no: 'no.other' } : { no: 'no.kind', with: { ending } }
}

export async function prepare(given: File): Promise<Prepared | Refusal> {
  const kind = kindOf(new Uint8Array(await given.slice(0, 12).arrayBuffer()))
  if (kind === null) return notAPicture(given.name)
  if (given.size > MOST_BYTES) return { no: 'no.size', with: { size: sizeOf(given.size) } }
  try {
    const file = kind === 'heic' ? await toJpg(given) : given
    return { file, ...(await smallCopy(file)) }
  } catch {
    return { no: 'no.broken' }
  }
}

/** The converter is 3 MB, so it is only fetched for the first HEIC. */
async function toJpg(file: File): Promise<File> {
  const { heicTo } = await import('heic-to/csp')
  return new File([await heicTo({ blob: file, type: 'image/jpeg', quality: 0.92 })], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
}

async function smallCopy(file: File): Promise<Omit<Prepared, 'file'>> {
  const picture = await createImageBitmap(file)
  const scale = Math.min(1, SMALL / Math.max(picture.width, picture.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(picture.width * scale))
  canvas.height = Math.max(1, Math.round(picture.height * scale))
  const draw = canvas.getContext('2d')
  if (draw === null) throw new Error('no canvas')
  draw.fillStyle = '#fff'
  draw.fillRect(0, 0, canvas.width, canvas.height)
  draw.imageSmoothingQuality = 'high'
  draw.drawImage(picture, 0, 0, canvas.width, canvas.height)
  picture.close()
  const small = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.8))
  if (small === null) throw new Error('no copy')
  return { small, looksLikeFilm: isGrey(draw.getImageData(0, 0, canvas.width, canvas.height).data) }
}

/** A few coloured dots, as in a mark drawn on a film, are let through. */
export function isGrey(rgba: Uint8ClampedArray): boolean {
  let coloured = 0
  for (let i = 0; i < rgba.length; i += 4) {
    const [r = 0, g = 0, b = 0] = [rgba[i], rgba[i + 1], rgba[i + 2]]
    if (Math.max(r, g, b) - Math.min(r, g, b) > 16) coloured += 1
  }
  return coloured * 100 < rgba.length / 4
}
