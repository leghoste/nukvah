// Enemies: the game's Living Beings archive as a gallery with a card for the chosen enemy: its numbers at a level,
// RES per element (by state where a shield, a stun or a phase changes it), immunities, elemental shields, the
// archive's text, and "check my team on it", which hands the enemy to the calculator. Data: app/enemyGallery.ts
// (docs/ENEMIES.md). Routes: #/enemies, #/enemies/<key>. Local Legends (app/localLegends.ts) are one more tab of the
// gallery with their own card; their route is #/enemies/legend-<key>.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useStickyBoth } from '../app/sticky'
import { isNarrow, useCardIntoView, useNarrow } from '../app/narrow'
import { neighbours, StepLinks, useStepKeys, type StepItem } from '../app/StepLinks'
import type { Element, Lang } from '../core/engine/types'
import { ABILITY_INFO, asTarget, GALLERY, GALLERY_NOTES, galleryEnemy, loadEnemyText, statsAt, type EnemyText, type GalleryEnemy, type Res } from '../app/enemyGallery'
import { ELEMENT_LABEL } from '../app/breakdown'
import { GameElement } from '../app/icons'
import { fmtInt } from '../app/i18n'
import { decodeState, encodeState, DEFAULT_ENEMY } from '../app/state'
import { PageHead } from './parts'
import { FadeImg } from '../app/namecards'
import { TallestSlot } from '../app/TallestSlot'
import { abilityEntry, enemyEntries, GlossLink, resEntry, shieldEntry, STATES_ENTRY } from '../app/glossary'
import { ENEMY_THEME } from '../app/enemyThemes'
import { CARD_TONE } from '../app/cardTones'
import { THEME_TONE } from '../app/weaponThemes'
import { rich } from '../app/Atlas'
import { LOCAL_LEGENDS, localLegend, type LocalLegend } from '../app/localLegends'
import { formAt, formById, formsMatching, looksOf, type EnemyForm } from '../app/enemyForms'

const FAMILY_ORDER = ['BOSS', 'ELEMENTAL', 'HILICHURL', 'ABYSS', 'FATUI', 'AUTOMATRON', 'HUMAN', 'BEAST']
const ELEMENTS: Element[] = ['pyro', 'hydro', 'anemo', 'electro', 'dendro', 'cryo', 'geo', 'physical']
const TIER: Record<string, Record<Lang, string>> = {
  common: { en: 'Common', ru: 'Обычный' }, elite: { en: 'Elite', ru: 'Элитный' }, boss: { en: 'Boss', ru: 'Босс' },
  weekly: { en: 'Weekly boss', ru: 'Еженедельный босс' }, quest: { en: 'Quest', ru: 'Квестовый' }, special: { en: 'Special', ru: 'Особый' },
}
const TIER_RANK: Record<string, number> = { weekly: 0, boss: 1, elite: 2, special: 3, quest: 4, common: 5 }
/** the enemy whose card is the tallest in each language: the card slot is that tall, so the page's end does not
 *  move from enemy to enemy (measured over all cards at 1440, 1920 and 2560 px, 2026-12-01; measure again when the
 *  archive text or the card's layout changes much) */
const TALLEST: Record<Lang, string> = { ru: 'millennialpearlseahorse', en: 'millennialpearlseahorse' }
const LEGENDS = 'LEGENDS'
const LEGEND_NAME: Record<Lang, string> = { en: 'Local Legends', ru: 'Местные легенды' }
const img = (path: string) => `${import.meta.env.BASE_URL}img/${path}`
const resClass = (v: number | 'immune') => (v === 'immune' ? 'imm' : v >= 0.5 ? 'hi' : v > 0.1 ? 'mid' : v < 0.1 ? 'lo' : '')
const pct = (v: number | 'immune', lang: Lang) => (v === 'immune' ? (lang === 'ru' ? 'иммунитет' : 'immune') : `${Math.round(v * 100)}%`)

