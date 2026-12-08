// Alchemy (#/alchemy): one character's single hits, shields and heals against one enemy in a chosen state (Max,
// 2 Dec 2026: a simpler tool than the calculator). Three columns (Max, 3 Dec): the character as an Atlas card with the
// calculator's controls on the left, the enemy as an Atlas enemy card on the right, all open (on a phone two square
// portraits that open a sheet); in the centre, "Talents" (the rows of each talent with the damage
// without a crit, the crit under it and the gain, the formula on a click) and "Modifiers" (allies, sets and weapons
// added as switchable cards). The numbers come from app/alchemy.ts over the engine.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useBackdropClose } from '../app/backdrop'
import type { Element, Lang, MemberInput, Talent } from '../core/engine/types'
import { getCharacter, getKit, getWeapon } from '../core/engine/registry'
import { HEXEREI } from '../core/engine/aggregate'
import type { StepKey } from '../core/engine/damage'
import { PageHead } from './parts'
import { MemberCard, CondControl } from '../app/MemberCard'
import { Picker } from '../app/Picker'
import { IconSelect } from '../app/IconSelect'
import { ArtifactIcon, ElementIcon, GameElement, StatIcon, TalentIcon, Tile, imgUrl } from '../app/icons'
import { STAT_LABEL, fmtInt, fmtStat, tr } from '../app/i18n'
import { useNarrow } from '../app/narrow'
import { Sheet } from '../app/Sheet'
import { useStickyBoth } from '../app/sticky'
import { removeChar, saveChar, useSavedChars } from '../app/savedChars'
import { useLibrary } from '../app/useLibrary'
import { defaultMember } from '../app/state'
import { buildToMember } from '../core/library/build'
import { siteKey } from '../core/library/good'
import { ascensionFor } from '../core/stats'
import { asTarget, galleryEnemy, statsAt, type GalleryEnemy } from '../app/enemyGallery'
import { charTags, tagIcon } from '../app/charTags'
import { ENEMY_FORMS, formAt, looksOf, type EnemyForm } from '../app/enemyForms'
import { EnemyPicker } from '../app/EnemyPicker'
import { OptimizerDialog } from '../app/OptimizerDialog'
import { GlossLink } from '../app/glossary'
import { FadeImg } from '../app/namecards'
import { CARD_TONE } from '../app/cardTones'
import { THEME_TONE } from '../app/weaponThemes'
import { ENEMY_THEME } from '../app/enemyThemes'
import { ALCHEMY_STORE, AURAS, ELE_WORD, TALENTS, alchemy, decodeAlchemy, encodeAlchemy, partyOf, saveAlchemy, condRowsOf, type AlchemyEnemy, type AlchemyRow, type AlchemyState, type Aura, type DamageRow, type Modifier } from '../app/alchemy'
import weaponsJson from '../data/weapons.json'
import setsJson from '../data/artifactSets.json'

const weapons = weaponsJson as unknown as Record<string, { key: string; rarity: number; weaponType: string; name: Record<Lang, string> }>
const sets = setsJson as unknown as Record<string, { name: Record<Lang, string>; setNum: number[]; rarities: number[] }>
const IMG = `${import.meta.env.BASE_URL}img/`

/** changes closer than this (ms) count as one action for the change arrows */
const ACTION_GAP = 900

/** a modifier before it has an id */
type NewMod = Modifier extends infer M ? (M extends unknown ? Omit<M, 'id'> : never) : never

const DEFAULT_ENEMY = 'hilichurl'

function enemyOf(key: string, level = 100): AlchemyEnemy {
  const e = galleryEnemy(key) ?? galleryEnemy(DEFAULT_ENEMY)!
  return { ...asTarget({ level, res: 0.1 }, e), aura: 'none', variant: e.primary }
}

/** the clean start the reset button brings back (Max, 3 Dec 2026): the Anemo Traveler at 90 with a Dull Blade and no
 *  artifacts (the Stats mode at the bare character's numbers), no modifiers, every condition off, against Stormterror at
 *  90 with no aura */
function resetState(): AlchemyState {
  const d = defaultMember('TravelerAnemo')
  const main: MemberInput = {
    ...d, level: 90, constellation: 0, talents: { auto: 10, skill: 10, burst: 10 },
    weapon: { key: 'DullBlade', level: 70, refinement: 5 },
    mode: 'screen', screenLocked: true, buildId: undefined, buildRev: undefined,
    artifacts: { ...d.artifacts, sets: {}, liquid: {}, real: {} },
  }
  const enemy = enemyOf('stormterror', 90)
  const st: AlchemyState = { main, enemy: { ...enemy, state: undefined }, conds: {}, mods: [], counts: { moonsign: 0, hexerei: 0 } }
  // no buffs: every condition of the character, its weapon and set starts off
  for (const r of condRowsOf(partyOf(st).ctx, 'en')) st.conds[r.key] = r.def.kind === 'stacks' ? 0 : false
  return st
}

function initial(): AlchemyState {
  // a shared link (#/alchemy?<payload>) wins over what this device kept
  const payload = location.hash.match(/^#\/alchemy\?(.+)$/)?.[1]
  const linked = payload ? decodeAlchemy(payload) : null
  if (linked) return linked
  try {
    const s = JSON.parse(localStorage.getItem(ALCHEMY_STORE) ?? 'null') as (AlchemyState & { v?: number }) | null
    if (s && s.v === 1 && s.main) { getCharacter(s.main.key); return s }
  } catch { /* an old or broken record: start over */ }
  return { main: defaultMember('Zibai'), enemy: enemyOf(DEFAULT_ENEMY), conds: {}, mods: [], counts: { moonsign: 0, hexerei: 0 } }
}

const t = (lang: Lang, en: string, ru: string) => (lang === 'ru' ? ru : en)
const pct = (v: number, lang: Lang, d = 1) => `${(v * 100).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: d })}%`
const num = (v: number, lang: Lang, d = 3) => v.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: d })

const TALENT_NAME: Record<Talent, Record<Lang, string>> = {
  auto: { en: 'Normal Attack', ru: 'Обычная атака' }, skill: { en: 'Elemental Skill', ru: 'Элементальный навык' }, burst: { en: 'Elemental Burst', ru: 'Взрыв стихии' },
}
const TALENT_SHORT: Record<Talent, Record<Lang, string>> = { auto: { en: 'Attack', ru: 'Атака' }, skill: { en: 'Skill', ru: 'Навык' }, burst: { en: 'Burst', ru: 'Взрыв' } }
const AURA_NAME: Record<Aura, Record<Lang, string>> = {
  none: { en: 'No aura', ru: 'Без ауры' }, pyro: { en: 'Pyro', ru: 'Пиро' }, hydro: { en: 'Hydro', ru: 'Гидро' }, electro: { en: 'Electro', ru: 'Электро' },
  cryo: { en: 'Cryo', ru: 'Крио' }, dendro: { en: 'Dendro', ru: 'Дендро' }, quicken: { en: 'Quicken', ru: 'Стимуляция' }, frozen: { en: 'Frozen', ru: 'Заморозка' },
  core: { en: 'Dendro Core', ru: 'Дендро-ядро' },
}
const STEP: Record<StepKey, Record<Lang, string>> = {
  flat: { en: 'flat DMG', ru: 'плоская прибавка' }, catalyze: { en: 'Aggravate / Spread', ru: 'Обострение / Разрастание' },
  dmgBonus: { en: 'DMG Bonus', ru: 'бонус урона' }, def: { en: 'enemy DEF', ru: 'защита врага' }, res: { en: 'enemy RES', ru: 'сопротивление врага' },
  amp: { en: 'Vaporize / Melt', ru: 'Пар / Таяние' }, lunarK: { en: 'Lunar multiplier', ru: 'лунный множитель' },
  reactBonus: { en: 'EM and reaction DMG Bonus', ru: 'МС и бонус урона реакции' }, baseBonus: { en: 'Base DMG Bonus', ru: 'бонус базового урона' },
  flatDirect: { en: 'flat DMG', ru: 'плоская прибавка' }, elevation: { en: 'Elevation', ru: 'Возвышение' },
  stellarMult: { en: 'Stellar multiplier', ru: 'звёздный множитель' }, reactMult: { en: 'reaction multiplier', ru: 'множитель реакции' },
}
/** steps shown as "1 + X%" */
const BONUS_STEPS = new Set<StepKey>(['dmgBonus', 'reactBonus', 'baseBonus', 'elevation', 'stellarMult'])

