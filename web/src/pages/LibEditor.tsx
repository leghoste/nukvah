// Adding and editing library items by hand (spec §3.4): a character, a weapon, an artifact (set, slot, main stat, up
// to four substats, with a plausibility check of each substat against the game's roll values), and a build (a
// character, a weapon of its type, a piece for each slot, sorted by the character's substat priorities).
import { BuildCompare } from '../app/BuildCompare'
import { charBuilds } from '../app/compareBuilds'
import { PickExtras, PickRoles, richPick } from '../app/PickTile'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useBackdropClose } from '../app/backdrop'
import { dropDraft, useDraft } from '../app/drafts'
import type { Lang } from '../core/engine/types'
import { getKit } from '../core/engine/registry'
import { recFor } from '../core/recs'
import { siteKey } from '../core/library/good'
import { critValue } from '../core/library/build'
import { newId, SLOTS, type Build, type LibArt, type LibChar, type Library, type LibWeapon, type Slot } from '../core/library/types'
import artifactStats from '../data/artifactStats.json'
import charIndex from '../data/characterIndex.json'
import weaponsJson from '../data/weapons.json'
import setsJson from '../data/artifactSets.json'
import { STAT_LABEL } from '../app/i18n'
import { ArtifactIcon, GameElement, imgUrl, StatIcon, TalentIcon, Tile } from '../app/icons'
import { CardBg, cardTone, weaponCard } from '../app/namecards'
import { weaponBaseStats, type Leveled } from '../core/stats'
import { fmtStat } from '../app/i18n'
import { useArtTags } from '../app/artTags'
import { TagField } from './LibTags'

const CHARS = charIndex as { key: string; name: Record<Lang, string>; element: string; weaponType: string; rarity: number }[]
const weapons = weaponsJson as unknown as Record<string, { name: Record<Lang, string>; rarity: number; weaponType: string }>
const sets = setsJson as unknown as Record<string, { name: Record<Lang, string>; rarities: number[] }>
const SUB = (artifactStats as unknown as { sub: Record<string, Record<string, number[]>> }).sub
const MAINS: Record<Slot, string[]> = {
  flower: ['hp'], plume: ['atk'], sands: ['hp_', 'atk_', 'def_', 'eleMas', 'enerRech_'],
  goblet: ['hp_', 'atk_', 'def_', 'eleMas', 'pyro_dmg_', 'hydro_dmg_', 'electro_dmg_', 'cryo_dmg_', 'anemo_dmg_', 'geo_dmg_', 'dendro_dmg_', 'physical_dmg_'],
  circlet: ['critRate_', 'critDMG_', 'hp_', 'atk_', 'def_', 'eleMas', 'heal_'],
}
const SUBS = ['critRate_', 'critDMG_', 'atk_', 'hp_', 'def_', 'eleMas', 'enerRech_', 'atk', 'hp', 'def']
const SLOT_NAME: Record<Slot, Record<Lang, string>> = { flower: { en: 'Flower', ru: 'Цветок' }, plume: { en: 'Plume', ru: 'Перо' }, sands: { en: 'Sands', ru: 'Часы' }, goblet: { en: 'Goblet', ru: 'Кубок' }, circlet: { en: 'Circlet', ru: 'Корона' } }
const MAX_LV: Record<number, number> = { 1: 4, 2: 4, 3: 12, 4: 16, 5: 20 }

/** a substat value (GOOD units) that n rolls of this rarity can give, for some n */
export function plausibleSub(rarity: number, key: string, value: number): boolean {
  const r = SUB[String(rarity)]?.[key]
  if (!r) return false
  const k = key.endsWith('_') ? 100 : 1
  for (let n = 1; n <= 6; n++) if (value >= n * r[0] * k - 0.11 && value <= n * r[r.length - 1] * k + 0.11) return true
  return false
}

export type Editing =
  | { kind: 'char'; item?: LibChar }
  | { kind: 'weapon'; item?: LibWeapon }
  | { kind: 'art'; item?: LibArt }
  | { kind: 'build'; item?: Build }

const ascFor = (level: number) => { const caps = [20, 40, 50, 60, 70, 80, 90]; let a = caps.findIndex((c) => level <= c); if (a === -1) a = 6; return Math.min(6, a + (caps[a] === level && a < 6 ? 1 : 0)) }

export function LibEditor({ lang, lib, editing, onSave, onDelete, onClose }: {
  lang: Lang; lib: Library; editing: Editing
  onSave: (lib: Library) => void; onDelete?: (lib: Library) => void; onClose: () => void
}) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  // a click outside (or Esc) closes the window and keeps its unsaved edits for this item (app/drafts.ts); Cancel, Save
  // and Remove throw them away
  const scope = `${editing.kind}:${editing.item?.id ?? 'new'}`
  const backdrop = useBackdropClose(onClose)
  const cancel = () => { dropDraft(scope); onClose() }
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [onClose])
  const now = Date.now()
  const upsert = <K extends 'chars' | 'weapons' | 'arts' | 'builds'>(k: K, x: Library[K][number]) => {
    dropDraft(scope)
    const list = lib[k] as { id: string }[]
    const i = list.findIndex((y) => y.id === x.id)
    onSave({ ...lib, [k]: i >= 0 ? list.map((y, j) => (j === i ? x : y)) : [...list, x] })
  }
  const remove = <K extends 'chars' | 'weapons' | 'arts' | 'builds'>(k: K, id: string) => {
    dropDraft(scope)
    const next = { ...lib, [k]: (lib[k] as { id: string }[]).filter((y) => y.id !== id) } as Library
    // builds lose what was removed; a removed character takes its builds along
    next.builds = next.builds.filter((b) => b.charId !== id).map((b) => ({ ...b, weaponId: b.weaponId === id ? undefined : b.weaponId, arts: Object.fromEntries(Object.entries(b.arts).filter(([, a]) => a !== id)) }))
    onDelete?.(next)
  }
  const del = editing.item && onDelete && <button className="ghost danger" onClick={() => remove(({ char: 'chars', weapon: 'weapons', art: 'arts', build: 'builds' } as const)[editing.kind], editing.item!.id)}>{t('Remove', 'Удалить')}</button>

  return (
    <div className="import-dialog" role="dialog" aria-modal="true" {...backdrop}>
      <div className="import-box lib-editor">
        {editing.kind === 'char' && <CharForm t={t} lang={lang} lib={lib} item={editing.item} onSave={(x) => upsert('chars', { ...x, updatedAt: now })} del={del} scope={scope} onClose={cancel} />}
        {editing.kind === 'weapon' && <WeaponForm t={t} lang={lang} item={editing.item} onSave={(x) => upsert('weapons', { ...x, updatedAt: now })} del={del} scope={scope} onClose={cancel} />}
        {editing.kind === 'art' && <ArtForm t={t} lang={lang} item={editing.item} onSave={(x) => upsert('arts', { ...x, updatedAt: now })} del={del} scope={scope} onClose={cancel} />}
        {editing.kind === 'build' && <BuildForm t={t} lang={lang} lib={lib} item={editing.item} onSave={(x) => upsert('builds', { ...x, updatedAt: now })} del={del} scope={scope} onClose={cancel} />}
      </div>
    </div>
  )
}

