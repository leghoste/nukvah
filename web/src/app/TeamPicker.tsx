// The calculator's team picker (Max, 8 Dec 2026, in place of the team menu): a window with three tabs.
// «Рекомендуемые отряды»: every preset as a card (members, what the team plays, the rotation, its damage from the
// preset's own gcsim sample, and where the rotation comes from: Nukvah, Community, KQM, gcsim or Creator).
// «По персонажу»: a character, then the presets they are in (with their build there), their KQM build, and the teams
// of their KQM guide (one opens as the preset with those members, else as a new team on KQM gear).
// «Свои»: the teams saved on this device (app/savedTeams.ts), by tag; «Сделать свой» starts an empty one.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Lang, MemberInput } from '../core/engine/types'
import { PRESETS, type Preset } from '../core/presets'
import { KIND_LABEL, SOURCE_LABEL, type TeamKind } from '../core/presets/kinds'
import { recFor } from '../core/recs'
import { KITS } from '../core/kits'
import charIndex from '../data/characterIndex.json'
import weaponsJson from '../data/weapons.json'
import setsJson from '../data/artifactSets.json'
import { useBackdropClose } from './backdrop'
import { useNarrow } from './narrow'
import { fmtInt, fmtSecs, fmtShort, STAT_LABEL, tr } from './i18n'
import { ArtifactIcon, GameElement, imgUrl, SlotIcon, StatIcon, Tile } from './icons'
import { CardBg, cardTone, toneStyle } from './namecards'
import { hasKqmGuide, KQM_LABEL, useKqmGuide } from './KqmTabs'
import { KQM_SAYS } from './kqmTags'
import { kqmRu } from './kqmRu'
import { presetName, presetStats, rotationSteps, statsLater, type PresetStats } from './presetInfo'
import type { SavedTeam } from './savedTeams'
import { tagPass, useArtTags } from './artTags'
import type { ArtTag } from '../core/library/types'
import './teamPicker.css'
import { WipBadge } from './Wip'

export type PickTab = 'recommended' | 'char' | 'mine'
type Entry = { key: string; name: Record<Lang, string>; element: string; weaponType: string; rarity: number }
const CHARS = charIndex as Entry[]
const CHAR = new Map(CHARS.map((c) => [c.key, c]))
const weapons = weaponsJson as unknown as Record<string, { name: Record<Lang, string>; rarity: number }>
const sets = setsJson as unknown as Record<string, { name: Record<Lang, string>; rarities?: number[] }>
const ELEMENTS = ['pyro', 'hydro', 'anemo', 'electro', 'dendro', 'cryo', 'geo'] as const
const known = (k: string | null | undefined): k is string => !!k && CHAR.has(k)
const TAB_KEY = 'teamPicker.tab'

/** a preset's members with their gear (the KQM guides', as the preset opens), built once */
const teams = new Map<string, MemberInput[]>()
const membersOf = (p: Preset) => { let m = teams.get(p.id); if (!m) { m = p.team().members; teams.set(p.id, m) } return m }
const carryEle = (p: Preset) => CHAR.get(p.members[0])?.element

/** where the team the calculator shows came from */
export interface PickerCurrent { preset?: string; saved?: string; keys: string[] }