export function Alchemy({ lang }: { lang: Lang }) {
  const [st, setSt0] = useState<AlchemyState>(initial)
  // kept on this device, and in the address so the link can be shared (as the calculator's)
  useEffect(() => { saveAlchemy(st); history.replaceState(null, '', `#/alchemy?${encodeAlchemy(st)}`) }, [st])
  const [copied, setCopied] = useState(false)
  // the pictograms' legend: over the columns on a wide screen, folded under a button where it does not fit
  const [legendOpen, setLegendOpen] = useState(false)
  const [resetting, setResetting] = useState(false)
  const resetBackdrop = useBackdropClose(() => setResetting(false))
  const share = async () => { await navigator.clipboard.writeText(location.href); setCopied(true); setTimeout(() => setCopied(false), 1800) }
  const saved = useSavedChars()
  const res = useMemo(() => alchemy(st, lang), [st, lang])
  // what each row showed before the last change (or at the moment the player pinned it): the rows show the change
  const [base, setBase] = useState<Map<string, Vals> | null>(null)
  const [pinned, setPinned] = useState(false)
  // changes that follow each other within a moment (a slider dragged, a number typed digit by digit) are one action:
  // the numbers before the first of them stay the comparison
  const lastChange = useRef(0)
  const setSt = (next: AlchemyState) => {
    const now = performance.now()
    if (!pinned && now - lastChange.current > ACTION_GAP) setBase(valuesOf(res))
    lastChange.current = now
    setSt0(next)
  }
  const conds = useMemo(() => condRowsOf(res.ctx, lang), [res.ctx, lang])
  const narrow = useNarrow()
  const { lib, save: saveLib } = useLibrary()
  // the build finder for one hit row
  const [finding, setFinding] = useState<DamageRow | null>(null)
  const [open, setOpen] = useState<'char' | 'enemy' | null>(null)
  const [view, setView] = useState<'talents' | 'mods'>('talents')
  const [talent, setTalent] = useState<Talent>('skill')
  const [picking, setPicking] = useState<'main' | 'ally' | null>(null)
  // the damage list stays in view while the side columns scroll (switching a modifier far down shows its effect)
  const mainRef = useRef<HTMLElement>(null)
  useStickyBoth(mainRef)

  const c = getCharacter(st.main.key)
  const setMain = (m: MemberInput) => setSt({ ...st, main: m })
  const onCond = (key: string, v: number | boolean) => setSt({ ...st, conds: { ...st.conds, [key]: v } })
  const condValue = (r: (typeof conds)[number]) => st.conds[r.key] ?? r.dflt ?? false
  const setMod = (id: string, patch: Partial<Modifier>) => setSt({ ...st, mods: st.mods.map((m) => (m.id === id ? { ...m, ...patch } as Modifier : m)) })
  const newId = () => Math.random().toString(36).slice(2, 9)

  const placeMember = (m: MemberInput) => {
    if (picking === 'main') setSt({ ...st, main: m, conds: {} })
    else if (picking === 'ally') setSt({ ...st, mods: [...st.mods, { id: newId(), on: true, kind: 'char', member: m }] })
    setPicking(null)
  }

  const charCard = <CharCard lang={lang} st={st} res={res} conds={conds} condValue={condValue} onCond={onCond} onChange={setMain} onSwap={() => setPicking('main')} onCounts={(counts) => setSt({ ...st, counts })} />
  const enemyCard = <EnemyCard lang={lang} enemy={st.enemy} onChange={(enemy) => setSt({ ...st, enemy })} />
  const foe = galleryEnemy(st.enemy.kind)
  const mods = (
    <Mods lang={lang} st={st} res={res} conds={conds} condValue={condValue} onCond={onCond} setMod={setMod}
      add={(m) => setSt({ ...st, mods: [...st.mods, { ...m, id: newId() } as Modifier] })}
      remove={(id) => setSt({ ...st, mods: st.mods.filter((m) => m.id !== id) })}
      pickAlly={() => setPicking('ally')} />
  )

  return (
    <>
      <PageHead title={t(lang, 'Alchemy', 'Алхимия')} />
      <div className="alch-bar">
        <div className="alch-quick" role="group" aria-label={t(lang, 'Quick pick', 'Быстрый выбор')}>
          {saved.map((x) => {
            const xc = getCharacter(x.member.key)
            const on = JSON.stringify(x.member) === JSON.stringify(st.main)
            return (
              <span key={x.id} className={`alch-quick-item ${on ? 'on' : ''}`}>
                <button className="alch-quick-pick" title={x.name} aria-label={x.name} onClick={() => setMain(structuredClone(x.member))}>
                  <Tile src={imgUrl('c', x.member.key)} rarity={xc.rarity} size={44} />
                </button>
                <button className="x dark alch-quick-x" onClick={() => removeChar(x.id)} aria-label={`${tr(lang, 'remove')}: ${x.name}`} title={tr(lang, 'remove')} />
              </span>
            )
          })}
          <button className="small ghost on-dark" onClick={() => saveChar(`${c.name[lang]} C${st.main.constellation} · ${getWeapon(st.main.weapon.key).name[lang]}`, st.main)}
            title={t(lang, 'Keep this character with its setup for the quick pick', 'Запомнить этого персонажа с его настройками для быстрого выбора')}>
            + {t(lang, 'Quick pick', 'В быстрый выбор')}
          </button>
        </div>
        {/* what the rows' pictograms mean, in the free space over the columns (Max, 3 Dec 2026) */}
        <div className={`alch-legend-wrap ${legendOpen ? 'open' : ''}`}>
          <button className="small ghost on-dark alch-legend-toggle" aria-expanded={legendOpen} onClick={() => setLegendOpen(!legendOpen)}>{t(lang, 'Icons', 'Значки')} {legendOpen ? '▴' : '▾'}</button>
          <Legend lang={lang} rows={res.tabs[talent]} talent={talent} charKey={st.main.key} weaponType={c.weaponType} element={c.element} />
        </div>
        <span className="alch-bar-end">
        <button className="ghost on-dark alch-reset" onClick={() => setResetting(true)} title={t(lang, 'Reset everything to the start', 'Сбросить всё к началу')} aria-label={t(lang, 'Reset everything to the start', 'Сбросить всё к началу')}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z" fill="currentColor" /></svg>
        </button>
        <button className="ghost on-dark" onClick={share}>{copied ? tr(lang, 'copied') : tr(lang, 'share')}</button>
        </span>
      </div>
      <div className="alch">
        {narrow ? (
          // phones: the two sides as a pair of small namecards that stay at the top while the rows scroll; a tap opens
          // the full card in a sheet
          <div className="alch-duel">
            <button className={`duel-card char ele-${c.element}`} onClick={() => setOpen('char')} aria-label={c.name[lang]}
              style={{ '--bg': `url(${imgUrl('n', st.main.key)})` } as CSSProperties}>
              <span className="dc-face"><Tile src={imgUrl('c', st.main.key)} rarity={c.rarity} size={48} /></span>
              <span className="dc-info">
                <b>{c.name[lang]}</b>
                <small>{tr(lang, 'lv')} {st.main.level} · C{st.main.constellation}</small>
                <span className="dc-stats"><i><StatIcon stat="critRate_" size={12} />{fmtStat('critRate_', res.stats[0]?.critRate_ ?? 0, lang)}</i><i><StatIcon stat="critDMG_" size={12} />{fmtStat('critDMG_', res.stats[0]?.critDMG_ ?? 0, lang)}</i></span>
              </span>
            </button>
            <span className="duel-vs" aria-hidden="true">✦</span>
            <button className="duel-card foe" onClick={() => setOpen('enemy')} aria-label={foe ? looksOf(foe, st.enemy.variant ?? foe.primary).name[lang] : ''}>
              <span className="dc-face"><EnemyPortrait enemy={st.enemy} size={52} /></span>
              <span className="dc-info">
                <b>{foe ? looksOf(foe, st.enemy.variant ?? foe.primary).name[lang] : ''}</b>
                <small>{tr(lang, 'lv')} {st.enemy.level}</small>
                <span className="dc-stats"><i><GameElement element={c.element} size={13} />{Math.round(((st.enemy.resBy as Record<string, number> | undefined)?.[c.element] ?? st.enemy.res) * 100)}%</i></span>
              </span>
            </button>
          </div>
        ) : (
          <aside className="alch-left">{charCard}</aside>
        )}
        {narrow && open && (
          <Sheet onClose={() => setOpen(null)} className="alch-card-sheet" label={open === 'char' ? c.name[lang] : t(lang, 'Enemy', 'Противник')}>
            {open === 'char' ? charCard : enemyCard}
          </Sheet>
        )}

        <section className="panel alch-main" ref={mainRef}>
          {/* on a phone the modifiers are a tab of this panel; on a computer they have their own column beside it, so
              switching them shows the numbers change at once (Max, 3 Dec 2026) */}
          {narrow && (
            <div className="alch-views tabs page-tabs" role="tablist">
              <button role="tab" aria-selected={view === 'talents'} className={view === 'talents' ? 'on' : ''} onClick={() => setView('talents')}>{t(lang, 'Talents', 'Таланты')}</button>
              <button role="tab" aria-selected={view === 'mods'} className={view === 'mods' ? 'on' : ''} onClick={() => setView('mods')}>
                {t(lang, 'Modifiers', 'Модификаторы')}{st.mods.length > 0 && <small> {st.mods.filter((m) => m.on).length}/{st.mods.length}</small>}
              </button>
            </div>
          )}
          {!narrow || view === 'talents' ? (
            <div className="alch-talents">
              <div className="alch-talent-head">
              <div className="alch-talent-tabs" role="tablist">
                {TALENTS.map((tk) => (
                  <button key={tk} role="tab" aria-selected={talent === tk} className={`alch-talent ${talent === tk ? 'on' : ''}`} onClick={() => setTalent(tk)}
                    title={(c.talents[tk]?.name as Record<Lang, string> | undefined)?.[lang]}>
                    <TalentIcon char={st.main.key} cell={tk} weaponType={c.weaponType} size={30} element={c.element} />
                    <span className="long">{TALENT_NAME[tk][lang]}</span><span className="short">{TALENT_SHORT[tk][lang]}</span>
                  </button>
                ))}
              </div>
              </div>
              <div className="alch-auras" role="group" aria-label={t(lang, "Enemy's aura", 'Аура врага')}>
                {AURAS.map((a) => (
                  <button key={a} className={`alch-aura ${st.enemy.aura === a ? 'on' : ''}`} title={`${t(lang, 'Aura', 'Аура')}: ${AURA_NAME[a][lang]}`} aria-pressed={st.enemy.aura === a}
                    onClick={() => setSt({ ...st, enemy: { ...st.enemy, aura: a } })}>
                    {['pyro', 'hydro', 'electro', 'cryo', 'dendro'].includes(a) ? <GameElement element={a} size={24} /> : <span className="alch-aura-word">{a === 'none' ? '—' : AURA_NAME[a][lang]}</span>}
                  </button>
                ))}
                <button className={`small ghost alch-pin ${pinned ? 'on' : ''}`} aria-pressed={pinned}
                title={pinned ? t(lang, 'The arrows compare with the pinned numbers. Click to compare with the last change again', 'Стрелки сравнивают с закреплёнными числами. Нажми, чтобы снова сравнивать с прошлым изменением') : t(lang, 'The arrows show the last change. Pin these numbers to compare every later change with them', 'Стрелки показывают последнее изменение. Закрепи эти числа, чтобы сравнивать с ними все следующие')}
                onClick={() => { if (!pinned) setBase(valuesOf(res)); setPinned(!pinned) }}>
                {pinned ? t(lang, 'Unpin', 'Открепить') : t(lang, 'Pin for comparison', 'Закрепить для сравнения')}
              </button>
              </div>
              {/* the pictogram column is as wide as this tab's longest row of pictograms, so names start right after them */}
              <ul className="alch-rows" style={{ '--pics': `${picWidth(res.tabs[talent])}px` } as CSSProperties}>
                {res.tabs[talent].filter((r) => !isExtra(r)).map((r) => <Row key={`${r.kind}:${r.id}`} lang={lang} row={r} talent={talent} res={res} was={base?.get(rowKey(talent, r))} charKey={st.main.key} weaponType={c.weaponType} onFind={lib ? setFinding : undefined} />)}
                {!res.tabs[talent].length && <li className="alch-empty">—</li>}
                {res.absorbHidden[talent] > 0 && <li className="alch-empty alch-absorb-more">{t(lang, `${res.absorbHidden[talent]} more rows with an absorbed element`, `Ещё строк с поглощённым элементом: ${res.absorbHidden[talent]}`)}<AbsorbHint lang={lang} /></li>}
                {/* reactions and reaction-type damage (Lunar, Stellar) apart from the talent's own hits (Max, 3 Dec 2026) */}
                {res.tabs[talent].some(isExtra) && <li className="alch-extra-head" aria-hidden="true" />}
                {res.tabs[talent].filter(isExtra).map((r) => <Row key={`${r.kind}:${r.id}`} lang={lang} row={r} talent={talent} res={res} was={base?.get(rowKey(talent, r))} charKey={st.main.key} weaponType={c.weaponType} onFind={lib ? setFinding : undefined} />)}
              </ul>
            </div>
          ) : mods}
        </section>
        {!narrow && (
          <section className="panel alch-mods-col">
            <h3 className="alch-col-title">{t(lang, 'Modifiers', 'Модификаторы')}{st.mods.length > 0 && <small> {st.mods.filter((m) => m.on).length}/{st.mods.length}</small>}</h3>
            {mods}
          </section>
        )}
        {!narrow && <aside className="alch-right">{enemyCard}</aside>}
      </div>
      {finding && lib && (
        <OptimizerDialog lang={lang} member={0} lib={lib} saveLib={saveLib} onClose={() => setFinding(null)}
          fixed={{ ctx: partyOf(st).ctx, label: finding.label, rotation: { duration: 1, rotations: 1, active: 0, events: [{ t: 0, member: 0, hit: finding.id, reaction: finding.amp }] } }}
          onApply={(_, m) => setMain(m)} />
      )}
      {resetting && (
        <div className="picker-backdrop" {...resetBackdrop}>
          <div className="alch-confirm" role="alertdialog" aria-modal="true" aria-labelledby="alch-reset-q">
            <img className="alch-confirm-art" src={`${IMG}ui/chibi-raiden-back.webp`} alt="" width={200} height={200} />
            <h3 id="alch-reset-q">{t(lang, 'Reset everything?', 'Сбросить всё?')}</h3>
            {/* Max's wording, 3 Dec 2026 */}
            <p>{t(lang, 'Confirming resets the current settings to the defaults. If you don’t want to lose the current preset, use the “+ Quick pick” button first. Otherwise you’ll have to set everything up by hand again!', 'При подтверждении действия текущие настройки сбросятся до настроек по умолчанию. Если не хочется потерять текущий пресет — воспользуйтесь кнопкой «+ В быстрый выбор». В противном случае всё снова придётся настраивать руками!')}</p>
            <div className="alch-confirm-buttons">
              <button className="ghost" onClick={() => setResetting(false)} autoFocus>{t(lang, 'Cancel', 'Отмена')}</button>
              <button onClick={() => { setPinned(false); setSt(resetState()); setResetting(false) }}>{t(lang, 'Reset', 'Сбросить')}</button>
            </div>
          </div>
        </div>
      )}
      {picking && (
        <Picker lang={lang} taken={picking === 'main' ? [st.main.key] : [st.main.key, ...st.mods.flatMap((m) => (m.kind === 'char' ? [m.member.key] : []))]}
          onClose={() => setPicking(null)}
          onPick={(key) => placeMember(defaultMember(key))}
          onPickBuild={(b) => { const slot = lib && buildToMember(b, lib, defaultMember(b.charKey).weapon); if (slot) placeMember({ ...slot.member, buildId: b.id, buildRev: b.rev }) }}
          onPickLibChar={(ch) => {
            const d = defaultMember(siteKey(ch))
            placeMember({ ...d, level: ch.level, ...(ch.ascension < ascensionFor(ch.level) ? { ascended: false } : {}), constellation: ch.constellation, talents: { ...ch.talent } })
          }} />
      )}
    </>
  )
}

