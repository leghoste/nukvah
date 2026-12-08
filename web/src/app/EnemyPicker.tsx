// The enemy picker: the character picker's big window for enemies (Max, 3 Dec 2026), opened by "Change" on Alchemy's
// enemy card. The archive's families as tabs (the chosen enemy's family first), a search through every enemy, and
// the forms an entry fights as (the Narwhal's Dark Shadow) next to their entry. Data: app/enemyGallery.ts,
// app/enemyForms.ts.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Lang } from '../core/engine/types'
import { GALLERY, galleryEnemy, type GalleryEnemy } from './enemyGallery'
import { ENEMY_FORMS, type EnemyForm } from './enemyForms'
import { tr } from './i18n'
import { useBackdropClose } from './backdrop'

const FAMILY_ORDER = ['BOSS', 'ELEMENTAL', 'HILICHURL', 'ABYSS', 'FATUI', 'AUTOMATRON', 'HUMAN', 'BEAST']
const TIER_RANK: Record<string, number> = { weekly: 0, boss: 1, elite: 2, special: 3, quest: 4, common: 5 }
const IMG = `${import.meta.env.BASE_URL}img/`

type Item = { e: GalleryEnemy; form?: EnemyForm }

export function EnemyPicker({ lang, current, onPick, onClose }: {
  lang: Lang
  /** the enemy now on the card (its family opens first) */
  current?: string
  onPick: (key: string, form?: EnemyForm) => void
  onClose: () => void
}) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const families = useMemo(() => FAMILY_ORDER.filter((f) => GALLERY.some((e) => e.family === f)).map((f) => ({ id: f, name: GALLERY.find((e) => e.family === f)!.familyName, n: GALLERY.filter((e) => e.family === f).length })), [])
  const [family, setFamily] = useState(galleryEnemy(current)?.family ?? 'BOSS')
  const [q, setQ] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const backdrop = useBackdropClose(onClose)
  useEffect(() => {
    input.current?.focus()
    const esc = (ev: KeyboardEvent) => ev.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])

  const ql = q.trim().toLowerCase()
  const items: Item[] = useMemo(() => {
    const hit = (n: Record<Lang, string>) => n.en.toLowerCase().includes(ql) || n.ru.toLowerCase().includes(ql)
    const entries = GALLERY
      .filter((e) => (ql ? hit(e.name) : e.family === family))
      .sort((a, b) => (TIER_RANK[a.tier ?? 'common'] ?? 9) - (TIER_RANK[b.tier ?? 'common'] ?? 9) || a.name[lang].localeCompare(b.name[lang], lang))
    const out: Item[] = []
    for (const e of entries) {
      out.push({ e })
      // an entry's forms right after it (or alone, when only the form's name matches)
      for (const f of ENEMY_FORMS.filter((x) => x.key === e.key)) if (!ql || hit(f.name) || hit(e.name)) out.push({ e, form: f })
    }
    if (ql) for (const f of ENEMY_FORMS) if (!entries.some((e) => e.key === f.key) && hit(f.name)) { const e = galleryEnemy(f.key); if (e) out.push({ e, form: f }) }
    return out
  }, [ql, family, lang])

  return (
    <div className="picker-backdrop" {...backdrop}>
      <div className="picker enemy-picker" role="dialog" aria-label={t('Enemy selection', 'Выбор противника')}>
        <div className="picker-head">
          <h2>{t('Enemy selection', 'Выбор противника')}</h2>
          <input ref={input} className="picker-search" placeholder={t('Search all enemies', 'Поиск по всем противникам')} value={q} onChange={(ev) => setQ(ev.target.value)} />
          <button className="x" onClick={onClose} aria-label={tr(lang, 'close')} title={tr(lang, 'close')}>✕</button>
          <div className="tabs picker-tabs enemy-picker-families" role="tablist">
            {families.map((f) => (
              <button key={f.id} role="tab" aria-selected={!ql && family === f.id} className={!ql && family === f.id ? 'on' : ''} onClick={() => { setFamily(f.id); setQ('') }}>
                {f.name[lang]} <small>{f.n}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="picker-grid enemy-picker-grid">
          {items.map(({ e, form }) => {
            const name = form ? form.name[lang] : e.name[lang]
            return (
              <button key={`${e.key}/${form?.id ?? ''}`} className={`pick foe-pick ${current === e.key && !form ? 'cur' : ''}`} onClick={() => onPick(e.key, form)}
                title={form ? `${name} (${e.name[lang]})` : name}>
                <span className={`pick-art enemy-art t-${e.tier ?? 'common'}`}><img src={IMG + (form ? form.img : e.img)} alt="" loading="lazy" decoding="async" draggable={false} /></span>
                <span className="pick-name">{name}{form && <small className="pick-build">{e.name[lang]}</small>}</span>
              </button>
            )
          })}
          {!items.length && <p className="empty-note">{t('Nobody found.', 'Никого не нашлось.')}</p>}
        </div>
      </div>
    </div>
  )
}