export function Enemies({ lang, route }: { lang: Lang; route: string }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const keyInRoute = decodeURIComponent(route.split('?')[0].split('/')[2] ?? '')
  // a form of the entry (the Narwhal's Dark Shadow): #/enemies/<key>/<form>
  const formInRoute = decodeURIComponent(route.split('?')[0].split('/')[3] ?? '')
  const families = useMemo(() => FAMILY_ORDER.filter((f) => GALLERY.some((e) => e.family === f)).map((f) => ({ id: f, name: GALLERY.find((e) => e.family === f)!.familyName, n: GALLERY.filter((e) => e.family === f).length })), [])
  const chosen = galleryEnemy(keyInRoute)
  const chosenForm = formById(chosen?.key, formInRoute)
  const legend = keyInRoute.startsWith('legend-') ? localLegend(keyInRoute.slice(7)) : undefined
  const [family, setFamily] = useState(legend ? LEGENDS : chosen?.family ?? 'BOSS')
  const [q, setQ] = useState('')
  useEffect(() => { if (legend) setFamily(LEGENDS); else if (chosen) setFamily(chosen.family) }, [chosen, legend])
  const sideRef = useRef<HTMLElement>(null)
  useStickyBoth(sideRef)
  useCardIntoView(sideRef, keyInRoute)
  const ql = q.trim().toLowerCase()
  const list = useMemo(() => GALLERY
    .filter((e) => (ql ? e.name.en.toLowerCase().includes(ql) || e.name.ru.toLowerCase().includes(ql) : e.family === family))
    .sort((a, b) => (TIER_RANK[a.tier ?? 'common'] ?? 9) - (TIER_RANK[b.tier ?? 'common'] ?? 9) || a.name[lang].localeCompare(b.name[lang], lang)), [family, ql, lang])
  // a card is always open: the one in the address, else the first of the list
  const e = chosen ?? list[0] ?? GALLERY[0]
  // forms found by their own name (the Dark Shadow is in the Narwhal's entry)
  const forms = useMemo(() => (ql ? formsMatching(ql) : []), [ql])
  // the legends in the wiki's order (by region); a search looks through them too
  const legends = useMemo(() => (ql ? LOCAL_LEGENDS.filter((l) => l.name.en.toLowerCase().includes(ql) || l.name.ru.toLowerCase().includes(ql)) : family === LEGENDS ? LOCAL_LEGENDS : []), [family, ql])
  const openLegend = legend ?? (family === LEGENDS && !ql && !chosen ? LOCAL_LEGENDS[0] : undefined)
  // stepping through the list as it is shown (the family's enemies or the legends, or what the search found)
  const narrow = useNarrow()
  const steps: StepItem[] = [...list.map((x) => ({ href: `#/enemies/${x.key}`, label: x.name[lang] })), ...forms.map((f) => ({ href: `#/enemies/${f.key}/${f.id}`, label: f.name[lang] })), ...legends.map((x) => ({ href: `#/enemies/legend-${x.key}`, label: x.name[lang] }))]
  const stepAt = steps.findIndex((s) => s.href === (openLegend ? `#/enemies/legend-${openLegend.key}` : `#/enemies/${e.key}${chosenForm ? `/${chosenForm.id}` : ''}`))
  const around = neighbours(steps, stepAt)
  useStepKeys(around.prev, around.next)
  const step = <StepLinks {...around} pos={`${stepAt + 1} / ${steps.length}`} lang={lang} />

  return (
    <>
      <PageHead title={t('Enemies', 'Противники')} />
      <div className={`atlas-split open ${keyInRoute ? 'picked' : ''}`}>
        <section className="atlas-list">
          <div className="atlas-filter">
            <nav className="atlas-tabs wrap" aria-label={t('Family', 'Группа')}>
              {families.map((f) => <a key={f.id} href="#/enemies" className={!ql && family === f.id ? 'on' : ''} onClick={(ev) => { ev.preventDefault(); setFamily(f.id); setQ('') }}>{f.name[lang]} <small>{f.n}</small></a>)}
              <a href={`#/enemies/legend-${LOCAL_LEGENDS[0].key}`} className={!ql && family === LEGENDS ? 'on' : ''} onClick={(ev) => { setQ(''); if (isNarrow()) { ev.preventDefault(); setFamily(LEGENDS); location.hash = '#/enemies' } }}>{LEGEND_NAME[lang]} <small>{LOCAL_LEGENDS.length}</small></a>
            </nav>
            <input type="search" className="picker-search" placeholder={t('Search all enemies', 'Поиск по всем противникам')} value={q} onChange={(ev) => setQ(ev.target.value)} />
          </div>
          {!ql && (family === LEGENDS || family === 'BOSS') && <p className="wip-note">{t('In progress: these enemies\' unique mechanics are not all on the site yet.', 'В работе: уникальные механики этих противников на сайт добавлены ещё не все.')}</p>}
          <ul className="atlas-grid enemy-tiles">
            {list.map((x) => (
              <li key={x.key}>
                <a href={`#/enemies/${x.key}`} className={`card foe t-${x.tier ?? 'common'} ${!openLegend && x.key === e.key ? 'on' : ''}`} title={x.name[lang]}>
                  <span className={`tile enemy t-${x.tier ?? 'common'}`} style={{ width: 72, height: 72 }}><img src={img(x.img)} alt="" loading="lazy" decoding="async" draggable={false} /></span>
                  <span>{x.name[lang]}</span>
                </a>
              </li>
            ))}
            {forms.map((f) => (
              <li key={`form-${f.key}-${f.id}`}>
                <a href={`#/enemies/${f.key}/${f.id}`} className={`card foe t-${galleryEnemy(f.key)!.tier ?? 'common'} ${chosenForm === f ? 'on' : ''}`} title={`${f.name[lang]} (${galleryEnemy(f.key)!.name[lang]})`}>
                  <span className={`tile enemy t-${galleryEnemy(f.key)!.tier ?? 'common'}`} style={{ width: 72, height: 72 }}><img src={img(f.img)} alt="" loading="lazy" decoding="async" draggable={false} /></span>
                  <span>{f.name[lang]}</span>
                </a>
              </li>
            ))}
            {legends.map((x) => (
              <li key={`legend-${x.key}`}>
                <a href={`#/enemies/legend-${x.key}`} className={`card foe t-legend ${x.key === openLegend?.key ? 'on' : ''} ${x.stats ? '' : 'no-stats'}`} title={x.stats ? x.name[lang] : `${x.name[lang]}: ${t('no stats on the wiki yet', 'на вики пока нет статов')}`}>
                  <span className="tile enemy t-legend" style={{ width: 72, height: 72 }}><img src={img(x.img)} alt="" loading="lazy" decoding="async" draggable={false} /></span>
                  <span>{x.name[lang]}</span>
                </a>
              </li>
            ))}
            {!list.length && !legends.length && !forms.length && <li className="empty-note">{t('Nobody found.', 'Никого не нашлось.')}</li>}
          </ul>
        </section>
        <aside className="atlas-side enemy-side" ref={sideRef}>
          {narrow && step}
          <TallestSlot probe={<EnemyCard e={galleryEnemy(TALLEST[lang]) ?? e} lang={lang} />} after={step}>
            {openLegend ? <LegendCard key={`legend-${openLegend.key}`} l={openLegend} lang={lang} /> : <EnemyCard key={`${e.key}/${chosenForm?.id ?? ''}`} e={e} form={chosenForm} lang={lang} />}
          </TallestSlot>
        </aside>
      </div>
    </>
  )
}