const WEAPON_TYPE: Record<string, Record<Lang, string>> = {
  sword: { en: 'Sword', ru: 'Одноручный меч' }, claymore: { en: 'Claymore', ru: 'Двуручный меч' }, polearm: { en: 'Polearm', ru: 'Древковое оружие' },
  catalyst: { en: 'Catalyst', ru: 'Катализатор' }, bow: { en: 'Bow', ru: 'Стрелковое оружие' },
}
const SHORT: Record<string, Record<Lang, string>> = {
  hp: { en: 'HP', ru: 'HP' }, atk: { en: 'ATK', ru: 'Сила атаки' }, def: { en: 'DEF', ru: 'Защита' }, eleMas: { en: 'EM', ru: 'Мастерство стихий' },
  critRate_: { en: 'CRIT Rate', ru: 'Шанс крит. попадания' }, critDMG_: { en: 'CRIT DMG', ru: 'Крит. урон' }, enerRech_: { en: 'Energy Recharge', ru: 'Восст. энергии' },
}

/** the character: an Atlas card with the calculator's controls under it, all open (Max, 3 Dec 2026) */
function CharCard({ lang, st, res, conds, condValue, onCond, onChange, onSwap, onCounts }: {
  lang: Lang; st: AlchemyState; res: ReturnType<typeof alchemy>; conds: ReturnType<typeof condRowsOf>
  condValue: (r: ReturnType<typeof condRowsOf>[number]) => number | boolean | string; onCond: (k: string, v: number | boolean) => void
  onChange: (m: MemberInput) => void; onSwap: () => void; onCounts: (c: AlchemyState['counts']) => void
}) {
  const m = st.main
  const c = getCharacter(m.key)
  const s = res.stats[0] ?? {}
  const moonsign = !!getKit(m.key)?.isMoonsign
  const hexerei = HEXEREI.has(m.key)
  const dmgKey = `${c.element}_dmg_`
  const shown = ['hp', 'atk', 'def', 'eleMas', 'critRate_', 'critDMG_', 'enerRech_', dmgKey]
  const tags = charTags(m.key)
  return (
    <article className={`acard ele ele-${c.element} alch-acard`}>
      <h2 className="acard-title">
        <span className="acard-title-icon"><GameElement element={c.element} size={26} /></span><span key={m.key} className={c.name[lang].length > 14 ? 'alch-long' : undefined}>{c.name[lang]}</span>
        <button className="small ghost on-dark alch-swap" onClick={onSwap}>{t(lang, 'Change', 'Сменить')}</button>
      </h2>
      <header className="acard-head char card">
        {(CARD_TONE[m.key] ?? THEME_TONE[m.key]) && <FadeImg key={`bg-${m.key}`} className="acard-bg" src={imgUrl('n', m.key)} />}
        <div className="acard-facts">
          <p className="acard-type">{WEAPON_TYPE[c.weaponType]?.[lang] ?? c.weaponType} · C{m.constellation}</p>
          {tags.length > 0 && <p className="acard-tags">{tags.map((g) => <span key={g.id} className="acard-tag" title={g.name[lang]}><img src={g.icon} alt="" width={26} height={26} /></span>)}</p>}
          <p className="acard-stars">{'★'.repeat(c.rarity)}</p>
        </div>
        <FadeImg key={`art-${m.key}`} className="acard-art portrait" src={imgUrl('cl', m.key)} />
      </header>
      <div className="acard-body alch-acard-body">
        <div className="acard-level">
          <span className="acard-lv">{tr(lang, 'lv')} {m.level}</span>
          <input type="range" min={1} max={100} value={m.level} aria-label={tr(lang, 'level')} onChange={(e) => onChange({ ...m, level: +e.target.value, ascended: undefined })} />
        </div>
        {/* the character's numbers with everything that applies here (gear, its own buffs, the modifiers) */}
        <dl className="statline alch-statline">
          {shown.map((k) => (
            <div key={k} title={STAT_LABEL[k]?.[lang]}><dt><StatIcon stat={k} size={14} /> {SHORT[k]?.[lang] ?? STAT_LABEL[k]?.[lang] ?? k}</dt><dd>{fmtStat(k, s[k] ?? 0, lang)}</dd></div>
          ))}
        </dl>
        <MemberCard lang={lang} index={0} m={m} party={[m]} stats={s} conds={conds} condValue={condValue}
          onChange={onChange} onCond={onCond} onRemove={onSwap} onSwap={onSwap} share={null} dmg={null} hits={[]} detail={false} weaponLevel />
        {(moonsign || hexerei) && (
          <div className="alch-counts">
            {moonsign && (
              <label><img src={tagIcon('Moon_Full')} alt="" width={18} height={18} />{t(lang, 'Moonsign', 'Лунное знамение')}
                <select value={Math.max(1, Math.min(2, st.counts.moonsign || 1))} onChange={(e) => onCounts({ ...st.counts, moonsign: +e.target.value })}>
                  <option value={1}>{t(lang, 'Nascent Gleam', 'Зарождающееся сияние')}</option>
                  <option value={2}>{t(lang, 'Ascendant Gleam', 'Высшее сияние')}</option>
                </select>
              </label>
            )}
            {hexerei && (
              <label><img src={tagIcon('Icon_Hexerei')} alt="" width={18} height={18} />{t(lang, 'Hexerei in the party', 'Ведьм в отряде')}
                <select value={Math.max(1, st.counts.hexerei || 1)} onChange={(e) => onCounts({ ...st.counts, hexerei: +e.target.value })}>
                  {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            )}
          </div>
        )}
      </div>
    </article>
  )
}

const RES_ELEMENTS: Element[] = ['pyro', 'hydro', 'anemo', 'electro', 'dendro', 'cryo', 'geo', 'physical']
const TIER_NAME: Record<string, Record<Lang, string>> = {
  common: { en: 'Common', ru: 'Обычный' }, elite: { en: 'Elite', ru: 'Элитный' }, boss: { en: 'Boss', ru: 'Босс' },
  weekly: { en: 'Weekly boss', ru: 'Еженедельный босс' }, quest: { en: 'Quest', ru: 'Квестовый' }, special: { en: 'Special', ru: 'Особый' },
}
const resClass = (v: number | 'immune') => (v === 'immune' ? 'imm' : v >= 0.5 ? 'hi' : v > 0.1 ? 'mid' : v < 0.1 ? 'lo' : '')
const dataStateOf = (e: GalleryEnemy) => Math.max(0, e.states?.findIndex((x) => x.data) ?? 0)

/** the enemy at a variant and RES state: the state's RES (the variant's where the entry has no states), its immunities */
function targetAt(enemy: AlchemyEnemy, e: GalleryEnemy, variant: number, state?: number): AlchemyEnemy {
  const base = asTarget({ level: enemy.level, res: 0.1 }, e, variant)
  const out: AlchemyEnemy = { ...enemy, ...base, kind: e.key, variant, state, aura: enemy.aura }
  const sr = state !== undefined ? e.states?.[state]?.res : undefined
  if (!sr) return out
  const imm = new Set<string>([...(e.immune ?? []), ...Object.entries(sr).filter(([, x]) => x === 'immune').map(([k]) => k)])
  const nums = Object.entries(sr).filter(([, x]) => typeof x === 'number') as [Element, number][]
  const vals = nums.map(([, x]) => x)
  const common = [...vals].sort((a, b) => vals.filter((x) => x === b).length - vals.filter((x) => x === a).length)[0] ?? 0.1
  const resBy = Object.fromEntries(nums.filter(([, x]) => x !== common)) as Partial<Record<Element, number>>
  return { ...out, res: common, resBy: Object.keys(resBy).length ? resBy : undefined, immune: imm.size ? ([...imm] as Element[]) : undefined }
}

function EnemyPortrait({ enemy, size }: { enemy: AlchemyEnemy; size: number }) {
  const e = galleryEnemy(enemy.kind)
  return <span className="tile r1 alch-enemy-face" style={{ width: size, height: size }}>{e && <img src={IMG + looksOf(e, enemy.variant ?? e.primary).img} alt="" draggable={false} />}</span>
}

/** the enemy: an Atlas enemy card with its phase and RES to pick or change (Max, 3 Dec 2026) */
function EnemyCard({ lang, enemy, onChange }: { lang: Lang; enemy: AlchemyEnemy; onChange: (e: AlchemyEnemy) => void }) {
  const e = galleryEnemy(enemy.kind) ?? galleryEnemy(DEFAULT_ENEMY)!
  const vi = enemy.variant ?? e.primary
  const si = enemy.state ?? (e.states?.length ? dataStateOf(e) : undefined)
  const look = looksOf(e, vi)
  const v = e.variants[vi] ?? e.variants[e.primary]
  const at = statsAt(v, enemy.level)
  const [editing, setEditing] = useState<Element | null>(null)
  const [picking, setPicking] = useState(false)
  const pick = (key: string, f?: EnemyForm) => {
    const g = galleryEnemy(key)
    setPicking(false)
    if (!g) return
    onChange(targetAt({ ...enemy, variant: undefined, state: undefined }, g, f?.variant ?? g.primary, f?.state ?? (g.states?.length ? dataStateOf(g) : undefined)))
  }
  // a form's variant brings its RES state, and the other way round (the Narwhal's Dark Shadow)
  const setVariant = (nv: number) => { const f = formAt(e.key, nv); onChange(targetAt(enemy, e, nv, f?.state ?? (formAt(e.key, vi) && e.states?.length ? dataStateOf(e) : si))) }
  const setState = (ns: number) => { const f = ENEMY_FORMS.find((x) => x.key === e.key && x.state === ns); onChange(targetAt(enemy, e, f ? f.variant : formAt(e.key, vi) ? e.primary : vi, ns)) }
  const resOf = (el: Element): number | 'immune' => (enemy.immune?.includes(el) ? 'immune' : enemy.resBy?.[el] ?? enemy.res)
  const setRes = (el: Element, x: number) => onChange({ ...enemy, resBy: { ...(enemy.resBy ?? {}), [el]: x }, immune: enemy.immune?.filter((i) => i !== el) })
  const card = ENEMY_THEME[e.key]?.[0]
  const tone = card ? (CARD_TONE[card] ?? THEME_TONE[card]) : undefined
  const stateName = (i: number) => { const x = e.states![i]; return `${x.table ? `${x.table[lang]}: ` : ''}${x.state[lang]}` }
  return (
    <article className={`acard enemy t-${e.tier ?? 'common'} ${tone ? 'toned' : ''} alch-acard`} style={tone ? ({ '--tone': tone } as CSSProperties) : undefined}>
      <h2 className="acard-title">
        <span key={look.imgLarge} className={look.name[lang].length > 18 ? 'alch-long' : undefined}>{look.name[lang]}</span>
        <button className="small ghost on-dark alch-swap" onClick={() => setPicking(true)}>{t(lang, 'Change', 'Сменить')}</button>
      </h2>
      {picking && <EnemyPicker lang={lang} current={e.key} onPick={pick} onClose={() => setPicking(false)} />}
      <header className={`acard-head enemy-head ${card ? 'card' : ''}`}>
        {card && <FadeImg key={card} className="acard-bg" src={`${IMG}n/${card}.webp`} />}
        <div className="acard-facts">
          <p className="acard-type">{look.form ? e.name[lang] : e.familyName[lang]}{e.tier && <> · {TIER_NAME[e.tier]?.[lang]}</>}</p>
          <dl className="acard-stats">
            <div><dt>HP</dt><dd>{fmtInt(at.hp, lang)}</dd></div>
            {at.atk !== undefined && <div><dt>{t(lang, 'ATK', 'Атака')}</dt><dd>{fmtInt(at.atk, lang)}</dd></div>}
            {at.def !== undefined && <div><dt>{t(lang, 'DEF', 'Защита')}</dt><dd>{fmtInt(at.def, lang)}</dd></div>}
          </dl>
        </div>
        <FadeImg key={look.imgLarge} className="enemy-portrait" src={IMG + look.imgLarge} />
      </header>
      <div className="acard-body alch-acard-body">
        <div className="acard-level">
          <span className="acard-lv">{tr(lang, 'lv')} {enemy.level}</span>
          <input type="range" min={1} max={110} value={enemy.level} aria-label={tr(lang, 'level')} onChange={(ev) => onChange({ ...enemy, level: +ev.target.value })} />
          {e.variants.length > 1 && (
            <select aria-label={t(lang, 'Variant', 'Вариант')} value={vi} onChange={(ev) => setVariant(+ev.target.value)}>
              {e.variants.map((x, i) => <option key={i} value={i}>{formAt(e.key, i)?.name[lang] ?? `${t(lang, 'Variant', 'Вариант')} ${i + 1}${i === e.primary ? t(lang, ' (open world)', ' (открытый мир)') : ''}${x.event ? t(lang, ' (event)', ' (событие)') : ''}`}</option>)}
            </select>
          )}
        </div>
        <section>
          <div className="enemy-res-head">
            <h3 className="csec">{t(lang, 'Resistances', 'Сопротивления')}</h3>
            {e.states && e.states.length > 1 && si !== undefined && (
              <select aria-label={t(lang, 'State', 'Состояние')} value={si} onChange={(ev) => setState(+ev.target.value)}>
                {e.states.map((_, i) => <option key={i} value={i}>{stateName(i)}</option>)}
              </select>
            )}
          </div>
          <div className="enemy-res alch-res">
            {RES_ELEMENTS.map((el) => {
              const r = resOf(el)
              return editing === el ? (
                <label key={el} className={`alch-res-edit ${resClass(r)}`}>
                  <GameElement element={el} size={22} />
                  <input type="number" autoFocus step={5} min={-100} max={300} defaultValue={r === 'immune' ? 100 : Math.round(r * 100)}
                    onBlur={() => setEditing(null)} onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === 'Escape') setEditing(null) }}
                    onChange={(ev) => { const x = +ev.target.value; if (ev.target.value !== '' && Number.isFinite(x)) setRes(el, x / 100) }} />
                </label>
              ) : (
                <button key={el} className={resClass(r)} title={`${ELE_WORD[el][lang]}: ${t(lang, 'click to change', 'нажми, чтобы изменить')}`} onClick={() => setEditing(el)}>
                  <GameElement element={el} size={22} />
                  <b>{r === 'immune' ? t(lang, 'immune', 'иммунитет') : `${Math.round(r * 100)}%`}</b>
                  <span className="res-bar"><i style={{ width: `${r === 'immune' ? 100 : Math.min(100, Math.max(3, r * 50))}%` }} /></span>
                </button>
              )
            })}
          </div>
        </section>
        <div className="alch-fields">
          <label>{t(lang, 'RES shred', 'Снижение сопротивления')}
            <span><input type="number" min={0} max={200} step={5} value={Math.round((enemy.resShred ?? 0) * 100)} onChange={(ev) => onChange({ ...enemy, resShred: Math.max(0, +ev.target.value || 0) / 100 })} />%</span></label>
          <label>{t(lang, 'DEF reduction', 'Снижение защиты')}
            <span><input type="number" min={0} max={90} step={5} value={Math.round((enemy.defShred ?? 0) * 100)} onChange={(ev) => onChange({ ...enemy, defShred: Math.min(90, Math.max(0, +ev.target.value || 0)) / 100 })} />%</span></label>
        </div>
        {(e.shields?.length || e.abilities?.length) ? (
          <ul className="enemy-tags">
            {e.shields?.map((x, i) => <li key={`s${i}`} className="shield"><GameElement element={x.element} size={16} /> {x.name ?? t(lang, 'Shield', 'Щит')}{x.gauge !== null && <small> {x.gauge}U</small>}</li>)}
            {e.abilities?.map((a, i) => <li key={`a${i}`}>{a[lang]}</li>)}
          </ul>
        ) : null}
      </div>
    </article>
  )
}

