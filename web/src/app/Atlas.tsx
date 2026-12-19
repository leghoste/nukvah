// Atlas: a card for every weapon, artifact set and character — the game's own text, numbers by level, and the mechanics
// this site checked with their sources (app/atlasNotes.ts). Reached from the main menu and from the calculator's info
// buttons (#/atlas/<kind>/<key> opens the card directly).
import { FadeImg, weaponCard } from './namecards'
import { KQM_LABEL, KqmEquipment, KqmTeammates } from './KqmTabs'
import { Component, useEffect, useMemo, useState, type ReactNode, useRef } from 'react'
import type { Lang } from '../core/engine/types'
import { ascensionFor, charBaseStats, weaponBaseStats, type Leveled } from '../core/stats'
import { Divider, BrandHome } from './Brand'
import { SiteFooter } from './SiteFooter'
import { TallestSlot } from './TallestSlot'
import { MainNav, ScopeStub } from './MainNav'
import { ArtifactIcon, byLook, GameElement, imgUrl, setTravelerLook, StatIcon, TalentIcon, Tile, travelerLook, travelerRu } from './icons'
import { fmtStat, STAT_LABEL } from './i18n'
import { ATLAS_NOTES } from './atlasNotes'
import { CARD_TONE } from './cardTones'
import { WithBreakdown, type StatPart } from './StatBreakdown'
import releases from '../data/releases.json'
import rolesJson from '../data/roles.json'
import { useStickyBoth } from './sticky'
import { isNarrow, useCardIntoView, useNarrow } from './narrow'

import { THEME_TONE } from './weaponThemes'
import { setCard } from './setCards'
import { breakpointText, consBreakpoints } from '../core/consBreakpoints'
import { OWN_PICKS, RECS } from '../core/recs'
import weaponsSlim from '../data/weapons.json'
import setsJson from '../data/artifactSets.json'
import charIndex from '../data/characterIndex.json'

type Kind = 'weapons' | 'sets' | 'chars'
type Text = Record<Lang, string>
interface WeaponFull extends Leveled { key: string; name: Text; weaponType: string; rarity: number; refinementBonus?: Record<string, number[]>; passiveName?: Text; passive?: Record<Lang, string[]> }
interface SetData { name: Text; rarities: number[]; setNum: number[]; effects?: Record<Lang, Record<string, string>> }
interface CharIdx { key: string; name: Text; element: string; region?: string | null; weaponType: string; rarity: number }
import { rowText, type TalentRow as Row } from './talentText'
import { charLore, charTags } from './charTags'
import { GlossLink } from './glossary'
import { MiniBar } from './MiniBar'
import { WipBadge } from './Wip'
interface CharFull extends Leveled { key: string; name: Text; talents: Record<string, { name: Text; rows: Row[] } | undefined>; passives: Record<string, { name: Text; description: Text } | undefined> }

const WEAPONS = weaponsSlim as unknown as Record<string, WeaponFull>
const SETS = setsJson as unknown as Record<string, SetData>
const CHARS = charIndex as unknown as CharIdx[]
// the texts the calculator does not need come in their own chunks, when a card asks for them
const loadWeaponTexts = () => import('../data/weapons.json?atlas').then((m) => m.default as unknown as Record<string, WeaponFull>)
const charLoaders = import.meta.glob('../data/characters/*.json', { query: '?atlas', import: 'default' })
const loadChar = (key: string) => (charLoaders[`../data/characters/${key}.json`]?.() as Promise<CharFull> | undefined)

const T = {
  title: { en: 'Atlas', ru: 'Атлас' },
  weapons: { en: 'Weapons', ru: 'Оружие' },
  sets: { en: 'Artifact sets', ru: 'Сеты артефактов' },
  chars: { en: 'Characters', ru: 'Персонажи' },
  search: { en: 'Search', ru: 'Поиск' },
  all: { en: 'All', ru: 'Все' },
  back: { en: '← All', ru: '← Ко всем' },
  level: { en: 'Level', ru: 'Уровень' },
  lv: { en: 'Lv.', ru: 'Ур.' },
  baseAtk: { en: 'Base ATK', ru: 'Базовая атака' },
  ascended: { en: 'Ascended', ru: 'Возвышено' },
  ascendedHint: { en: 'At a level cap: before or after the ascension', ru: 'На границе уровня: до или после возвышения' },
  refinementRank: { en: 'Refinement Rank', ru: 'Ранг пробуждения' },
  setKind: { en: 'Artifact set', ru: 'Сет артефактов' },
  kqmGuide: { en: 'KQM guide', ru: 'гайд KQM' },
  breakpointPlain: { en: 'Breakpoint', ru: 'Переломное' },
  breakpoint: { en: 'Breakpoint: +{gain}% team damage over the previous constellation (our sim)', ru: 'Переломное: +{gain}% урона отряда к предыдущему созвездию (наш расчёт)' },
  travelerLook: { en: 'The look of the Traveler', ru: 'Облик Путешественника' },
  travelerLookHint: { en: 'Only the portraits change, everywhere on the site', ru: 'Портреты и имя меняются везде на сайте' },
  lumine: { en: 'Lumine', ru: 'Люмин' },
  aether: { en: 'Aether', ru: 'Итэр' },
  newest: { en: 'Newest first', ru: 'Сначала новые' },
  releasedHint: { en: 'Game version it came out in', ru: 'Версия игры, в которой появилось' },
  onePiece: { en: 'circlet only', ru: 'только корона' },
  pieceOne: { en: 'Bonus of the single piece', ru: 'Бонус одного предмета' },
  stepHint: { en: 'Previous and next in the list (arrow keys work too)', ru: 'Предыдущий и следующий в списке (работают и стрелки на клавиатуре)' },
  linkLevels: { en: 'Link the levels of both', ru: 'Связать уровни обоих' },
  unlinkLevels: { en: 'Unlink the levels', ru: 'Развязать уровни' },
  baseStats: { en: 'Table of stats by level', ru: 'Таблица статов по уровням' },
  flatBase: { en: 'base', ru: 'базовое' },
  fromAscension: { en: 'from ascension', ru: 'от возвышения' },
  flatCol: { en: 'base, every level', ru: 'базовое, на всех уровнях' },
  ascCol: { en: 'from ascension', ru: 'от возвышения' },
  passive: { en: 'Passive', ru: 'Пассивка' },
  refinement: { en: 'Refinement', ru: 'Пробуждение' },
  effects: { en: 'Set bonuses', ru: 'Бонусы сета' },
  pieces: { en: '{n}-piece bonus', ru: 'Бонус {n} предметов' },
  rarity: { en: 'Rarity', ru: 'Редкость' },
  mechanics: { en: 'Mechanics checked by this site', ru: 'Механики, проверенные сайтом' },
  sources: { en: 'Sources', ru: 'Источники' },
  recommendedFor: { en: 'In the KQM guides of', ru: 'Рекомендуют в гайдах KQM для' },
  ownPickFor: { en: 'We recommend it for', ru: 'Рекомендуем для' },
  talents: { en: 'Talents', ru: 'Таланты' },
  talentLevel: { en: 'Talent level', ru: 'Уровень таланта' },
  passives: { en: 'Passive talents', ru: 'Пассивные таланты' },
  constellations: { en: 'Constellations', ru: 'Созвездия' },
  loading: { en: 'Loading…', ru: 'Загрузка…' },
  compare: { en: 'Compare', ru: 'Сравнить' },
  pickCancel: { en: 'Cancel comparing', ru: 'Отменить сравнение' },
  pickHint: { en: 'Pick the second one in the list (weapons: of the same type).', ru: 'Второй предмет выбирается в списке (оружие того же типа).' },
  close: { en: 'Close', ru: 'Закрыть' },
  summary: { en: 'Comparison', ru: 'Сравнение' },
  atLevel: { en: 'at level', ru: 'на уровне' },
  swap: { en: '⇄ Swap', ru: '⇄ Поменять' },
  endCompare: { en: 'Back to one', ru: 'Оставить один' },
} satisfies Record<string, Text>
const t = (lang: Lang, k: keyof typeof T, vars?: Record<string, string | number>) => Object.entries(vars ?? {}).reduce((s, [a, b]) => s.replace(`{${a}}`, String(b)), T[k][lang])