function EnemyCard({ e, form, lang }: { e: GalleryEnemy; form?: EnemyForm; lang: Lang }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const [level, setLevel] = useState(100)
  const dataState = Math.max(0, e.states?.findIndex((s) => s.data) ?? 0)
  const [vi, setVi0] = useState(form?.variant ?? e.primary)
  const [si, setSi0] = useState(form?.state ?? dataState)
  // a form (the Narwhal's Dark Shadow) is a variant with its own RES state and portrait: picking one picks the other
  const setVi = (v: number) => { const f = formAt(e.key, v); if (f?.state !== undefined) setSi0(f.state); else if (formAt(e.key, vi)) setSi0(dataState); setVi0(v) }
  const setSi = (s: number) => { const f = formAt(e.key, vi); const g = e.states && [...Array(e.variants.length).keys()].map((i) => formAt(e.key, i)).find((x) => x?.state === s); if (g) setVi0(g.variant); else if (f) setVi0(e.primary); setSi0(s) }
  const look = looksOf(e, vi)
  const [text, setText] = useState<EnemyText | null>(null)
  useEffect(() => { let live = true; loadEnemyText().then((all) => { if (live) setText(all[e.key] ?? null) }); return () => { live = false } }, [e.key])
  const v = e.variants[vi] ?? e.variants[e.primary]
  const st = statsAt(v, level)
  const state = e.states?.[si]
  const res: Res = state ? state.res : (v.res as Res)
  const stateName = (i: number) => { const s = e.states![i]; return `${s.table ? `${s.table[lang]}: ` : ''}${s.state[lang]}` }
  // where the numbers of the other states come from: on the state picker's tooltip, not as a line under the grid that
  // came and went with the state and moved everything below it (5 Dec, Max on the Rifthound Whelp card)
  const statesNote = GALLERY_NOTES.states?.[lang] ?? t('The calculator counts with the game data\'s numbers; other states are from the wiki.', 'Калькулятор считает по числам из данных игры; остальные состояния взяты с вики.')
  // hand the enemy to the calculator: its last team (kept for the tab) gets this target, level and HP
  const test = () => {
    const saved = sessionStorage.getItem('calcHash')
    const state0 = saved ? decodeState(saved) : null
    if (state0?.team) {
      const enemy = { ...asTarget({ ...DEFAULT_ENEMY, ...state0.team.enemy }, e, vi), level, hp: Math.round(st.hp) }
      const next = encodeState({ lang: state0.lang ?? lang, team: { ...state0.team, enemy }, pool: state0.pool ?? [] })
      sessionStorage.setItem('calcHash', next)
      location.hash = `#${next}`
    } else location.hash = '#'
  }
  // the namecard behind the card (app/enemyThemes.ts) and its tone for the frame, as on weapon cards
  const card = ENEMY_THEME[e.key]?.[0]
  const tone = card ? (CARD_TONE[card] ?? THEME_TONE[card]) : undefined
  return (
    <article className={`acard enemy t-${e.tier ?? 'common'} ${tone ? 'toned' : ''}`} style={tone ? ({ '--tone': tone } as React.CSSProperties) : undefined}>
      <h2 className="acard-title"><span>{look.name[lang]}</span>{e.since && <span className="acard-released" title={t('Game version it came out in', 'Версия игры, в которой появился')}>{e.since}</span>}</h2>
      <header className={`acard-head enemy-head ${card ? 'card' : ''}`}>
        {card && <FadeImg key={card} className="acard-bg" src={img(`n/${card}.webp`)} />}
        <div className="acard-facts">
          <p className="acard-type">{look.form ? e.name[lang] : e.familyName[lang]}{e.tier && <> · {TIER[e.tier]?.[lang]}</>}</p>
          {/* as the game shows a boss: its name in battle (specialName: 'Stormterror Dvalin') and its title ('Howling
              Hurricane of Mondstadt', 'Eleventh of the Fatui Harbingers'); both used to collapse into one line, and the
              battle name won, so Childe, La Signora and Azhdaha showed their name twice and lost the title */}
          {[e.specialName, e.title].filter((x, i, a) => x && x[lang] !== e.name[lang] && a.findIndex((y) => y?.[lang] === x[lang]) === i).map((x) => (
            <p key={x![lang]} className="enemy-title">{x![lang]}</p>
          ))}
          <dl className="acard-stats">
            <div><dt>HP</dt><dd>{fmtInt(st.hp, lang)}</dd></div>
            {st.atk !== undefined && <div><dt>{t('ATK', 'Атака')}</dt><dd>{fmtInt(st.atk, lang)}</dd></div>}
            {st.def !== undefined && <div><dt>{t('DEF', 'Защита')}</dt><dd>{fmtInt(st.def, lang)}</dd></div>}
          </dl>
        </div>
        <FadeImg key={look.imgLarge} className="enemy-portrait" src={img(look.imgLarge)} />
      </header>
      <div className="acard-body">
        <div className="acard-level">
          <span className="acard-lv">{t('Lv.', 'Ур.')} {level}</span>
          <input type="range" min={1} max={110} value={level} aria-label={t('Level', 'Уровень')} onChange={(ev) => setLevel(+ev.target.value)} />
          {e.variants.length > 1 && (
            <select aria-label={t('Variant', 'Вариант')} title={t('Variant: phases, quest and Local Legend versions have their own numbers', 'Вариант: у фаз, квестовых версий и местных легенд свои числа')} value={vi} onChange={(ev) => setVi(+ev.target.value)}>
              {e.variants.map((x, i) => <option key={i} value={i}>{formAt(e.key, i)?.name[lang] ?? `${t('Variant', 'Вариант')} ${i + 1}${i === e.primary ? t(' (open world)', ' (открытый мир)') : ''}${x.event ? t(' (event)', ' (событие)') : ''}`}</option>)}
            </select>
          )}
        </div>

        <section>
          <div className="enemy-res-head">
            <h3 className="csec">{t('Resistances', 'Сопротивления')}</h3>
            {e.states && e.states.length > 1 && <GlossLink id={STATES_ENTRY} lang={lang} className="gloss-q">?</GlossLink>}
            {e.states && e.states.length > 1 && (
              <select aria-label={t('State', 'Состояние')} title={e.states.some((s) => s.data) ? statesNote : undefined} value={si} onChange={(ev) => setSi(+ev.target.value)}>
                {e.states.map((_, i) => <option key={i} value={i}>{stateName(i)}</option>)}
              </select>
            )}
          </div>
          <div className="enemy-res">
            {ELEMENTS.map((el) => {
              const r = e.immune?.includes(el) ? 'immune' : res[el]
              return (
                <GlossLink key={el} id={resEntry(r)} lang={lang} className={resClass(r)} title={ELEMENT_LABEL[el][lang]}>
                  <GameElement element={el} size={22} />
                  <b>{pct(r, lang)}</b>
                  <span className="res-bar"><i style={{ width: `${r === 'immune' ? 100 : Math.min(100, Math.max(3, r * 50))}%` }} /></span>
                </GlossLink>
              )
            })}
          </div>
        </section>

        {(e.shields?.length || e.abilities?.length) ? (
          <section>
            <h3 className="csec">{t('Shields and abilities', 'Щиты и особенности')}</h3>
            <ul className="enemy-tags">
              {e.shields?.map((s, i) => <li key={`s${i}`} className="shield"><GlossLink id={shieldEntry(e.key)} lang={lang}><GameElement element={s.element} size={16} /> {s.name ?? t('Shield', 'Щит')}{s.gauge !== null && <small> {s.gauge}U</small>}</GlossLink></li>)}
              {e.abilities?.map((a, i) => <li key={`a${i}`}><GlossLink id={abilityEntry(a.en)} lang={lang} title={ABILITY_INFO[a.en]?.[lang]}>{a[lang]}</GlossLink></li>)}
            </ul>
          </section>
        ) : null}

        {enemyEntries(e.key).length > 0 && (
          <section>
            <h3 className="csec">{t('Mechanics', 'Механики')}</h3>
            <ul className="gl-links">{enemyEntries(e.key).map((x) => <li key={x.id}><a href={`#/glossary/${x.id}`}>{x.name[lang]}</a><span>{x.short[lang]}</span></li>)}</ul>
          </section>
        )}

        <button onClick={test}>{t('Check my team on this enemy', 'Проверить мой отряд на этом противнике')}</button>

        {text?.description?.[lang] && (
          <details className="acard-more" open>
            <summary>{t('From the archive', 'Из архива')}</summary>
            <p className="atlas-text enemy-desc">{rich(text.description[lang])}</p>
            {text.tips?.[lang]?.length ? <ul className="enemy-tips">{text.tips[lang]!.map((x, i) => <li key={i}>{rich(x)}</li>)}</ul> : null}
          </details>
        )}
        {e.wikiNotes?.length ? (
          <details className="acard-more">
            <summary>{t('Notes on resistances', 'Заметки о сопротивлениях')}</summary>
            {e.wikiNotes.map((n, i) => <p key={i} className="atlas-text">{n[lang]}</p>)}
          </details>
        ) : null}
        <p className="soon">{GALLERY_NOTES.abyssHp?.[lang]}</p>
      </div>
    </article>
  )
}

