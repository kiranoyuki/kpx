import { describe, expect, it } from 'vitest'

import type { Picture } from '../src/features/pictures/api'
import { inOrder, mateOf } from '../src/features/pictures/compare'
import { isGrey, kindOf, prepare, sizeOf } from '../src/features/pictures/files'

const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0))

describe('a file given as a picture', () => {
  it('is what its first bytes say, whatever it is called', () => {
    expect(kindOf(bytes('\xff\xd8\xff\xe0\0\x10JFIF'))).toBe('picture')
    expect(kindOf(bytes('\x89PNG\r\n\x1a\n'))).toBe('picture')
    expect(kindOf(bytes('RIFF....WEBP'))).toBe('picture')
    for (const brand of ['heic', 'heix', 'mif1']) expect(kindOf(bytes(`\0\0\0\x1cftyp${brand}`))).toBe('heic')
    for (const other of ['', '%PDF-1.7', 'GIF89a', '<svg xmlns=', 'RIFF....WAVE', '\0\0\0\x1cftypisom']) expect(kindOf(bytes(other))).toBeNull()
  })

  it('is refused with what to do instead', async () => {
    const said = (name: string) => prepare(new File(['not a picture'], name))
    expect(await said('phim.DCM')).toEqual({ no: 'no.film' })
    expect(await said('ham-duoi.stl')).toEqual({ no: 'no.scan' })
    expect(await said('toa-thuoc.pdf')).toEqual({ no: 'no.kind', with: { ending: 'pdf' } })
    expect(await said('phim.png')).toEqual({ no: 'no.inside', with: { ending: 'png' } })
    expect(await said('IM000001')).toEqual({ no: 'no.other' })
    expect(await prepare(new File(['\x89PNG', new Uint8Array(25_000_000)], 'phim.png'))).toEqual({ no: 'no.inside', with: { ending: 'png' } })
    expect(await prepare(new File([Uint8Array.of(0x89, 0x50, 0x4e, 0x47), new Uint8Array(25_000_000)], 'phim.png'))).toEqual({ no: 'no.size', with: { size: '25 MB' } })
    // The right start and nothing behind it.
    expect(await prepare(new File([Uint8Array.of(0xff, 0xd8, 0xff)], 'hong.jpg'))).toEqual({ no: 'no.broken' })
  })

  it('is taken for a film when it has no colour', () => {
    const dots = (n: number, [r, g, b]: [number, number, number]) => Array.from({ length: n }, () => [r, g, b, 255]).flat()
    expect(isGrey(Uint8ClampedArray.from(dots(1000, [90, 92, 95])))).toBe(true)
    expect(isGrey(Uint8ClampedArray.from([...dots(995, [90, 92, 95]), ...dots(5, [255, 230, 0])]))).toBe(true)
    expect(isGrey(Uint8ClampedArray.from([...dots(900, [90, 92, 95]), ...dots(100, [190, 90, 95])]))).toBe(false)
  })

  it('has its size in KB or MB', () => {
    expect([12, 38_400, 999_999, 3_140_000, 25_000_000].map(sizeOf)).toEqual(['1 KB', '38 KB', '1000 KB', '3,1 MB', '25 MB'])
  })
})

describe('comparing', () => {
  const picture = (id: string, more: Partial<Picture> = {}): Picture => ({
    id, recordId: 'new', type: 'Photograph', stage: null, teeth: [], notes: null, takenAt: '2026-09-03', takenBy: { name: 'Nam', role: 'Assistant' }, fileName: `${id}.jpg`, bytes: 1, uploadedAt: '2026-09-03T03:00:00.000Z', mistake: null, ...more,
  })
  const before = picture('before', { stage: 'Before', teeth: ['37'] })
  const after = picture('after', { stage: 'After', teeth: ['37'] })
  const film = picture('film', { type: 'Xray', stage: 'Before', teeth: ['36'] })
  const old = picture('old', { recordId: 'old', teeth: ['37'], takenAt: '2023-06-14' })

  it('starts with the same tooth at another stage, of its own record first', () => {
    expect(mateOf(before, [old, film, before, after])?.id).toBe('after')
    expect(mateOf(before, [old, film, before])?.id).toBe('old')
    expect(mateOf(before, [film, before])?.id).toBe('film')
    expect(mateOf(before, [before, { ...after, mistake: { reason: 'somebody else' } }])).toBeUndefined()
  })

  it('puts the earlier one on the left', () => {
    expect(inOrder(after, before).map((p) => p.id)).toEqual(['before', 'after'])
    expect(inOrder(before, old).map((p) => p.id)).toEqual(['old', 'before'])
  })
})