export function TeamPicker({ lang, current, saved, onPreset, onSaved, onCustom, onNew, onRemoveSaved, onClose }: {
  lang: Lang
  current: PickerCurrent
  saved: SavedTeam[]
  onPreset: (id: string) => void
  onSaved: (x: SavedTeam) => void
  /** a team of these characters on KQM gear, with no rotation of its own (a KQM guide's team no preset has) */
  onCustom: (keys: string[]) => void
  onNew: () => void
  onRemoveSaved: (id: string) => void
  onClose: () => void
}) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const narrow = useNarrow()
  const backdrop = useBackdropClose(onClose)
  // the tab of the team now shown (a saved one, a preset); else the one used last
  const [tab, setTab0] = useState<PickTab>(() => (current.saved ? 'mine' : current.preset ? 'recommended' : ((localStorage.getItem(TAB_KEY) as PickTab | null) ?? 'recommended')))
  const setTab = (k: PickTab) => { setTab0(k); localStorage.setItem(TAB_KEY, k) }
  // each tab keeps its own search (a name typed for a saved team says nothing about the presets)
  const [qs, setQs] = useState<Record<PickTab, string>>({ recommended: '', char: '', mine: '' })
  const q = qs[tab]
  const setQ = (v: string) => setQs((x) => ({ ...x, [tab]: v }))
  const [ele, setEle] = useState<string | null>(null)
  const [kind, setKind] = useState<TeamKind | null>(null)
  const [tag, setTag] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!narrow) input.current?.focus({ preventScroll: true })
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose, narrow])

  const tabs: { k: PickTab; label: string; n?: number }[] = [
    { k: 'recommended', label: narrow ? t('Recommended', 'Рекомендуемые') : t('Recommended teams', 'Рекомендуемые отряды'), n: PRESETS.length },
    { k: 'char', label: t('By character', 'По персонажу') },
    { k: 'mine', label: t('Mine', 'Свои'), n: saved.length },
  ]
  // arrows move between the tabs (the tab list's keyboard pattern)
  const onTabKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const next = tabs[(i + d + tabs.length) % tabs.length]
    setTab(next.k)
    ;(e.currentTarget.parentElement?.children[(i + d + tabs.length) % tabs.length] as HTMLElement | undefined)?.focus()
  }

  const eleFilter = tab !== 'mine' && (
    <div className="filter" role="group" aria-label={t('Element', 'Элемент')}>
      {ELEMENTS.map((e) => (
        <button key={e} className={`filter-btn ele-${e} ${ele === e ? 'on' : ''}`} aria-label={e} aria-pressed={ele === e} onClick={() => setEle(ele === e ? null : e)}>
          <GameElement element={e} size={26} />
        </button>
      ))}
    </div>
  )
  const search = <input ref={input} className="picker-search" placeholder={tab === 'mine' ? t('Team or character', 'Отряд или персонаж') : tr(lang, 'search')} value={q} onChange={(e) => setQ(e.target.value)} />
  const kinds = useMemo(() => (Object.keys(KIND_LABEL) as TeamKind[]).filter((k) => PRESETS.some((p) => p.kinds.includes(k))), [])

  return (
    <div className="picker-backdrop" {...backdrop}>
      <div className="picker team-picker" role="dialog" aria-modal="true" aria-label={t('Team selection', 'Выбор отряда')}>
        <div className="picker-head rows">
          <div className="picker-row">
            {!narrow && <h2>{t('Team selection', 'Выбор отряда')}</h2>}
            <div className="tabs picker-tabs" role="tablist">
              {tabs.map((x, i) => (
                <button key={x.k} role="tab" id={`tp-tab-${x.k}`} aria-selected={tab === x.k} aria-controls="tp-panel" tabIndex={tab === x.k ? 0 : -1}
                  className={tab === x.k ? 'on' : ''} onClick={() => setTab(x.k)} onKeyDown={(e) => onTabKey(e, i)}>
                  {x.label}{x.n !== undefined && <small>{x.n}</small>}
                </button>
              ))}
            </div>
            {!narrow && search}
            {!narrow && eleFilter && <div className="picker-end">{eleFilter}</div>}
          </div>
          {narrow && <div className="picker-row">{search}<button className="x" onClick={onClose} aria-label={tr(lang, 'close')} title={tr(lang, 'close')}>✕</button></div>}
          {narrow && eleFilter && <div className="picker-row">{eleFilter}</div>}
          {tab === 'recommended' && (
            <div className="picker-row tp-kinds" role="group" aria-label={t('Team kind', 'Тип отряда')}>
              {kinds.map((k) => <button key={k} className={`tp-kind-btn ${kind === k ? 'on' : ''}`} aria-pressed={kind === k} onClick={() => setKind(kind === k ? null : k)}>{KIND_LABEL[k][lang]}</button>)}
            </div>
          )}
          {tab === 'mine' && <TagChips lang={lang} saved={saved} value={tag} onChange={setTag} />}
        </div>
        <div id="tp-panel" role="tabpanel" aria-labelledby={`tp-tab-${tab}`} className="tp-panel">
          {tab === 'recommended' && <Recommended lang={lang} q={q} ele={ele} kind={kind} current={current} onPreset={onPreset} />}
          {tab === 'char' && <ByCharacter lang={lang} q={q} ele={ele} current={current} onPreset={onPreset} onCustom={onCustom} narrow={narrow} />}
          {tab === 'mine' && <Mine lang={lang} q={q} tag={tag} saved={saved} current={current} onSaved={onSaved} onNew={onNew} onRemove={onRemoveSaved} />}
        </div>
      </div>
    </div>
  )
}