type T = (en: string, ru: string) => string
const Actions = ({ t, ok, onOk, del, onClose }: { t: T; ok: boolean; onOk: () => void; del: React.ReactNode; onClose: () => void }) => (
  <div className="import-actions">{del}<span className="bar-gap" /><button className="ghost" onClick={onClose}>{t('Cancel', 'Отмена')}</button><button disabled={!ok} onClick={onOk}>{t('Save', 'Сохранить')}</button></div>
)

// ---- the forms' shared controls ----

const CAPS = [20, 40, 50, 60, 70, 80, 90]
/** the level cap a level sits under: at a cap, `asc` says whether the next ascension is done (80/80 or 80/90) */
const capOf = (level: number, asc: boolean, max: number) => {
  if (level > 90) return 100
  const i = CAPS.findIndex((c) => level <= c)
  const cap = CAPS[i] ?? 90
  return cap === level && asc && cap < Math.min(90, max) ? CAPS[i + 1] : cap
}


/** a small set of values as a row of buttons (C0-C6, R1-R5, stars, talent levels) */
function Pips<V extends string | number>({ label, values, value, onChange, show, note, icon }: { label?: React.ReactNode; values: V[]; value: V; onChange: (v: V) => void; show?: (v: V) => React.ReactNode; note?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="le-field row">
      {icon}{label && <span className="le-label">{label}</span>}
      <div className="le-pips" role="group">
        {values.map((v) => <button key={v} type="button" className={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onChange(v)}>{show ? show(v) : v}</button>)}
      </div>
      {note && <span className="le-note">{note}</span>}
    </div>
  )
}


/** A dialog that edits one thing is a card of that thing: its frame, head and accents take the thing's colour (a
 *  character's element, a namecard's tone, a rarity). The colour is set on the dialog box, which the forms do not own. */
function useAccent(acc: string, accB = `color-mix(in srgb, ${acc} 55%, #fff)`) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const box = ref.current?.closest<HTMLElement>('.import-box')
    if (!box) return
    box.style.setProperty('--acc', acc); box.style.setProperty('--acc-b', accB); box.classList.add('rich')
    return () => { box.classList.remove('rich'); box.style.removeProperty('--acc'); box.style.removeProperty('--acc-b') }
  }, [acc, accB])
  return ref
}
const RARITY_ACC: Record<number, string> = { 5: '#b5743a', 4: '#7a62ad', 3: '#4a86ad', 2: '#4f8a6c', 1: '#777c88' }

/** the head of such a dialog, as the head of a card: the namecard, the art, the name and what is set below at a glance */
function Hero({ t, card, art, icon, name, stars, facts, onBack, children }: { t: T; card?: string; art?: React.ReactNode; icon?: React.ReactNode; name: string; stars?: number; facts: [string, React.ReactNode][]; onBack?: () => void; children?: React.ReactNode }) {
  return (
    <header className="le-hero">
      <CardBg id={card} />
      <div className="le-hero-facts">
        <h4>{icon}<span>{name}</span></h4>
        {stars ? <p className="le-hero-stars">{'★'.repeat(stars)}</p> : null}
        <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{typeof v === 'string' ? <span className="le-ell">{v}</span> : v}</dd></div>)}</dl>
        {children}
        {onBack && <button type="button" className="ghost small" onClick={onBack}>{t('Change', 'Сменить')}</button>}
      </div>
      {art}
    </header>
  )
}

/** Level as a track: the big number the way the game writes it (80/90), the ascension phases as stars (at a level cap
 *  the last one is a switch: 80/80 or 80/90), a slider and the caps to jump to */
