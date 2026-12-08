// The player's tags in Allogenes (app/artTags.ts: one list for artifacts, weapons and builds): the pills a card shows,
// the field an editor picks them in, the filter over a list and the window that names, colours and removes them.
import { useMemo, useState } from 'react'
import type { Lang } from '../core/engine/types'
import type { ArtTag, Library as Lib } from '../core/library/types'
import { addTag, removeTag, TAG_PALETTE, tagUses, updateTag } from '../app/artTags'
import { remember, remembered } from './LibTools'
import { useSavedTeams } from '../app/savedTeams'
import { useBackdropClose } from '../app/backdrop'
import './libArts.css'

/** an item's tags; `max` keeps a card's title line to a few, the rest behind "+N" with their names on hover */
export function TagPills({ ids, tagById, max = Infinity }: { ids?: string[]; tagById: Map<string, ArtTag>; max?: number }) {
  const xs = (ids ?? []).map((id) => tagById.get(id)).filter((x): x is ArtTag => !!x)
  if (!xs.length) return null
  const rest = xs.slice(max)
  return (
    <span className="art-tags">
      {xs.slice(0, max).map((x) => <span key={x.id} className="art-tag" style={{ '--tag': x.color } as React.CSSProperties}>{x.name}</span>)}
      {rest.length > 0 && <span className="art-tag more" title={rest.map((x) => x.name).join(', ')}>+{rest.length}</span>}
    </span>
  )
}

/** an editor's tag field: every tag as a chip to switch, and a new one by name (Enter) */
export function TagField({ lang, tags, value, onChange }: { lang: Lang; tags: ArtTag[]; value: string[]; onChange: (ids: string[]) => void }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const [fresh, setFresh] = useState('')
  return (
    <div className="le-field">
      <span className="le-label">{t('Tags', 'Теги')}</span>
      <div className="le-chips le-tags">
        {tags.map((x) => { const on = value.includes(x.id); return <button key={x.id} type="button" className={on ? 'on' : ''} aria-pressed={on} style={{ '--tag': x.color } as React.CSSProperties}
          onClick={() => onChange(on ? value.filter((y) => y !== x.id) : [...value, x.id])}><i className="le-tag-dot" />{x.name}</button> })}
        <input className="le-tag-new" value={fresh} maxLength={32} placeholder={t('New tag', 'Новый тег')} aria-label={t('New tag', 'Новый тег')} onChange={(e) => setFresh(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && fresh.trim()) { e.preventDefault(); const tg = addTag(fresh, TAG_PALETTE[tags.length % TAG_PALETTE.length]); if (!value.includes(tg.id)) onChange([...value, tg.id]); setFresh('') } }} />
      </div>
    </div>
  )
}

/** a list's tag filter: any tag, one tag, or none at all */
export function TagFilter({ lang, tags, value, onChange }: { lang: Lang; tags: ArtTag[]; value: string; onChange: (v: string) => void }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  if (!tags.length) return null
  return (
    <select className="art-pick" aria-label={t('Tag', 'Тег')} value={tags.some((x) => x.id === value) || value === '~none' ? value : ''} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('Any tag', 'Любой тег')}</option>
      {tags.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      <option value="~none">{t('No tags', 'Без тегов')}</option>
    </select>
  )
}

/** the lists that filter by tag stop remembering a tag that is removed (their open copies drop it by liveTag) */
function forgetTagFilters(id: string) {
  for (const k of ['arts.tag', 'weapons.tag', 'builds.tag', 'teams.tag']) if (remembered(k, '') === id) remember(k, '')
}

/** the player's tags: a colour from the palette and a name each; a new one; one removed (and taken off every item) */
export function TagManager({ lang, lib, save, tags, onClose }: { lang: Lang; lib: Lib; save: (l: Lib) => Promise<void>; tags: ArtTag[]; onClose: () => void }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const backdrop = useBackdropClose(onClose)
  const [name, setName] = useState('')
  const [color, setColor] = useState(TAG_PALETTE[tags.length % TAG_PALETTE.length])
  const teams = useSavedTeams()
  const uses = useMemo(() => tagUses(lib, teams), [lib, teams])
  const add = () => { if (!name.trim()) return; addTag(name, color); setName(''); setColor(TAG_PALETTE[(tags.length + 1) % TAG_PALETTE.length]) }
  return (
    <div className="import-dialog" role="dialog" aria-modal="true" aria-label={t('Tags', 'Теги')} {...backdrop}>
      <div className="import-box art-tagbox">
        <h3>{t('Tags', 'Теги')}</h3>
        <div className="art-tagbody">
        <ul className="art-taglist">
          {tags.map((x) => (
            <li key={x.id}>
              <Palette value={x.color} onChange={(c) => updateTag(x.id, { color: c })} lang={lang} />
              <input type="text" defaultValue={x.name} maxLength={32} aria-label={t('Name', 'Название')} onBlur={(e) => e.target.value.trim() !== x.name && updateTag(x.id, { name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
              <small title={t('Artifacts, weapons, builds and teams with this tag', 'Артефактов, оружия, сборок и отрядов с этим тегом')}>{uses.get(x.id) ?? 0}</small>
              <button className="x dark" title={t('Remove the tag', 'Удалить тег')} onClick={() => { forgetTagFilters(x.id); void save(removeTag(x.id, lib)) }}>✕</button>
            </li>
          ))}
          {!tags.length && <li className="art-tag-empty">{t('No tags yet.', 'Тегов пока нет.')}</li>}
        </ul>
        <div className="art-tagnew">
          <Palette value={color} onChange={setColor} lang={lang} />
          <input type="text" placeholder={t('New tag', 'Новый тег')} value={name} maxLength={32} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <button disabled={!name.trim()} onClick={add}>{t('Add', 'Добавить')}</button>
        </div>
        </div>
        <div className="import-actions"><span className="bar-gap" /><button className="ghost" onClick={onClose}>{t('Close', 'Закрыть')}</button></div>
      </div>
    </div>
  )
}

function Palette({ value, onChange, lang }: { value: string; onChange: (c: string) => void; lang: Lang }) {
  const [open, setOpen] = useState(false)
  // the swatches open in the row's own flow, on a line of their own under it: nothing to clip them inside a scrolling box
  return (
    <>
      <button type="button" className={`art-swatch ${open ? 'open' : ''}`} style={{ background: value }} aria-label={lang === 'ru' ? 'Цвет' : 'Colour'} aria-expanded={open} onClick={() => setOpen(!open)} />
      {open && <span className="art-swatches" role="group" aria-label={lang === 'ru' ? 'Цвет' : 'Colour'}>{TAG_PALETTE.map((c) => <button key={c} type="button" className={`art-swatch ${c === value ? 'on' : ''}`} style={{ background: c }} aria-label={c} aria-pressed={c === value} onClick={() => { onChange(c); setOpen(false) }} />)}</span>}
    </>
  )
}