const WTYPE: Record<string, Text> = { sword: { en: 'Sword', ru: 'Одноручный меч' }, claymore: { en: 'Claymore', ru: 'Двуручный меч' }, polearm: { en: 'Polearm', ru: 'Древковое' }, bow: { en: 'Bow', ru: 'Лук' }, catalyst: { en: 'Catalyst', ru: 'Катализатор' } }
const LEVELS = [1, 20, 40, 50, 60, 70, 80, 90]
/** 1★ and 2★ weapons stop at level 70 (four ascensions) */
const weaponMaxLevel = (rarity: number) => (rarity <= 2 ? 70 : 90)

/** the game's markup (<strong>, <i>, <pyro>…, \n) as text with spans; anything else is plain text */
export function rich(s0: string): ReactNode[] {
  // the game writes both forms of a word about the Traveler, {F#she}{M#he}: keep the one for the chosen look
  const s = byLook(s0)
  const out: ReactNode[] = []
  const re = /<(\/?)(\w+)>/g
  let last = 0, cls: string | null = null, buf = ''
  const push = () => { if (buf) out.push(cls ? <span key={out.length} className={`rt-${cls}`}>{buf}</span> : buf); buf = '' }
  for (let m; (m = re.exec(s)); ) {
    buf += s.slice(last, m.index); last = m.index + m[0].length
    push(); cls = m[1] ? null : m[2]
  }
  buf += s.slice(last); push()
  const lines: ReactNode[] = []
  out.forEach((n, i) => {
    if (typeof n !== 'string') { lines.push(n); return }
    n.split('\n').forEach((p, j) => { if (j) lines.push(<br key={`${i}-${j}`} />); lines.push(p) })
  })
  return lines
}

/** what a kind shows when nothing is chosen yet */
const DEFAULT_KEY: Record<Kind, string> = { weapons: 'DullBlade', sets: 'GladiatorsFinale', chars: 'Albedo' }

