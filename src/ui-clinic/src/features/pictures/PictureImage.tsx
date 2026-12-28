/** A picture on screen. Its file is asked for like everything else, saying who asks, so it cannot be a plain address. */

import { useCallback, type ImgHTMLAttributes } from 'react'

import { useT } from '../../shared/i18n/messages'
import { usePictureFile, type Picture } from './api'
import { pictureMessages } from './messages'

export function BlobImage({ blob, alt, ...rest }: { blob: Blob; alt: string } & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt'>) {
  const show = useCallback((img: HTMLImageElement) => {
    const url = URL.createObjectURL(blob)
    img.src = url
    return () => URL.revokeObjectURL(url)
  }, [blob])
  return <img ref={show} alt={alt} draggable={false} {...rest} />
}

/** `full`: the picture itself, with its small copy in its place until it is here. */
export function PictureImage({ picture, full = false, alt = '', ...rest }: { picture: Picture; full?: boolean; alt?: string } & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt'>) {
  const t = useT(pictureMessages)
  const small = usePictureFile(picture.id, 'small')
  const whole = usePictureFile(picture.id, 'full', full)
  const blob = whole.data ?? small.data
  if (blob !== undefined) return <BlobImage blob={blob} alt={alt} {...rest} />
  return (full ? whole : small).isError ? <span className="k-picnone">{t('notShown')}</span> : null
}