function LevelTrack({ t, level, asc, max, onChange }: { t: T; level: number; asc: boolean; max: number; onChange: (level: number, asc: boolean) => void }) {
  const top = Math.min(90, max)
  const phases = CAPS.filter((c) => c < top).length
  const phase = Math.min(phases, asc ? ascFor(level) : Math.max(0, ascFor(level) - 1))
  const atCap = CAPS.includes(level) && level < top
  const ticks = [1, ...CAPS.filter((c) => c <= max), ...(max > 90 ? [95, max] : [])]
  return (
    <div className="le-level">
      <b className="le-big">{level}<small>/{capOf(level, asc, max)}</small></b>
      <span className="le-phases" title={t('Ascension phase', 'Фаза возвышения')}>
        {Array.from({ length: phases }, (_, i) => i + 1).map((ph) => {
          const lit = ph <= phase
          return atCap && ph === ascFor(level)
            ? <button key={ph} type="button" className={lit ? 'lit' : ''} aria-pressed={lit} title={t('Ascended at this level', 'Возвышение на этом уровне пройдено')} onClick={() => onChange(level, !asc)}>✦</button>
            : <i key={ph} className={lit ? 'lit' : ''}>✦</i>
        })}
      </span>
      {/* the ascension switch, in words: shown at a level cap, where the level alone does not say the phase */}
      {atCap
        ? <button type="button" className={`le-asc ${asc ? 'on' : ''}`} aria-pressed={asc} onClick={() => onChange(level, !asc)}>{asc ? t('Ascended', 'Возвышение пройдено') : t('Not ascended', 'Возвышение не пройдено')}</button>
        : <span className="le-asc-gap" />}
      <div className="le-track">
        <input type="range" min={1} max={max} value={level} aria-label={t('Level', 'Уровень')} onChange={(e) => onChange(+e.target.value, CAPS.includes(+e.target.value) ? asc : true)} />
        <div className="le-ticks">
          {ticks.map((l) => <button key={l} type="button" className={`${l === level ? 'on' : ''} ${l === 95 ? 'minor' : ''}`} aria-label={String(l)} style={{ left: `${((l - 1) / (max - 1)) * 100}%` }} onClick={() => onChange(l, true)}>{l}</button>)}
        </div>
      </div>
    </div>
  )
}

/** a rank of a few steps as a row of lit diamonds (refinement R1-R5) */
function RankPips({ prefix, max, value, onChange }: { prefix: string; max: number; value: number; onChange: (v: number) => void }) {
  return (
    <div className="le-rank">
      <b className="le-big">{prefix}{value}</b>
      <div className="le-rank-row" role="group">
        {Array.from({ length: max }, (_, i) => i + 1).map((v) => <button key={v} type="button" className={v <= value ? 'lit' : ''} aria-pressed={v === value} title={`${prefix}${v}`} onClick={() => onChange(v)}><i />{prefix}{v}</button>)}
      </div>
    </div>
  )
}

const ELEMENTS = ['pyro', 'hydro', 'anemo', 'electro', 'dendro', 'cryo', 'geo'] as const
const WTYPES = ['sword', 'claymore', 'polearm', 'bow', 'catalyst'] as const
const has = (name: Record<Lang, string>, q: string) => !q || name.en.toLowerCase().includes(q) || name.ru.toLowerCase().includes(q)

/** the picker's bar: a search and the filters; the grid below it is the dialog's one scrolling part */
function PickBar({ t, q, setQ, children }: { t: T; q: string; setQ: (v: string) => void; children?: React.ReactNode }) {
  return (
    <div className="le-bar">
      <input className="picker-search" autoFocus placeholder={t('Search', 'Поиск')} value={q} onChange={(e) => setQ(e.target.value)} />
      {children}
    </div>
  )
}
const WeaponFilter = ({ wt, setWt }: { wt: string | null; setWt: (v: string | null) => void }) => (
  <div className="filter" role="group">
    {WTYPES.map((w) => <button key={w} type="button" className={`filter-btn ${wt === w ? 'on' : ''}`} aria-label={w} aria-pressed={wt === w} onClick={() => setWt(wt === w ? null : w)}><img src={imgUrl('ui', w)} alt="" width={24} height={24} /></button>)}
  </div>
)

// ---- a character ----

