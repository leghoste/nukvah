// The build optimizer's window (concept doc, "UI-поток"): whom to dress, the goal, the limits and the pool on the left;
// the found builds on the right, the chosen one with its pieces, stats, gain and why. The search runs in workers
// (core/optimizer/run.ts); nothing changes in the calculator or the library until "Apply" or "Save".
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Lang, MemberInput } from '../core/engine/types'
import { getCharacter } from '../core/engine/registry'
import { computeTeamStats } from '../core/engine/aggregate'
import { SLOTS, type Build, type LibArt, type Library, type Slot } from '../core/library/types'
import artifactStats from '../data/artifactStats.json'
import { runJob, type RunFinal, type RunHandle, type RunProgress } from '../core/optimizer/run'
import type { Build as Found } from '../core/optimizer/search'
import { rollValues } from '../core/optimizer/search'
import { scenarioOf, withWeapon } from '../core/optimizer/job'
import { getWeapon } from '../core/engine/registry'
import { recFor } from '../core/recs'
import setsJson from '../data/artifactSets.json'
import { ArtifactIcon, GameElement, imgUrl, StatIcon, Tile } from './icons'
import { fmtInt, fmtShort, fmtStat, STAT_LABEL } from './i18n'
import { useBackdropClose } from './backdrop'
import { buildFrom, buildsWith, loadSettings, memberWith, prepareJob, prepareSolo, saveSettings, teammatePieces, type Fixed, type OptSettings, type Prepared } from './optimizer'
import type { TeamState } from './state'
import { useArtTags } from './artTags'
import { optimizeTeam, type TeamFinal, type TeamProgress } from './optimizeTeam'
import { useNarrow } from './narrow'
import { Sheet } from './Sheet'
import { CardBg, cardTone, toneStyle } from './namecards'
import { setCard } from './setCards'
import { rotationOf, toCtx } from './calc'
import { simulate } from '../core/engine/rotation'
import '../pages/libArts.css'
import './optimizer.css'

const SETS = setsJson as unknown as Record<string, { name: Record<Lang, string>; setNum: number[]; rarities: number[] }>
const MAIN_CHOICES: Record<'sands' | 'goblet' | 'circlet', string[]> = {
  sands: ['atk_', 'hp_', 'def_', 'eleMas', 'enerRech_'],
  goblet: ['pyro_dmg_', 'hydro_dmg_', 'electro_dmg_', 'cryo_dmg_', 'anemo_dmg_', 'geo_dmg_', 'dendro_dmg_', 'physical_dmg_', 'atk_', 'hp_', 'def_', 'eleMas'],
  circlet: ['critRate_', 'critDMG_', 'atk_', 'hp_', 'def_', 'eleMas', 'heal_'],
}
const ALL = -1
const MAIN = (artifactStats as unknown as { main: Record<string, Record<string, number[]>> }).main
const SLOT_NAME: Record<Slot, Record<Lang, string>> = { flower: { en: 'Flower', ru: 'Цветок' }, plume: { en: 'Plume', ru: 'Перо' }, sands: { en: 'Sands', ru: 'Часы' }, goblet: { en: 'Goblet', ru: 'Кубок' }, circlet: { en: 'Circlet', ru: 'Корона' } }
const fmtMain = (a: LibArt) => { const v = MAIN[String(a.rarity)]?.[a.mainStatKey]?.[a.level] ?? 0; return a.mainStatKey.endsWith('_') ? `${(v * 100).toFixed(1)}%` : `${Math.round(v)}` }
const fmtSub = (k: string, v: number) => (k.endsWith('_') ? `${v.toFixed(1)}%` : `${Math.round(v)}`)
/** the set bonuses of some pieces, as words: «4 Охотник Марешосси», «2 + 2», «без бонуса» */
function setsLine(pieces: (LibArt | undefined)[], lang: Lang): string {
  const n: Record<string, number> = {}
  for (const a of pieces) if (a) n[a.setKey] = (n[a.setKey] ?? 0) + 1
  const on = Object.entries(n).filter(([, k]) => k >= 2).sort((a, b) => b[1] - a[1])
  if (!on.length) return lang === 'ru' ? 'без бонуса набора' : 'no set bonus'
  return on.map(([k, c]) => `${c >= 4 ? 4 : 2} ${SETS[k]?.name[lang] ?? k}`).join(' + ')
}
/** set counts as words, as setsLine says them */
const setsWord = (sets: Record<string, number>, lang: Lang) => Object.entries(sets).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1])
  .map(([k, n]) => `${n >= 4 ? 4 : 2} ${SETS[k]?.name[lang] ?? k}`).join(' + ')
const rarityOf = (k: string) => (getWeapon(k) as unknown as { rarity?: number }).rarity ?? 4
const SHOWN = ['hp', 'atk', 'def', 'eleMas', 'enerRech_', 'critRate_', 'critDMG_']
/** builds within this share of the best are equal for the engine's accuracy (concept doc: 1%) */
const EQUAL = 0.01

/** why a search could not start (the right side says it with what to do), or a message from a failed one */
type Problem = 'noRotation' | 'noPieces' | 'notInGcsim' | 'gearNotInGcsim' | 'failed'
type Phase = { k: 'idle' } | { k: 'preparing' } | { k: 'running'; prep: Prepared; p?: RunProgress } | { k: 'done'; prep: Prepared; f: RunFinal }
  | { k: 'error'; problem?: Problem; msg?: string }