const charWords = (k: string) => { const c = CHAR.get(k); return c ? [c.name.en, c.name.ru] : [k] }
const hit = (q: string, words: (string | undefined)[]) => {
  const ql = q.trim().toLowerCase()
  return !ql || words.some((w) => w?.toLowerCase().includes(ql))
}

// ---- Recommended teams ----

function Recommended({ lang, q, ele, kind, current, onPreset }: { lang: Lang; q: string; ele: string | null; kind: TeamKind | null; current: PickerCurrent; onPreset: (id: string) => void }) {
  const list = PRESETS.filter((p) => (!ele || carryEle(p) === ele) && (!kind || p.kinds.includes(kind))
    && hit(q, [p.name.en, p.name.ru, ...p.members.flatMap(charWords), ...p.kinds.flatMap((k) => [KIND_LABEL[k].en, KIND_LABEL[k].ru]), p.source.name]))
  return (
    <ul className="tp-grid">
      {list.map((p) => <PresetCard key={p.id} p={p} lang={lang} on={current.preset === p.id} onPick={() => onPreset(p.id)} />)}
      {!list.length && <li className="empty-note">{tr(lang, 'nothingFound')}</li>}
    </ul>
  )
}

/** the preset's numbers: at once from its gcsim sample, else (null while it runs) from the engine; undefined: none */
function useStats(p: Preset): PresetStats | null | undefined {
  const [s, setS] = useState<PresetStats | null | undefined>(() => presetStats(p) ?? (p.timeline ? undefined : null))
  useEffect(() => (s === null ? statsLater(p, (x) => setS(x ?? undefined)) : undefined), [p, s])
  return s
}

/** a member's face: the in-game tile with the element and, above C0, the constellation */
// (the Traveler under a portrait in Russian as players say it, «Крио ГГ»: «Путешественница (Крио)» does not fit there)
const ELE_RU: Record<string, string> = { pyro: 'Пиро', hydro: 'Гидро', anemo: 'Анемо', electro: 'Электро', dendro: 'Дендро', cryo: 'Крио', geo: 'Гео' }
const faceName = (key: string, name: Record<Lang, string>, element: string, lang: Lang) => (lang === 'ru' && key.startsWith('Traveler') && ELE_RU[element] ? `${ELE_RU[element]} ГГ` : name[lang])

function Face({ m, lang, size = 56, named = true }: { m: MemberInput; lang: Lang; size?: number; named?: boolean }) {
  const c = CHAR.get(m.key)
  if (!c) return null
  return (
    <span className="tp-face" title={c.name[lang]}>
      <span className="tp-face-tile">
        <Tile src={imgUrl('c', m.key)} rarity={c.rarity} size={size} />
        <i className="tp-face-ele"><GameElement element={c.element} size={15} /></i>
        {m.constellation > 0 && <i className="tp-face-cons">C{m.constellation}</i>}
      </span>
      {named && <span className="tp-face-name">{faceName(m.key, c.name, c.element, lang)}</span>}
    </span>
  )
}

function SourceMark({ p, lang }: { p: Preset; lang: Lang }) {
  const s = p.source
  const label = <>{SOURCE_LABEL[s.kind]}{s.name && <small>{s.name}</small>}</>
  const title = lang === 'ru' ? 'Источник ротации' : 'Rotation source'
  return s.url
    ? <a className={`tp-src src-${s.kind}`} href={s.url} target="_blank" rel="noreferrer noopener" title={title} onClick={(e) => e.stopPropagation()}>{label}<span aria-hidden="true">↗</span></a>
    : <span className={`tp-src src-${s.kind}`} title={title}>{label}</span>
}

function KindChips({ kinds, lang }: { kinds: TeamKind[]; lang: Lang }) {
  return <span className="tp-chips">{kinds.map((k) => <span key={k} className="tp-chip">{KIND_LABEL[k][lang]}</span>)}</span>
}

