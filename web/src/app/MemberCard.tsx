import { useState, type CSSProperties } from 'react'
import type { Lang, MemberInput, Stats, SubKey } from '../core/engine/types'
import { getCharacter, getKit } from '../core/engine/registry'
import { KQMS_SUB, liquidCap, SUB_KEYS } from '../core/engine/kqms'
import { recFor } from '../core/recs'
import { KITS } from '../core/kits'
import weaponsJson from '../data/weapons.json'
import setsJson from '../data/artifactSets.json'
import { fmtInt, fmtShort, fmtStat, STAT_LABEL, tr } from './i18n'
import { weaponsFor } from './state'
import type { CondRow, HitRow } from './calc'
import { ArtifactIcon, ElementIcon, GameElement, imgUrl, StatIcon, StatusIcon, statusIconFor, TalentIcon, Tile, type TalentCell } from './icons'
import { IconSelect } from './IconSelect'
import { Fold } from './Fold'
import { useKqmGuide } from './kqmGuide'
import { KQM_SAYS, kqmTagLine } from './kqmTags'
import { MinePanel, ModeSwitch, ScreenInputs } from './ScreenStats'
import { modeOf, screenOf, withScreen } from '../core/engine/screen'
import { ATK_SPD_CAP } from '../core/engine/atkSpd'

const weapons = weaponsJson as unknown as Record<string, { name: Record<string, string>; rarity: number }>
const sets = setsJson as unknown as Record<string, { name: Record<string, string>; rarities: number[]; setNum: number[] }>

const SANDS = ['hp_', 'atk_', 'def_', 'eleMas', 'enerRech_']
const GOBLET = ['hp_', 'atk_', 'def_', 'eleMas', 'geo_dmg_', 'hydro_dmg_', 'pyro_dmg_', 'electro_dmg_', 'cryo_dmg_', 'anemo_dmg_', 'dendro_dmg_', 'physical_dmg_']
const CIRCLET = ['critRate_', 'critDMG_', 'hp_', 'atk_', 'def_', 'eleMas', 'heal_']
/** short names where the full one does not fit a column */
const SHORT: Record<string, Record<Lang, string>> = {
  eleMas: { en: 'EM', ru: 'МС' }, enerRech_: { en: 'ER', ru: 'ВЭ' }, heal_: { en: 'Healing', ru: 'Лечение' },
}
const short = (k: string, lang: Lang) => SHORT[k]?.[lang] ?? STAT_LABEL[k]?.[lang] ?? k
const SHOWN_STATS = ['hp', 'atk', 'def', 'eleMas', 'critRate_', 'critDMG_', 'enerRech_']

/** which icon stands for a buff's source: a gear item, a constellation, a passive or a talent (read from its id and label) */
function condSource(row: CondRow, m: MemberInput): { weapon: string } | { set: string } | { cell: TalentCell } | null {
  const id = row.key.slice(row.key.indexOf('.') + 1)
  const item = id.split('.')[0]
  if (id.includes('.') && weapons[item]) return { weapon: item }
  if (id.includes('.') && sets[item]) return { set: item }
  // the kit's own buff that declares this condition says where it comes from: a constellation or an ascension passive
  const buff = getKit(m.key)?.buffs?.find((b) => b.cond?.id === id || b.conds?.some((x) => x.id === id))
  if (buff?.minConst) return { cell: `constellation${Math.min(6, buff.minConst)}` as TalentCell }
  if (buff?.minAsc) return { cell: buff.minAsc >= 4 ? 'passive2' : 'passive1' }
  const bid = buff?.id ?? ''
  if (/^c[1-6](?![0-9])/.test(bid)) return { cell: `constellation${bid[1]}` as TalentCell }
  if (/^a1(?![0-9])/.test(bid)) return { cell: 'passive1' }
  if (/^a4(?![0-9])/.test(bid)) return { cell: 'passive2' }
  if (/burst/i.test(bid)) return { cell: 'burst' }
  if (/skill/i.test(bid)) return { cell: 'skill' }
  const c = /^C([1-6])\b/.exec(row.label) ?? /^c([1-6])(?![0-9])/.exec(id)
  if (c) return { cell: `constellation${c[1]}` as TalentCell }
  const a = /^A([14])\b/.exec(row.label) ?? /^a([14])(?![0-9])/.exec(id)
  if (a) return { cell: a[1] === '1' ? 'passive1' : 'passive2' }
  if (/burst/i.test(id)) return { cell: 'burst' }
  if (/skill/i.test(id)) return { cell: 'skill' }
  // handmade gear passives carry no item in their id: the label starts with the item's name
  if (row.label.startsWith(weapons[m.weapon.key]?.name.en) || row.label.startsWith(weapons[m.weapon.key]?.name.ru)) return { weapon: m.weapon.key }
  return null
}