export function OptimizerDialog({ lang, team, fixed, member: first, lib, saveLib, onApply, onApplyAll, onClose }: {
  lang: Lang
  /** the calculator's team (its rotation, as simulated there) */
  team?: TeamState
  /** or a scenario the page made itself (Alchemy: one hit of its character) */
  fixed?: Fixed & { label: string }
  member: number
  lib: Library
  saveLib: (l: Library) => Promise<void>
  /** the member wearing the chosen build goes into the calculator's slot */
  onApply: (i: number, m: MemberInput) => void
  /** the whole team's builds at once (null: a member keeps its own) */
  onApplyAll?: (ms: (MemberInput | null)[]) => void
  onClose: () => void
}) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const backdrop = useBackdropClose(onClose)
  const [i, setI] = useState(first)
  const [s, setS0] = useState<OptSettings>(loadSettings)
  const [phase, setPhase] = useState<Phase>({ k: 'idle' })
  const [pick, setPick] = useState(0)
  const [saved, setSaved] = useState<string | null>(null)
  const narrow = useNarrow()
  const [tab, setTab] = useState<'set' | 'res'>('set')
  const handle = useRef<RunHandle | null>(null)
  const seq = useRef(0)
  const members = fixed ? fixed.ctx.members.slice(0, 1) : team!.members
  // the whole team (stage 3): i = ALL
  const all = i === ALL
  const m = members[all ? 0 : i]
  const c = getCharacter(m.key)
  const [teamRun, setTeamRun] = useState<{ k: 'running'; p?: TeamProgress } | { k: 'done'; f: TeamFinal } | null>(null)
  const teamHandle = useRef<{ cancel: () => void } | null>(null)
  const tags = useArtTags()

  const stop = () => { seq.current++; handle.current?.cancel(); handle.current = null; teamHandle.current?.cancel(); teamHandle.current = null; setTeamRun(null) }
  useEffect(() => stop, [])
  // a change of whom or how ends the search (concept doc: a changed scenario kills the running one)
  const setS = (patch: Partial<OptSettings>) => { const n = { ...s, ...patch }; setS0(n); saveSettings(n); stop(); setPhase({ k: 'idle' }); setSaved(null) }
  const setMember = (j: number) => { setI(j); stop(); setPhase({ k: 'idle' }); setSaved(null) }

  const startTeam = () => {
    stop()
    setSaved(null)
    setPhase({ k: 'idle' })
    const h = optimizeTeam(team!, lib, s, lang, (p) => setTeamRun({ k: 'running', p }))
    teamHandle.current = h
    setTeamRun({ k: 'running' })
    h.done.then((f) => { if (teamHandle.current === h) { teamHandle.current = null; setTeamRun({ k: 'done', f }) } },
      (e) => { if (teamHandle.current === h) { teamHandle.current = null; setTeamRun(null); setPhase({ k: 'error', msg: String(e instanceof Error ? e.message : e) }) } })
  }

  const launch = (prep: Prepared) => {
    setPick(0)
    setPhase({ k: 'running', prep })
    const h = runJob(prep.job, (p) => setPhase((ph) => (ph.k === 'running' && ph.prep === prep ? { ...ph, p } : ph)))
    handle.current = h
    h.done.then((f) => { if (handle.current === h) { handle.current = null; setPhase({ k: 'done', prep, f }) } },
      (e) => { if (handle.current === h) { handle.current = null; setPhase({ k: 'error', msg: String(e instanceof Error ? e.message : e) }) } })
  }
  const start = (st = s) => {
    if (all) { startTeam(); return }
    stop()
    setSaved(null)
    const my = ++seq.current
    if (!fixed && st.goal === 'solo') {
      // (the character's standard rotation is a gcsim run first: a second or two)
      setPhase({ k: 'preparing' })
      void prepareSolo(team!, i, lib, st, lang).then((prep) => {
        if (my !== seq.current) return
        if (typeof prep === 'string') setPhase({ k: 'error', problem: prep })
        else launch(prep)
      })
      return
    }
    const prep = prepareJob(fixed ?? team!, i, lib, fixed ? { ...st, goal: 'team' } : st, lang)
    if (typeof prep === 'string') { setPhase({ k: 'error', problem: prep }); return }
    launch(prep)
  }

  const prep = phase.k === 'running' || phase.k === 'done' ? phase.prep : null
  const builds = phase.k === 'done' ? phase.f.builds : phase.k === 'running' ? phase.p?.builds ?? [] : []
  const chosen = builds[Math.min(pick, builds.length - 1)]

  // the sets the pool offers four of (for the set limit)
  const fours = useMemo(() => {
    const by = new Map<string, Set<string>>()
    for (const a of lib.arts) if (!a.gone && a.rarity >= 4) { const x = by.get(a.setKey) ?? new Set(); x.add(a.slotKey); by.set(a.setKey, x) }
    return [...by].filter(([, sl]) => sl.size >= 4).map(([k]) => k).filter((k) => SETS[k]).sort((a, b) => SETS[a].name[lang].localeCompare(SETS[b].name[lang], lang))
  }, [lib, lang])
  const guideEr = recFor(m.key).er

  const facesEl = (
    <div className="opt-faces" role="tablist" aria-label={t('Whom to dress', 'Кого одевать')}>
      {members.map((x, j) => {
        const cx = getCharacter(x.key)
        return (
          <button key={`${x.key}${j}`} role="tab" aria-selected={j === i} className={j === i || all ? 'on' : ''} title={cx.name[lang]} onClick={() => setMember(j)}>
            <Tile src={imgUrl('c', x.key)} rarity={cx.rarity} size={44} />
          </button>
        )
      })}
      {!fixed && members.length > 1 && (
        <button role="tab" aria-selected={all} className={`opt-all ${all ? 'on' : ''}`} onClick={() => setMember(ALL)}>{t('Whole team', 'Весь отряд')}</button>
      )}
    </div>
  )
  const settingsEl = (
    <>
      <div className="opt-who">
        {all ? <b>{t('Whole team', 'Весь отряд')}</b> : <><GameElement element={c.element} size={22} />
        <b>{c.name[lang]}</b></>}

      </div>

      <fieldset>
        <legend>{t('Goal', 'Цель')}</legend>
        {fixed ? <div className="opt-fixed">{fixed.label}</div> : all ? <div className="opt-fixed">{t('Team damage', 'Урон отряда')}</div> : <div className="opt-seg" role="radiogroup">
          {([['team', t('Team damage', 'Урон отряда')], ['own', t('Own damage', 'Свой урон')], ['solo', t('Solo', 'Сам по себе')]] as const).map(([k, label]) => (
            <button key={k} role="radio" aria-checked={s.goal === k} className={s.goal === k ? 'on' : ''} onClick={() => setS({ goal: k })}>{label}</button>
          ))}
        </div>}
      </fieldset>

      <fieldset>
        <legend>{t('Limits', 'Ограничения')}</legend>
        {!fixed && <label className="opt-row">
          <span>{t('Weapon', 'Оружие')}</span>
          <select value={s.weapon} onChange={(e) => setS({ weapon: e.target.value as OptSettings['weapon'] })}>
            <option value="current">{t('as in the calculator', 'как в калькуляторе')}</option>
            <option value="library">{t('pick from my weapons', 'подобрать из моего')}</option>
          </select>
        </label>}
        <label className="opt-row">
          <span><StatIcon stat="enerRech_" /> {t('Energy Recharge', 'Восст. энергии')}</span>
          <select value={typeof s.er === 'number' ? 'n' : s.er} onChange={(e) => setS({ er: e.target.value === 'n' ? (guideEr ?? 130) : (e.target.value as 'auto' | 'off') })}>
            <option value="auto">{all ? t('by each guide', 'по гайдам') : guideEr ? t(`by the guide, ${guideEr}%`, `по гайду, ${guideEr}%`) : t('by the guide (none)', 'по гайду (нет)')}</option>
            <option value="off">{t('no limit', 'без порога')}</option>
            <option value="n">{t('my number', 'своё число')}</option>
          </select>
          {typeof s.er === 'number' && <input type="number" min={100} max={400} step={5} value={s.er} onChange={(e) => { const v = +e.target.value; if (v >= 100 && v <= 400) setS({ er: v }) }} aria-label="%" />}
        </label>
        <label className="opt-row">
          <span>{t('Set', 'Набор')}</span>
          <select value={s.four} onChange={(e) => setS({ four: e.target.value })}>
            <option value="">{t('any', 'любой')}</option>
            {fours.map((k) => <option key={k} value={k}>{t('4 pieces: ', '4 части: ')}{SETS[k].name[lang]}</option>)}
          </select>
        </label>
        {(['sands', 'goblet', 'circlet'] as const).map((slot) => (
          <div key={slot} className="opt-mains">
            <ArtifactIcon set={m.artifacts.sets && Object.keys(m.artifacts.sets)[0] || 'GladiatorsFinale'} slot={slot} size={26} />
            {MAIN_CHOICES[slot].map((k) => {
              const on = s.mains[slot]?.includes(k) ?? false
              return (
                <button key={k} className={`opt-chip ${on ? 'on' : ''}`} aria-pressed={on} title={STAT_LABEL[k]?.[lang] ?? k}
                  onClick={() => { const cur = s.mains[slot] ?? []; setS({ mains: { ...s.mains, [slot]: on ? cur.filter((x) => x !== k) : [...cur, k] } }) }}>
                  <StatIcon stat={k} />
                </button>
              )
            })}
          </div>
        ))}
      </fieldset>

      <fieldset>
        <legend>{t('Pool', 'Пул')}</legend>
        <label className="opt-row">
          <span>{t('Level from', 'Уровень от')}</span>
          <select value={s.minLevel} onChange={(e) => setS({ minLevel: +e.target.value })}>{[0, 4, 8, 12, 16, 20].map((n) => <option key={n} value={n}>+{n}</option>)}</select>
          <select value={s.minRarity} onChange={(e) => setS({ minRarity: +e.target.value as 4 | 5 })} aria-label={t('Rarity', 'Редкость')}>
            <option value={5}>5★</option><option value={4}>4★–5★</option>
          </select>
        </label>
        {tags.length > 0 && (
          <div className="opt-tags">
            <span className="opt-tags-label">{t('Tags', 'Теги')}</span>
            {tags.map((g) => {
              const st = s.tagsAny.includes(g.id) ? 'only' : s.tagsNone.includes(g.id) ? 'not' : ''
              return (
                <button key={g.id} className={`opt-tag ${st}`} style={{ '--tag': g.color } as CSSProperties} title={st === 'only' ? t('only these', 'только эти') : st === 'not' ? t('all but these', 'кроме этих') : ''}
                  onClick={() => setS(st === '' ? { tagsAny: [...s.tagsAny, g.id] } : st === 'only' ? { tagsAny: s.tagsAny.filter((x) => x !== g.id), tagsNone: [...s.tagsNone, g.id] } : { tagsNone: s.tagsNone.filter((x) => x !== g.id) })}>
                  {st === 'only' ? '✓ ' : st === 'not' ? '✕ ' : ''}{g.name}
                </button>
              )
            })}
          </div>
        )}
        {!all && <label className="opt-check"><input type="checkbox" checked={s.keepTeam} onChange={(e) => setS({ keepTeam: e.target.checked })} />{t("Leave the teammates' pieces", 'Не брать куски соседей по отряду')}</label>}
        <label className="opt-check"><input type="checkbox" checked={s.notInGame} onChange={(e) => setS({ notInGame: e.target.checked })} />{t('Only pieces no one wears in the game', 'Только не надетое в игре')}</label>
        <label className="opt-check"><input type="checkbox" checked={s.lockedOnly} onChange={(e) => setS({ lockedOnly: e.target.checked })} />{t('Only locked pieces', 'Только с замком')}</label>
        <label className="opt-row">
          <span>{t('Time', 'Время')}</span>
          <select value={s.budget} onChange={(e) => setS({ budget: +e.target.value })}>{[10, 30, 60, 120].map((n) => <option key={n} value={n}>{n} {t('s', 'с')}</option>)}</select>
        </label>
      </fieldset>
    </>
  )
  const running = phase.k === 'running' || teamRun?.k === 'running'
  const goEl = running
    ? <button className="ghost" onClick={() => { const ph = phase; stop(); if (ph.k === 'running' && ph.p) setPhase({ k: 'done', prep: ph.prep, f: { ...ph.p, status: 'timeout' } }) }}>{t('Stop', 'Остановить')}</button>
    : <button onClick={() => { start(); setTab('res') }}>{t('Find', 'Подобрать')}</button>
  const resultsEl = (
    <>
      <Status phase={phase} lang={lang} />
      {!all && builds.length === 0 && (
        <NowCard m={m} i={i} team={team} fixed={fixed} lib={lib} lang={lang} goal={fixed ? 'team' : s.goal}
          problem={phase.k === 'error' ? phase.problem : undefined} msg={phase.k === 'error' ? phase.msg : undefined}
          onSolo={() => { const n = { ...s, goal: 'solo' as const }; setS0(n); saveSettings(n); start(n) }}
          onResetPool={() => setS({ minLevel: 0, minRarity: 4, tagsAny: [], tagsNone: [], lockedOnly: false, notInGame: false, noSets: [], mains: {}, four: '' })} />
      )}
      {all && !teamRun && <NowTeam members={members} lib={lib} lang={lang} />}
      {all && teamRun && <TeamView run={teamRun} members={members} lib={lib} lang={lang} saved={saved}
        onApply={() => { if (teamRun.k !== 'done') return; onApplyAll?.(teamRun.f.picks.map((p, j) => (p ? memberWith(members[j], p.build, lib, p.prep.weapons) : null))); onClose() }}
        onSave={async () => {
          if (teamRun.k !== 'done') return
          let l = lib
          const ms: (MemberInput | null)[] = []
          for (const [j, p] of teamRun.f.picks.entries()) {
            if (!p) { ms.push(null); continue }
            const nb = buildFrom(p.build, members[j], l, t('Build finder', 'Подбор'), undefined, p.prep.weapons)
            if (!nb) { ms.push(memberWith(members[j], p.build, lib, p.prep.weapons)); continue }
            l = { ...l, builds: [...l.builds, nb] }
            ms.push({ ...memberWith(members[j], p.build, lib, p.prep.weapons), buildId: nb.id, buildRev: nb.rev })
          }
          await saveLib(l)
          setSaved('team')
          onApplyAll?.(ms)
        }} />}
      {builds.length > 0 && prep && (
        <>
          <ol className="opt-list">
            {builds.map((b, k) => {
              const gain = b.value / prep.current - 1
              const eq = b.value >= builds[0].value * (1 - EQUAL)
              return (
                <li key={`${b.weapon ?? ''}|${b.ids.join('|')}`}>
                  <button className={`${k === pick ? 'on' : ''} ${eq ? 'eq' : ''}`} onClick={() => setPick(k)}>
                    <span className="opt-rank">{k + 1}</span>
                    {b.weapon !== undefined && prep.weapons?.[b.weapon] && <Tile src={imgUrl('w', prep.weapons[b.weapon].input.key)} rarity={rarityOf(prep.weapons[b.weapon].input.key)} size={26} />}
                    <span className="opt-row-main">
                      <span className="opt-pieces">{b.ids.map((id, si) => { const a = lib.arts.find((x) => x.id === id); return a ? <ArtifactIcon key={si} set={a.setKey} slot={SLOTS[si]} size={26} /> : null })}</span>
                      <small>{setsLine(b.ids.map((id) => lib.arts.find((x) => x.id === id)), lang)}</small>
                    </span>
                    <span className="opt-row-end">
                      <span className="opt-val">{fmtShort(b.value / (fixed ? 1 : prep.rotation.rotations || 1), lang)}</span>
                      <span className={`opt-gain ${gain >= 0 ? 'up' : 'down'}`}>{gain >= 0 ? '+' : ''}{(gain * 100).toFixed(1)}%</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
          {chosen && <Chosen key={`${chosen.weapon ?? ''}|${chosen.ids.join('|')}`} b={chosen} prep={prep} members={members} i={i} lib={lib} lang={lang} final={phase.k === 'done'}
            saved={saved}
            onApply={() => { onApply(i, memberWith(m, chosen, lib, prep.weapons)); onClose() }}
            onSave={async (replace) => {
              const nb = buildFrom(chosen, m, lib, replace ? replace.name : t('Build finder', 'Подбор'), replace, prep.weapons)
              if (!nb) return
              await saveLib({ ...lib, builds: replace ? lib.builds.map((x) => (x.id === replace.id ? nb : x)) : [...lib.builds, nb] })
              setSaved(nb.id)
              onApply(i, { ...memberWith(m, chosen, lib, prep.weapons), buildId: nb.id, buildRev: nb.rev })
            }} />}
        </>
      )}
    </>
  )

  // phones: a sheet over the whole screen, the settings and the builds as two tabs, the button at the bottom edge
  if (narrow) return (
    <Sheet className="opt-sheet" label={t('Build finder', 'Подбор сборки')} onClose={onClose} foot={<div className="opt-go">{goEl}</div>}
      title={<b>{t('Build finder', 'Подбор сборки')}</b>}>
      <div className="opt-sheet-faces">{facesEl}</div>
      <div className="opt-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'set'} className={tab === 'set' ? 'on' : ''} onClick={() => setTab('set')}>{t('Settings', 'Настройки')}</button>
        <button role="tab" aria-selected={tab === 'res'} className={tab === 'res' ? 'on' : ''} onClick={() => setTab('res')}>
          {t('Builds', 'Сборки')}{builds.length > 0 && <small>{builds.length}</small>}{running && <span className="opt-dot" aria-hidden="true" />}
        </button>
      </div>
      {tab === 'set' ? <section className="opt-set" aria-label={t('Settings', 'Настройки')}>{settingsEl}</section>
        : <section className="opt-res" aria-live="polite" aria-label={t('Builds', 'Сборки')}>{resultsEl}</section>}
    </Sheet>
  )

  return (
    <div className="import-dialog opt-dialog" role="dialog" aria-modal="true" aria-label={t('Build finder', 'Подбор сборки')} {...backdrop}>
      <div className={`import-box opt-box ele-${c.element}`}>
        <header className="opt-head" style={{ backgroundImage: `linear-gradient(90deg, rgba(24,19,46,.95) 0%, rgba(24,19,46,.75) 60%, rgba(24,19,46,.45) 100%), url(${imgUrl('n', m.key)})` }}>
          <h2>{t('Build finder', 'Подбор сборки')}</h2>
          {facesEl}
          <button className="x opt-close" onClick={onClose} aria-label={t('Close', 'Закрыть')}>✕</button>
        </header>
        <div className="opt-body">
          <section className="opt-set" aria-label={t('Settings', 'Настройки')}>
            {settingsEl}
            <div className="opt-go">{goEl}</div>
          </section>
          <section className="opt-res" aria-live="polite" aria-label={t('Builds', 'Сборки')}>{resultsEl}</section>
        </div>
      </div>
    </div>
  )
}

function Status({ phase, lang }: { phase: Phase; lang: Lang }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  if (phase.k === 'idle' || phase.k === 'error') return null
  if (phase.k === 'preparing') return (
    <div className="opt-status run">
      <span className="opt-bar"><span style={{ width: '6%' }} /></span>
      <span>{t('Standard rotation in gcsim', 'Стандартная ротация в gcsim')}</span>
    </div>
  )
  if (phase.k === 'running') {
    const p = phase.p
    const share = p && p.units ? p.done / p.units : 0
    return (
      <div className="opt-status run">
        <span className="opt-bar"><span style={{ width: `${Math.max(3, share * 100)}%` }} /></span>
        <span>{t('Searching', 'Ищу')} · {p ? `${fmtInt(p.evals, lang)} ${t('evaluations', 'оценок')} · ${(p.ms / 1000).toFixed(0)} ${t('s', 'с')}` : t('compiling the rotation', 'собираю ротацию')}</span>
      </div>
    )
  }
  const f = phase.f
  return (
    <p className={`opt-status ${f.status === 'proved' ? 'good' : ''}`}>
      {f.status === 'proved'
        ? t('Best proven', 'Оптимум доказан')
        : f.gap !== undefined ? t(`Stopped by time: up to +${(f.gap * 100).toFixed(1)}% may remain`, `Остановлено по времени: возможен выигрыш до +${(f.gap * 100).toFixed(1)}%`) : t('Stopped', 'Остановлено')}
      {' · '}{fmtInt(f.evals, lang)} {t('evaluations', 'оценок')} · {(f.ms / 1000).toFixed(1)} {t('s', 'с')}
    </p>
  )
}

function Chosen({ b, prep, members, i, lib, lang, final, saved, onApply, onSave }: {
  b: Found; prep: Prepared; members: MemberInput[]; i: number; lib: Library; lang: Lang; final: boolean; saved: string | null
  onApply: () => void; onSave: (replace?: Build) => void
}) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const m = members[i]
  const pieces = b.ids.map((id) => lib.arts.find((a) => a.id === id)) as (LibArt | undefined)[]
  const own = m.buildId ? lib.builds.find((x) => x.id === m.buildId) : undefined
  const mates = teammatePieces(members, i, lib)
  const gain = b.value / prep.current - 1
  // the member's stats with the build, as the calculator's card shows them
  const at = prep.solo ? 0 : i
  const stats = useMemo(() => {
    const members = prep.ctx.members.map((x, j) => (j === at ? memberWith(x, b, lib, prep.weapons) : x))
    return computeTeamStats({ ...prep.ctx, members }).total[at]
  }, [b, prep, at, lib])
  const eleKey = `${getCharacter(m.key).element}_dmg_`
  // what one more roll of each stat is worth (worked out once the search is over)
  const [rolls, setRolls] = useState<Record<string, number> | null>(null)
  useEffect(() => {
    if (!final) return
    const job = b.weapon !== undefined && prep.job.weapons ? { ...prep.job, team: withWeapon(prep.job.team, prep.job.member, prep.job.weapons[b.weapon]) } : prep.job
    const id = setTimeout(() => { try { setRolls(rollValues(scenarioOf(job), b)) } catch { setRolls(null) } }, 30)
    return () => clearTimeout(id)
  }, [final, b, prep])
  const roll = rolls ? Object.entries(rolls).filter(([, v]) => v > 0.0005).sort((x, y) => y[1] - x[1]) : []
  const isSaved = saved !== null

  return (
    <div className="opt-chosen">
      <div className="opt-banner" style={{ backgroundImage: `linear-gradient(90deg, rgba(24,19,46,.94) 0%, rgba(24,19,46,.72) 55%, rgba(24,19,46,.3) 100%), url(${imgUrl('n', m.key)})` }}>
        <Tile src={imgUrl('c', m.key)} rarity={getCharacter(m.key).rarity} size={56} />
        <div className="opt-banner-id">
          <b>{getCharacter(m.key).name[lang]}</b>
          <span>{setsLine(pieces, lang)}</span>
        </div>
        <div className="opt-banner-gain">
          <b className={gain >= 0 ? 'up' : 'down'}>{gain >= 0 ? '+' : ''}{(gain * 100).toFixed(1)}%</b>
          <span>{t('to the current build', 'к текущей сборке')}</span>
        </div>
      </div>
      {b.weapon !== undefined && prep.weapons?.[b.weapon] && (() => {
        const w = prep.weapons![b.weapon!].input
        const changed = w.key !== m.weapon.key || w.refinement !== m.weapon.refinement
        return (
          <div className={`opt-weapon ${changed ? 'new' : ''}`}>
            <Tile src={imgUrl('w', w.key)} rarity={rarityOf(w.key)} size={40} />
            <b>{(getWeapon(w.key).name as Record<Lang, string>)[lang]}</b> <span>R{w.refinement} · {t('Lv.', 'ур.')} {w.level}</span>
          </div>
        )
      })()}
      <div className="opt-cards">
        {pieces.map((a, si) => {
          if (!a) return <div key={si} className="opt-piece none" />
          const changed = own ? own.arts[SLOTS[si]] !== a.id : true
          const mate = mates.get(a.id)
          const other = buildsWith(lib, a.id, own?.id)
          return (
            <PieceCard key={si} a={a} slot={SLOTS[si]} lang={lang} fresh={changed} badges={<>
              {changed && <span className="opt-badge new">{t('new', 'новый')}</span>}
              {mate !== undefined && <span className="opt-badge warn">{t('worn by ', 'на ')}{getCharacter(members[mate].key).name[lang]}</span>}
              {other.length > 0 && <span className="opt-badge" title={other.map((x) => x.name || getCharacter(x.charKey).name[lang]).join(', ')}>{t('in builds: ', 'в сборках: ')}{other.length}</span>}
            </>} />
          )
        })}
      </div>
      <dl className="opt-stats">
        {[...SHOWN, eleKey].map((k) => (
          <div key={k}><dt><StatIcon stat={k} /> {STAT_LABEL[k]?.[lang] ?? k}</dt><dd>{fmtStat(k, stats[k] ?? 0, lang)}</dd></div>
        ))}
      </dl>
      {roll.length > 0 && (
        <div className="opt-why">
          <h4>{t('One more roll', 'Ещё один ролл')}</h4>
          <ul>{roll.map(([k, v]) => <li key={k}><StatIcon stat={k} /> {STAT_LABEL[k]?.[lang] ?? k} <b>+{(v * 100).toFixed(1)}%</b></li>)}</ul>
        </div>
      )}
      <div className="opt-actions">
        <button onClick={onApply}>{t('Apply in the calculator', 'Применить в калькуляторе')}</button>
        <button className="ghost" disabled={isSaved} onClick={() => onSave()}>{isSaved ? t('Saved', 'Сохранено') : t('Save as a build', 'Сохранить как сборку')}</button>
        {own && !own.ingame && <button className="ghost" disabled={isSaved} onClick={() => onSave(own)}>{t(`Replace «${own.name || getCharacter(own.charKey).name.en}»`, `Заменить «${own.name || getCharacter(own.charKey).name.ru}»`)}</button>}
      </div>
    </div>
  )
}

function TeamView({ run, members, lib, lang, saved, onApply, onSave }: {
  run: { k: 'running'; p?: TeamProgress } | { k: 'done'; f: TeamFinal }; members: MemberInput[]; lib: Library; lang: Lang; saved: string | null
  onApply: () => void; onSave: () => void
}) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  if (run.k === 'running') {
    const p = run.p
    return (
      <div className="opt-status run">
        <span className="opt-bar"><span style={{ width: `${p ? Math.max(3, ((p.round * p.of + p.done) / (3 * p.of)) * 100) : 3}%` }} /></span>
        <span>{p ? `${t('Round', 'Круг')} ${p.round + 1} · ${p.phase === 'combos' ? t('checking the combinations', 'проверяю сочетания') : getCharacter(members[p.member].key).name[lang] + (p.phase === 'conflicts' ? t(' without the taken pieces', ' без занятых кусков') : '')}` : t('Searching', 'Ищу')}</span>
      </div>
    )
  }
  const f = run.f
  const gain = f.total / f.base - 1
  return (
    <div className="opt-chosen">
      <p className={`opt-status ${f.proved && f.settled ? 'good' : ''}`}>
        {f.proved && f.settled ? t('Best found: no member and no combination of the lists does better', 'Лучшее найдено: ни один участник и ни одно сочетание из списков не дают больше')
          : f.gap !== undefined ? t(`Stopped by time: up to +${(f.gap * 100).toFixed(1)}% may remain`, `Остановлено по времени: возможно ещё до +${(f.gap * 100).toFixed(1)}%`)
          : t('Stopped after the last round', 'Остановлено после последнего круга')} · {t('rounds', 'кругов')}: {f.rounds}
      </p>
      <div className="opt-gain-big">
        <b className={gain >= 0 ? 'up' : 'down'}>{gain >= 0 ? '+' : ''}{(gain * 100).toFixed(1)}%</b>
        <span>{t('to the team now', 'к отряду сейчас')}</span>
      </div>
      <ul className="opt-team">
        {members.map((mm, j) => {
          const p = f.picks[j]
          const cx = getCharacter(mm.key)
          const w = p && p.build.weapon !== undefined ? p.prep.weapons?.[p.build.weapon]?.input : undefined
          return (
            <li key={`${mm.key}${j}`}>
              <Tile src={imgUrl('c', mm.key)} rarity={cx.rarity} size={44} />
              <b>{cx.name[lang]}</b>
              {p ? (
                <span className="opt-pieces">
                  {w && w.key !== mm.weapon.key && <Tile src={imgUrl('w', w.key)} rarity={rarityOf(w.key)} size={30} />}
                  {p.build.ids.map((id, si) => { const a = lib.arts.find((x) => x.id === id); return a ? <ArtifactIcon key={si} set={a.setKey} slot={SLOTS[si]} size={30} /> : null })}
                </span>
              ) : <span className="opt-keep">{t('keeps its own', 'остаётся как есть')}</span>}
            </li>
          )
        })}
      </ul>
      {(() => {
        // (a member may come out weaker when the team comes out stronger: Max, 6 Dec 2026, said in a footnote)
        const lost = members.map((mm, j) => ({ mm, d: f.before[j] > 0 ? f.after[j] / f.before[j] - 1 : 0 })).filter((x) => x.d < -0.001)
        return lost.length > 0 && (
          <p className="opt-note">{t('Weaker for the team: ', 'Слабее ради отряда: ')}{lost.map((x) => `${getCharacter(x.mm.key).name[lang]} ${(x.d * 100).toFixed(1)}%`).join(', ')}{t(' of own damage', ' своего урона')}</p>
        )
      })()}
      <div className="opt-actions">
        <button onClick={onApply}>{t('Apply to all', 'Применить всем')}</button>
        <button className="ghost" disabled={saved !== null} onClick={onSave}>{saved !== null ? t('Saved', 'Сохранено') : t('Save as builds', 'Сохранить сборками')}</button>
      </div>
    </div>
  )
}

/** one piece as the site's artifact card (Allogenes «My artifacts»): on its set's namecard, main stat, substats */
function PieceCard({ a, slot, lang, fresh, badges }: { a: LibArt; slot: Slot; lang: Lang; fresh?: boolean; badges?: ReactNode }) {
  const card = setCard(a.setKey)
  const on = !!cardTone(card)
  return (
    <article className={`lib-card art-card opt-piece ${on ? 'on-card' : ''} ${fresh ? 'fresh' : ''}`} style={toneStyle(card)}>
      <CardBg id={card} />
      <div className="art-row">
        {on ? <span className="art-big"><ArtifactIcon set={a.setKey} slot={slot} size={72} /></span>
          : <span className={`tile r${a.rarity}`} style={{ width: 60, height: 60 }}><ArtifactIcon set={a.setKey} slot={slot} size={60} /></span>}
        <div className="art-main">
          <h3><span className="art-title">{SLOT_NAME[slot][lang]}</span> <small>+{a.level}</small>{badges && <span className="opt-badges">{badges}</span>}</h3>
          <p className="art-set">{SETS[a.setKey]?.name[lang] ?? a.setKey}</p>
          <p className="art-mainstat"><StatIcon stat={a.mainStatKey} size={16} /><span>{STAT_LABEL[a.mainStatKey]?.[lang] ?? a.mainStatKey}</span><b>{fmtMain(a)}</b></p>
          <ul className="art-subs">
            {a.substats.map((x) => (
              <li key={x.key} className={x.key.endsWith('_') ? 'pct' : 'flat'} title={`${STAT_LABEL[x.key]?.[lang] ?? x.key} +${fmtSub(x.key, x.value)}`}>
                <StatIcon stat={x.key} size={15} /><b>{fmtSub(x.key, x.value)}</b>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </article>
  )
}

/** a slot of a member with no library build (KQM standard, screen stats, an imported snapshot): its set and main
 * stat as the calculator assumes them, on the same card */
function VirtualPiece({ set, slot, main, lang }: { set?: string; slot: Slot; main: string; lang: Lang }) {
  if (!set) return <div className="opt-piece none" />
  const card = setCard(set)
  const on = !!cardTone(card)
  const v = MAIN['5']?.[main]?.[20] ?? 0
  return (
    <article className={`lib-card art-card opt-piece virtual ${on ? 'on-card' : ''}`} style={toneStyle(card)}>
      <CardBg id={card} />
      <div className="art-row">
        {on ? <span className="art-big"><ArtifactIcon set={set} slot={slot} size={72} /></span>
          : <span className="tile r5" style={{ width: 60, height: 60 }}><ArtifactIcon set={set} slot={slot} size={60} /></span>}
        <div className="art-main">
          <h3><span className="art-title">{SLOT_NAME[slot][lang]}</span></h3>
          <p className="art-set">{SETS[set]?.name[lang] ?? set}</p>
          <p className="art-mainstat"><StatIcon stat={main} size={16} /><span>{STAT_LABEL[main]?.[lang] ?? main}</span><b>{main.endsWith('_') ? `${(v * 100).toFixed(1)}%` : Math.round(v)}</b></p>
        </div>
      </div>
    </article>
  )
}

/** the sets of a member's pieces by slot, from its set counts (4: all five; 2 + 2: two and two, the fifth the first) */
function slotSets(sets: Record<string, number>): (string | undefined)[] {
  const order = Object.entries(sets).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).flatMap(([k, n]) => Array<string>(Math.min(n, 5)).fill(k))
  return SLOTS.map((_, k) => order[k] ?? order[0])
}

/** the right side before a search: the member as it is now (its namecard, damage, pieces, stats), and what stands in
 * the way of a search with what to do about it */
function NowCard({ m, i, team, fixed, lib, lang, goal, problem, msg, onSolo, onResetPool }: {
  m: MemberInput; i: number; team?: TeamState; fixed?: Fixed; lib: Library; lang: Lang; goal: string
  problem?: Problem; msg?: string; onSolo: () => void; onResetPool: () => void
}) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const c = getCharacter(m.key)
  const build = m.buildId ? lib.builds.find((x) => x.id === m.buildId) : undefined
  const pieces = build ? SLOTS.map((sl) => (build.arts[sl] ? lib.arts.find((a) => a.id === build.arts[sl]) : undefined)) : []
  // the member's stats and damage as the calculator has them (the team's rotation, when there is one)
  const now = useMemo(() => {
    const ctx = fixed ? fixed.ctx : toCtx(team!)
    const stats = computeTeamStats(ctx).total[i]
    if (goal === 'solo') return { stats }
    const rot = fixed ? fixed.rotation : rotationOf(team!, ctx, lang)?.rotation
    if (!rot) return { stats }
    const sim = simulate(ctx, rot, lang)
    return { stats, dmg: (goal === 'own' ? sim.byMember[i] : sim.total) / (rot.rotations || 1) }
  }, [m, i, team, fixed, goal, lang])
  const eleKey = `${c.element}_dmg_`
  const source = m.mode === 'mine' ? (build ? (build.name || (build.ingame ? t('as in the game', 'как в игре') : t('my build', 'моя сборка'))) : t('my artifacts', 'свои артефакты'))
    : m.mode === 'kqm' || (!m.mode && !m.artifacts.real) ? t('KQM standard', 'стандарт KQM') : t('screen stats', 'статы с экрана')
  const problems: Record<Problem, { title: string; act?: ReactNode }> = {
    noRotation: { title: t('This team has no rotation yet', 'У этого отряда ещё нет ротации'), act: <button onClick={onSolo}>{t('Find it solo', 'Подобрать «Сам по себе»')}</button> },
    noPieces: { title: t('No pieces for one of the slots with these filters', 'С этими фильтрами нет кусков для одного из слотов'), act: <button className="ghost" onClick={onResetPool}>{t('Reset the pool filters', 'Сбросить фильтры пула')}</button> },
    notInGcsim: { title: t(`${c.name.en} is not in gcsim: no standard rotation to run alone`, `${c.name.ru} нет в gcsim: стандартную ротацию на нём одном не прогнать`) },
    gearNotInGcsim: { title: t('gcsim lacks this weapon or set', 'В gcsim нет этого оружия или набора') },
    failed: { title: t('gcsim could not run the standard rotation', 'gcsim не смог прогнать стандартную ротацию') },
  }
  const pr = problem ? problems[problem] : msg ? { title: msg } : undefined
  return (
    <div className="opt-now">
      <div className="opt-banner" style={{ backgroundImage: `linear-gradient(90deg, rgba(24,19,46,.94) 0%, rgba(24,19,46,.72) 55%, rgba(24,19,46,.3) 100%), url(${imgUrl('n', m.key)})` }}>
        <Tile src={imgUrl('c', m.key)} rarity={c.rarity} size={56} />
        <div className="opt-banner-id">
          <small>{t('Now', 'Сейчас')}</small>
          <b>{c.name[lang]}</b>
          <span>{pieces.length ? setsLine(pieces, lang) : [setsWord(m.artifacts.sets, lang), source].filter(Boolean).join(' · ')}</span>
        </div>
        {now.dmg !== undefined && <div className="opt-banner-gain"><b>{fmtShort(now.dmg, lang)}</b><span>{goal === 'own' ? t('own damage per rotation', 'свой урон за ротацию') : t('team damage per rotation', 'урон отряда за ротацию')}</span></div>}
      </div>
      {pr && (
        <div className={`opt-callout ${problem === 'noRotation' ? '' : 'bad'}`}>
          <b>{pr.title}</b>
          {'act' in pr && pr.act && <div className="opt-callout-act">{pr.act}</div>}
        </div>
      )}
      <div className={`opt-cards ${pieces.length ? '' : 'virtual'}`}>
        {pieces.length > 0
          ? pieces.map((a, k) => (a ? <PieceCard key={k} a={a} slot={SLOTS[k]} lang={lang} /> : <div key={k} className="opt-piece none" />))
          : slotSets(m.artifacts.sets).map((set, k) => {
            const slot = SLOTS[k]
            const main = slot === 'flower' ? 'hp' : slot === 'plume' ? 'atk' : m.artifacts[slot]
            return <VirtualPiece key={k} set={set} slot={slot} main={main} lang={lang} />
          })}
      </div>
      <dl className="opt-stats">
        {[...SHOWN, eleKey].map((k) => (
          <div key={k}><dt><StatIcon stat={k} /> {STAT_LABEL[k]?.[lang] ?? k}</dt><dd>{fmtStat(k, now.stats[k] ?? 0, lang)}</dd></div>
        ))}
      </dl>
    </div>
  )
}

/** the whole team before a search: each member with what it wears now */
function NowTeam({ members, lib, lang }: { members: MemberInput[]; lib: Library; lang: Lang }) {
  return (
    <ul className="opt-team opt-now-team">
      {members.map((mm, j) => {
        const cx = getCharacter(mm.key)
        const build = mm.buildId ? lib.builds.find((x) => x.id === mm.buildId) : undefined
        const pieces = build ? SLOTS.map((sl) => (build.arts[sl] ? lib.arts.find((a) => a.id === build.arts[sl]) : undefined)) : []
        return (
          <li key={`${mm.key}${j}`} style={{ backgroundImage: `linear-gradient(90deg, rgba(246,241,230,.97) 0%, rgba(246,241,230,.9) 60%, rgba(246,241,230,.6) 100%), url(${imgUrl('n', mm.key)})` }}>
            <Tile src={imgUrl('c', mm.key)} rarity={cx.rarity} size={44} />
            <b>{cx.name[lang]}</b>
            {pieces.length ? (
              <span className="opt-pieces">{pieces.map((a, si) => (a ? <ArtifactIcon key={si} set={a.setKey} slot={SLOTS[si]} size={30} /> : null))}</span>
            ) : <span className="opt-keep">{lang === 'ru' ? 'без сборки из библиотеки' : 'no library build'}</span>}
          </li>
        )
      })}
    </ul>
  )
}