function Rotation({ p, lang }: { p: Preset; lang: Lang }) {
  const steps = rotationSteps(p, lang)
  return (
    <p className="tp-rot">
      {steps.map((s, i) => (
        <span key={i} className="tp-step">
          {i > 0 && <i className="tp-arrow" aria-hidden="true">→</i>}
          {s.member && <img src={imgUrl('s', s.member)} alt={CHAR.get(s.member)?.name[lang] ?? ''} title={CHAR.get(s.member)?.name[lang]} width={20} height={20} loading="lazy" />}
          {s.text}
        </span>
      ))}
    </p>
  )
}

/** a preset as a card on its carry's namecard; `focus`: the character the «По персонажу» tab is on, whose build in
 * this team is written under the faces */
function PresetCard({ p, lang, on, onPick, focus }: { p: Preset; lang: Lang; on: boolean; onPick: () => void; focus?: string }) {
  const members = membersOf(p)
  const s = useStats(p)
  const name = presetName(p, lang)
  const fm = focus ? members.find((m) => m.key === focus) : undefined
  const sec = s ? Math.round(s.seconds) : 0
  return (
    <li className={`tp-card ${cardTone(p.members[0]) ? 'on-card' : ''} ${on ? 'cur' : ''}`} style={toneStyle(p.members[0])}>
      <CardBg id={p.members[0]} />
      <button className="tp-hit" onClick={onPick} aria-label={name} aria-current={on || undefined} />
      <div className="tp-faces">{members.map((m) => <Face key={m.key} m={m} lang={lang} />)}</div>
      <h3>{name}</h3>
      <KindChips kinds={p.kinds} lang={lang} />
      <Rotation p={p} lang={lang} />
      {fm && <BuildLine m={fm} lang={lang} />}
      <div className="tp-foot">
        {s?.once ? (
          // (a nuke: what it deals from the fight's start to its last hit; a DPS would not compare with looped rotations)
          <span className="tp-dmg" title={lang === 'ru' ? 'Урон нюка с начала боя до последнего удара, по прогону gcsim с экипировкой из гайдов KQM. С DPS зацикленных ротаций не сравнивается.' : "The nuke's damage from the fight's start to its last hit, from the gcsim run with the KQM guides' gear. Not comparable with the DPS of looped rotations."}>
            <b>{fmtInt(s.total, lang)}</b><small>{lang === 'ru' ? `урона за ${fmtSecs(s.seconds, lang)} с` : `damage in ${fmtSecs(s.seconds, lang)} s`}</small>
          </span>
        ) : s ? (
          <span className="tp-dmg" title={lang === 'ru' ? 'По прогону gcsim с экипировкой из гайдов KQM' : "From the gcsim run with the KQM guides' gear"}>
            <b>{fmtInt(s.dps, lang)}</b> DPS<small>{fmtShort(s.total, lang)} {lang === 'ru' ? `за ${sec} с` : `in ${sec} s`}</small>
          </span>
        ) : s === null ? <span className="tp-dmg pending">…</span> : <span />}
        <SourceMark p={p} lang={lang} />
      </div>
    </li>
  )
}

/** a member's gear in one line: weapon and refinement, set, the three main stats */
function BuildLine({ m, lang }: { m: MemberInput; lang: Lang }) {
  const w = weapons[m.weapon.key]
  const setKey = Object.entries(m.artifacts.sets).sort((a, b) => b[1] - a[1])[0]?.[0]
  const st = setKey ? sets[setKey] : undefined
  const mains = (['sands', 'goblet', 'circlet'] as const).map((slot) => ({ slot, k: m.artifacts[slot] as string | undefined }))
  return (
    <div className="tp-build">
      {w && <span className="tp-gear" title={`${w.name[lang]} R${m.weapon.refinement}`}><Tile src={imgUrl('w', m.weapon.key)} rarity={w.rarity} size={24} /><span>{w.name[lang]}</span><small>R{m.weapon.refinement}</small></span>}
      {st && setKey && <span className="tp-gear" title={st.name[lang]}><ArtifactIcon set={setKey} size={24} /><span>{st.name[lang]}</span></span>}
      <span className="tp-mains">
        {mains.map(({ slot, k }) => k && (
          <span key={slot} title={`${STAT_LABEL[k]?.[lang] ?? k}`}><SlotIcon slot={slot} size={14} /><StatIcon stat={k} size={13} />{shortStat(k, lang)}</span>
        ))}
      </span>
    </div>
  )
}
const SHORT: Record<string, Record<Lang, string>> = {
  atk_: { en: 'ATK', ru: 'Атк' }, hp_: { en: 'HP', ru: 'HP' }, def_: { en: 'DEF', ru: 'Защ' }, eleMas: { en: 'EM', ru: 'МС' }, enerRech_: { en: 'ER', ru: 'ВЭ' },
  critRate_: { en: 'CR', ru: 'ШК' }, critDMG_: { en: 'CD', ru: 'КУ' }, heal_: { en: 'Heal', ru: 'Лечение' },
}
const shortStat = (k: string, lang: Lang) => SHORT[k]?.[lang] ?? (k.endsWith('_dmg_') ? (lang === 'ru' ? 'Урон' : 'DMG') : k)

