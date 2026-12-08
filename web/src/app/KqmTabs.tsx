// A character's KQM quick guide on its Atlas card: "Equipment" (weapons in the guide's order, sets, main stats,
// substat priority, ER requirements) and "Teammates" (example teams by archetype, notable teammates). The structured
// part is drawn with the site's own tiles and names; KQM's prose is not shown: each row carries a few marks of what its note says (kqmTags.ts). Every
// block links to its section of the guide. Data: tools/kqm-guides (build.py, split.py): one file per character under
// public/kqm, fetched when a tab is opened; data/kqmIndex.json says who has a guide.
import { useEffect, useState, type ReactNode } from 'react'
import type { Lang } from '../core/engine/types'
import index from '../data/kqmIndex.json'
import charIndex from '../data/characterIndex.json'
import weaponsJson from '../data/weapons.json'
import setsJson from '../data/artifactSets.json'
import { ArtifactIcon, GameElement, imgUrl, StatIcon, Tile } from './icons'
import { STAT_LABEL } from './i18n'
import { kqmRu } from './kqmRu'
import { KQM_SAYS, kqmTagLine } from './kqmTags'
import { OWN_PICKS } from '../core/recs'

type L10n = Record<Lang, string>
interface Row { build?: string; group?: string; label: string; /** what KQM's note says, as marks (app/kqmTags.ts) */ tags?: string[]; src: string }
interface WeaponRow extends Row { weapons: string[]; refinement?: string[] }
interface SetRow extends Row { sets: string[]; pieces?: number }
interface StatsRow { build?: string; group?: string; mains: { sands?: string; goblet?: string; circlet?: string }; substats?: string; src: string }
interface ErRow { build?: string; group?: string; table?: string[][]; src: string }
interface Slot { name: string; key: string | null; cons?: string }
interface Team { archetype?: string; group?: string; template?: boolean; slots: Slot[][]; rotations?: string[]; src: string }
interface Mate { archetype?: string; group?: string; kind?: 'character' | 'role' | 'weapon' | 'set'; name: string; key: string | null; keys?: string[]; cons?: string; weapon?: string; set?: string; tags?: string[]; src: string }
export interface KqmGuide { src: string; updated?: string; weapons: WeaponRow[]; sets: SetRow[]; stats: StatsRow[]; er: ErRow[]; teams: Team[]; teammates: Mate[] }

const IDX = index as unknown as { labels: Record<string, L10n>; noGuide: string[]; chars: Record<string, { src: string; updated?: string }> }
export const KQM_LABEL = IDX.labels
export const hasKqmGuide = (key: string) => key in IDX.chars
const CHARS = new Map((charIndex as { key: string; name: L10n; element: string; rarity: number }[]).map((c) => [c.key, c]))
const weapons = weaponsJson as unknown as Record<string, { name: L10n; rarity: number }>
const sets = setsJson as unknown as Record<string, { name: L10n; rarities: number[] }>

const cache = new Map<string, Promise<KqmGuide>>()
const load = (key: string) => {
  let p = cache.get(key)
  if (!p) { p = fetch(`${import.meta.env.BASE_URL}kqm/${key}.json`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<KqmGuide> }); p.catch(() => cache.delete(key)); cache.set(key, p) }
  return p
}
/** the guide of a character: undefined while loading, null when there is none or it did not load */
export function useKqmGuide(key: string, wanted: boolean): KqmGuide | null | undefined {
  const [g, setG] = useState<{ key: string; guide: KqmGuide | null } | null>(null)
  useEffect(() => {
    if (!wanted) return
    if (!hasKqmGuide(key)) { setG({ key, guide: null }); return }
    let live = true
    load(key).then((guide) => { if (live) setG({ key, guide }) }, () => { if (live) setG({ key, guide: null }) })
    return () => { live = false }
  }, [key, wanted])
  return g?.key === key ? g.guide : undefined
}

// ---- KQM's stat wording, drawn with our icons and names ----