export function CondIcon({ row, m }: { row: CondRow; m?: MemberInput }) {
  // team effects (resonances and the like): the game's status icon that fits the effect
  if (!m) return <span className="cond-icon status"><StatusIcon name={statusIconFor(row.label)} size={20} /></span>
  const s = condSource(row, m)
  const c = getCharacter(m.key)
  if (s && 'weapon' in s) return <Tile className="cond-icon" src={imgUrl('w', s.weapon)} rarity={weapons[s.weapon].rarity} size={24} />
  if (s && 'set' in s) return <span className="cond-icon set"><ArtifactIcon set={s.set} size={24} /></span>
  if (s) return <TalentIcon char={m.key} cell={s.cell} size={24} element={c.element} />
  return <span className="cond-icon status"><StatusIcon name={statusIconFor(row.label, c.element)} size={20} /></span>
}

export function MemberCard({ lang, index, m, party, stats, conds, condValue, onChange, onCond, onRemove, onSwap, share, dmg, hits, rank, rankGcsim, detail, onAlchemy, onOptimize, weaponLevel, consGap }: {
  /** the preset's rotation covers this member's constellation only in part: the mark by the constellation (its words) */
  consGap?: string
  /** open the secondary sections (the hit list) */
  detail: boolean
  lang: Lang
  index: number
  m: MemberInput
  /** the whole team (a Stats slot read in its team counts the resonance) */
  party: MemberInput[]
  stats: Stats
  conds: CondRow[]
  condValue: (r: CondRow) => number | boolean | string | undefined
  onChange: (m: MemberInput) => void
  onCond: (key: string, v: number | boolean) => void
  onRemove: () => void
  onSwap: () => void
  /** share of the rotation's damage and the damage itself, when a rotation is simulated */
  share: number | null
  dmg: number | null
  hits: HitRow[]
  /** this engine's damage with each of the given weapons on this member */
  rank?: (keys: string[]) => { kind: 'rotation' | 'hits'; rows: { key: string; v: number }[] }
  /** the same in gcsim (the team's script), when gcsim has every member */
  rankGcsim?: (keys: string[]) => Promise<{ key: string; v: number; lacks?: boolean }[]>
  /** open this character in Alchemy (the single-hit section), the rest of the team as its modifiers */
  onAlchemy?: () => void
  /** opens the build finder for this member */
  onOptimize?: () => void
  /** a level slider under the weapon (Alchemy; the calculator keeps its weapons at 90) */
  weaponLevel?: boolean
}) {
  const c = getCharacter(m.key)
  const rec = recFor(m.key)
  const mode = modeOf(m)
  // a Stats slot with typed numbers keeps its artifacts through a gear or level change (the numbers follow, as in the
  // game); the numbers from before stay on offer ("keep my numbers") until the next change
  const [keep, setKeep] = useState<Record<string, number | undefined> | null>(null)
  const set = (patch: Partial<MemberInput>) => {
    if (mode === 'screen' && m.screenLocked && ['weapon', 'level', 'ascended', 'constellation', 'artifacts'].some((k) => k in patch)) setKeep((prev) => prev ?? screenOf(m, party))
    onChange({ ...m, ...patch })
  }
  const art = m.artifacts
  const setArt = (patch: Partial<MemberInput['artifacts']>) => set({ artifacts: { ...art, ...patch } })
  const setKey = Object.keys(art.sets)[0] ?? ''
  const fourPc = Object.entries(sets).filter(([, s]) => s.setNum.includes(4) && s.rarities.includes(5)).map(([k]) => k)
  const setOrder = [...rec.sets.filter((k) => sets[k]), ...fourPc.filter((k) => !rec.sets.includes(k)).sort((a, b) => sets[a].name[lang].localeCompare(sets[b].name[lang], lang))]
  const weaponOrder = weaponsFor(c.weaponType, rec.weapons)
  const liquidUsed = SUB_KEYS.reduce((a, k) => a + (art.liquid[k] ?? 0), 0)
  const myConds = conds.filter((r) => r.owner === index)
  const recTag = tr(lang, 'recommended')
  const maxHit = Math.max(1, ...hits.map((h) => h.avg))

  return (
    <section className={`member ele-${c.element}`} aria-label={c.name[lang]}>
      <header className="member-head" style={{ backgroundImage: `linear-gradient(90deg, rgba(24,19,46,.94) 0%, rgba(24,19,46,.7) 55%, rgba(24,19,46,.3) 100%), url(${imgUrl('n', m.key)})` }}>
        <button className="face" onClick={onSwap} title={tr(lang, 'swap')} aria-label={`${tr(lang, 'swap')}: ${c.name[lang]}`}>
          <Tile src={imgUrl('c', m.key)} rarity={c.rarity} size={76} />
          <span className="face-ele"><GameElement element={c.element} size={22} /></span>
        </button>
        <div className="member-id">
          <h3>{c.name[lang]}</h3>
          <div className="member-sub">
            <span className={`stars r${c.rarity}`}>{'★'.repeat(c.rarity)}</span>
            {!KITS[m.key] && <span className="hint" title={tr(lang, 'noKit')}>?</span>}
          </div>
          {share !== null && dmg !== null && (
            <div className="member-share" title={tr(lang, 'shareOfTeam')}>
              <b>{(share * 100).toFixed(1)}%</b>
              <span>{fmtShort(dmg, lang)}</span>
            </div>
          )}
        </div>
        <div className="member-head-tools">
          <button className="x" onClick={onRemove} aria-label={`${tr(lang, 'remove')}: ${c.name[lang]}`} title={tr(lang, 'remove')}>✕</button>
          {onOptimize && (
            <button className="x to-alchemy to-optimizer" onClick={onOptimize} title={lang === 'ru' ? 'Подобрать сборку' : 'Find a build'} aria-label={lang === 'ru' ? `Подобрать сборку: ${c.name[lang]}` : `Find a build: ${c.name[lang]}`}>
              <span className="opt-mark" style={{ '--mark': `url(${imgUrl('ui', 'Slot_flower')})` } as CSSProperties} />
            </button>
          )}
          {onAlchemy && (
            <button className="x to-alchemy" onClick={onAlchemy} title={lang === 'ru' ? 'Открыть в Алхимии' : 'Open in Alchemy'} aria-label={lang === 'ru' ? `Открыть в Алхимии: ${c.name[lang]}` : `Open in Alchemy: ${c.name[lang]}`}>
              <span className="alchemy-mark" style={{ '--mark': `url(${imgUrl('ui', 'Alchemy')})` } as CSSProperties} />
            </button>
          )}
        </div>
        {share !== null && <span className="share-bar"><span style={{ width: `${share * 100}%` }} /></span>}
      </header>

      <div className="member-body">
        <div className="levels">
          {/* 80/90 is level 80 ascended (the default), 80/80 before the last ascension: base stats and A4 passives differ */}
          <select aria-label={tr(lang, 'level')} title={tr(lang, 'level')} value={m.level < 90 && m.ascended === false ? `${m.level}/${m.level}` : String(m.level)}
            onChange={(e) => { const [l, cap] = e.target.value.split('/'); set({ level: +l, ascended: cap ? false : undefined }) }}>
            {['90', '95', '100', '80', '80/80'].map((v) => <option key={v} value={v}>{tr(lang, 'lv')} {v === '80' ? '80/90' : v}</option>)}
          </select>
          <select aria-label={tr(lang, 'constellation')} title={tr(lang, 'constellation')} value={m.constellation} onChange={(e) => set({ constellation: +e.target.value })}>
            {[0, 1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>C{n}</option>)}
          </select>
          {consGap && <span className="cons-gap" title={consGap} aria-label={consGap} role="img">!</span>}
          <div className="talents" role="group" aria-label={tr(lang, 'talents')}>
            {(['auto', 'skill', 'burst'] as const).map((tk) => (
              <label key={tk} title={tr(lang, tk === 'auto' ? 'talentAuto' : tk === 'skill' ? 'talentSkill' : 'talentBurst')}>
                <TalentIcon char={m.key} cell={tk} weaponType={c.weaponType} size={30} element={c.element} />
                <select aria-label={tr(lang, tk === 'auto' ? 'talentAuto' : tk === 'skill' ? 'talentSkill' : 'talentBurst')} value={m.talents[tk]} onChange={(e) => set({ talents: { ...m.talents, [tk]: +e.target.value } })}>
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n}>{n}</option>)}
                </select>
              </label>
            ))}
          </div>
        </div>

        <div className="gear-row">
          <IconSelect
            label={tr(lang, 'weapon')} searchPlaceholder={tr(lang, 'search')} value={m.weapon.key}
            onChange={(k) => set({ weapon: { ...m.weapon, key: k, refinement: (weapons[k]?.rarity ?? 5) <= 4 ? 5 : 1 } })}
            options={weaponOrder.map((k) => ({
              key: k, label: weapons[k].name[lang], rarity: weapons[k].rarity, tag: rec.weapons.includes(k) ? recTag : undefined,
              icon: <Tile src={imgUrl('w', k)} rarity={weapons[k].rarity} size={40} />,
            }))}
          />
          <a className="atlas-info" href={`#/atlas/weapons/${m.weapon.key}`} target="_blank" rel="noreferrer" title={tr(lang, 'atlasOpen')} aria-label={tr(lang, 'atlasOpen')}>i</a>
          <select className="refine" aria-label={tr(lang, 'refinement')} title={tr(lang, 'refinement')} value={m.weapon.refinement} onChange={(e) => set({ weapon: { ...m.weapon, refinement: +e.target.value } })}>
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>R{n}</option>)}
          </select>
        </div>
        {weaponLevel && <WeaponLevel lang={lang} w={m.weapon} onChange={(weapon) => set({ weapon })} />}

        <div className="gear-row">
          <IconSelect
            label={tr(lang, 'artifacts')} searchPlaceholder={tr(lang, 'search')} value={setKey} empty={tr(lang, 'noSet')}
            onChange={(k) => setArt({ sets: k ? { [k]: 4 } : {} })}
            options={[
              { key: '', label: tr(lang, 'noSet'), icon: <span className="tile none" style={{ width: 40, height: 40 }} /> },
              ...setOrder.map((k) => ({
                key: k, label: sets[k].name[lang], tag: rec.sets.includes(k) ? recTag : undefined,
                icon: <span className="tile r5" style={{ width: 40, height: 40 }}><ArtifactIcon set={k} size={40} /></span>,
              })),
            ]}
          />
          {setKey && <a className="atlas-info" href={`#/atlas/sets/${setKey}`} target="_blank" rel="noreferrer" title={tr(lang, 'atlasOpen')} aria-label={tr(lang, 'atlasOpen')}>i</a>}
        </div>

        <ModeSwitch m={m} party={party} lang={lang} onChange={(next) => { setKeep(null); onChange(next) }} />
        {mode === 'mine' ? (
          <MinePanel m={m} party={party} lang={lang} onChange={(next) => { setKeep(null); onChange(next) }}
            toKqm={() => { const { real: _r, ...rest } = art; void _r; onChange({ ...m, mode: 'kqm', buildId: undefined, artifacts: { ...rest, liquid: { ...recFor(m.key).liquid } } }) }} />
        ) : mode === 'screen' ? (
          <ScreenInputs m={m} party={party} lang={lang} keep={keep} onChange={(next) => { setKeep(null); onChange(next) }}
            onKeep={() => { if (keep) onChange(withScreen(m, keep, party).m); setKeep(null) }} />
        ) : (<>
        <div className="mains" role="group" aria-label={tr(lang, 'mains')}>
          {([['sands', SANDS], ['goblet', GOBLET], ['circlet', CIRCLET]] as const).map(([slot, opts]) => (
            <label key={slot} title={tr(lang, slot)}>
              {setKey ? <ArtifactIcon set={setKey} slot={slot} size={26} /> : <span className="slot-blank" />}
              <select aria-label={tr(lang, slot)} value={art[slot]} onChange={(e) => setArt({ [slot]: e.target.value })}>
                {opts.map((o) => <option key={o} value={o}>{short(o, lang)}</option>)}
              </select>
            </label>
          ))}
        </div>

        <details className="subs">
          <summary>{tr(lang, 'subs')}: <b>{liquidUsed}/20</b></summary>
          <p className="subs-how">{lang === 'ru' ? 'Каждый саб: 2 фиксированных ролла + жидкие. Всего 20 жидких, не больше 10 на саб (−2 за каждый мейн того же типа).' : 'Each substat: 2 fixed rolls + liquid ones. 20 liquid in all, at most 10 per substat (−2 for each main stat of the same type).'}</p>
          <div className="sub-grid">
            {SUB_KEYS.map((k: SubKey) => (
              <label key={k} title={`(2 + ${art.liquid[k] ?? 0}) × ${fmtStat(k, KQMS_SUB[k], lang)}`}>
                <span><StatIcon stat={k} size={13} /> {STAT_LABEL[k]?.[lang] ?? k} <small>2 + {art.liquid[k] ?? 0} = {fmtStat(k, (2 + (art.liquid[k] ?? 0)) * KQMS_SUB[k], lang)}</small></span>
                <input
                  type="number" min={0} max={liquidCap(art, k)} value={art.liquid[k] ?? 0}
                  onChange={(e) => setArt({ liquid: { ...art.liquid, [k]: Math.max(0, Math.min(liquidCap(art, k), +e.target.value || 0)) } })}
                />
              </label>
            ))}
          </div>
        </details>
        </>)}

        <Recs lang={lang} m={m} onChange={onChange} rank={rank} rankGcsim={rankGcsim} />

        <dl className="statline">
          {SHOWN_STATS.map((k) => (
            <div key={k} title={STAT_LABEL[k][lang]}><dt><StatIcon stat={k} size={14} /> {short(k, lang)}</dt><dd>{fmtStat(k, stats[k] ?? 0, lang)}</dd></div>
          ))}
          {/* (ATK SPD where there is any: above the cap the bonuses no longer count) */}
          {!!stats.atkSPD_ && (
            <div title={stats.atkSPD_ > ATK_SPD_CAP ? tr(lang, 'atkSpdCapped', { sum: fmtStat('atkSPD_', stats.atkSPD_, lang), cap: fmtStat('atkSPD_', ATK_SPD_CAP, lang) }) : STAT_LABEL.atkSPD_[lang]}>
              <dt>{short('atkSPD_', lang)}</dt><dd>{fmtStat('atkSPD_', Math.min(stats.atkSPD_, ATK_SPD_CAP), lang)}{stats.atkSPD_ > ATK_SPD_CAP && <small className="capped"> {tr(lang, 'cap')}</small>}</dd>
            </div>
          )}
        </dl>

        {myConds.length > 0 && (
          <Fold open title={tr(lang, 'buffs')} note={`${myConds.filter((r) => r.byRotation || !!condValue(r)).length}/${myConds.length}`}>
            <div className="conds">
              {myConds.map((r) => <CondControl key={r.key} lang={lang} row={r} m={m} value={condValue(r)} onCond={onCond} />)}
            </div>
          </Fold>
        )}

        {hits.length > 0 && (
          <Fold open={detail} className="member-hits" title={tr(lang, 'hits')} note={hits.length}>
            <table>
              <tbody>
                {hits.map((h) => (
                  <tr key={h.id}>
                    <td className="hit-ele">{h.element && <ElementIcon element={h.element} size={13} />}</td>
                    <td className="hit-label">{h.label}<span className="hit-bar" style={{ width: `${(h.avg / maxHit) * 100}%` }} /></td>
                    <td className="num">{fmtInt(h.avg, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Fold>
        )}
      </div>
    </section>
  )
}

const LV_CAPS = [20, 40, 50, 60, 70, 80, 90]
/** a weapon's level as the game writes it (80/90): a slider, and at a level cap whether it is ascended already */
function WeaponLevel({ lang, w, onChange }: { lang: Lang; w: MemberInput['weapon']; onChange: (w: MemberInput['weapon']) => void }) {
  const max = (weapons[w.key]?.rarity ?? 5) >= 3 ? 90 : 70
  const level = Math.min(w.level, max)
  const atCap = LV_CAPS.includes(level) && level < max
  const asc = atCap ? w.ascended !== false : true
  const cap = LV_CAPS.find((c) => level <= c) ?? max
  const shownCap = atCap && asc ? LV_CAPS[LV_CAPS.indexOf(cap) + 1] : cap
  return (
    <div className="acard-level weapon-level">
      <span className="acard-lv">{tr(lang, 'lv')} {level}<small>/{Math.min(shownCap, max)}</small></span>
      <input type="range" min={1} max={max} value={level} aria-label={tr(lang, 'level')} onChange={(e) => { const l = +e.target.value; onChange({ ...w, level: l, ascended: LV_CAPS.includes(l) && l < max ? w.ascended : undefined }) }} />
      <label className={`acard-asc ${atCap ? '' : 'off'}`} title={lang === 'ru' ? 'На границе уровня: до или после возвышения' : 'At a level cap: before or after the ascension'}>
        <input type="checkbox" disabled={!atCap} checked={atCap ? asc : false} onChange={(e) => onChange({ ...w, ascended: e.target.checked ? undefined : false })} />
        {lang === 'ru' ? 'Возвышено' : 'Ascended'}
      </label>
    </div>
  )
}

/** puts an opened uptime menu over the page next to its pill (fixed position: it never stretches a panel) */
function placeUptime(e: React.SyntheticEvent<HTMLDetailsElement>) {
  const d = e.currentTarget
  if (!d.open) return
  const menu = d.querySelector('.uptime-menu') as HTMLElement | null
  if (!menu) return
  const r = d.getBoundingClientRect(), w = 250, h = menu.offsetHeight || 110
  const vw = document.documentElement.clientWidth, vh = window.innerHeight
  menu.style.left = `${Math.round(Math.min(Math.max(8, r.right - w), vw - w - 8))}px`
  menu.style.top = `${Math.round(r.bottom + 4 + h > vh - 8 ? r.top - h - 4 : r.bottom + 4)}px`
}
/** closes the open uptime menus: called for a click outside them, Esc, and any scroll */
export function closeUptimeMenus(except?: EventTarget | null) {
  for (const d of document.querySelectorAll<HTMLDetailsElement>('details.uptime[open]')) if (!(except instanceof Node && d.contains(except))) d.open = false
}

export function CondControl({ lang, row, value, onCond, m }: {
  lang: Lang
  row: CondRow
  value: number | boolean | string | undefined
  onCond: (key: string, v: number | boolean) => void
  /** the member the condition belongs to (none for team conditions) */
  m?: MemberInput
}) {
  if (row.def.kind === 'stacks') {
    return (
      <label className="cond">
        <CondIcon row={row} m={m} />
        <span className="cond-label">{row.label}</span>
        {/* a rotation sets the value per hit, so no single number applies */}
        {row.byRotation ? <em title={tr(lang, 'setByRotation')}>{tr(lang, 'byRot')}</em> : (
          <select value={Number.isInteger(Number(value ?? 0)) ? Math.min(Number(value ?? 0), row.def.max ?? 1) : Number(value)} onChange={(e) => onCond(row.key, +e.target.value)}>
            {/* an average from a rotation (Fanfare 33.6) is kept as it is, as its own option */}
            {!Number.isInteger(Number(value ?? 0)) && <option value={Number(value)}>≈{(Math.round(Number(value) * 10) / 10).toLocaleString(lang)}</option>}
            {Array.from({ length: (row.def.max ?? 1) + 1 }, (_, i) => <option key={i} value={i}>{row.def.options ? (i ? row.def.options[i - 1][lang] : '–') : i}</option>)}
          </select>
        )}
      </label>
    )
  }
  // a toggle's value may be a fraction 0..1: the buff's average uptime (it counts at that share)
  const frac = typeof value === 'number' ? value : value ? 1 : 0
  const pct = Math.round(frac * 100)
  return (
    <div className={`cond ${frac > 0 || row.byRotation ? '' : 'off'}`}>
      <CondIcon row={row} m={m} />
      <label className="cond-label">
        <input type="checkbox" checked={frac > 0} disabled={row.byRotation} onChange={(e) => onCond(row.key, e.target.checked)} />
        <span>{row.label}</span>
      </label>
      {row.byRotation ? <em title={`${tr(lang, 'setByRotation')}${typeof row.dflt === 'number' ? `, ${tr(lang, 'avgUptime')} ${Math.round(row.dflt * 100)}%` : ''}`}>{typeof row.dflt === 'number' ? `≈${Math.round(row.dflt * 100)}%` : tr(lang, 'byRot')}</em> : (
        <details className="uptime" onToggle={placeUptime}>
          <summary title={tr(lang, 'uptimeHint')}>{pct}%</summary>
          <div className="uptime-menu">
            <label>
              {tr(lang, 'uptime')}
              <input type="range" min={0} max={100} step={5} value={pct}
                onChange={(e) => { const v = +e.target.value / 100; onCond(row.key, v >= 1 ? true : v <= 0 ? false : v) }} />
              <output>{pct}%</output>
            </label>
            {row.dflt !== undefined && (
              <button type="button" className="ghost small" onClick={() => onCond(row.key, row.dflt as number | boolean)}>
                {tr(lang, 'uptimeDefault')}: {Math.round((typeof row.dflt === 'number' ? row.dflt : row.dflt ? 1 : 0) * 100)}%
              </button>
            )}
          </div>
        </details>
      )}
    </div>
  )
}

const SUB_SHORT = (k: string, lang: Lang) => short(k, lang)

/** The KQM guide's gear for this character: weapons (with this engine's comparison on request), sets, main stats and
 * substat priority, and a button that puts the guide's build on the character. */
function Recs({ lang, m, onChange, rank, rankGcsim }: { lang: Lang; m: MemberInput; onChange: (m: MemberInput) => void; rank?: MemberCardRank; rankGcsim?: (keys: string[]) => Promise<{ key: string; v: number; lacks?: boolean }[]> }) {
  const rec = recFor(m.key)
  // the KQM guide's own lists (order, notes, 2pc+2pc, main stats, ER), loaded the first time this opens
  const [open, setOpen] = useState(false)
  const guide = useKqmGuide(m.key, open)
  const [ranked, setRanked] = useState<{ for: string; kind: 'rotation' | 'hits' | 'gcsim'; v: Record<string, number>; lacks?: string[] } | null>(null)
  const [busy, setBusy] = useState(false)
  if (!rec.src) return <details className="recs"><summary>{tr(lang, 'recsTitle')}</summary><p className="hint-line">{tr(lang, 'recsNone')}</p></details>
  // the guide's weapons in its order, each once, with the marks of KQM's note (the build it is for, where the guide has several)
  const gw = new Map<string, { tags?: string[]; label: string; build?: string; refinement?: string }>()
  for (const e of guide?.weapons ?? []) for (const k of e.weapons) if (weapons[k] && !gw.has(k)) gw.set(k, { tags: e.tags, label: e.label, build: e.build ?? e.group, refinement: e.refinement })
  const tip = (x?: { tags?: string[]; build?: string; refinement?: string }) => [x?.build, x?.refinement, x?.tags?.length ? `${KQM_SAYS[lang]}: ${kqmTagLine(x.tags, lang)}` : ''].filter(Boolean).join(' · ') || undefined
  const sig = `${m.key}|${m.weapon.key}`
  const r = ranked && ranked.for === sig ? ranked : null
  const best = r ? Math.max(...Object.values(r.v)) : 0
  const ws = gw.size ? [...gw.keys()] : rec.weapons.filter((k) => weapons[k])
  const doRank = () => {
    if (!rank) return
    setBusy(true)
    setTimeout(() => {
      const out = rank(ws)
      setRanked({ for: sig, kind: out.kind, v: Object.fromEntries(out.rows.map((x) => [x.key, x.v])) })
      setBusy(false)
    }, 20)
  }
  const doRankGcsim = async () => {
    if (!rankGcsim) return
    setBusy(true)
    try {
      const out = await rankGcsim(ws)
      setRanked({ for: sig, kind: 'gcsim', v: Object.fromEntries(out.map((x) => [x.key, x.v])), lacks: out.filter((x) => x.lacks).map((x) => x.key) })
    } finally { setBusy(false) }
  }
  const apply = () => {
    const w = ws[0]
    onChange({
      ...m,
      weapon: w ? { ...m.weapon, key: w, refinement: (weapons[w]?.rarity ?? 5) <= 4 ? 5 : 1 } : m.weapon,
      artifacts: { sets: rec.sets[0] ? { [rec.sets[0]]: 4 } : {}, ...rec.mains, liquid: { ...rec.liquid } },
    })
  }
  const pri = (rec.priority ?? []).filter((k) => k !== 'enerRech_' || !rec.er || rec.er > 100)
    .map((k) => (k === 'enerRech_' && rec.er ? tr(lang, 'recsErUntil', { n: rec.er }) : SUB_SHORT(k, lang)))
  return (
    <details className="recs" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>{tr(lang, 'recsTitle')}</summary>
      <div className="recs-body">
        <a className="recs-src" href={rec.src} target="_blank" rel="noreferrer">{tr(lang, 'recsGuide', { d: rec.updated ?? '' })}</a>
        <h4>{tr(lang, 'recsWeapons')}</h4>
        <ul className="recs-list">
          {ws.map((k) => (
            <li key={k}>
              <button className={`recs-item${m.weapon.key === k ? ' on' : ''}`} title={tip(gw.get(k))} onClick={() => onChange({ ...m, weapon: { ...m.weapon, key: k, refinement: (weapons[k]?.rarity ?? 5) <= 4 ? 5 : 1 } })}>
                <Tile src={imgUrl('w', k)} rarity={weapons[k].rarity} size={28} />
                <span>{weapons[k].name[lang]}</span>
                {r && r.v[k] !== undefined && <b className={r.v[k] >= best - 1e-9 ? 'top' : ''}>{best ? `${((r.v[k] / best) * 100).toFixed(1)}%` : '—'}</b>}
              </button>
            </li>
          ))}
        </ul>
        {rank && ws.length > 1 && (
          <div className="recs-rank">
            <button onClick={doRank} disabled={busy}>{busy ? tr(lang, 'recsRanking') : tr(lang, 'recsRank')}</button>
            {rankGcsim && <button onClick={doRankGcsim} disabled={busy} title={tr(lang, 'recsRankGcsimHint')}>{tr(lang, 'recsRankGcsim')}</button>}
            {r && <small>{tr(lang, r.kind === 'rotation' ? 'recsRankNote' : r.kind === 'gcsim' ? 'recsRankGcsimNote' : 'recsRankHits')}{r.lacks?.length ? ` ${tr(lang, 'recsLacks')}: ${r.lacks.map((k) => weapons[k]?.name[lang] ?? k).join(', ')}` : ''}</small>}
          </div>
        )}
        <h4>{tr(lang, 'recsSets')}</h4>
        <ul className="recs-list">
          {guide?.sets?.length ? guide.sets.map((e, i) => {
            const ks = e.sets.filter((k) => sets[k])
            // one set: 4 pieces (or the 2pc the guide says); two sets: 2pc + 2pc; none: a free-form mix, text only
            const want: Record<string, number> = ks.length === 1 ? { [ks[0]]: e.pieces === 2 ? 2 : 4 } : ks.length === 2 ? { [ks[0]]: 2, [ks[1]]: 2 } : {}
            const on = ks.length > 0 && Object.entries(want).every(([k, n]) => m.artifacts.sets[k] === n) && Object.keys(m.artifacts.sets).length === ks.length
            return (
              <li key={i}>
                <button className={`recs-item${on ? ' on' : ''}`} title={tip(e)} disabled={!ks.length || ks.length > 2} onClick={() => onChange({ ...m, artifacts: { ...m.artifacts, sets: want } })}>
                  {ks.length ? ks.slice(0, 2).map((k) => <span key={k} className="tile r5" style={{ width: 28, height: 28 }}><ArtifactIcon set={k} size={28} /></span>) : <span className="tile none" style={{ width: 28, height: 28 }} />}
                  <span>{ks.length === 1 ? `${e.pieces === 2 ? '2' : '4'} · ${sets[ks[0]].name[lang]}` : ks.length === 2 ? ks.map((k) => `2 · ${sets[k].name[lang]}`).join(' + ') : e.label}</span>
                </button>
              </li>
            )
          }) : rec.sets.filter((k) => sets[k]).map((k) => (
            <li key={k}>
              <button className={`recs-item${m.artifacts.sets[k] ? ' on' : ''}`} onClick={() => onChange({ ...m, artifacts: { ...m.artifacts, sets: { [k]: 4 } } })}>
                <span className="tile r5" style={{ width: 28, height: 28 }}><ArtifactIcon set={k} size={28} /></span>
                <span>{sets[k].name[lang]}</span>
              </button>
            </li>
          ))}
        </ul>
        <h4>{tr(lang, 'recsMains')}</h4>
        <p className="recs-line">{([['sands', 'slotSands'], ['goblet', 'slotGoblet'], ['circlet', 'slotCirclet']] as const).map(([s, l]) => `${tr(lang, l)}: ${short(rec.mains[s], lang)}`).join(' · ')}</p>
        {guide?.stats?.[0]?.mains && <p className="recs-line kqm-words" title={lang === 'ru' ? 'Как пишет гайд KQM' : "The KQM guide's words"}>KQM: {Object.entries(guide.stats[0].mains).map(([s, v]) => `${s}: ${v}`).join(' · ')}</p>}
        {pri.length > 0 && <><h4>{tr(lang, 'recsSubs')}</h4><p className="recs-line">{pri.join(' > ')}</p></>}
        {guide?.er?.[0] && (guide.er[0].table?.length ? (
          <table className="recs-er"><tbody>{guide.er[0].table.slice(0, 6).map((row, i) => <tr key={i}>{row.map((c, j) => (i === 0 ? <th key={j}>{c}</th> : <td key={j}>{c}</td>))}</tr>)}</tbody></table>
        ) : null)}
        <button className="recs-apply" onClick={apply}>{tr(lang, 'recsApply')}</button>
      </div>
    </details>
  )
}

type MemberCardRank = (keys: string[]) => { kind: 'rotation' | 'hits'; rows: { key: string; v: number }[] }