export function Atlas({ lang, route }: { lang: Lang; route: string }) {
  // "/atlas/<kind>/<key>?vs=<key2>" (two cards compared) or "?pick" (choosing the second)
  const [path, query = ''] = route.split('?')
  const [, , kindRaw, keyRaw] = path.split('/')
  const kind: Kind = kindRaw === 'sets' || kindRaw === 'chars' ? kindRaw : 'weapons'
  const key = keyRaw ? decodeURIComponent(keyRaw) : DEFAULT_KEY[kind]
  const params = new URLSearchParams(query)
  const vs = params.get('vs') ?? undefined
  const picking = params.has('pick')
  useEffect(() => { document.documentElement.lang = lang; document.title = `${t(lang, 'title')} — Nukvah` }, [lang])
  const sideRef = useRef<HTMLElement>(null)
  // stepping through the list as it is shown now: arrow keys, and the buttons under the card
  const [order, setOrder] = useState<string[]>([])
  const at = order.indexOf(key)
  // (an item that the search or a filter has hidden steps into the list's first or last one)
  const neighbour = (d: number) => (!order.length || (order.length === 1 && at === 0) ? undefined : at < 0 ? (d > 0 ? order[0] : order[order.length - 1]) : order[(at + d + order.length) % order.length])
  const prev = neighbour(-1), next = neighbour(1)
  const single = !vs && !picking
  const nameOf = (k: string) => (kind === 'weapons' ? WEAPONS[k]?.name : kind === 'sets' ? SETS[k]?.name : CHARS.find((c) => c.key === k)?.name)?.[lang] ?? k
  const goTo = (k?: string) => {
    if (!k) return
    location.hash = `#/atlas/${kind}/${k}`
    // keep the chosen tile in view without moving more than needed
    if (!isNarrow()) setTimeout(() => document.querySelector('.atlas-grid a.on')?.scrollIntoView({ block: 'nearest' }), 0)
  }
  useEffect(() => {
    if (!single) return
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      const el = e.target as HTMLElement | null
      if (el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return
      if (e.key === 'ArrowLeft') { goTo(prev); e.preventDefault() } else if (e.key === 'ArrowRight') { goTo(next); e.preventDefault() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }) // eslint-disable-line react-hooks/exhaustive-deps
  useStickyBoth(sideRef)
  // the buttons that step to the neighbours (under the card; on a phone above it too, so a long card needs no scrolling)
  const step = (top: boolean) => prev && next && (
    <nav className={`acard-step ${top ? 'top' : ''}`} aria-label={t(lang, 'stepHint')}>
      <button onClick={() => goTo(prev)} title={t(lang, 'stepHint')}><span aria-hidden="true">←</span> {nameOf(prev)}</button>
      <span>{at >= 0 ? `${at + 1} / ${order.length}` : order.length}</span>
      <button onClick={() => goTo(next)} title={t(lang, 'stepHint')}>{nameOf(next)} <span aria-hidden="true">→</span></button>
    </nav>
  )
  const narrow = useNarrow()
  useCardIntoView(sideRef, `${kind}/${key}/${vs ?? ''}/${picking}`)
  return (
    <div className="app atlas">
      <header className="top">
        <div className="brand">
          <BrandHome sub={t(lang, 'title')} />
          <MainNav lang={lang} current="atlas" />
        </div>
        <div className="top-actions">
        <ScopeStub lang={lang} />
        <div className="lang" role="group" aria-label="Language">
          {(['ru', 'en'] as const).map((l) => <button key={l} className={l === lang ? 'on' : ''} onClick={() => { localStorage.setItem('lang', l); window.dispatchEvent(new Event('hashchange')) }}>{l.toUpperCase()}</button>)}
        </div>
        </div>
      </header>
      <MiniBar lang={lang} current="atlas" />
      <Divider />
      <div className={`atlas-split open ${vs ? 'vs' : ''} ${keyRaw ? 'picked' : ''}`}>
        <List lang={lang} kind={kind} selected={key} vs={vs} picking={picking ? key : undefined} onOrder={setOrder} />
        <aside className="atlas-side" ref={sideRef}>
          {vs ? <Compare lang={lang} kind={kind} a={key} b={vs} /> : (
            <>
              {narrow && step(true)}
              {picking && <p className="hint-line atlas-pick-hint">{t(lang, 'pickHint')}</p>}
              <Card lang={lang} kind={kind} id={key} titleExtra={
                <a className={`acard-action ${picking ? 'on' : ''}`} href={picking ? `#/atlas/${kind}/${key}` : `#/atlas/${kind}/${key}?pick`}>{picking ? t(lang, 'pickCancel') : t(lang, 'compare')}</a>
              } after={step(false)} />
            </>
          )}
        </aside>
      </div>
      <SiteFooter lang={lang} page="atlas" />
    </div>
  )
}

/** the game's Imaginarium Theater roles per character (data/roles.json; none for characters the data lists as missing) */
const ROLES = rolesJson as unknown as { roles: Record<string, Text>; chars: Record<string, string[]> }
/** Names on the list's tiles are the short ones players use, so each fits one line; the card keeps the full name.
 * English only: the Russian names in the data are the game's short forms already. The Traveler's element is on the tile. */
const SHORT_EN: Record<string, string> = {
  KamisatoAyaka: 'Ayaka', KamisatoAyato: 'Ayato', KaedeharaKazuha: 'Kazuha', RaidenShogun: 'Raiden', SangonomiyaKokomi: 'Kokomi',
  KujouSara: 'Sara', AratakiItto: 'Itto', ShikanoinHeizou: 'Heizou', KukiShinobu: 'Shinobu', YumemizukiMizuki: 'Mizuki',
}
const shortName = (key: string, name: Text, lang: Lang) => (key.startsWith('Traveler') ? (lang === 'ru' ? travelerRu() : 'Traveler') : lang === 'en' ? SHORT_EN[key] ?? name.en : name.ru)

function List({ lang, kind, selected, vs, picking, onOrder }: { lang: Lang; kind: Kind; selected?: string; vs?: string; picking?: string; /** the keys as listed now (search, filters, sort) */ onOrder: (keys: string[]) => void }) {
  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const [newest, setNewest] = useState(false)
  const items = useMemo(() => {
    const all = kind === 'weapons'
      ? Object.values(WEAPONS).map((w) => ({ key: w.key, name: w.name, rarity: w.rarity, type: w.weaponType, icon: imgUrl('w', w.key) }))
      : kind === 'sets'
        ? Object.entries(SETS).map(([k, s]) => ({ key: k, name: s.name, rarity: Math.max(...s.rarities), type: '', icon: '' }))
        : CHARS.map((c) => ({ key: c.key, name: c.name, rarity: c.rarity, type: c.element, icon: imgUrl('c', c.key), wt: c.weaponType }))
    const needle = q.trim().toLowerCase()
    // comparing weapons: only those of the first one's type
    const pickType = picking && kind === 'weapons' ? WEAPONS[picking]?.weaponType : undefined
    return all.filter((x) => (!pickType || x.type === pickType) && (!type || x.type === type) && (!needle || x.name.en.toLowerCase().includes(needle) || x.name.ru.toLowerCase().includes(needle)))
      .sort((a, b) => (newest ? versionRank(releaseOf(kind, b.key)) - versionRank(releaseOf(kind, a.key)) : 0) || b.rarity - a.rarity || a.name[lang].localeCompare(b.name[lang], lang))
  }, [kind, q, type, lang, picking, newest])
  useEffect(() => { onOrder(items.map((x) => x.key)) }, [items, onOrder])
  const types = kind === 'weapons' ? Object.keys(WTYPE) : kind === 'chars' ? ['pyro', 'hydro', 'anemo', 'electro', 'dendro', 'cryo', 'geo'] : []
  return (
    <section className="atlas-list">
      <div className="atlas-filter">
        <nav className="atlas-tabs" aria-label={t(lang, 'title')}>
          {(['weapons', 'sets', 'chars'] as const).map((k) => <a key={k} href={`#/atlas/${k}`} className={k === kind ? 'on' : ''}>{t(lang, k)}</a>)}
        </nav>
        <input type="search" className="picker-search" placeholder={t(lang, 'search')} value={q} onChange={(e) => setQ(e.target.value)} />
        {types.length > 0 && (
          <div className="atlas-types">
            <button className={!type ? 'on' : ''} onClick={() => setType('')}>{t(lang, 'all')}</button>
            {types.map((x) => <button key={x} className={type === x ? 'on' : ''} title={kind === 'weapons' ? WTYPE[x][lang] : x} aria-label={kind === 'weapons' ? WTYPE[x][lang] : x} onClick={() => setType(type === x ? '' : x)}>{kind === 'weapons' ? <img src={imgUrl('ui', x)} alt="" width={22} height={22} /> : <GameElement element={x} size={22} />}</button>)}
          </div>
        )}
        {<button className={`atlas-sort ${newest ? 'on' : ''}`} aria-pressed={newest} onClick={() => setNewest(!newest)}>{t(lang, 'newest')}</button>}
      </div>
      <ul className="atlas-grid">
        {items.map((x) => (
          <li key={x.key}>
            <a href={picking ? (x.key === picking ? `#/atlas/${kind}/${picking}` : `#/atlas/${kind}/${picking}?vs=${x.key}`) : `#/atlas/${kind}/${x.key}`}
              className={`card r${x.rarity} ${x.key === selected || x.key === vs ? 'on' : ''} ${kind === 'chars' ? `char ele-${x.type}` : ''}`} title={x.name[lang]} onPointerEnter={() => warm(kind, x.key)} onFocus={() => warm(kind, x.key)}>
              {kind === 'sets' ? <span className={`tile r${x.rarity}`} style={{ width: 64, height: 64 }}><ArtifactIcon set={x.key} slot={setSlots(x.key)[0]} size={64} /></span>
                : kind === 'chars' ? (
                  // the portrait with the element and the weapon on its upper corners, as on the game's character cards
                  <span className="tile-face">
                    <Tile src={x.icon} rarity={x.rarity} size={64} />
                    <i className="l"><GameElement element={x.type} size={16} /></i>
                    {'wt' in x && <i className="r"><img src={imgUrl('ui', x.wt as string)} alt="" width={14} height={14} /></i>}
                    <WipBadge id={x.key} lang={lang} />
                  </span>
                ) : <Tile src={x.icon} rarity={x.rarity} size={64} />}
              <span>{kind === 'chars' ? shortName(x.key, x.name, lang) : x.name[lang]}</span>
              {kind === 'chars' && (
                // the game's Theater roles, in a row of their own under the name (kept even when empty, so every tile lines up)
                <span className="tile-roles">
                  {(ROLES.chars[x.key] ?? []).map((r) => <img key={r} src={imgUrl('ui', `Role_${r}`)} alt={ROLES.roles[r]?.[lang]} title={ROLES.roles[r]?.[lang]} width={20} height={20} loading="lazy" />)}
                </span>
              )}
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Notes({ lang, id }: { lang: Lang; id: string }) {
  const notes = ATLAS_NOTES[id]
  if (!notes?.length) return null
  return (
    <section className="atlas-notes">
      <h3>{t(lang, 'mechanics')}</h3>
      {notes.map((n, i) => (
        <div key={i} className="atlas-note">
          <p>{n[lang]}</p>
          <p className="atlas-src">{t(lang, 'sources')}: {n.sources.map((s, j) => <span key={j}>{j ? ', ' : ''}{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.label}</a> : s.label}</span>)}</p>
        </div>
      ))}
    </section>
  )
}

/** characters whose KQM guide lists this weapon or set, then those we pick it for ourselves (core/recs.ts OWN_PICKS) */
function RecommendedFor({ lang, kind, id }: { lang: Lang; kind: 'weapons' | 'sets'; id: string }) {
  const of = (recs: Record<string, { weapons: string[]; sets: string[] }>) => Object.entries(recs).filter(([, r]) => (kind === 'weapons' ? r.weapons : r.sets).includes(id)).map(([k]) => CHARS.find((c) => c.key === k)).filter(Boolean) as CharIdx[]
  const lists = ([['recommendedFor', of(RECS)], ['ownPickFor', of(OWN_PICKS)]] as const).filter(([, who]) => who.length)
  return lists.map(([label, who]) => (
    <section key={label}>
      <h3>{t(lang, label)}</h3>
      <ul className="atlas-who">{who.map((c) => <li key={c.key}><a href={`#/atlas/chars/${c.key}`}><img src={imgUrl('s', c.key)} alt="" width={28} height={28} />{c.name[lang]}</a></li>)}</ul>
    </section>
  ))
}

/** the parts of a split stat, with one decimal where the game has one (115.2 EM) */
const fmtSplit = (k: string, v: number, lang: Lang) =>
  k.endsWith('_') ? fmtStat(k, v, lang) : v.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: 1 })

function StatTable({ lang, obj, levels, isChar }: { lang: Lang; obj: Leveled; levels: number[]; isChar?: boolean }) {
  // a flat base stat (Lauma's 200 EM) gets its own column, like the wiki's: the stat's column then shows the ascension part only
  const flat = obj.baseStats ?? {}
  const bare = { ...obj, baseStats: {} }
  const rows = levels.map((l) => ({ l, s: (isChar ? charBaseStats : weaponBaseStats)(bare, l, ascensionFor(l, false)) }))
  const flatKeys = Object.keys(flat).filter((k) => flat[k])
  const keys = [...new Set([...rows.flatMap((r) => Object.keys(r.s)), ...flatKeys])].filter((k) => rows.some((r) => r.s[k]) || flatKeys.includes(k))
  type Col = { k: string; flat?: boolean }
  const cols: Col[] = keys.flatMap((k): Col[] => (flatKeys.includes(k) ? [{ k, flat: true }, ...(rows.some((r) => r.s[k]) ? [{ k, flat: false }] : [])] : [{ k }]))
  const head = (c: Col) => {
    const name = STAT_LABEL[c.k]?.[lang] ?? c.k
    return c.flat === undefined ? name : <>{name}<br /><small>{t(lang, c.flat ? 'flatCol' : 'ascCol')}</small></>
  }
  return (
    <table className="atlas-table">
      <thead><tr><th>{t(lang, 'level')}</th>{cols.map((c) => <th key={`${c.k}${c.flat}`}>{head(c)}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.l}><td>{r.l}</td>{cols.map((c) => <td key={`${c.k}${c.flat}`} className="num">{c.flat ? fmtSplit(c.k, flat[c.k], lang) : c.flat === false ? fmtSplit(c.k, r.s[c.k] ?? 0, lang) : fmtStat(c.k, r.s[c.k] ?? 0, lang)}</td>)}</tr>)}</tbody>
    </table>
  )
}

/** a level with its ascension: "80/90" is level 80 after the ascension that raises the cap to 90 */
export interface Lv { level: number; ascended: boolean }
const CAPS = [20, 40, 50, 60, 70, 80, 90]
const phaseOf = (lv: Lv) => ascensionFor(lv.level, lv.ascended)
const DEFAULT_LV: Lv = { level: 90, ascended: true }
/** a weapon's level within its own cap (the comparison may hold a higher one for the other card) */
const weaponLv = (rarity: number, lv: Lv): Lv => { const max = weaponMaxLevel(rarity); return lv.level >= max ? { level: max, ascended: max === 90 } : lv }

/** the level slider under a card's header: the stats above it follow; at a cap level a switch says whether it is ascended */
function LevelRow({ lang, lv, onChange, children, max = 90 }: { lang: Lang; lv: Lv; onChange: (lv: Lv) => void; children?: ReactNode; max?: number }) {
  const atCap = CAPS.includes(lv.level) && lv.level < max
  return (
    <div className="acard-level">
      <span className="acard-lv">{t(lang, 'lv')} {lv.level}<small>/{CAPS[phaseOf(lv)]}</small></span>
      <input type="range" min={1} max={max} value={lv.level} aria-label={t(lang, 'level')} onChange={(e) => onChange({ ...lv, level: +e.target.value })} />
      <label className={`acard-asc ${atCap ? '' : 'off'}`} title={t(lang, 'ascendedHint')}>
        <input type="checkbox" disabled={!atCap} checked={atCap ? lv.ascended : false} onChange={(e) => onChange({ ...lv, ascended: e.target.checked })} />
        {t(lang, 'ascended')}
      </label>
      {children}
    </div>
  )
}

interface CardProps { lang: Lang; id: string; lv?: Lv; onLv?: (lv: Lv) => void; levelExtra?: ReactNode; /** shown at the right of the name bar */ titleExtra?: ReactNode }

/** one card that fails to draw shows a note in its place instead of taking the whole page down */
class CardGuard extends Component<{ lang: Lang; children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}
  static getDerivedStateFromError(error: Error) { return { error } }
  render() {
    if (!this.state.error) return this.props.children
    return <article className="acard"><p className="atlas-notes">{this.props.lang === 'ru' ? 'Эту карточку не удалось показать' : 'This card could not be drawn'}: {this.state.error.message}</p></article>
  }
}

/** the artifact set whose card is the tallest in each language (measured over all sets at 1440, 1920 and 2560 px,
 *  2026-12-01): a set's card stands in a slot that tall, so the step buttons and the page's end stay put */
const TALLEST_SET: Record<Lang, string> = { ru: 'OceanHuedClam', en: 'OceanHuedClam' }
function Card({ after, ...p }: CardProps & { kind: Kind; /** what stands right under the card (the step buttons) */ after?: ReactNode }) {
  const card = <CardGuard key={`${p.kind}/${p.id}`} lang={p.lang}><CardBody {...p} /></CardGuard>
  return p.kind === 'sets' ? <TallestSlot probe={<SetCard lang={p.lang} id={TALLEST_SET[p.lang]} />} after={after}>{card}</TallestSlot> : <>{card}{after}</>
}

function CardBody({ kind, ...p }: CardProps & { kind: Kind }) {
  if (kind === 'weapons') return <WeaponCard {...p} />
  if (kind === 'sets') return <SetCard lang={p.lang} id={p.id} titleExtra={p.titleExtra} />
  return <CharCard {...p} />
}

function Missing({ lang, kind }: { lang: Lang; kind: Kind }) {
  return <p className="atlas-intro"><a href={`#/atlas/${kind}`}>{t(lang, 'back')}</a> · {lang === 'ru' ? 'Не найдено' : 'Not found'}</p>
}

/** the card's own level unless a parent (the comparison) holds it */
function useLv(lv?: Lv, onLv?: (lv: Lv) => void): [Lv, (lv: Lv) => void] {
  const [own, setOwn] = useState<Lv>(DEFAULT_LV)
  return lv && onLv ? [lv, onLv] : [own, setOwn]
}

/** the namecard a weapon's card sits on: its owner's (app/signatureWeapons.ts), else its theme's (app/weaponThemes.ts) */

/** An image that appears when it is ready: invisible until loaded and decoded, then it fades in (motion.css), 
/** fetch a card's pictures ahead of time (the pointer is over its tile): by the time it opens they are cached */
const warmed = new Set<string>()
function warm(kind: Kind, key: string) {
  const urls = kind === 'weapons' ? [imgUrl('wl', key), ...(weaponCard(key) ? [imgUrl('n', weaponCard(key)!)] : [])] : kind === 'chars' ? [imgUrl('cl', key), imgUrl('n', key)] : []
  for (const u of urls) if (!warmed.has(u)) { warmed.add(u); new Image().src = u }
}

function WeaponCard({ lang, id, lv: lvIn, onLv, levelExtra, titleExtra }: CardProps) {
  const w = WEAPONS[id]
  const [full, setFull] = useState<WeaponFull | null>(null)
  const [r, setR] = useState(0)
  const [lv0, setLv] = useLv(lvIn, onLv)
  const lv = w ? weaponLv(w.rarity, lv0) : lv0
  useEffect(() => { loadWeaponTexts().then((all) => setFull(all[id] ?? null)) }, [id])
  if (!w) return <Missing lang={lang} kind="weapons" />
  const stats = weaponBaseStats(w, lv.level, phaseOf(lv))
  const sub = Object.keys(stats).find((k) => k !== 'atk' && stats[k])
  // a signature weapon sits on its owner's namecard (app/signatureWeapons.ts); others with a region on its card
  // (app/weaponThemes.ts)
  const owner = weaponCard(id)
  const ownerTone = owner ? (CARD_TONE[owner] ?? THEME_TONE[owner]) : undefined
  return (
    <article className={`acard r${w.rarity} ${owner ? 'toned' : ''}`} style={ownerTone ? ({ '--tone': ownerTone } as React.CSSProperties) : undefined}>
      <h2 className="acard-title"><img src={imgUrl('ui', w.weaponType)} alt="" width={30} height={30} /><span key={id}>{w.name[lang]}</span><ReleaseTag lang={lang} kind="weapons" id={id} />{titleExtra}</h2>
      <header className={`acard-head ${owner ? 'card' : ''}`}>
        {owner && <FadeImg key={`bg-${owner}`} className="acard-bg" src={imgUrl('n', owner)} />}
        <div className="acard-facts">
          <p className="acard-type">{WTYPE[w.weaponType]?.[lang] ?? w.weaponType}</p>
          {sub && <p className="acard-sub"><span>{STAT_LABEL[sub]?.[lang] ?? sub}</span><b>{fmtStat(sub, stats[sub], lang)}</b></p>}
          <p className="acard-main"><span>{t(lang, 'baseAtk')}</span><b>{fmtStat('atk', stats.atk ?? 0, lang)}</b></p>
          <p className="acard-stars">{'★'.repeat(w.rarity)}</p>
        </div>
        <FadeImg key={`art-${id}`} className="acard-art tall" src={imgUrl('wl', id)} />
      </header>
      <div className="acard-body">
        <LevelRow lang={lang} lv={lv} onChange={setLv} max={weaponMaxLevel(w.rarity)}>{levelExtra}</LevelRow>
        {full?.passive && full.passive[lang]?.some(Boolean) && (
          <section>
            <div className="acard-refine">
              <div className="atlas-refine" role="tablist" aria-label={t(lang, 'refinement')}>
                {[0, 1, 2, 3, 4].map((i) => <button key={i} role="tab" aria-selected={r === i} className={r === i ? 'on' : ''} onClick={() => setR(i)}>{i + 1}</button>)}
              </div>
              <span>{t(lang, 'refinementRank')} {r + 1}</span>
            </div>
            <h3 className="acard-passive">{full.passiveName?.[lang]}</h3>
            <p className="atlas-text">{rich(full.passive[lang][r] ?? '')}</p>
          </section>
        )}
        {!full && <p className="hint-line">{t(lang, 'loading')}</p>}
        <Notes lang={lang} id={`weapon:${id}`} />
        <RecommendedFor lang={lang} kind="weapons" id={id} />
        <details className="acard-more"><summary>{t(lang, 'baseStats')}</summary><StatTable lang={lang} obj={w} levels={LEVELS.filter((l) => l <= weaponMaxLevel(w.rarity))} /></details>
      </div>
    </article>
  )
}

/** the pieces a set has: all five, or the circlet alone for the one-piece sets (the Prayers) */
const ALL_SLOTS = ['flower', 'plume', 'sands', 'goblet', 'circlet'] as const
const setSlots = (id: string): readonly (typeof ALL_SLOTS)[number][] => (SETS[id]?.setNum.includes(1) ? ['circlet'] : ALL_SLOTS)

function SetCard({ lang, id, titleExtra }: { lang: Lang; id: string; titleExtra?: ReactNode }) {
  const s = SETS[id]
  if (!s) return <Missing lang={lang} kind="sets" />
  const top = Math.max(...s.rarities), low = Math.min(...s.rarities)
  // a set with a domain lies on a namecard of its region (app/setCards.ts), its pieces large over it
  const card = setCard(id)
  const tone = card ? THEME_TONE[card] : undefined
  const one = setSlots(id).length === 1
  return (
    <article className={`acard r${top} ${tone ? 'toned' : ''}`} style={tone ? ({ '--tone': tone } as React.CSSProperties) : undefined}>
      <h2 className="acard-title"><span className="acard-title-icon"><ArtifactIcon set={id} slot={setSlots(id)[0]} size={30} /></span><span>{s.name[lang]}</span><ReleaseTag lang={lang} kind="sets" id={id} />{titleExtra}</h2>
      <header className={`acard-head set ${tone ? 'card' : ''}`}>
        {tone && <FadeImg key={`bg-${card}`} className="acard-bg" src={imgUrl('n', card!)} />}
        <div className="acard-facts">
          <p className="acard-type">{t(lang, 'setKind')}{setSlots(id).length === 1 && <> · {t(lang, 'onePiece')}</>}</p>
          <p className="acard-sub"><span>{t(lang, 'rarity')}</span><b>{s.rarities.map((x) => `${x}★`).join(' / ')}</b></p>
          {/* a set that drops at 4★ and 5★ shows the fifth star faint, as a range */}
          <p className="acard-stars">{'★'.repeat(low)}{top > low && <span className="faint">{'★'.repeat(top - low)}</span>}</p>
        </div>
        <div className={`acard-pieces ${one ? 'single' : ''} ${tone ? 'big' : ''}`}>{setSlots(id).map((sl) => <ArtifactIcon key={sl} set={id} slot={sl} size={one ? 120 : tone ? 104 : 72} />)}</div>
      </header>
      <div className="acard-body">
        {Object.entries(s.effects?.[lang] ?? {}).map(([n, txt]) => (
          <section key={n}>
            <h3 className="acard-passive">{n === '1' ? t(lang, 'pieceOne') : t(lang, 'pieces', { n })}</h3>
            <p className="atlas-text">{rich(txt)}</p>
          </section>
        ))}
        <Notes lang={lang} id={`set:${id}`} />
        <RecommendedFor lang={lang} kind="sets" id={id} />
      </div>
    </article>
  )
}


/** the groups the kit puts the character in (Moonsign, Hexerei, Arkhe…), each a game icon that opens its article */
function CharTagRow({ lang, id }: { lang: Lang; id: string }) {
  const tags = charTags(id)
  const lore = charLore(id)
  if (!tags.length && !lore.length) return null
  return (
    <p className="acard-tags">
      {tags.map((g) => <GlossLink key={g.id} id={g.gloss} lang={lang} className="acard-tag" title={g.name[lang]}><img src={g.icon} alt="" width={30} height={30} /><span>{g.name[lang]}</span></GlossLink>)}
      {lore.map((l) => <GlossLink key={l.gloss} id={l.gloss} lang={lang} className="acard-tag lore" title={l.name[lang]}><span>{l.name[lang]}</span></GlossLink>)}
    </p>
  )
}

function CharCard({ lang, id, lv: lvIn, onLv, levelExtra, titleExtra }: CardProps) {
  const c = CHARS.find((x) => x.key === id)
  const [full, setFull] = useState<CharFull | null>(null)
  const [tl, setTl] = useState(10)
  // what the card's body shows: the kit, or one of the two KQM tabs (kept while stepping through characters)
  const [tab, setTab] = useState<'kit' | 'gear' | 'team'>('kit')
  const [lv, setLv] = useLv(lvIn, onLv)
  useEffect(() => { setFull(null); loadChar(id)?.then(setFull) }, [id])
  if (!c) return <Missing lang={lang} kind="chars" />
  const rec = RECS[id]
  const stats = full ? charBaseStats(full, lv.level, phaseOf(lv)) : null
  return (
    <article className={`acard ele ele-${c.element}`}>
      <h2 className="acard-title"><span className="acard-title-icon"><GameElement element={c.element} size={28} /></span><span key={id}>{c.name[lang]}</span><ReleaseTag lang={lang} kind="chars" id={id} /><WipBadge id={id} lang={lang} label />{titleExtra}</h2>
      <header className="acard-head char card">
        {(CARD_TONE[id] ?? THEME_TONE[id]) && <FadeImg key={`bg-${id}`} className="acard-bg" src={imgUrl('n', id)} />}
        <div className="acard-facts">
          <p className="acard-type">{WTYPE[c.weaponType]?.[lang] ?? c.weaponType}{rec?.src && <> · <a href={rec.src} target="_blank" rel="noreferrer">{t(lang, 'kqmGuide')}</a></>}</p>
          <CharTagRow lang={lang} id={id} />
          {stats ? (
            // every attribute, as on the game's Attributes screen: the three base stats, then mastery, crits and
            // recharge with what every character starts with (dimmed while it is only that), then any DMG bonus
            <dl className="acard-stats">
              {statRows(stats, full?.baseStats).map((r) => (
                <WithBreakdown key={r.k} stat={r.k} total={r.v} parts={r.parts} lang={lang} className={`${r.plain ? 'plain' : ''} ${r.asc ? 'asc' : ''}`}>
                  <dt><StatIcon stat={r.k} size={14} /> {STAT_SHORT[r.k]?.[lang] ?? STAT_LABEL[r.k]?.[lang] ?? r.k}</dt>
                  <dd>{fmtStat(r.k, r.v, lang)}</dd>
                </WithBreakdown>
              ))}
            </dl>
          ) : <p className="acard-sub"><span>{t(lang, 'loading')}</span></p>}
          {id.startsWith('Traveler') && (
            <div className="acard-look" role="group" aria-label={t(lang, 'travelerLook')} title={t(lang, 'travelerLookHint')}>
              {(['F', 'M'] as const).map((g) => <button key={g} className={travelerLook() === g ? 'on' : ''} aria-pressed={travelerLook() === g} onClick={() => setTravelerLook(g)}>{t(lang, g === 'F' ? 'lumine' : 'aether')}</button>)}
            </div>
          )}
          <p className="acard-stars">{'★'.repeat(c.rarity)}</p>
        </div>
        <FadeImg key={`art-${id}-${travelerLook()}`} className="acard-art portrait" src={imgUrl('cl', id)} />
      </header>
      <div className="acard-body">
        <LevelRow lang={lang} lv={lv} onChange={setLv}>{levelExtra}</LevelRow>
        <div className="tabs card-tabs" role="tablist">
          {([['kit', lang === 'ru' ? 'Таланты' : 'Talents'], ['gear', KQM_LABEL.equipment[lang]], ['team', KQM_LABEL.teammates[lang]]] as const).map(([k, name]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{name}</button>
          ))}
        </div>
        {tab === 'gear' ? <KqmEquipment lang={lang} id={id} /> : tab === 'team' ? <KqmTeammates lang={lang} id={id} /> : !full ? <p className="hint-line">{t(lang, 'loading')}</p> : (
          <>
            <CharTalents lang={lang} c={c} full={full} tl={tl} setTl={setTl} />
            <CharPassives lang={lang} c={c} full={full} />
            <CharConstellations lang={lang} c={c} full={full} />
            <details className="acard-more"><summary>{t(lang, 'baseStats')}</summary><StatTable lang={lang} obj={full} levels={LEVELS} isChar /></details>
          </>
        )}
        <Notes lang={lang} id={`char:${id}`} />
      </div>
    </article>
  )
}

/** the game version each character, weapon and set came out in (data/releases.json), e.g. '4.2'; the 6.x versions
 * also carry a name ('Luna I') */
const REL = releases as unknown as { chars: Record<string, string>; weapons: Record<string, string>; sets: Record<string, string>; names: Record<string, string> }
const releaseOf = (kind: Kind, key: string): string | undefined => REL[kind]?.[key]
/** a version as a number that sorts: 4.2 -> 4002 */
const versionRank = (v?: string) => { const [a, b] = (v ?? '0.0').split('.').map(Number); return (a || 0) * 1000 + (b || 0) }
function ReleaseTag({ lang, kind, id }: { lang: Lang; kind: Kind; id: string }) {
  const v = releaseOf(kind, id)
  if (!v) return null
  return <span className="acard-released" title={t(lang, 'releasedHint')}>{v}{REL.names[v] ? ` · ${REL.names[v]}` : ''}</span>
}

const TALENT_KIND: Record<'auto' | 'skill' | 'burst', Text> = {
  auto: { en: 'Normal Attack', ru: 'Обычная атака' }, skill: { en: 'Elemental Skill', ru: 'Элементальный навык' }, burst: { en: 'Elemental Burst', ru: 'Взрыв стихии' },
}

/** combat talents: three round icons as tabs, one level slider, the chosen talent's numbers */
function CharTalents({ lang, c, full, tl, setTl }: { lang: Lang; c: CharIdx; full: CharFull; tl: number; setTl: (n: number) => void }) {
  const [tab, setTab] = useState<'auto' | 'skill' | 'burst'>('skill')
  const cur = full.talents[tab]
  return (
    <section className="ctalents">
      <h3 className="csec">{t(lang, 'talents')}</h3>
      <div className="ctalent-tabs" role="tablist">
        {(['auto', 'skill', 'burst'] as const).map((k) => full.talents[k] && (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            <TalentIcon char={c.key} cell={k} weaponType={c.weaponType} size={46} element={c.element} />
            <span><small>{TALENT_KIND[k][lang]}</small>{full.talents[k]!.name[lang]}</span>
          </button>
        ))}
      </div>
      <label className="atlas-lv"><span className="acard-lv">{t(lang, 'lv')} {tl}</span><input type="range" min={1} max={15} value={tl} aria-label={t(lang, 'talentLevel')} onChange={(e) => setTl(+e.target.value)} /></label>
      {cur && <table key={tab} className="atlas-table"><tbody>{cur.rows.map((r, i) => <tr key={i}><td>{r.label[lang]}</td><td className="num">{rowText(r, tl)}</td></tr>)}</tbody></table>}
    </section>
  )
}

const PASSIVE_KIND: Record<string, Text> = {
  passive1: { en: 'Ascension 1', ru: 'Возвышение 1' }, passive2: { en: 'Ascension 4', ru: 'Возвышение 4' },
  passive3: { en: 'Utility', ru: 'Вне боя' }, passive: { en: 'Special', ru: 'Особый' },
}

/** passive talents: a row each, icon on the left, when it unlocks as a tag */
function CharPassives({ lang, c, full }: { lang: Lang; c: CharIdx; full: CharFull }) {
  const items = (['passive1', 'passive2', 'passive3', 'passive'] as const).map((k) => [k, full.passives?.[k]] as const).filter(([, v]) => v && v.name[lang])
  if (!items.length) return null
  return (
    <section className="cpassives">
      <h3 className="csec">{t(lang, 'passives')}</h3>
      {items.map(([k, v]) => (
        <details key={k} className="cpassive">
          <summary>
            {k === 'passive' ? <span className="talent-badge" style={{ width: 36, height: 36 }}><GameElement element={c.element} size={22} /></span> : <TalentIcon char={c.key} cell={k} size={36} element={c.element} />}
            <b>{v!.name[lang]}</b>
            <em>{PASSIVE_KIND[k][lang]}</em>
          </summary>
          <p className="atlas-text">{rich(v!.description[lang] ?? '')}</p>
        </details>
      ))}
    </section>
  )
}

/** constellations: six stars on a line across a night panel; the chosen one's text under it */
function CharConstellations({ lang, c, full }: { lang: Lang; c: CharIdx; full: CharFull }) {
  const [n, setN] = useState(1)
  const items = ([1, 2, 3, 4, 5, 6] as const).map((i) => full.passives?.[`constellation${i}`])
  if (!items.some((v) => v?.name[lang])) return null
  const cur = items[n - 1]
  const bp = consBreakpoints(c.key)
  const key = (i: number) => bp.list.find((x) => x.c === i)
  const backed = (i: number) => !!key(i)?.backed
  const gainText = (i: number) => { const b = key(i); return b ? breakpointText(b, lang) : undefined }
  return (
    <section className={`cconst ele-${c.element}`}>
      <h3 className="csec">{t(lang, 'constellations')}</h3>
      <div className="cconst-chain" role="tablist" style={{ '--lit': (n - 1) / 5 } as React.CSSProperties}>
        {/* keyed by the choice: the glint along the lit line plays once each time a star is chosen */}
        <span key={n} className="cconst-lit" aria-hidden="true" />
        {([1, 2, 3, 4, 5, 6] as const).map((i) => (
          <button key={i} role="tab" aria-selected={n === i} className={`${n === i ? 'on' : ''} ${i <= n ? 'lit' : ''} ${key(i) ? (backed(i) ? 'key kqm' : 'key') : ''}`} title={[items[i - 1]?.name[lang], gainText(i)].filter(Boolean).join(' · ')} onClick={() => setN(i)}>
            <TalentIcon char={c.key} cell={`constellation${i}`} size={44} element={c.element} />
            <small>C{i}</small>
          </button>
        ))}
      </div>
      {cur && (
        <div key={n} className="cconst-text">
          <h4>C{n} · {cur.name[lang]}</h4>
          {key(n) && <p className={`cconst-key ${backed(n) ? 'kqm' : ''}`}>{backed(n) ? '✦ ' : ''}{gainText(n)}{backed(n) && (key(n)!.kqmUrl ?? bp.src) && <> · <a href={key(n)!.kqmUrl ?? bp.src} target="_blank" rel="noreferrer">{lang === 'ru' ? 'абзац в гайде KQM' : 'the KQM guide paragraph'}</a></>}</p>}
          <p className="atlas-text">{rich(cur.description[lang] ?? '')}</p>
        </div>
      )}
    </section>
  )
}

/** labels that fit a column of the head's attribute block (the full name is in the tooltip) */
const STAT_SHORT: Record<string, Text> = { eleMas: { en: 'Mastery', ru: 'Мастерство' }, enerRech_: { en: 'Recharge', ru: 'Восст. эн.' } }
/** what every character has before any gear: 5% CRIT Rate, 50% CRIT DMG, 100% Energy Recharge */
const EVERYONE: Record<string, number> = { critRate_: 0.05, critDMG_: 0.5, enerRech_: 1 }
interface StatRow { k: string; v: number; plain?: boolean; asc?: boolean; parts: StatPart[] }
/** the card's attribute rows from a character's stats at a level (ascension stat included) and their flat base stats;
 * each row lists what it is made of, for the tooltip (app/StatBreakdown.tsx) */
function statRows(stats: Record<string, number>, flatBase?: Record<string, number>): StatRow[] {
  const rows: StatRow[] = (['hp', 'atk', 'def'] as const).map((k) => ({ k, v: stats[k] ?? 0, parts: [{ source: 'base', v: stats[k] ?? 0 }] }))
  for (const k of ['eleMas', 'critRate_', 'critDMG_', 'enerRech_']) {
    const own = stats[k] ?? 0, flat = flatBase?.[k] ?? 0, asc = own - flat
    rows.push({ k, v: own + (EVERYONE[k] ?? 0), plain: own === 0, asc: asc > 1e-9,
      parts: [{ source: 'everyone', v: EVERYONE[k] ?? 0 }, { source: 'base', v: flat }, { source: 'ascension', v: asc > 1e-9 ? asc : 0 }] })
  }
  // DMG and healing bonuses, and anything else the character grows: only when there is one
  for (const k of Object.keys(stats)) if (!rows.some((r) => r.k === k) && stats[k]) rows.push({ k, v: stats[k], asc: true, parts: [{ source: 'ascension', v: stats[k] }] })
  return rows
}

/** the chain button of a comparison: on, both cards share one level */
function LinkButton({ lang, on, onClick }: { lang: Lang; on: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`acard-link ${on ? 'on' : ''}`} aria-pressed={on} onClick={onClick} title={t(lang, on ? 'unlinkLevels' : 'linkLevels')} aria-label={t(lang, on ? 'unlinkLevels' : 'linkLevels')}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
        <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" /><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
        {!on && <path d="M4 4l16 16" strokeWidth="1.6" />}
      </svg>
    </button>
  )
}

/** two cards side by side and, above them, what differs; the chain button keeps both at one level */
function Compare({ lang, kind, a, b }: { lang: Lang; kind: Kind; a: string; b: string }) {
  const [la, setLa] = useState<Lv>(DEFAULT_LV)
  const [lb, setLb] = useState<Lv>(DEFAULT_LV)
  const [linked, setLinked] = useState(true)
  const name = (k: string) => (kind === 'weapons' ? WEAPONS[k]?.name : kind === 'sets' ? SETS[k]?.name : CHARS.find((c) => c.key === k)?.name)?.[lang] ?? k
  const link = <LinkButton lang={lang} on={linked} onClick={() => { if (!linked) setLb(la); setLinked(!linked) }} />
  // phones: what differs first, then one card at a time behind a two-way switch (two cards stacked lose the comparison)
  const narrow = useNarrow()
  const [side, setSide] = useState<0 | 1>(0)
  const face = (k: string) => (kind === 'weapons' ? imgUrl('w', k) : kind === 'chars' ? imgUrl('c', k) : '')
  return (
    <div className={`atlas-compare ${narrow ? `one show-${side}` : ''}`}>
      <div className="atlas-side-actions">
        <a className="btn" href={`#/atlas/${kind}/${b}?vs=${a}`}>{t(lang, 'swap')}</a>
        <a className="btn" href={`#/atlas/${kind}/${a}`}>{t(lang, 'endCompare')}</a>
      </div>
      {narrow && (
        <div className="ab-switch" role="tablist">
          {[a, b].map((k, i) => (
            <button key={k} role="tab" aria-selected={side === i} className={side === i ? 'on' : ''} onClick={() => setSide(i as 0 | 1)}>
              {face(k) && <img src={face(k)} alt="" width={32} height={32} />}<span>{name(k)}</span>
            </button>
          ))}
        </div>
      )}
      <div className="atlas-pair">
        <Card lang={lang} kind={kind} id={a} lv={la} onLv={(v) => { setLa(v); if (linked) setLb(v) }} levelExtra={link} />
        <Card lang={lang} kind={kind} id={b} lv={lb} onLv={(v) => { setLb(v); if (linked) setLa(v) }} levelExtra={link} />
      </div>
      {kind !== 'sets' && (
        <section className="atlas-diff">
          <h3>{t(lang, 'summary')}</h3>
          <DiffTable lang={lang} kind={kind} a={a} b={b} la={la} lb={lb} name={name} />
        </section>
      )}
    </div>
  )
}

function DiffTable({ lang, kind, a, b, la: la0, lb: lb0, name }: { lang: Lang; kind: Kind; a: string; b: string; la: Lv; lb: Lv; name: (k: string) => string }) {
  const [full, setFull] = useState<Record<string, Leveled | undefined>>({})
  useEffect(() => {
    if (kind === 'weapons') { setFull({ [a]: WEAPONS[a], [b]: WEAPONS[b] }); return }
    Promise.all([loadChar(a), loadChar(b)]).then(([x, y]) => setFull({ [a]: x, [b]: y }))
  }, [kind, a, b])
  const A = full[a], B = full[b]
  if (!A || !B) return <p className="hint-line">{t(lang, 'loading')}</p>
  const la = kind === 'weapons' ? weaponLv(WEAPONS[a]?.rarity ?? 5, la0) : la0, lb = kind === 'weapons' ? weaponLv(WEAPONS[b]?.rarity ?? 5, lb0) : lb0
  const f = kind === 'weapons' ? weaponBaseStats : charBaseStats
  const sa = f(A, la.level, phaseOf(la)), sb = f(B, lb.level, phaseOf(lb))
  const keys = [...new Set([...Object.keys(sa), ...Object.keys(sb)])].filter((k) => sa[k] || sb[k])
  return (
    <table className="atlas-table">
      <thead><tr><th /><th>{name(a)} <small>{t(lang, 'lv')} {la.level}</small></th><th>{name(b)} <small>{t(lang, 'lv')} {lb.level}</small></th><th /></tr></thead>
      <tbody>{keys.map((k) => {
        const x = sa[k] ?? 0, y = sb[k] ?? 0
        const d = y - x
        return (
          <tr key={k}>
            <td>{STAT_LABEL[k]?.[lang] ?? k}</td>
            <td className="num">{x ? fmtStat(k, x, lang) : '—'}</td>
            <td className="num">{y ? fmtStat(k, y, lang) : '—'}</td>
            <td className={`num ${d > 0 ? 'up' : d < 0 ? 'down' : ''}`}>{!x || !y ? '' : d > 0 ? `▲ ${fmtStat(k, d, lang)}` : d < 0 ? `▼ ${fmtStat(k, -d, lang)}` : '='}</td>
          </tr>
        )
      })}</tbody>
    </table>
  )
}