function CharForm({ t, lang, lib, item, onSave, del, scope, onClose }: { t: T; lang: Lang; lib: Library; item?: LibChar; onSave: (x: LibChar) => void; del: React.ReactNode; scope: string; onClose: () => void }) {
  const [key, setKey] = useDraft(scope, 'key', item ? siteKey(item) : '')
  const [level, setLevel] = useDraft(scope, 'level', item?.level ?? 90)
  const [asc, setAsc] = useDraft(scope, 'asc', item ? item.ascension >= ascFor(item.level) : true)
  const [cons, setCons] = useDraft(scope, 'cons', item?.constellation ?? 0)
  const [tal, setTal] = useDraft(scope, 'tal', item?.talent ?? { auto: 1, skill: 1, burst: 1 })
  const [q, setQ] = useState('')
  const [ele, setEle] = useState<string | null>(null)
  const [wt, setWt] = useState<string | null>(null)
  const c = CHARS.find((x) => x.key === key)
  const accent = useAccent(c ? `var(--${c.element})` : 'var(--slate)', c ? `var(--${c.element}-b)` : undefined)
  const save = () => {
    const trav = key.startsWith('Traveler')
    onSave({ id: item?.id ?? newId(), src: item?.src ?? 'manual', updatedAt: 0, key: trav ? 'Traveler' : key, ...(trav ? { element: c!.element } : {}),
      level, ascension: asc ? ascFor(level) : Math.max(0, ascFor(level) - 1), constellation: cons, talent: tal })
  }
  if (!c) {
    // those already in the library are shown, dimmed: a character is added once (the Traveler: once for all elements)
    const owned = new Set(lib.chars.filter((x) => !x.gone).map((x) => x.key))
    const ql = q.trim().toLowerCase()
    const list = CHARS.filter((x) => (!ele || x.element === ele) && (!wt || x.weaponType === wt) && has(x.name, ql)).sort((a, b) => b.rarity - a.rarity || a.name[lang].localeCompare(b.name[lang], lang))
    return (
      <>
        <h3>{t('Add a character', 'Добавить персонажа')}</h3>
        <PickBar t={t} q={q} setQ={setQ}>
          <div className="filter" role="group">
            {ELEMENTS.map((e) => <button key={e} type="button" className={`filter-btn ele-${e} ${ele === e ? 'on' : ''}`} aria-label={e} aria-pressed={ele === e} onClick={() => setEle(ele === e ? null : e)}><GameElement element={e} size={26} /></button>)}
          </div>
          <WeaponFilter wt={wt} setWt={setWt} />
        </PickBar>
        <div className="picker-grid le-grid">
          {list.map((x) => {
            const mine = owned.has(x.key.startsWith('Traveler') ? 'Traveler' : x.key)
            return (
              <button key={x.key} type="button" className={richPick(x.element, x.rarity)} disabled={mine} title={mine ? `${x.name[lang]}: ${t('already in the library', 'уже в библиотеке')}` : x.name[lang]} onClick={() => setKey(x.key)}>
                <span className="pick-art">
                  <img src={imgUrl('c', x.key)} alt="" loading="lazy" decoding="async" draggable={false} />
                  <span className="pick-ele"><GameElement element={x.element} size={20} /></span>
                  <PickExtras weaponType={x.weaponType} rarity={x.rarity} />
                  {mine && <span className="pick-flag" aria-hidden="true">✓</span>}
                </span>
                <span className="pick-name">{x.name[lang]}</span>
                <PickRoles id={x.key} lang={lang} />
              </button>
            )
          })}
          {!list.length && <p className="empty-note">{t('Nobody found.', 'Никого не нашлось.')}</p>}
        </div>
        <div className="import-actions"><span className="bar-gap" /><button className="ghost" onClick={onClose}>{t('Cancel', 'Отмена')}</button></div>
      </>
    )
  }
  const kit = getKit(key)
  const boost = (k: 'auto' | 'skill' | 'burst') => (kit && cons >= 3 && kit.c3 === k ? 3 : 0) + (kit && cons >= 5 && kit.c5 === k ? 3 : 0)
  const cap = capOf(level, asc, 100)
  return (
    <>
      <h3>{item ? t('Character', 'Персонаж') : t('Add a character', 'Добавить персонажа')}</h3>
      <div className={`le-body le-rich ele-${c.element}`} ref={accent}>
        <Hero t={t} card={key} name={c.name[lang]} icon={<GameElement element={c.element} size={24} />} stars={c.rarity} onBack={item ? undefined : () => setKey('')}
          art={<img className="le-hero-art" src={imgUrl('cl', key)} alt="" draggable={false} />}
          facts={[[t('Level', 'Уровень'), <>{level}<small>/{cap}</small></>], [t('Constellation', 'Созвездие'), `C${cons}`], [t('Talents', 'Таланты'), (['auto', 'skill', 'burst'] as const).map((k) => tal[k] + boost(k)).join(' / ')]]} />

        <section className="le-sec">
          <h4 className="csec">{t('Level', 'Уровень')}</h4>
          <LevelTrack t={t} level={level} asc={asc} max={100} onChange={(l, a2) => { setLevel(l); setAsc(a2) }} />
        </section>

        <section className="le-sec">
          <h4 className="csec">{t('Constellation', 'Созвездие')}</h4>
          <div className="le-cons" style={{ '--lit': cons ? (cons - 1) / 5 : 0 } as React.CSSProperties}>
            <b className="le-big">C{cons}</b>
            <div className="le-cons-chain" role="group">
              <span className="le-cons-line" aria-hidden="true" />
              {([1, 2, 3, 4, 5, 6] as const).map((i) => (
                <button key={i} type="button" className={i <= cons ? 'lit' : ''} aria-pressed={i <= cons} title={`C${i}`} onClick={() => setCons(cons === i ? i - 1 : i)}>
                  <TalentIcon char={key} cell={`constellation${i}`} size={46} element={c.element} />
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="le-sec">
          <h4 className="csec">{t('Talents', 'Таланты')}</h4>
          <div className="le-talents">
            {(['auto', 'skill', 'burst'] as const).map((k) => (
              <div key={k} className="le-talent">
                <TalentIcon char={key} cell={k} weaponType={c.weaponType} size={44} element={c.element} />
                <span className="le-talent-name">{{ auto: t('Normal Attack', 'Обычная атака'), skill: t('Elemental Skill', 'Элементальный навык'), burst: t('Elemental Burst', 'Взрыв стихии') }[k]}</span>
                <input type="range" min={1} max={10} value={tal[k]} aria-label={k} onChange={(e) => setTal({ ...tal, [k]: +e.target.value })} />
                <b className="le-big">{tal[k]}{boost(k) > 0 && <em title={t('With the constellation bonus', 'С бонусом созвездий')}>+{boost(k)}</em>}</b>
              </div>
            ))}
          </div>
        </section>

        {item && charBuilds(lib, item.id).length > 0 && (
          <section className="le-sec">
            <h4 className="csec">{t('Builds', 'Сборки')}</h4>
            <BuildCompare lang={lang} lib={lib} charId={item.id} />
          </section>
        )}
      </div>
      <Actions t={t} ok onOk={save} del={del} onClose={onClose} />
    </>
  )
}

// ---- a weapon ----

function WeaponForm({ t, lang, item, onSave, del, scope, onClose }: { t: T; lang: Lang; item?: LibWeapon; onSave: (x: LibWeapon) => void; del: React.ReactNode; scope: string; onClose: () => void }) {
  const [key, setKey] = useDraft(scope, 'key', item?.key ?? '')
  const [level, setLevel] = useDraft(scope, 'level', item?.level ?? 90)
  const [asc, setAsc] = useDraft(scope, 'asc', item ? item.ascension >= ascFor(item.level) : true)
  const [ref, setRef] = useDraft(scope, 'ref', item?.refinement ?? 1)
  const [tagIds, setTagIds] = useDraft<string[]>(scope, 'tags', item?.tags ?? [])
  const allTags = useArtTags()
  const [q, setQ] = useState('')
  const [wt, setWt] = useState<string | null>(null)
  const w = weapons[key]
  const accent = useAccent(cardTone(weaponCard(key)) ?? RARITY_ACC[w?.rarity ?? 4])
  const wmax = w && w.rarity < 3 ? 70 : 90
  const wstats = w ? weaponBaseStats(w as unknown as Leveled, Math.min(level, wmax), asc ? ascFor(level) : Math.max(0, ascFor(level) - 1)) : {}
  if (!w) {
    const ql = q.trim().toLowerCase()
    const list = Object.entries(weapons).filter(([, x]) => x.rarity >= 3 && (!wt || x.weaponType === wt) && has(x.name, ql)).sort((a, b) => b[1].rarity - a[1].rarity || a[1].name[lang].localeCompare(b[1].name[lang], lang))
    return (
      <>
        <h3>{t('Add a weapon', 'Добавить оружие')}</h3>
        <PickBar t={t} q={q} setQ={setQ}><WeaponFilter wt={wt} setWt={setWt} /></PickBar>
        <div className="picker-grid le-grid">
          {list.map(([k, x]) => (
            <button key={k} type="button" className={`pick rich r${x.rarity} weapon`} title={x.name[lang]} onClick={() => setKey(k)}>
              <span className="pick-art"><img src={imgUrl('w', k)} alt="" loading="lazy" decoding="async" draggable={false} /><PickExtras weaponType={x.weaponType} rarity={x.rarity} /></span>
              <span className="pick-name">{x.name[lang]}</span>
            </button>
          ))}
          {!list.length && <p className="empty-note">{t('Nothing found.', 'Ничего не нашлось.')}</p>}
        </div>
        <div className="import-actions"><span className="bar-gap" /><button className="ghost" onClick={onClose}>{t('Cancel', 'Отмена')}</button></div>
      </>
    )
  }
  return (
    <>
      <h3>{item ? t('Weapon', 'Оружие') : t('Add a weapon', 'Добавить оружие')}</h3>
      <div className="le-body le-rich" ref={accent}>
        <Hero t={t} card={weaponCard(key)} name={w.name[lang]} icon={<img src={imgUrl('ui', w.weaponType)} alt="" width={24} height={24} />} stars={w.rarity} onBack={item ? undefined : () => setKey('')}
          art={<img className="le-hero-art weapon" src={imgUrl('wl', key)} alt="" draggable={false} />}
          facts={[[t('Level', 'Уровень'), <>{level}<small>/{capOf(level, asc, wmax)}</small></>], [t('Refinement', 'Пробуждение'), `R${ref}`],
            ...Object.entries(wstats).filter(([, v]) => v).map(([k, v]): [string, React.ReactNode] => [k === 'atk' ? t('Base ATK', 'Базовая атака') : STAT_LABEL[k]?.[lang] ?? k, k.endsWith('_') ? fmtStat(k, v, lang) : Math.round(v).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US')])]} />
        <section className="le-sec">
          <h4 className="csec">{t('Level', 'Уровень')}</h4>
          <LevelTrack t={t} level={level} asc={asc} max={wmax} onChange={(l, a) => { setLevel(l); setAsc(a) }} />
        </section>
        <section className="le-sec">
          <h4 className="csec">{t('Refinement', 'Пробуждение')}</h4>
          <RankPips prefix="R" max={5} value={ref} onChange={setRef} />
        </section>
        <TagField lang={lang} tags={allTags} value={tagIds} onChange={setTagIds} />
      </div>
      <Actions t={t} ok del={del} onClose={onClose}
        onOk={() => onSave({ id: item?.id ?? newId(), src: item?.src ?? 'manual', updatedAt: 0, key, level, ascension: asc ? ascFor(level) : Math.max(0, ascFor(level) - 1), refinement: ref, ...(item?.lock ? { lock: true } : {}), ...(tagIds.some((id) => allTags.some((x) => x.id === id)) ? { tags: tagIds.filter((id) => allTags.some((x) => x.id === id)) } : {}) })} />
    </>
  )
}

// ---- an artifact ----

function ArtForm({ t, lang, item, onSave, del, scope, onClose }: { t: T; lang: Lang; item?: LibArt; onSave: (x: LibArt) => void; del: React.ReactNode; scope: string; onClose: () => void }) {
  const [setKey, setSet] = useDraft(scope, 'set', item?.setKey ?? '')
  const [slot, setSlot] = useDraft<Slot>(scope, 'slot', item?.slotKey ?? 'flower')
  const [rarity, setRarity0] = useDraft(scope, 'rarity', item?.rarity ?? 5)
  const [level, setLevel] = useDraft(scope, 'level', item?.level ?? 20)
  const [main, setMain] = useDraft(scope, 'main', item?.mainStatKey ?? 'hp')
  const [name, setName] = useDraft(scope, 'name', item?.name ?? '')
  const [tagIds, setTagIds] = useDraft<string[]>(scope, 'tags', item?.tags ?? [])
  const allTags = useArtTags()
  const [q, setQ] = useState('')
  const [subs, setSubs] = useDraft<{ key: string; value: string }[]>(scope, 'subs', () => {
    const s = (item?.substats ?? []).map((x) => ({ key: x.key, value: String(x.value) }))
    while (s.length < 4) s.push({ key: '', value: '' })
    return s
  })
  const setRarity = (r: number) => { setRarity0(r); setLevel((l) => Math.min(l, MAX_LV[r])) }
  const mains = MAINS[slot]
  const mainOk = mains.includes(main) ? main : mains[0]
  const filled = subs.filter((s) => s.key && s.value)
  const bad = filled.filter((s) => !plausibleSub(rarity, s.key, parseFloat(s.value.replace(',', '.'))))
  const dup = new Set(filled.map((s) => s.key)).size !== filled.length || filled.some((s) => s.key === mainOk)
  const set = sets[setKey]
  const accent = useAccent(RARITY_ACC[rarity] ?? RARITY_ACC[5])
  if (!set) {
    const ql = q.trim().toLowerCase()
    const list = Object.entries(sets).filter(([, x]) => has(x.name, ql)).sort((a, b) => Math.max(...b[1].rarities) - Math.max(...a[1].rarities) || a[1].name[lang].localeCompare(b[1].name[lang], lang))
    return (
      <>
        <h3>{t('Add an artifact', 'Добавить артефакт')}</h3>
        <PickBar t={t} q={q} setQ={setQ} />
        <div className="picker-grid le-grid sets">
          {list.map(([k, x]) => (
            <button key={k} type="button" className={`pick rich r${Math.max(...x.rarities)} set`} title={x.name[lang]} onClick={() => { setSet(k); setRarity(Math.max(...x.rarities)); setLevel(MAX_LV[Math.max(...x.rarities)]) }}>
              <span className="pick-art"><ArtifactIcon set={k} size={96} /><PickExtras rarity={Math.max(...x.rarities)} /></span>
              <span className="pick-name">{x.name[lang]}</span>
            </button>
          ))}
          {!list.length && <p className="empty-note">{t('Nothing found.', 'Ничего не нашлось.')}</p>}
        </div>
        <div className="import-actions"><span className="bar-gap" /><button className="ghost" onClick={onClose}>{t('Cancel', 'Отмена')}</button></div>
      </>
    )
  }
  return (
    <>
      <h3>{item ? t('Artifact', 'Артефакт') : t('Add an artifact', 'Добавить артефакт')}</h3>
      <div className="le-body le-rich" ref={accent}>
        <Hero t={t} name={name.trim() || set.name[lang]} stars={rarity} onBack={() => setSet('')}
          art={<span className="le-hero-art piece"><ArtifactIcon set={setKey} slot={slot} size={150} /></span>}
          facts={[[t('Set', 'Сет'), set.name[lang]], [t('Slot', 'Слот'), `${SLOT_NAME[slot][lang]} +${level}`], [t('Main stat', 'Основной стат'), <><StatIcon stat={mainOk} size={15} /> {STAT_LABEL[mainOk]?.[lang] ?? mainOk}</>]]} />
        <div className="le-field">
          <span className="le-label">{t('Own name', 'Своё название')}</span>
          <input value={name} maxLength={40} placeholder={SLOT_NAME[slot][lang]} aria-label={t('Own name', 'Своё название')} onChange={(e) => setName(e.target.value)} />
        </div>
        <TagField lang={lang} tags={allTags} value={tagIds} onChange={setTagIds} />
        <div className="le-field row">
          <span className="le-label">{t('Slot', 'Слот')}</span>
          <div className="le-slots" role="group">
            {SLOTS.map((s) => <button key={s} type="button" className={`tile r${rarity} ${s === slot ? 'on' : ''}`} aria-pressed={s === slot} title={SLOT_NAME[s][lang]} onClick={() => setSlot(s)}><ArtifactIcon set={setKey} slot={s} size={46} /></button>)}
          </div>
          {set.rarities.length > 1 && <Pips values={[...set.rarities].sort((a, b) => b - a)} value={rarity} onChange={setRarity} show={(v) => `${v}★`} />}
        </div>
        <div className="le-field">
          <span className="le-label">{t('Level', 'Уровень')}</span>
          <div className="le-level art">
            <b className="le-big">+{level}</b>
            <div className="le-track">
              <input type="range" min={0} max={MAX_LV[rarity]} value={level} aria-label={t('Level', 'Уровень')} onChange={(e) => setLevel(+e.target.value)} />
              <div className="le-ticks">{[0, 4, 8, 12, 16, 20].filter((l) => l <= MAX_LV[rarity]).map((l) => <button key={l} type="button" className={l === level ? 'on' : ''} style={{ left: `${(l / MAX_LV[rarity]) * 100}%` }} onClick={() => setLevel(l)}>+{l}</button>)}</div>
            </div>
          </div>
        </div>
        <div className="le-field">
          <span className="le-label">{t('Main stat', 'Основной стат')}</span>
          <div className="le-chips stats">{mains.map((k) => <button key={k} type="button" className={k === mainOk ? 'on' : ''} aria-pressed={k === mainOk} onClick={() => setMain(k)}><StatIcon stat={k} size={15} />{STAT_LABEL[k]?.[lang] ?? k}</button>)}</div>
        </div>
        <div className="le-field">
          <span className="le-label">{t('Substats', 'Дополнительные характеристики')}</span>
          <div className="le-subs">
            {subs.map((s, i) => (
              <div key={i}>
                <select value={s.key} aria-label={t('Substat', 'Характеристика')} onChange={(e) => setSubs(subs.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))}>
                  <option value="">—</option>{SUBS.filter((k) => k !== mainOk).map((k) => <option key={k} value={k}>{STAT_LABEL[k]?.[lang] ?? k}</option>)}
                </select>
                <input inputMode="decimal" placeholder={s.key.endsWith('_') ? '%' : '0'} value={s.value} aria-label={t('Value', 'Значение')} className={s.key && s.value && bad.includes(s) ? 'implausible' : ''}
                  onChange={(e) => setSubs(subs.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
              </div>
            ))}
          </div>
          {bad.length > 0 && <p className="warn">{t('No number of rolls gives this value; check it (it is saved anyway).', 'Такое значение не даёт ни одно число роллов, стоит перепроверить (сохранится всё равно).')}</p>}
          {dup && <p className="warn">{t('A substat repeats, or is the main stat.', 'Саб повторяется или совпадает с основным статом.')}</p>}
        </div>
      </div>
      <Actions t={t} ok={!dup} del={del} onClose={onClose}
        onOk={() => onSave({ id: item?.id ?? newId(), src: item?.src ?? 'manual', updatedAt: 0, setKey, slotKey: slot, rarity, level, mainStatKey: mainOk,
          substats: filled.map((s) => ({ key: s.key, value: parseFloat(s.value.replace(',', '.')) })), ...(item?.lock ? { lock: true } : {}),
          ...(name.trim() ? { name: name.trim() } : {}), ...(tagIds.length ? { tags: tagIds.filter((id) => allTags.some((x) => x.id === id)) } : {}) })} />
    </>
  )
}

// ---- a build ----

function BuildForm({ t, lang, lib, item, onSave, del, scope, onClose }: { t: T; lang: Lang; lib: Library; item?: Build; onSave: (x: Build) => void; del: React.ReactNode; scope: string; onClose: () => void }) {
  const [charId, setCharId] = useDraft(scope, 'char', item?.charId ?? '')
  const [name, setName] = useDraft(scope, 'name', item?.name ?? '')
  const [weaponId, setWeaponId] = useDraft(scope, 'weapon', item?.weaponId ?? '')
  const [arts, setArts] = useDraft<Partial<Record<Slot, string>>>(scope, 'arts', item?.arts ?? {})
  const [tagIds, setTagIds] = useDraft<string[]>(scope, 'tags', item?.tags ?? [])
  // the piece list's search, filters and order (below)
  const [aq, setAq] = useState('')
  const [aSet, setASet] = useState('')
  const [aMain, setAMain] = useState('')
  const [aSort, setASort] = useState<'fit' | 'cv' | 'level'>('fit')
  const artTags = useArtTags()
  const [slot, setSlot] = useState<Slot>('flower')
  const ch = lib.chars.find((c) => c.id === charId)
  const key = ch ? (item?.charKey && ch.key === 'Traveler' ? item.charKey : siteKey(ch)) : ''
  const c = key ? CHARS.find((x) => x.key === key) : undefined
  const accent = useAccent(c ? `var(--${c.element})` : 'var(--slate)', c ? `var(--${c.element}-b)` : undefined)
  if (!ch || !c) {
    const mine = lib.chars.filter((x) => !x.gone).map((x) => ({ x, c: CHARS.find((y) => y.key === siteKey(x)) })).filter((p) => p.c)
    return (
      <>
        <h3>{t('New build', 'Новая сборка')}</h3>
        <div className="picker-grid le-grid">
          {mine.map(({ x, c: cc }) => (
            <button key={x.id} type="button" className={`${richPick(cc!.element, cc!.rarity)}`} title={cc!.name[lang]} onClick={() => setCharId(x.id)}>
              <span className="pick-art">
                <img src={imgUrl('c', cc!.key)} alt="" loading="lazy" decoding="async" draggable={false} />
                <span className="pick-ele"><GameElement element={cc!.element} size={20} /></span>
                <PickExtras weaponType={cc!.weaponType} rarity={cc!.rarity} />
              </span>
              <span className="pick-name">{cc!.name[lang]}<small className="pick-build">{t('Lv.', 'Ур.')} {x.level} · C{x.constellation}</small></span>
              <PickRoles id={cc!.key} lang={lang} />
            </button>
          ))}
        </div>
        <div className="import-actions"><span className="bar-gap" /><button className="ghost" onClick={onClose}>{t('Cancel', 'Отмена')}</button></div>
      </>
    )
  }
  // pieces sorted by how much of the character's wanted substats they carry
  const pri = recFor(key).subs
  const score = (a: LibArt) => a.substats.reduce((s, x) => s + (pri.includes(x.key as never) ? (pri.length - pri.indexOf(x.key as never)) * x.value / (x.key.endsWith('_') ? 1 : 10) : 0), 0)
  const myWeapons = lib.weapons.filter((w) => !w.gone && weapons[w.key]?.weaponType === c.weaponType).sort((a, b) => weapons[b.key].rarity - weapons[a.key].rarity || b.level - a.level)
  // the piece list: search (set, stats, the player's name and tags, in both languages), set and main stat, and an
  // order: what suits the character first (its recommended substats), or Crit Value, or level
  const inSlot = lib.arts.filter((a) => !a.gone && a.slotKey === slot)
  const setsHere = [...new Set(inSlot.map((a) => a.setKey))].sort((x, y) => (sets[x]?.name[lang] ?? x).localeCompare(sets[y]?.name[lang] ?? y, lang))
  const mainsHere = [...new Set(inSlot.map((a) => a.mainStatKey))]
  const words = aq.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const text = (a: LibArt) => [a.name, sets[a.setKey]?.name.en, sets[a.setKey]?.name.ru, STAT_LABEL[a.mainStatKey]?.en, STAT_LABEL[a.mainStatKey]?.ru,
    ...a.substats.flatMap((x) => [STAT_LABEL[x.key]?.en, STAT_LABEL[x.key]?.ru]), ...(a.tags ?? []).map((id) => artTags.find((x) => x.id === id)?.name)].filter(Boolean).join(' ').toLowerCase()
  const order = (a: LibArt, b: LibArt) => (aSort === 'cv' ? critValue(b) - critValue(a) : aSort === 'level' ? b.level - a.level || critValue(b) - critValue(a) : score(b) - score(a))
  const found = inSlot.filter((a) => (!aSet || a.setKey === aSet) && (!aMain || a.mainStatKey === aMain) && words.every((w) => text(a).includes(w))).sort(order)
  // the piece the build wears stays on top, whatever the filters say
  const worn = inSlot.find((a) => a.id === arts[slot])
  const pieces = [...(worn ? [worn] : []), ...found.filter((a) => a !== worn)].slice(0, 200)
  const fmt = (k: string, v: number) => (k.endsWith('_') ? `${v.toFixed(1)}%` : `${Math.round(v)}`)
  return (
    <>
      <h3>{item ? t('Build', 'Сборка') : t('New build', 'Новая сборка')}</h3>
      <div className={`le-body le-rich ele-${c.element}`} ref={accent}>
        <Hero t={t} card={key} name={c.name[lang]} icon={<GameElement element={c.element} size={24} />} stars={c.rarity} onBack={item ? undefined : () => setCharId('')}
          art={<img className="le-hero-art" src={imgUrl('cl', key)} alt="" draggable={false} />}
          facts={[[t('Level', 'Уровень'), `${ch.level} · C${ch.constellation}`],
            [t('Weapon', 'Оружие'), (() => { const w = lib.weapons.find((x) => x.id === weaponId); return w && weapons[w.key] ? `${weapons[w.key].name[lang]} R${w.refinement}` : '—' })()],
            [t('Artifacts', 'Артефакты'), `${SLOTS.filter((sl) => arts[sl]).length} / 5`]]} />
        <label className="le-field"><span className="le-label">{t('Name', 'Название')}</span><input value={name} placeholder={t('e.g. "Abyss, ER sands"', 'например, «Бездна, часы ВЭ»')} onChange={(e) => setName(e.target.value)} /></label>
        <TagField lang={lang} tags={artTags} value={tagIds} onChange={setTagIds} />
        <div className="le-field">
          <span className="le-label">{t('Weapon', 'Оружие')}</span>
          {myWeapons.length ? (
            <div className="le-weapons">
              {myWeapons.map((w) => (
                <button key={w.id} type="button" className={w.id === weaponId ? 'on' : ''} aria-pressed={w.id === weaponId} title={weapons[w.key].name[lang]} onClick={() => setWeaponId(w.id === weaponId ? '' : w.id)}>
                  <Tile src={imgUrl('w', w.key)} rarity={weapons[w.key].rarity} size={52} /><small>{w.level} · R{w.refinement}</small>
                </button>
              ))}
            </div>
          ) : <p className="le-none">{t('No weapon of this type in the library.', 'В библиотеке нет оружия этого типа.')}</p>}
        </div>
        <div className="le-field">
          <span className="le-label">{t('Artifacts', 'Артефакты')}</span>
          <div className="le-slots tabs" role="tablist">
            {SLOTS.map((s) => {
              const a = lib.arts.find((x) => x.id === arts[s])
              return (
                <button key={s} type="button" role="tab" aria-selected={s === slot} className={`tile ${a ? `r${a.rarity}` : 'none'} ${s === slot ? 'on' : ''}`} title={`${SLOT_NAME[s][lang]}${a ? `: ${sets[a.setKey]?.name[lang] ?? a.setKey}` : ''}`} onClick={() => setSlot(s)}>
                  {a ? <ArtifactIcon set={a.setKey} slot={s} size={46} /> : <small>{SLOT_NAME[s][lang]}</small>}
                </button>
              )
            })}
          </div>
          <div className="le-art-tools">
            <input type="search" className="picker-search" placeholder={t('Set, stat, name, tag', 'Сет, стат, название, тег')} aria-label={t('Search', 'Поиск')} value={aq} onChange={(e) => setAq(e.target.value)} />
            <select className="le-pick" aria-label={t('Set', 'Сет')} value={setsHere.includes(aSet) ? aSet : ''} onChange={(e) => setASet(e.target.value)}>
              <option value="">{t('All sets', 'Все сеты')}</option>{setsHere.map((k) => <option key={k} value={k}>{sets[k]?.name[lang] ?? k}</option>)}
            </select>
            <select className="le-pick" aria-label={t('Main stat', 'Основной стат')} value={mainsHere.includes(aMain) ? aMain : ''} onChange={(e) => setAMain(e.target.value)}>
              <option value="">{t('Any main stat', 'Любой основной')}</option>{mainsHere.map((k) => <option key={k} value={k}>{STAT_LABEL[k]?.[lang] ?? k}</option>)}
            </select>
            <select className="le-pick" aria-label={t('Order', 'Порядок')} value={aSort} onChange={(e) => setASort(e.target.value as 'fit' | 'cv' | 'level')}>
              <option value="fit">{t('Best fit first', 'Сначала подходящие')}</option><option value="cv">{t('By Crit Value', 'По КМ')}</option><option value="level">{t('By level', 'По уровню')}</option>
            </select>
            <span className="le-art-count">{found.length} / {inSlot.length}</span>
          </div>
          <div className="le-arts">
            {pieces.map((a) => (
              <button key={a.id} type="button" className={arts[slot] === a.id ? 'on' : ''} aria-pressed={arts[slot] === a.id} onClick={() => setArts({ ...arts, [slot]: arts[slot] === a.id ? undefined : a.id })}>
                <span className={`tile r${a.rarity}`} style={{ width: 40, height: 40 }}><ArtifactIcon set={a.setKey} slot={a.slotKey} size={40} /></span>
                <span className="le-art-main"><b>{sets[a.setKey]?.name[lang] ?? a.setKey}</b><span><i>+{a.level}</i> {STAT_LABEL[a.mainStatKey]?.[lang] ?? a.mainStatKey}</span></span>
                <span className="le-art-subs">{a.substats.map((s) => <span key={s.key} className={pri.includes(s.key as never) ? 'want' : ''}>{STAT_LABEL[s.key]?.[lang] ?? s.key} <b>{fmt(s.key, s.value)}</b></span>)}</span>
              </button>
            ))}
            {!pieces.length && <p className="le-none">{inSlot.length ? t('Nothing found', 'Ничего не нашлось') : t('No piece for this slot in the library.', 'В библиотеке нет артефактов для этого слота.')}</p>}
          </div>
        </div>
      </div>
      <Actions t={t} ok del={del} onClose={onClose}
        onOk={() => onSave({ id: item?.id ?? newId(), name, charId, charKey: key, weaponId: lib.weapons.some((w) => w.id === weaponId) ? weaponId : undefined, arts: Object.fromEntries(Object.entries(arts).filter(([, v]) => v && lib.arts.some((a) => a.id === v))), ...(item?.ingame ? { ingame: true } : {}), ...(item?.note ? { note: item.note } : {}), ...(tagIds.some((id) => artTags.some((x) => x.id === id)) ? { tags: tagIds.filter((id) => artTags.some((x) => x.id === id)) } : {}), rev: (item?.rev ?? 0) + 1, updatedAt: 0 })} />
    </>
  )
}