const ELE: Record<string, string> = { Pyro: 'pyro', Hydro: 'hydro', Anemo: 'anemo', Electro: 'electro', Dendro: 'dendro', Cryo: 'cryo', Geo: 'geo', Physical: 'physical' }
const STAT_WORD: [RegExp, string | ((m: string) => string)][] = [
  [/(?:Pyro|Hydro|Anemo|Electro|Dendro|Cryo|Geo|Physical) DMG(?: Bonus)?%?/, (m) => `${ELE[m.split(' ')[0]]}_dmg_`],
  [/CRIT Rate/, 'critRate_'], [/CRIT DMG/, 'critDMG_'], [/CRIT/, 'crit'], [/Elemental Mastery|EM/, 'eleMas'], [/Energy Recharge|ER%?/, 'enerRech_'],
  [/Healing Bonus%?/, 'heal_'], [/Flat ATK/, 'atk'], [/Flat HP/, 'hp'], [/Flat DEF/, 'def'], [/ATK%/, 'atk_'], [/HP%/, 'hp_'], [/DEF%/, 'def_'],
]
const WORDS = new RegExp(`(?<![A-Za-z])(${STAT_WORD.map(([r]) => r.source).join('|')})(?![A-Za-z])`, 'g')
const CRIT: L10n = { en: 'CRIT', ru: 'Крит' }
const GLUE: [RegExp, string][] = [[/\bor\b/g, 'или'], [/until requirement/g, 'до нужного значения'], [/\band\b/g, 'и']]
/** a line like "ER% (until requirement) > CRIT > ATK%" with each stat as an icon and its name */
function statLine(text: string, lang: Lang): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  const plain = (s: string) => (lang === 'ru' ? GLUE.reduce((x, [r, to]) => x.replace(r, to), s) : s)
  for (const m of text.matchAll(WORDS)) {
    if (m.index! > last) out.push(plain(text.slice(last, m.index)))
    const hit = STAT_WORD.find(([r]) => new RegExp(`^(?:${r.source})$`).test(m[0]))!
    const k = typeof hit[1] === 'string' ? hit[1] : hit[1](m[0])
    out.push(<span key={out.length} className="kq-stat">{k !== 'crit' && <StatIcon stat={k} size={14} />}{k === 'crit' ? CRIT[lang] : STAT_LABEL[k]?.[lang] ?? m[0]}</span>)
    last = m.index! + m[0].length
  }
  if (last < text.length) out.push(plain(text.slice(last)))
  return out
}

// ---- shared pieces ----

const tr = (lang: Lang) => (en: string, ru: string) => (lang === 'ru' ? ru : en)
const Src = ({ href, lang }: { href: string; lang: Lang }) => <a className="kq-src" href={href} target="_blank" rel="noreferrer" title={tr(lang)('This section in the KQM guide', 'Этот раздел в гайде KQM')}>KQM</a>
const Head = ({ label, src, lang }: { label: string; src?: string; lang: Lang }) => <h3 className="csec kq-head"><span>{label}</span>{src && <Src href={src} lang={lang} />}</h3>
/** KQM's own text, in English: closed until asked for */
/** what KQM's note on a row says, in a few marks of our own wording; the link goes to the note itself */
function Says({ tags, src, lang }: { tags?: string[]; src: string; lang: Lang }) {
  const line = kqmTagLine(tags, lang)
  if (!line) return null
  return <a className="kq-says" href={src} target="_blank" rel="noreferrer" title={tr(lang)('Open this part of the KQM guide', 'Открыть это место в гайде KQM')}><i>{KQM_SAYS[lang]}:</i> {line}</a>
}
const uniq = <T,>(xs: T[]) => [...new Set(xs)]
/** a heading of KQM's: in Russian where the dictionary (kqmRu.ts) knows all of it, else as written, marked English */
function Kq({ s, lang }: { s: string; lang: Lang }) {
  const ru = lang === 'ru' ? kqmRu(s) : undefined
  return ru ? <span title={s}>{ru}</span> : <span lang="en">{s}</span>
}
/** rows in the guide's order, under their sub-headings */
const groups = <T extends { group?: string }>(rows: T[]) => uniq(rows.map((r) => r.group ?? '')).map((g) => ({ group: g, rows: rows.filter((r) => (r.group ?? '') === g) }))

