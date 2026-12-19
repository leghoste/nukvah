// Characters the site does not yet handle in full: no hand-ported kit, a kit taken from one source only, or no frame
// data (gcsim has no implementation, so no custom rotation and no gcsim run). Their cards carry the wrench sticker
// with what is missing in its hint.
import type { Lang } from '../core/engine/types'
import { KITS } from '../core/kits'
import { gcsimChar } from '../core/gcsim/config'
import { imgUrl } from './icons'

type Reason = 'noKit' | 'unverified' | 'noFrames'
const TEXT: Record<Reason | 'title', Record<Lang, string>> = {
  title: { en: 'Work in progress', ru: 'В работе' },
  noKit: { en: 'only talent multipliers: passives, constellations and special mechanics are not modelled yet', ru: 'только MV талантов: пассивки, созвездия и особые механики ещё не перенесены' },
  unverified: { en: 'the kit is not yet checked against a second source', ru: 'кит ещё не сверен со вторым источником' },
  noFrames: { en: 'no frame data and no gcsim implementation yet: no own rotation, no gcsim run', ru: 'пока нет покадровых данных и реализации в gcsim: своя ротация и прогон gcsim недоступны' },
}

export function wipReasons(key: string): Reason[] {
  const r: Reason[] = []
  if (!KITS[key]) r.push('noKit')
  else if (KITS[key].unverified) r.push('unverified')
  if (!gcsimChar(key)) r.push('noFrames')
  return r
}

export function wipHint(key: string, lang: Lang): string | undefined {
  const r = wipReasons(key)
  if (!r.length) return undefined
  return `${TEXT.title[lang]}: ${r.map((x) => TEXT[x][lang]).join('; ')}.`
}

/** the wrench sticker; `label` adds the words beside it (card titles), without it a round corner badge (portraits) */
export function WipBadge({ id, lang, label, className }: { id: string; lang: Lang; label?: boolean; className?: string }) {
  const hint = wipHint(id, lang)
  if (!hint) return null
  return (
    <span className={`wip ${label ? 'wip-label' : 'wip-dot'} ${className ?? ''}`} title={hint} aria-label={hint}>
      <img src={imgUrl('ui', 'chibi-wrench')} alt="" draggable={false} />
      {label && <span>{TEXT.title[lang]}</span>}
    </span>
  )
}