// ---- By character ----

interface CharRow { c: Entry; presets: Preset[]; carry: boolean }
const CHAR_ROWS: CharRow[] = (() => {
  const rows = CHARS.filter((c) => KITS[c.key] && (PRESETS.some((p) => p.members.includes(c.key)) || hasKqmGuide(c.key)))
    .map((c) => {
      // the presets they carry first, then those they support in
      const presets = PRESETS.filter((p) => p.members.includes(c.key)).sort((a, b) => Number(b.members[0] === c.key) - Number(a.members[0] === c.key))
      return { c, presets, carry: PRESETS.some((p) => p.members[0] === c.key) }
    })
  return rows
})()

function ByCharacter({ lang, q, ele, current, onPreset, onCustom, narrow }: { lang: Lang; q: string; ele: string | null; current: PickerCurrent; onPreset: (id: string) => void; onCustom: (keys: string[]) => void; narrow: boolean }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const rows = useMemo(() => CHAR_ROWS
    .filter((r) => (!ele || r.c.element === ele) && hit(q, [r.c.name.en, r.c.name.ru]))
    .sort((a, b) => Number(b.carry) - Number(a.carry) || Number(b.presets.length > 0) - Number(a.presets.length > 0) || a.c.name[lang].localeCompare(b.c.name[lang], lang)), [q, ele, lang])
  // the team's first member to start with (on a phone the list comes first)
  const [sel, setSel] = useState<string | null>(() => (narrow ? null : CHAR_ROWS.find((r) => r.c.key === current.keys[0])?.c.key ?? rows[0]?.c.key ?? null))
  const shown = sel && CHAR_ROWS.find((r) => r.c.key === sel)
  const listRef = useRef<HTMLDivElement>(null)
  // the chosen character in view in the list when the tab opens
  useEffect(() => { listRef.current?.querySelector('.on')?.scrollIntoView({ block: 'center' }) }, [])

  const list = (
    <div className="tp-chars" ref={listRef} role="listbox" aria-label={t('Characters', 'Персонажи')}>
      {rows.map(({ c, presets }) => (
        <button key={c.key} role="option" aria-selected={sel === c.key} className={`tp-char ele-${c.element} ${sel === c.key ? 'on' : ''}`} onClick={() => setSel(c.key)}>
          <span className="tp-face-tile"><Tile src={imgUrl('c', c.key)} rarity={c.rarity} size={40} /><i className="tp-face-ele"><GameElement element={c.element} size={13} /></i><WipBadge id={c.key} lang={lang} /></span>
          <span className="tp-char-name">{c.name[lang]}</span>
          {presets.length > 0 && <small className="tp-count" title={t('Recommended teams', 'Рекомендуемые отряды')}>{presets.length}</small>}
        </button>
      ))}
      {!rows.length && <p className="empty-note">{tr(lang, 'nothingFound')}</p>}
    </div>
  )
  if (narrow && !shown) return <div className="tp-split narrow">{list}</div>
  return (
    <div className={`tp-split ${narrow ? 'narrow' : ''}`}>
      {!narrow && list}
      {shown && (
        <section className="tp-detail" key={shown.c.key}>
          {narrow && <button className="ghost tp-back" onClick={() => setSel(null)}>← {t('Characters', 'Персонажи')}</button>}
          <CharHead c={shown.c} lang={lang} />
          {shown.presets.length > 0 && (
            <>
              <h4 className="tp-sec">{t('Recommended teams', 'Рекомендуемые отряды')}<small>{shown.presets.length}</small></h4>
              <ul className="tp-grid">
                {shown.presets.map((p) => <PresetCard key={p.id} p={p} lang={lang} focus={shown.c.key} on={current.preset === p.id} onPick={() => onPreset(p.id)} />)}
              </ul>
            </>
          )}
          <KqmTeams c={shown.c} lang={lang} onPreset={onPreset} onCustom={onCustom} />
        </section>
      )}
    </div>
  )
}