function Loading({ lang, guide, id }: { lang: Lang; guide: KqmGuide | null | undefined; id: string }) {
  if (guide === undefined) return <p className="hint-line">{tr(lang)('Loading…', 'Загрузка…')}</p>
  return <p className="kq-none">{hasKqmGuide(id) ? tr(lang)('The guide did not load. Try again later.', 'Гайд не загрузился. Повторить можно позже.') : KQM_LABEL.noGuide[lang]}</p>
}
function Foot({ guide, lang }: { guide: KqmGuide; lang: Lang }) {
  return <p className="kq-foot"><a href={guide.src} target="_blank" rel="noreferrer">{KQM_LABEL.source[lang]}</a>{guide.updated && <> · {tr(lang)('updated', 'обновлён')} {guide.updated}</>}</p>
}
/** the guide's builds (a character with several roles), as a filter over every block */
function useBuild(guide: KqmGuide | null | undefined) {
  const builds = guide ? uniq([...guide.weapons, ...guide.sets, ...guide.stats, ...guide.er].map((r) => r.build).filter(Boolean) as string[]) : []
  const [build, setBuild] = useState<string | null>(null)
  const cur = build && builds.includes(build) ? build : builds[0] ?? null
  const of = <T extends { build?: string }>(rows: T[]) => (cur && rows.some((r) => r.build) ? rows.filter((r) => !r.build || r.build === cur) : rows)
  return { builds, cur, setBuild, of }
}

// ---- Equipment ----