/** the (?) on a row an absorbable teammate would change: what to do, with the glossary's article on absorption */
function AbsorbHint({ lang }: { lang: Lang }) {
  const [open, setOpen] = useState(false)
  return (
    <span className="alch-absorb" onClick={(e) => e.stopPropagation()}>
      <button className="alch-q" aria-expanded={open} onClick={() => setOpen(!open)} title={t(lang, 'Elemental absorption', 'Поглощение элементов')}>?</button>
      {open && (
        <span className="alch-absorb-note">
          {lang === 'ru'
            ? <>Добавьте персонажа соответствующего типа, чтобы активировать <GlossLink id="elemental-absorption" lang={lang}>поглощение</GlossLink>.</>
            : <>Add a character of the matching element to activate <GlossLink id="elemental-absorption" lang={lang}>absorption</GlossLink>.</>}
        </span>
      )}
    </span>
  )
}

/** a row of the Extra part: a reaction (transformative, Lunar, a Crystallize shield) or reaction-type damage of a talent
 *  (Lunar and Stellar hits) */
const isExtra = (r: AlchemyRow) => r.kind === 'reaction' || r.kind === 'note' || (r.kind === 'shield' && r.emBonus !== undefined) || (r.kind === 'hit' && (r.parts?.family === 'lunar' || r.parts?.family === 'stellar'))

