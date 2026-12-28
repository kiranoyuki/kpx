/** Pictures as tiles. Pressing one opens it (`PictureViewer.tsx`). */

import { fullDate } from '../../shared/desk/format'
import { useT } from '../../shared/i18n/messages'
import type { Picture } from './api'
import { pictureMessages } from './messages'
import { PictureImage } from './PictureImage'

/** `fresh`: just added, shown as such for a moment. */
export function PictureGrid({ pictures, fresh, onSee }: { pictures: readonly Picture[]; fresh: ReadonlySet<string>; onSee: (id: string) => void }) {
  const t = useT(pictureMessages)
  return (
    <div className="k-pics">
      {pictures.map((p) => (
        <button key={p.id} type="button" className={`k-pictile${p.mistake === null ? '' : ' k-off'}${fresh.has(p.id) ? ' k-fresh' : ''}`} data-testid="picture" onClick={() => onSee(p.id)}>
          <span className="k-shot"><PictureImage picture={p} />{p.stage !== null && <span className="k-pictag">{t.value('tag', p.stage)}</span>}</span>
          <span className="k-picsays">{p.notes ?? <span className="k-dim">{t('noNote')}</span>}</span>
          <small>{t(p.type === 'Xray' ? 'saysFilm' : 'says', { date: fullDate(p.takenAt), teeth: p.teeth.length === 0 ? t('wholeMouth') : t('teeth', { list: p.teeth.join(', ') }) })}</small>
        </button>
      ))}
    </div>
  )
}

/** Those that count, or all of them, and the button that changes it. */
export function WrongToggle({ n, shown, onChange }: { n: number; shown: boolean; onChange: (shown: boolean) => void }) {
  const t = useT(pictureMessages)
  return n === 0 ? null : <button type="button" className="k-link k-sub" onClick={() => onChange(!shown)}>{shown ? t('hideWrong') : t('showWrong', { n })}</button>
}