/** A Local Legend's card: the gallery card's layout with what the wiki gives: numbers at a level for each of its
 *  stat tables (a pair has one per member), RES by state, and the way to the regular enemy it is a version of. */
function LegendCard({ l, lang }: { l: LocalLegend; lang: Lang }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const [level, setLevel] = useState(100)
  const [bi, setBi] = useState(0)
  const [si, setSi] = useState(0)
  const block = l.stats?.[bi]
  const st = block ? statsAt(block, level) : undefined
  const state = block?.states?.[si]
  const res: Res | undefined = state ? state.res : block?.res
  const base = galleryEnemy(l.base)
  const card = l.theme[0]
  const tone = CARD_TONE[card] ?? THEME_TONE[card]
  const wikiOnly = (block as { source?: string } | undefined)?.source === 'wiki'
  const test = () => {
    if (!block || !st || !res) return
    const saved = sessionStorage.getItem('calcHash')
    const state0 = saved ? decodeState(saved) : null
    if (!state0?.team) { location.hash = '#'; return }
    const nums = Object.entries(res).filter(([, x]) => typeof x === 'number') as [Element, number][]
    const common = [...nums].sort((a, b) => nums.filter((x) => x[1] === b[1]).length - nums.filter((x) => x[1] === a[1]).length)[0]?.[1] ?? 0.1
    const resBy = Object.fromEntries(nums.filter(([, x]) => x !== common))
    const immune = Object.entries(res).filter(([, x]) => x === 'immune').map(([k]) => k as Element)
    const enemy = { ...DEFAULT_ENEMY, ...state0.team.enemy, kind: l.base, res: common, resBy: Object.keys(resBy).length ? resBy : undefined, immune: immune.length ? immune : undefined, level, hp: Math.round(st.hp) }
    const next = encodeState({ lang: state0.lang ?? lang, team: { ...state0.team, enemy }, pool: state0.pool ?? [] })
    sessionStorage.setItem('calcHash', next)
    location.hash = `#${next}`
  }
  return (
    <article className={`acard enemy t-legend ${tone ? 'toned' : ''}`} style={tone ? ({ '--tone': tone } as React.CSSProperties) : undefined}>
      <h2 className="acard-title"><span title={l.ruChecked === false && lang === 'ru' ? 'Русского имени в игре нет: транслитерация' : undefined}>{l.name[lang]}</span></h2>
      <header className="acard-head enemy-head card">
        <FadeImg key={card} className="acard-bg" src={img(`n/${card}.webp`)} />
        <div className="acard-facts">
          <p className="acard-type">{t('Local Legend', 'Местная легенда')} · {l.region[lang]}</p>
          {l.title && <p className="enemy-title">{l.title[lang] ?? l.title.en}</p>}
          {st ? (
            <dl className="acard-stats">
              <div><dt>HP</dt><dd>{fmtInt(st.hp, lang)}</dd></div>
              {st.atk !== undefined && <div><dt>{t('ATK', 'Атака')}</dt><dd>{fmtInt(st.atk, lang)}</dd></div>}
              {st.def !== undefined && <div><dt>{t('DEF', 'Защита')}</dt><dd>{fmtInt(st.def, lang)}</dd></div>}
            </dl>
          ) : <p className="legend-nostats">{t('No stats on the wiki yet', 'На вики пока нет статов')}</p>}
        </div>
        <FadeImg className="enemy-portrait" src={img(l.imgLarge)} />
      </header>
      <div className="acard-body">
        {block && res && (
          <>
            <div className="acard-level">
              <span className="acard-lv">{t('Lv.', 'Ур.')} {level}</span>
              <input type="range" min={1} max={110} value={level} aria-label={t('Level', 'Уровень')} onChange={(ev) => setLevel(+ev.target.value)} />
              {l.stats!.length > 1 && (
                <select aria-label={t('Which one', 'Кто именно')} value={bi} onChange={(ev) => { setBi(+ev.target.value); setSi(0) }}>
                  {l.stats!.map((x, i) => <option key={i} value={i}>{x.label[lang]}</option>)}
                </select>
              )}
            </div>
            <section>
              <div className="enemy-res-head">
                <h3 className="csec">{t('Resistances', 'Сопротивления')}</h3>
                {block.states && block.states.length > 1 && <GlossLink id={STATES_ENTRY} lang={lang} className="gloss-q">?</GlossLink>}
                {block.states && block.states.length > 1 && (
                  <select aria-label={t('State', 'Состояние')} value={si} onChange={(ev) => setSi(+ev.target.value)}>
                    {block.states.map((x, i) => <option key={i} value={i}>{x.state[lang]}</option>)}
                  </select>
                )}
              </div>
              <div className="enemy-res">
                {ELEMENTS.map((el) => (
                  <GlossLink key={el} id={resEntry(res[el])} lang={lang} className={resClass(res[el])} title={ELEMENT_LABEL[el][lang]}>
                    <GameElement element={el} size={22} />
                    <b>{pct(res[el], lang)}</b>
                    <span className="res-bar"><i style={{ width: `${res[el] === 'immune' ? 100 : Math.min(100, Math.max(3, (res[el] as number) * 50))}%` }} /></span>
                  </GlossLink>
                ))}
              </div>
              {block.note && (block.note[lang] ?? block.note.en) && <p className="hint-line">{block.note[lang] ?? block.note.en}</p>}
            </section>
          </>
        )}
        {base && (
          <a className="legend-base" href={`#/enemies/${base.key}`}>
            <span className={`tile enemy t-${base.tier ?? 'common'}`} style={{ width: 44, height: 44 }}><img src={img(base.img)} alt="" loading="lazy" draggable={false} /></span>
            <span><small>{t('A version of', 'Версия противника')}</small><b>{base.name[lang]}</b></span>
          </a>
        )}
        {block && <button onClick={test}>{t('Check my team on this enemy', 'Проверить мой отряд на этом противнике')}</button>}
        <p className="legend-src">
          {block && (wikiOnly || l.singleSource) && <span className="one-source" title={t('These numbers are on the wiki only; the game data at hand do not have them yet', 'Эти числа есть только на вики; в игровых данных, что у нас под рукой, их пока нет')}>{t('one source', 'один источник')}</span>}
          <a href={`https://genshin-impact.fandom.com/wiki/${encodeURIComponent(l.wiki.replace(/ /g, '_'))}`} target="_blank" rel="noreferrer">Genshin Impact Wiki</a>
        </p>
      </div>
    </article>
  )
}