/** how wide the pictogram column must be for a tab's rows (30 px pictograms, 5 px apart) */
function picWidth(rows: AlchemyRow[]): number {
  const n = Math.max(1, ...rows.map((r) => (r.kind === 'hit' || r.kind === 'reaction' || r.kind === 'note' ? r.elements.length + picsOf(r).length : 1)))
  return n * 30 + (n - 1) * 5
}

/** a row across states: its talent, kind and id */
const rowKey = (talent: Talent, r: AlchemyRow) => `${talent}|${r.kind}|${r.id}`
/** the numbers a row shows: big (damage without a crit, a shield's HP, a heal's amount) and under it (the crit, the
 *  shield against its element); a change to either one is shown */
type Vals = [number, number, number]
const rowValues = (r: AlchemyRow): Vals =>
  r.kind === 'shield' ? [r.shield.hp, r.shield.same, r.shield.same] : r.kind === 'heal' ? [r.heal.amount, r.heal.amount, r.heal.amount] : r.kind === 'note' ? [0, 0, 0] : [r.plain, r.crit, r.avg]
function valuesOf(res: ReturnType<typeof alchemy>): Map<string, Vals> {
  const m = new Map<string, Vals>()
  for (const tk of TALENTS) for (const r of res.tabs[tk]) m.set(rowKey(tk, r), rowValues(r))
  return m
}