/** the character on their namecard with the build their KQM guide recommends (weapons and sets in its order, main
 * stats, substat priority, the Energy Recharge it asks for) */
function CharHead({ c, lang }: { c: Entry; lang: Lang }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const r = recFor(c.key)
  const ws = r.weapons.filter((k) => weapons[k]).slice(0, 3)
  const ss = r.sets.filter((k) => sets[k]).slice(0, 2)
  const subs = (r.priority ?? []).filter((k) => STAT_LABEL[k]).slice(0, 4)
  return (
    <div className={`tp-head ${cardTone(c.key) ? 'on-card' : ''}`} style={toneStyle(c.key)}>
      <CardBg id={c.key} />
      <span className="tp-face-tile big"><Tile src={imgUrl('c', c.key)} rarity={c.rarity} size={84} /><i className="tp-face-ele"><GameElement element={c.element} size={18} /></i></span>
      <div className="tp-head-text">
        <h3>{c.name[lang]}<WipBadge id={c.key} lang={lang} label /></h3>
        {(ws.length > 0 || ss.length > 0) ? (
          <div className="tp-rec">
            <span className="tp-rec-label">
              {t('Recommended build', 'Рекомендуемая сборка')}
              {r.src ? <a className="tp-src src-kqm" href={r.src} target="_blank" rel="noreferrer noopener">{KQM_SAYS[lang]}<span aria-hidden="true">↗</span></a> : <span className="tp-src src-nukvah">Nukvah</span>}
            </span>
            <span className="tp-rec-row">
              {ws.map((k) => <span key={k} className="tp-gear" title={weapons[k].name[lang]}><Tile src={imgUrl('w', k)} rarity={weapons[k].rarity} size={30} /><span>{weapons[k].name[lang]}</span></span>)}
            </span>
            <span className="tp-rec-row">
              {ss.map((k) => <span key={k} className="tp-gear" title={sets[k].name[lang]}><ArtifactIcon set={k} size={30} /><span>{sets[k].name[lang]}</span></span>)}
            </span>
            <span className="tp-rec-row tp-mains">
              {(['sands', 'goblet', 'circlet'] as const).map((slot) => {
                const k = r.mains[slot]
                return k && <span key={slot} title={STAT_LABEL[k]?.[lang]}><SlotIcon slot={slot} size={15} /><StatIcon stat={k} size={14} />{STAT_LABEL[k]?.[lang] ?? k}</span>
              })}
              {subs.length > 0 && <span className="tp-subs" title={t('Substats', 'Сабстаты')}>{subs.map((k, i) => <span key={k}>{i > 0 && ' › '}<StatIcon stat={k} size={13} />{shortStat(k, lang)}</span>)}</span>}
              {r.er && r.er > 100 && <span title={STAT_LABEL.enerRech_[lang]}><StatIcon stat="enerRech_" size={14} />{lang === 'ru' ? 'ВЭ' : 'ER'} {r.er}%</span>}
            </span>
          </div>
        ) : <p className="tp-rec-none">{t('No guide build yet', 'Сборки по гайду пока нет')}</p>}
      </div>
    </div>
  )
}

interface KqmSlot { name: string; key: string | null; cons?: string }
interface KqmTeam { archetype?: string; group?: string; template?: boolean; slots: KqmSlot[][]; rotations?: string[]; src: string }