/** our own pick (core/recs.ts OWN_PICKS) for a character KQM has no guide on: the guide's layout, without its links */
function OwnPicks({ lang, id }: { lang: Lang; id: string }) {
  const t = tr(lang)
  const p = OWN_PICKS[id]
  const ws = p.weapons.filter((k) => weapons[k]), ss = p.sets.filter((k) => sets[k])
  // the circlet: CRIT Rate or CRIT DMG, as the calculator's optimiser chooses
  const main = (k: string) => (k === 'critRate_' || k === 'critDMG_' ? 'CRIT Rate or CRIT DMG' : k === 'eleMas' ? 'Elemental Mastery' : null)
  return (
    <div className="kq">
      <p className="kq-none">{KQM_LABEL.noGuide[lang]}</p>
      {ws.length > 0 && (
        <section>
          <Head label={KQM_LABEL.weapons[lang]} lang={lang} />
          <ol className="kq-rows">
            {ws.map((k, i) => (
              <li key={k}>
                <span className="kq-rank">{i + 1}</span>
                <span className="kq-tiles"><a href={`#/atlas/weapons/${k}`} title={weapons[k].name[lang]}><Tile src={imgUrl('w', k)} rarity={weapons[k].rarity} size={44} /></a></span>
                <span className="kq-name"><b>{weapons[k].name[lang]}</b></span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {ss.length > 0 && (
        <section>
          <Head label={KQM_LABEL.sets[lang]} lang={lang} />
          <ol className="kq-rows">
            {ss.map((k) => (
              <li key={k}>
                <span className="kq-tiles"><a href={`#/atlas/sets/${k}`} title={sets[k].name[lang]} className={`tile r${Math.max(...sets[k].rarities)}`} style={{ width: 44, height: 44 }}><ArtifactIcon set={k} size={44} /></a></span>
                <span className="kq-name"><b>{sets[k].name[lang]}</b><span className="kq-tags"><i>4 {t('pc', 'шт.')}</i></span></span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {p.mains && (
        <section>
          <Head label={KQM_LABEL.mains[lang]} lang={lang} />
          <dl className="kq-mains">
            {(['sands', 'goblet', 'circlet'] as const).map((k) => (
              <div key={k}><dt>{{ sands: t('Sands', 'Часы'), goblet: t('Goblet', 'Кубок'), circlet: t('Circlet', 'Корона') }[k]}</dt><dd>{main(p.mains![k]) ? statLine(main(p.mains![k])!, lang) : <span className="kq-stat"><StatIcon stat={p.mains![k]} size={14} />{STAT_LABEL[p.mains![k]]?.[lang] ?? p.mains![k]}</span>}</dd></div>
            ))}
          </dl>
        </section>
      )}
    </div>
  )
}

export function KqmEquipment({ lang, id }: { lang: Lang; id: string }) {
  const t = tr(lang)
  const guide = useKqmGuide(id, true)
  const { builds, cur, setBuild, of } = useBuild(guide)
  if (guide === null && !hasKqmGuide(id) && OWN_PICKS[id]) return <OwnPicks lang={lang} id={id} />
  if (!guide) return <Loading lang={lang} guide={guide} id={id} />
  const ws = of(guide.weapons), ss = of(guide.sets), st = of(guide.stats), er = of(guide.er)
  let rank = 0
  return (
    <div className="kq">
      {builds.length > 1 && <div className="tabs kq-builds" role="tablist" aria-label={t('Build', 'Сборка')}>{builds.map((b) => <button key={b} role="tab" aria-selected={b === cur} className={b === cur ? 'on' : ''} onClick={() => setBuild(b)}><Kq s={b} lang={lang} /></button>)}</div>}

      {ws.length > 0 && (
        <section>
          <Head label={KQM_LABEL.weapons[lang]} src={ws[0].src} lang={lang} />
          {groups(ws).map((g) => (
            <div key={g.group} className="kq-group">
              {g.group && <h4><Kq s={g.group} lang={lang} /></h4>}
              <ol className="kq-rows">
                {g.rows.map((r, i) => (
                  <li key={i}>
                    <span className="kq-rank">{++rank}</span>
                    <span className="kq-tiles">{r.weapons.filter((k) => weapons[k]).map((k) => <a key={k} href={`#/atlas/weapons/${k}`} title={weapons[k].name[lang]}><Tile src={imgUrl('w', k)} rarity={weapons[k].rarity} size={44} /></a>)}</span>
                    <span className="kq-name">
                      <b>{r.weapons.filter((k) => weapons[k]).length ? r.weapons.filter((k) => weapons[k]).map((k) => weapons[k].name[lang]).join(', ') : <span lang="en">{r.label}</span>}</b>
                      {r.refinement?.length ? <span className="kq-tags">{r.refinement.map((x) => <i key={x}>{x}</i>)}</span> : null}
                    </span>
                    <Says tags={r.tags} src={r.src} lang={lang} />
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </section>
      )}

      {ss.length > 0 && (
        <section>
          <Head label={KQM_LABEL.sets[lang]} src={ss[0].src} lang={lang} />
          {groups(ss).map((g) => (
            <div key={g.group} className="kq-group">
              {g.group && <h4><Kq s={g.group} lang={lang} /></h4>}
              <ol className="kq-rows">
                {g.rows.map((r, i) => (
                  <li key={i}>
                    <span className="kq-tiles">{r.sets.filter((k) => sets[k]).map((k) => <a key={k} href={`#/atlas/sets/${k}`} title={sets[k].name[lang]} className={`tile r${Math.max(...sets[k].rarities)}`} style={{ width: 44, height: 44 }}><ArtifactIcon set={k} size={44} /></a>)}</span>
                    <span className="kq-name">
                      <b>{r.sets.filter((k) => sets[k]).length ? r.sets.filter((k) => sets[k]).map((k) => sets[k].name[lang]).join(' + ') : <span lang="en">{r.label}</span>}</b>
                      {r.pieces ? <span className="kq-tags"><i>{r.pieces} {t('pc', 'шт.')}</i></span> : null}
                    </span>
                    <Says tags={r.tags} src={r.src} lang={lang} />
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </section>
      )}

      {st.map((s, i) => (
        <section key={i}>
          <Head label={`${KQM_LABEL.mains[lang]}${s.group ? `: ${(lang === 'ru' && kqmRu(s.group)) || s.group}` : ''}`} src={s.src} lang={lang} />
          <dl className="kq-mains">
            {(['sands', 'goblet', 'circlet'] as const).filter((k) => s.mains[k]).map((k) => (
              <div key={k}><dt>{{ sands: t('Sands', 'Часы'), goblet: t('Goblet', 'Кубок'), circlet: t('Circlet', 'Корона') }[k]}</dt><dd>{statLine(s.mains[k]!, lang)}</dd></div>
            ))}
          </dl>
          {s.substats && <p className="kq-subs"><b>{KQM_LABEL.substats[lang]}</b><span>{statLine(s.substats, lang)}</span></p>}
        </section>
      ))}

      {er.length > 0 && (
        <section>
          <Head label={KQM_LABEL.er[lang]} src={er[0].src} lang={lang} />
          {er.map((e, i) => (
            <div key={i} className="kq-er">
              {e.group && <h4><Kq s={e.group} lang={lang} /></h4>}
              {e.table && (
                <div className="kq-table"><table className="atlas-table" lang="en"><thead><tr>{e.table[0].map((c, j) => <th key={j}>{c}</th>)}</tr></thead><tbody>{e.table.slice(1).map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{c}</td>)}</tr>)}</tbody></table></div>
              )}
            </div>
          ))}
        </section>
      )}
      <Foot guide={guide} lang={lang} />
    </div>
  )
}

// ---- Teammates ----

/** one option of a team slot: a portrait, an element for a template slot, or the role as the guide words it */
function SlotFace({ o, lang }: { o: Slot; lang: Lang }) {
  const c = o.key ? CHARS.get(o.key) : undefined
  if (c) return <a className="kq-face" href={`#/atlas/chars/${c.key}`} title={`${c.name[lang]}${o.cons ? ` ${o.cons}` : ''}`}><Tile src={imgUrl('c', c.key)} rarity={c.rarity} size={46} />{o.cons && <i>{o.cons}</i>}</a>
  const ele = ELE[o.name]
  if (ele && ele !== 'physical') return <span className="kq-role ele" title={o.name}><GameElement element={ele} size={26} /></span>
  return <span className="kq-role"><Kq s={o.name} lang={lang} /></span>
}

export function KqmTeammates({ lang, id }: { lang: Lang; id: string }) {
  const t = tr(lang)
  const guide = useKqmGuide(id, true)
  if (!guide) return <Loading lang={lang} guide={guide} id={id} />
  const arch = uniq(guide.teams.map((x) => x.archetype ?? ''))
  // notable teammates come under the guide's own headings: a team archetype, else the table's group (Hydro Units...)
  const mateOf = (m: Mate) => (m.archetype && m.archetype !== 'Notable' ? m.archetype : m.group ?? '')
  const mateArch = uniq(guide.teammates.map(mateOf))
  // a short guide is shown whole; in a long one only the first group of each block starts open
  const few = guide.teams.length <= 12, fewMates = guide.teammates.length <= 16
  return (
    <div className="kq">
      {guide.teams.length > 0 && (
        <section>
          <Head label={KQM_LABEL.teams[lang]} lang={lang} />
          {arch.map((a) => {
            const teams = guide.teams.filter((x) => (x.archetype ?? '') === a)
            return (
              <details key={a} className="kq-group kq-fold" open={few || a === arch[0]}>
                <summary>{a ? <Kq s={a} lang={lang} /> : <span>{KQM_LABEL.teams[lang]}</span>}<small>{teams.length}</small><Src href={teams[0].src} lang={lang} /></summary>
                <ul className="kq-teams">
                  {teams.map((team, i) => (
                    <li key={i} className={team.template ? 'template' : ''}>
                      <div className="kq-team">
                        {team.slots.map((opts, j) => <span key={j} className="kq-slot">{opts.map((o, k) => <SlotFace key={k} o={o} lang={lang} />)}</span>)}
                      </div>
                      {team.rotations?.length ? (
                        <details className="kq-note"><summary>{KQM_LABEL.rotation[lang]}</summary><div lang="en">{team.rotations.map((p, j) => <p key={j} className="kq-rot">{p}</p>)}</div></details>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </details>
            )
          })}
        </section>
      )}

      {guide.teammates.length > 0 && (
        <section>
          <Head label={KQM_LABEL.notable[lang]} src={guide.teammates[0].src} lang={lang} />
          {mateArch.map((a) => (
            <details key={a} className="kq-group kq-fold" open={fewMates || a === mateArch[0]}>
              <summary>{a ? <Kq s={a} lang={lang} /> : <span>{KQM_LABEL.notable[lang]}</span>}<small>{guide.teammates.filter((x) => mateOf(x) === a).length}</small></summary>
              {(() => {
                const items = guide.teammates.filter((x) => mateOf(x) === a)
                // characters the guide only names (its name-only grids) stand as a row of portraits; anything with
                // a note, a role, a weapon or a set gets a line of its own
                const named = items.filter((m) => (m.kind ?? 'character') === 'character' && m.key && CHARS.get(m.key) && !m.tags?.length)
                const rows = items.filter((m) => !named.includes(m))
                // a character the guide names in several of its grids is shown once
                const plain = named.filter((m, i) => named.findIndex((x) => x.key === m.key) === i)
                return (
                  <>
                    {plain.length > 0 && (
                      <div className="kq-faces">
                        {plain.map((m, i) => { const c = CHARS.get(m.key!)!; return <a key={i} className="kq-face" href={`#/atlas/chars/${c.key}`} title={`${c.name[lang]}${m.cons ? ` ${m.cons}` : ''}`}><Tile src={imgUrl('c', c.key)} rarity={c.rarity} size={46} />{m.cons && <i>{m.cons}</i>}</a> })}
                      </div>
                    )}
                    {rows.length > 0 && (
                      <ul className="kq-mates">
                        {rows.map((m, i) => {
                          const c = m.kind !== 'role' && m.key ? CHARS.get(m.key) : undefined
                          const w = m.weapon ? weapons[m.weapon] : undefined
                          const st = m.set ? sets[m.set] : undefined
                          // a role is written "Dendro: Nahida, Baizhu...": the role as a chip, the options as portraits
                          const role = m.name.split(':')[0].trim()
                          const ele = ELE[role]
                          const others = (m.keys ?? []).filter((k) => k !== c?.key && CHARS.get(k))
                          return (
                            <li key={i} className={m.kind === 'role' ? 'role' : ''}>
                              {c ? <a className="kq-face" href={`#/atlas/chars/${c.key}`}><Tile src={imgUrl('c', c.key)} rarity={c.rarity} size={46} />{m.cons && <i>{m.cons}</i>}</a>
                                : w ? <a className="kq-face" href={`#/atlas/weapons/${m.weapon}`}><Tile src={imgUrl('w', m.weapon!)} rarity={w.rarity} size={46} /></a>
                                : st ? <a className={`kq-face tile r${Math.max(...st.rarities)}`} href={`#/atlas/sets/${m.set}`} style={{ width: 46, height: 46 }}><ArtifactIcon set={m.set!} size={46} /></a>
                                : ele && ele !== 'physical' ? <span className="kq-role ele" title={role}><GameElement element={ele} size={26} /></span>
                                : <span className="kq-role wide"><Kq s={others.length ? role : m.name} lang={lang} /></span>}
                              <span className="kq-name">
                                {c ? <b>{c.name[lang]}</b> : w ? <b>{w.name[lang]}</b> : st ? <b>{st.name[lang]}</b> : ele ? <b><Kq s={role} lang={lang} /></b> : null}
                                {m.group && m.group !== a && <small><Kq s={m.group} lang={lang} /></small>}
                                {others.length > 0 && <span className="kq-options">{others.map((k) => { const o = CHARS.get(k)!; return <a key={k} className="kq-face" href={`#/atlas/chars/${k}`} title={o.name[lang]}><Tile src={imgUrl('c', k)} rarity={o.rarity} size={30} /></a> })}</span>}
                              </span>
                              <Says tags={m.tags} src={m.src} lang={lang} />
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </>
                )
              })()}
            </details>
          ))}
        </section>
      )}
      {!guide.teams.length && !guide.teammates.length && <p className="kq-none">{t('The guide lists no teams.', 'В гайде нет раздела о командах.')}</p>}
      <Foot guide={guide} lang={lang} />
    </div>
  )
}