function ChangeLine({ lang, now, was, crit, label }: { lang: Lang; now: number; was: number; crit?: boolean; label?: string }) {
  const d = now - was
  if (Math.abs(d) < 0.5) return <span className="alch-change-line" />
  return (
    <span className={`alch-change-line delta ${d > 0 ? 'up' : 'down'} ${crit ? 'crit' : ''}`} title={`${fmtInt(was, lang)} → ${fmtInt(now, lang)}`}>
      {label && <small className="alch-change-what">{label}</small>}
      <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true"><path d={d > 0 ? 'M6 1 L11 7 H8 V11 H4 V7 H1 Z' : 'M6 11 L11 5 H8 V1 H4 V5 H1 Z'} fill="currentColor" /></svg>
      {d > 0 ? '+' : '−'}{fmtInt(Math.abs(d), lang)}
      {was ? <small>{d > 0 ? '+' : '−'}{(Math.abs(d / was) * 100).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: 1 })}%</small> : null}
    </span>
  )
}
/** how a row's numbers moved: an arrow, the change and its share (the calculator's compare style), the big number's on
 *  top and the crit's under it, each only when it moved; a change that moves neither (CRIT Rate) shows the average's */
function Change({ lang, now, was }: { lang: Lang; now: Vals; was?: Vals }) {
  if (!was) return <span className="alch-change" />
  const moved = (i: number) => Math.abs(now[i] - was[i]) >= 0.5
  return (
    <span className="alch-change">
      <ChangeLine lang={lang} now={now[0]} was={was[0]} />
      {now[1] !== now[0] || was[1] !== was[0] ? <ChangeLine lang={lang} now={now[1]} was={was[1]} crit /> : null}
      {!moved(0) && !moved(1) && moved(2) ? <ChangeLine lang={lang} now={now[2]} was={was[2]} crit label={lang === 'ru' ? 'средний' : 'average'} /> : null}
    </span>
  )
}

type Pic = 'normal' | 'charged' | 'plunging' | 'skill' | 'burst' | 'nightsoul' | 'lunar' | 'stellar' | 'pneuma' | 'ousia'
const PIC_NAME: Record<Pic, Record<Lang, string>> = {
  normal: { en: 'Normal Attack DMG', ru: 'Урон обычной атаки' }, charged: { en: 'Charged Attack DMG', ru: 'Урон заряженной атаки' },
  plunging: { en: 'Plunging Attack DMG', ru: 'Урон атаки в падении' }, skill: { en: 'Elemental Skill DMG', ru: 'Урон элементального навыка' },
  burst: { en: 'Elemental Burst DMG', ru: 'Урон взрыва стихии' }, nightsoul: { en: 'Nightsoul-aligned', ru: 'Ночной дух' },
  lunar: { en: 'Lunar DMG', ru: 'Лунный урон' }, stellar: { en: 'Stellar DMG', ru: 'Звёздный урон' }, pneuma: { en: 'Pneuma', ru: 'Пневма' }, ousia: { en: 'Ousia', ru: 'Усия' },
}
/** the letter on the Normal Attack icon that tells a Charged or Plunging Attack apart (the game has no icon for these) */
const MOVE_MARK: Partial<Record<Pic, Record<Lang, string>>> = { charged: { en: 'C', ru: 'З' }, plunging: { en: 'P', ru: 'П' } }

/** a row's labels as small pictograms: the DMG type it counts as, then Nightsoul, Lunar, Stellar and Arkhe */
function picsOf(row: AlchemyRow): Pic[] {
  if (row.kind !== 'hit') return []
  const out: Pic[] = []
  if (row.parts?.family === 'talent' && row.move && row.move !== 'other') out.push(row.move as Pic)
  if (row.nightsoul) out.push('nightsoul')
  if (row.lunar) out.push('lunar')
  if (row.stellar) out.push('stellar')
  for (const a of row.arkhe ?? []) out.push(a)
  return out
}
function PicIcon({ pic, lang, charKey, weaponType, element }: { pic: Pic; lang: Lang; charKey: string; weaponType: string; element?: string }) {
  const name = PIC_NAME[pic][lang]
  if (pic === 'normal' || pic === 'charged' || pic === 'plunging' || pic === 'skill' || pic === 'burst') {
    const cell = pic === 'skill' || pic === 'burst' ? pic : 'auto'
    return (
      <span className="alch-pic talent" title={name}>
        <TalentIcon char={charKey} cell={cell} weaponType={weaponType} size={28} element={element} />
        {MOVE_MARK[pic] && <b className="alch-pic-mark">{MOVE_MARK[pic]![lang]}</b>}
      </span>
    )
  }
  const icon = pic === 'nightsoul' ? 'Natlan' : pic === 'lunar' ? 'Moon_Full' : pic === 'stellar' ? 'Stellar' : pic === 'pneuma' ? 'Pneuma' : 'Ousia'
  return <span className="alch-pic tag" title={name}><img src={tagIcon(icon)} alt={name} width={20} height={20} /></span>
}
/** what the pictograms mean, over the columns */
function Legend({ lang, rows, talent, charKey, weaponType, element }: { lang: Lang; rows: AlchemyRow[]; talent: Talent; charKey: string; weaponType: string; element: string }) {
  void talent
  // every pictogram at once (Max: the strip has room for all); the ones in this tab stand out
  const used = new Set(rows.flatMap(picsOf))
  const order: Pic[] = ['normal', 'charged', 'plunging', 'skill', 'burst', 'nightsoul', 'lunar', 'stellar', 'pneuma', 'ousia']
  return (
    <span className="alch-legend">
      {order.map((p) => (
        <span key={p} className={`alch-legend-item ${used.has(p) ? 'used' : ''}`}><PicIcon pic={p} lang={lang} charKey={charKey} weaponType={weaponType} element={element} />{PIC_NAME[p][lang]}</span>
      ))}
    </span>
  )
}

const MOVE_WORD: Record<string, Record<Lang, string>> = {
  normal: { en: 'Normal Attack', ru: 'обычной атаки' }, charged: { en: 'Charged Attack', ru: 'заряженной атаки' }, plunging: { en: 'Plunging Attack', ru: 'атаки в падении' },
  skill: { en: 'Skill', ru: 'навыка' }, burst: { en: 'Burst', ru: 'взрыва стихии' },
}
const LUNAR_WORD: Record<string, Record<Lang, string>> = {
  lunarcharged: { en: 'Lunar-Charged', ru: 'Лунного заряда' }, lunarbloom: { en: 'Lunar-Bloom', ru: 'Лунной бутонизации' }, lunarcrystallize: { en: 'Lunar-Crystallize', ru: 'Лунного кристалла' },
}
/** a stat a buff gives, in words; undefined for keys with no plain name */
function givenName(k: string, lang: Lang): string | undefined {
  if (STAT_LABEL[k]) return STAT_LABEL[k][lang]
  if (k === 'dmg_') return t(lang, 'DMG Bonus', 'Бонус урона')
  let m = /^(\w+?)_(dmg_|baseDmg_|critRate_|critDMG_|dmgInc)$/.exec(k)
  if (m && LUNAR_WORD[m[1]]) {
    const w = LUNAR_WORD[m[1]][lang]
    return { dmg_: t(lang, `${w} DMG`, `урон ${w}`), baseDmg_: t(lang, `${w} Base DMG`, `базовый урон ${w}`), critRate_: t(lang, `${w} CRIT Rate`, `шанс крита ${w}`), critDMG_: t(lang, `${w} CRIT DMG`, `крит. урон ${w}`), dmgInc: t(lang, `${w} flat DMG`, `плоский урон ${w}`) }[m[2]]
  }
  if (m && MOVE_WORD[m[1]]) return { dmg_: t(lang, `${MOVE_WORD[m[1]].en} DMG`, `урон ${MOVE_WORD[m[1]].ru}`), critRate_: t(lang, `${MOVE_WORD[m[1]].en} CRIT Rate`, `шанс крита ${MOVE_WORD[m[1]].ru}`), critDMG_: t(lang, `${MOVE_WORD[m[1]].en} CRIT DMG`, `крит. урон ${MOVE_WORD[m[1]].ru}`), dmgInc: t(lang, `${MOVE_WORD[m[1]].en} flat DMG`, `плоский урон ${MOVE_WORD[m[1]].ru}`) }[m[2] as 'dmg_']
  m = /^(\w+)_enemyRes_$/.exec(k)
  if (m && ELE_WORD[m[1]]) return t(lang, `enemy ${ELE_WORD[m[1]].en} RES`, `сопр. врага ${ELE_WORD[m[1]].ru}`)
  if (k === 'enemyDefRed_') return t(lang, 'enemy DEF reduction', 'снижение защиты врага')
  return undefined
}
function givenLine(given: Record<string, number>, lang: Lang): string {
  return Object.entries(given).flatMap(([k, v]) => { const n = givenName(k, lang); return n ? [`${n} ${v > 0 ? '+' : ''}${fmtStat(k, v, lang)}`] : [] }).slice(0, 4).join(', ')
}