/** the teams of the character's KQM guide (not the templates with a role in a slot) */
function KqmTeams({ c, lang, onPreset, onCustom }: { c: Entry; lang: Lang; onPreset: (id: string) => void; onCustom: (keys: string[]) => void }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const guide = useKqmGuide(c.key, hasKqmGuide(c.key))
  if (!hasKqmGuide(c.key)) return null
  if (guide === undefined) return <p className="hint-line tp-loading">{t('Loading the KQM guide…', 'Загрузка гайда KQM…')}</p>
  const list = ((guide?.teams ?? []) as KqmTeam[]).filter((x) => !x.template && x.slots.length > 0 && x.slots.every((s) => s.some((o) => known(o.key))))
  if (!list.length) return null
  return (
    <>
      <h4 className="tp-sec">{t('Teams from the KQM guide', 'Отряды из гайда KQM')}<small>{list.length}</small></h4>
      <ul className="tp-kqm">
        {list.map((x, i) => <KqmTeamRow key={i} x={x} lang={lang} onPreset={onPreset} onCustom={onCustom} />)}
      </ul>
    </>
  )
}

function KqmTeamRow({ x, lang, onPreset, onCustom }: { x: KqmTeam; lang: Lang; onPreset: (id: string) => void; onCustom: (keys: string[]) => void }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const opts = x.slots.map((s) => s.filter((o) => known(o.key)))
  // the option picked in each slot (the guide's first to start with)
  const [at, setAt] = useState<number[]>(() => opts.map(() => 0))
  const keys = opts.map((s, i) => s[at[i]]?.key).filter(known)
  const unique = new Set(keys).size === keys.length
  const preset = PRESETS.find((p) => p.members.length === keys.length && keys.every((k) => p.members.includes(k)))
  // (every team here is an example: "Example Aggravate" reads as Aggravate)
  const archEn = x.archetype?.replace(/^example\s+/i, '')
  const archRu = archEn && lang === 'ru' ? kqmRu(archEn) : undefined
  const arch = archRu ?? archEn
  return (
    <li className="tp-kqm-team">
      <div className="tp-kqm-top">
        {arch && <span className="tp-chip plain tp-kqm-arch" lang={archRu ? 'ru' : 'en'}>{arch}</span>}
        <a className="tp-src src-kqm" href={x.src} target="_blank" rel="noreferrer noopener" title={KQM_SAYS[lang]}>KQM<span aria-hidden="true">↗</span></a>
      </div>
      <div className="tp-kqm-slots">
        {opts.map((s, i) => (
          <span key={i} className="tp-kqm-slot">
            {s[at[i]] && <Face m={{ key: s[at[i]].key!, constellation: 0 } as MemberInput} lang={lang} size={50} />}
            {s.length > 1 && (
              <span className="tp-alts" role="group" aria-label={t('Options', 'Варианты')}>
                {s.map((o, j) => j !== at[i] && (
                  <button key={o.key} className="tp-alt" title={`${CHAR.get(o.key!)?.name[lang]}${o.cons ? ` ${o.cons}` : ''}`} onClick={() => setAt(at.map((v, k) => (k === i ? j : v)))}>
                    <img src={imgUrl('s', o.key!)} alt={CHAR.get(o.key!)?.name[lang]} width={24} height={24} loading="lazy" />
                  </button>
                ))}
              </span>
            )}
          </span>
        ))}
      </div>
      <button className={`tp-kqm-go ${preset ? '' : 'ghost'}`} disabled={!unique || !keys.length} onClick={() => (preset ? onPreset(preset.id) : onCustom(keys))}
          title={preset ? presetName(preset, lang) : t('A new team on KQM gear; its rotation comes from a simulation', 'Новый отряд на экипировке KQM; ротация из симуляции')}>
          {preset ? t('Open', 'Открыть') : t('Assemble', 'Собрать')}
      </button>
      {x.rotations?.length ? (
        <details className="kq-note tp-kqm-rot"><summary>{KQM_LABEL.rotation[lang]}</summary><div lang="en">{x.rotations.map((r, j) => <p key={j} className="kq-rot">{r}</p>)}</div></details>
      ) : null}
    </li>
  )
}

// ---- Mine ----

function TagChips({ lang, saved, value, onChange }: { lang: Lang; saved: SavedTeam[]; value: string; onChange: (v: string) => void }) {
  const tags = useArtTags()
  const used = tags.filter((x) => saved.some((s) => s.tags?.includes(x.id)))
  if (!used.length) return null
  const chip = (v: string, label: ReactNode, style?: CSSProperties) => (
    <button key={v || 'all'} className={`tp-kind-btn tp-tag ${value === v ? 'on' : ''}`} aria-pressed={value === v} style={style} onClick={() => onChange(value === v ? '' : v)}>{label}</button>
  )
  return (
    <div className="picker-row tp-kinds" role="group" aria-label={lang === 'ru' ? 'Тег' : 'Tag'}>
      {chip('', lang === 'ru' ? 'Все' : 'All')}
      {used.map((x) => chip(x.id, <><i className="le-tag-dot" />{x.name}</>, { '--tag': x.color } as CSSProperties))}
      {saved.some((s) => !s.tags?.length) && chip('~none', lang === 'ru' ? 'Без тегов' : 'No tags')}
    </div>
  )
}

function Mine({ lang, q, tag, saved, current, onSaved, onNew, onRemove }: { lang: Lang; q: string; tag: string; saved: SavedTeam[]; current: PickerCurrent; onSaved: (x: SavedTeam) => void; onNew: () => void; onRemove: (id: string) => void }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const tags = useArtTags()
  const tagById = useMemo(() => new Map(tags.map((x) => [x.id, x])), [tags])
  // a tag that is gone filters nothing
  const live = !tag || tag === '~none' || tagById.has(tag) ? tag : ''
  const list = saved
    .filter((x) => tagPass(live, x.tags) && hit(q, [x.name, ...x.team.members.flatMap((m) => charWords(m.key)), ...(x.tags ?? []).map((id) => tagById.get(id)?.name)]))
    .sort((a, b) => b.updatedAt - a.updatedAt)
  return (
    <ul className="tp-grid mine">
      <li className="tp-new">
        <button onClick={onNew}><span className="plus" aria-hidden="true">+</span>{tr(lang, 'makeOwn')}</button>
      </li>
      {list.map((x) => <SavedCard key={x.id} x={x} lang={lang} on={current.saved === x.id} tagById={tagById} onPick={() => onSaved(x)} onRemove={() => onRemove(x.id)} />)}
      {!saved.length && <li className="empty-note tp-empty">{t('No saved teams yet: «Save team» next to the team menu keeps the one on screen.', 'Сохранённых отрядов пока нет: кнопка «Сохранить отряд» рядом с выбором отряда сохраняет текущий.')}</li>}
      {saved.length > 0 && !list.length && <li className="empty-note tp-empty">{tr(lang, 'nothingFound')}</li>}
    </ul>
  )
}

function SavedCard({ x, lang, on, tagById, onPick, onRemove }: { x: SavedTeam; lang: Lang; on: boolean; tagById: Map<string, ArtTag>; onPick: () => void; onRemove: () => void }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const members = x.team.members.filter((m) => known(m.key))
  const lead = members[0]?.key
  const [sure, setSure] = useState(false)
  useEffect(() => { if (!sure) return; const id = setTimeout(() => setSure(false), 3000); return () => clearTimeout(id) }, [sure])
  const tagList = (x.tags ?? []).map((id) => tagById.get(id)).filter((y): y is ArtTag => !!y)
  return (
    <li className={`tp-card saved ${cardTone(lead) ? 'on-card' : ''} ${on ? 'cur' : ''}`} style={toneStyle(lead)}>
      <CardBg id={lead} />
      <button className="tp-hit" onClick={onPick} aria-label={x.name} aria-current={on || undefined} />
      <div className="tp-faces">{members.map((m, i) => <span key={`${m.key}${i}`} className="tp-saved-face"><Face m={m} lang={lang} /><SavedGear m={m} /></span>)}</div>
      <h3>{x.name}</h3>
      {tagList.length > 0 && <span className="art-tags tp-tags">{tagList.map((g) => <span key={g.id} className="art-tag" style={{ '--tag': g.color } as CSSProperties}>{g.name}</span>)}</span>}
      <div className="tp-foot">
        <span className="tp-date">{new Date(x.updatedAt).toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
        <button className={`ghost tp-del ${sure ? 'sure' : ''}`} onClick={() => (sure ? onRemove() : setSure(true))} title={tr(lang, 'deleteTeam')} aria-label={tr(lang, 'deleteTeam')}>{sure ? t('Delete?', 'Удалить?') : '✕'}</button>
      </div>
    </li>
  )
}

function SavedGear({ m }: { m: MemberInput }) {
  const w = weapons[m.weapon.key]
  return w ? <span className="tp-saved-gear"><Tile src={imgUrl('w', m.weapon.key)} rarity={w.rarity} size={20} />R{m.weapon.refinement}</span> : null
}