function Row({ lang, row, talent, res, was, charKey, weaponType, onFind }: { lang: Lang; row: AlchemyRow; talent: Talent; res: ReturnType<typeof alchemy>; was?: Vals; charKey: string; weaponType: string; onFind?: (row: DamageRow) => void }) {
  const [open, setOpen] = useState(false)
  void talent
  const change = <Change lang={lang} now={rowValues(row)} was={was} />
  if (row.kind === 'shield') {
    const s = row.shield
    const geo = row.element === 'geo'
    return (
      <li className={`alch-row shield ${open ? 'open' : ''}`} onClick={() => setOpen(!open)}>
        <span className="alch-pics"><span className="alch-pic ele"><GameElement element={row.element} size={26} /></span></span>
        <div className="alch-row-label">{row.label}</div>
        {change}
        <div className="alch-row-num">
          <b>{fmtInt(s.hp, lang)}</b>
          <small>{s.strength !== 1 && <>{t(lang, 'with Shield Strength', 'с прочностью щита')} {fmtInt(s.hp * s.strength, lang)} · </>}
            {geo ? t(lang, 'vs any DMG ×1.5', 'против любого урона ×1,5') : `${t(lang, 'vs', 'против')} ${ELE_WORD[row.element][lang]} ×2,5`}: {fmtInt(s.same, lang)}</small>
        </div>
        {open && (
          <ol className="alch-formula">
            {row.emBonus !== undefined ? <li>{t(lang, 'Level base', 'База по уровню')} {num(row.flat, lang, 2)}</li> : <Terms lang={lang} terms={row.terms} flat={row.flat} />}
            {row.emBonus !== undefined && <li>× (1 + {pct(row.emBonus, lang)} {t(lang, 'EM', 'МС')}{s.strength - 1 - row.emBonus > 1e-9 ? ` + ${pct(s.strength - 1 - row.emBonus, lang)} ${t(lang, 'Shield Strength', 'прочность щита')}` : ''})</li>}
            {row.mult !== undefined && row.mult !== 1 && <li>× {num(row.mult, lang, 2)} {t(lang, 'Hold', 'удержание')}</li>}
            {row.emBonus === undefined && s.strength !== 1 && <li>× (1 + {pct(s.strength - 1, lang)}) {t(lang, 'Shield Strength', 'прочность щита')}</li>}
            <li>× {geo ? '1,5' : '2,5'} {geo ? t(lang, 'Geo shield, any DMG', 'гео щит, любой урон') : t(lang, 'its own element', 'свой элемент')} = <b>{fmtInt(s.same, lang)}</b></li>
            {!geo && <li>{t(lang, 'other DMG', 'другой урон')} = <b>{fmtInt(s.other, lang)}</b></li>}
          </ol>
        )}
      </li>
    )
  }
  if (row.kind === 'heal') {
    const h = row.heal
    return (
      <li className={`alch-row heal ${open ? 'open' : ''}`} onClick={() => setOpen(!open)}>
        <span className="alch-pics"><span className="alch-pic ele"><img className="status-icon" src={imgUrl('ui', 'Item_Recovery_HpAdd')} alt="" width={26} height={26} /></span></span>
        <div className="alch-row-label">{row.label}</div>
        {change}
        <div className="alch-row-num">
          <b>{fmtInt(h.amount, lang)}</b>
          {h.bonus !== 1 && <small>{t(lang, 'Healing Bonus', 'бонус лечения')} +{pct(h.bonus - 1, lang)}</small>}
        </div>
        {open && (
          <ol className="alch-formula">
            <Terms lang={lang} terms={row.terms} flat={row.flat} />
            {h.bonus !== 1 && <li>× (1 + {pct(h.bonus - 1, lang)}) {t(lang, 'Healing Bonus and Incoming Healing Bonus', 'бонус лечения и входящего лечения')}</li>}
            <li>= <b>{fmtInt(h.amount, lang)}</b></li>
          </ol>
        )}
      </li>
    )
  }
  if (row.kind === 'note') {
    return (
      <li className="alch-row note">
        <span className="alch-pics">{row.elements.map((el, i) => <span key={i} className="alch-pic ele" title={ELE_WORD[el]?.[lang]}><ElementIcon element={el} size={24} /></span>)}</span>
        <div className="alch-row-label"><GlossLink id="stellar-conduct" lang={lang}>{row.label}</GlossLink></div>
        <div className="alch-row-num"><small>{row.note}</small></div>
      </li>
    )
  }
  const canCrit = row.crit > row.plain + 1e-9
  return (
    <li className={`alch-row ${row.kind} ${open ? 'open' : ''}`} onClick={() => setOpen(!open)}>
      <span className="alch-pics">
        {row.elements.map((el, i) => <span key={i} className="alch-pic ele" title={ELE_WORD[el]?.[lang]}><ElementIcon element={el} size={24} /></span>)}
        {picsOf(row).map((p) => <PicIcon key={p} pic={p} lang={lang} charKey={charKey} weaponType={weaponType} element={getCharacter(charKey).element} />)}
      </span>
      <div className="alch-row-label">{row.label}{row.absorb && <AbsorbHint lang={lang} />}</div>
      {change}
      <div className="alch-row-num">
        <b>{fmtInt(row.plain, lang)}</b>
        {canCrit && <small className="alch-crit" title={t(lang, 'With a crit, and how much the crit adds', 'С критом и на сколько крит увеличивает урон')}><StatIcon stat="critDMG_" size={13} /> {fmtInt(row.crit, lang)} <span className="alch-gain">+{fmtInt(row.crit - row.plain, lang)}</span></small>}
      </div>
      {open && <Formula lang={lang} row={row} res={res} />}
      {open && onFind && row.kind === 'hit' && (
        <button className="small ghost alch-find" onClick={(e) => { e.stopPropagation(); onFind(row) }}>{t(lang, 'Find a build for this hit', 'Подобрать под этот удар')}</button>
      )}
    </li>
  )
}

function Terms({ lang, terms, flat }: { lang: Lang; terms: { stat: string; mv: number; value: number }[]; flat: number }) {
  return (
    <li>{terms.map((x, i) => <span key={i}>{i > 0 && ' + '}{STAT_LABEL[x.stat]?.[lang] ?? x.stat} {fmtInt(x.value, lang)} × {pct(x.mv, lang, 2)}</span>)}
      {flat ? `${terms.length ? ' + ' : ''}${num(flat, lang, 1)}` : ''}</li>
  )
}

function Formula({ lang, row, res }: { lang: Lang; row: DamageRow; res: ReturnType<typeof alchemy> }) {
  if (row.contributions) {
    const sorted = [...row.contributions].sort((a, b) => b.part.plain - a.part.plain)
    const w = [0.6, 0.3, 0.05, 0.05]
    return (
      <ol className="alch-formula">
        {row.mult !== undefined && <li>{t(lang, 'Reaction multiplier', 'Коэффициент реакции')} {num(row.mult, lang, 2)}</li>}
        {sorted.map((q, i) => (
          <li key={q.member}>{getCharacter(q.key).name[lang]}: {fmtInt(q.part.plain, lang)} ({t(lang, 'crit', 'крит')} {pct(q.part.cr, lang)} / {pct(q.part.cd, lang)}) × {num(w[i] ?? 0, lang, 2)}</li>
        ))}
        <li>= <b>{fmtInt(row.plain, lang)}</b> {t(lang, 'without crits', 'без критов')} · {t(lang, 'all crit', 'все с критом')} {fmtInt(row.crit, lang)} · {t(lang, 'average', 'средний')} {fmtInt(row.avg, lang)}</li>
      </ol>
    )
  }
  const p = row.parts!
  const steps = p.steps.filter((s) => (s.op === '+' ? Math.abs(s.v) > 1e-9 : Math.abs(s.v - 1) > 1e-9))
  void res
  return (
    <ol className="alch-formula">
      {row.terms ? <Terms lang={lang} terms={row.terms} flat={0} />
        : <li>{p.family === 'transformative' ? t(lang, 'Level multiplier', 'Множитель уровня') : t(lang, 'Scaled part', 'Масштабируемая часть')} {num(p.scaled, lang, 2)}</li>}
      {row.mult !== undefined && Math.abs(row.mult - 1) > 1e-9 && <li>× {num(row.mult, lang)} {t(lang, 'special multiplier', 'особый множитель')}</li>}
      {steps.map((s, i) => (
        <li key={i}>{s.op === '+' ? `+ ${num(s.v, lang, 1)}` : BONUS_STEPS.has(s.k) ? `× (1 + ${pct(s.v - 1, lang)})` : `× ${num(s.v, lang)}`} {s.k === 'amp' && row.amp ? tr2(row.amp, lang) : STEP[s.k][lang]}</li>
      ))}
      <li>= <b>{fmtInt(p.plain, lang)}</b> {t(lang, 'without crit', 'без крита')}</li>
      {p.crit > p.plain && <li>× (1 + {pct(p.cd, lang)}) = <b>{fmtInt(p.crit, lang)}</b> {t(lang, 'crit', 'с критом')} · {t(lang, 'CRIT Rate', 'шанс')} {pct(p.cr, lang)} · {t(lang, 'average', 'средний')} {fmtInt(p.avg, lang)}</li>}
    </ol>
  )
}
const tr2 = (a: string, lang: Lang) => ({ vaporize: { en: 'Vaporize', ru: 'Пар' }, melt: { en: 'Melt', ru: 'Таяние' }, aggravate: { en: 'Aggravate', ru: 'Обострение' }, spread: { en: 'Spread', ru: 'Разрастание' } } as Record<string, Record<Lang, string>>)[a]?.[lang] ?? a

function Mods({ lang, st, res, conds, condValue, onCond, setMod, add, remove, pickAlly }: {
  lang: Lang; st: AlchemyState; res: ReturnType<typeof alchemy>; conds: ReturnType<typeof condRowsOf>
  condValue: (r: ReturnType<typeof condRowsOf>[number]) => number | boolean | string; onCond: (k: string, v: number | boolean) => void
  setMod: (id: string, patch: Partial<Modifier>) => void; add: (m: NewMod) => void; remove: (id: string) => void; pickAlly: () => void
}) {
  const [open, setOpen] = useState<string | null>(null)
  const setOptions = useMemo(() => Object.entries(sets).filter(([, s]) => s.rarities.includes(5) || s.rarities.includes(4))
    .sort(([, a], [, b]) => a.name[lang].localeCompare(b.name[lang], lang))
    .map(([k, s]) => ({ key: k, label: s.name[lang], icon: <span className="tile r5" style={{ width: 40, height: 40 }}><ArtifactIcon set={k} size={40} /></span> })), [lang])
  const weaponOptions = useMemo(() => Object.values(weapons).sort((a, b) => b.rarity - a.rarity || a.name[lang].localeCompare(b.name[lang], lang))
    .map((w) => ({ key: w.key, label: w.name[lang], rarity: w.rarity, icon: <Tile src={imgUrl('w', w.key)} rarity={w.rarity} size={40} /> })), [lang])
  const teamConds = conds.filter((r) => r.owner === -1)
  return (
    <div className="alch-mods">
      <div className="alch-add">
        <span className="alch-add-title">{t(lang, 'Add a modifier', 'Добавить модификатор')}</span>
        <button className="small ghost" onClick={pickAlly}>+ {t(lang, 'Character', 'Персонаж')}</button>
        <IconSelect label={t(lang, 'Artifacts', 'Артефакты')} searchPlaceholder={tr(lang, 'search')} value="" empty={`+ ${t(lang, 'Artifacts', 'Артефакты')}`}
          options={setOptions} onChange={(k) => k && add({ on: true, kind: 'set', set: k, pieces: (sets[k]?.setNum ?? [4]).includes(4) ? 4 : 2 })} minWidth={300} />
        <IconSelect label={t(lang, 'Weapon', 'Оружие')} searchPlaceholder={tr(lang, 'search')} value="" empty={`+ ${t(lang, 'Weapon', 'Оружие')}`}
          options={weaponOptions} onChange={(k) => k && add({ on: true, kind: 'weapon', weapon: { key: k, level: 90, refinement: (weapons[k]?.rarity ?? 5) <= 4 ? 5 : 1 } })} minWidth={300} />
      </div>
      <div className="alch-mod-list">
        {st.mods.map((m) => {
          const i = res.modOf.indexOf(m.id)
          const given = i >= 0 ? res.given[i] ?? {} : {}
          const myConds = i >= 0 ? conds.filter((r) => r.owner === i) : []
          const isOpen = open === m.id
          const name = m.kind === 'char' ? getCharacter(m.member.key).name[lang] : m.kind === 'set' ? sets[m.set]?.name[lang] : getWeapon(m.weapon.key).name[lang]
          const icon = m.kind === 'char' ? <Tile src={imgUrl('c', m.member.key)} rarity={getCharacter(m.member.key).rarity} size={44} />
            : m.kind === 'set' ? <span className="tile r5" style={{ width: 44, height: 44 }}><ArtifactIcon set={m.set} size={44} /></span>
              : <Tile src={imgUrl('w', m.weapon.key)} rarity={weapons[m.weapon.key]?.rarity ?? 4} size={44} />
          return (
            <section key={m.id} className={`alch-mod ${m.on ? 'on' : 'off'} ${isOpen ? 'open' : ''}`}>
              <div className="alch-mod-head">
                <label className="alch-switch" title={m.on ? t(lang, 'On', 'Включён') : t(lang, 'Off', 'Выключен')}>
                  <input type="checkbox" checked={m.on} onChange={(e) => setMod(m.id, { on: e.target.checked })} />
                </label>
                {icon}
                <div className="alch-mod-id">
                  <b>{name}</b>
                  <small>{m.kind === 'set' ? `${m.pieces} ${t(lang, 'pc', 'шт.')}` : m.kind === 'weapon' ? `R${m.weapon.refinement}` : `C${m.member.constellation}`}
                    {givenLine(given, lang) && ` · ${givenLine(given, lang)}`}</small>
                </div>
                <button className="alch-chev" onClick={() => setOpen(isOpen ? null : m.id)} aria-expanded={isOpen} aria-label={isOpen ? t(lang, 'Collapse', 'Свернуть') : t(lang, 'Expand', 'Развернуть')}>{isOpen ? '▴' : '▾'}</button>
                <button className="x dark" onClick={() => remove(m.id)} aria-label={tr(lang, 'remove')} title={tr(lang, 'remove')}>✕</button>
              </div>
              {isOpen && (
                <div className="alch-mod-body">
                  {m.kind === 'char' ? (
                    <MemberCard lang={lang} index={i < 0 ? 99 : i} m={m.member} party={res.ctx.members.filter((x) => !x.ghost)} stats={i >= 0 ? res.stats[i] ?? {} : {}} conds={conds} condValue={condValue}
                      onChange={(member) => setMod(m.id, { member } as Partial<Modifier>)} onCond={onCond} onRemove={() => remove(m.id)} onSwap={() => {}} share={null} dmg={null} hits={[]} detail={false} />
                  ) : (
                    <>
                      {m.kind === 'set' ? (
                        <label className="alch-inline">{t(lang, 'Pieces', 'Комплект')}
                          <select value={m.pieces} onChange={(e) => setMod(m.id, { pieces: +e.target.value as 2 | 4 })}>
                            {(sets[m.set]?.setNum ?? [2, 4]).filter((n) => n === 2 || n === 4).map((n) => <option key={n} value={n}>{n}</option>)}
                          </select></label>
                      ) : (
                        <label className="alch-inline">{tr(lang, 'refinement')}
                          <select value={m.weapon.refinement} onChange={(e) => setMod(m.id, { weapon: { ...m.weapon, refinement: +e.target.value } } as Partial<Modifier>)}>
                            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>R{n}</option>)}
                          </select></label>
                      )}
                      {myConds.length > 0 ? <div className="conds">{myConds.map((r) => <CondControl key={r.key} lang={lang} row={r} value={condValue(r)} onCond={onCond} />)}</div>
                        : !Object.keys(given).length && <p className="alch-res-note">{t(lang, 'Gives the character nothing here', 'Персонажу здесь ничего не даёт')}</p>}
                    </>
                  )}
                </div>
              )}
            </section>
          )
        })}
      </div>
      {teamConds.length > 0 && (
        <div className="conds alch-team-conds">{teamConds.map((r) => <CondControl key={r.key} lang={lang} row={r} value={condValue(r)} onCond={onCond} />)}</div>
      )}
    </div>
  )
}
