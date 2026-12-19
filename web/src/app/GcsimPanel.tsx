// Any team's rotation, edited visually and run by gcsim in the browser: the actions become a gcsim script (shown under
// "Advanced", where it can be written by hand), gcsim simulates it, and the result shows on the timeline with gcsim's
// expected damage per hit and its status timers.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Lang, TeamCtx } from '../core/engine/types'
import { actionsToScript, defaultActions, gcsimConfig, unsupported, GCSIM_LACKS, type GcsimAction } from '../core/gcsim/config'
import { parseRun, parseWaits, passWindow, type GcsimRun, type GcsimWait } from '../core/gcsim/parse'

const LOOP_SECONDS = 120
/** where the next pass's first action starts (the pass mark comes as the last action starts, so the last action's
 * length runs up to here) */
const nextPassStart = (s: { logs: { event: string; msg: string; frame: number }[] }, end: number) =>
  s.logs.find((e) => e.event === 'action' && /^executed /.test(e.msg) && !/^executed (swap|wait|delay)/.test(e.msg) && e.frame >= end)?.frame ?? end
import { gcsimSample, gcsimLoaded, loadGcsim } from '../core/gcsim/runner'
import { nextPaint, noteStage, simPlan, SimProgressBar, type SimProgress, type SimStage } from './simProgress'
import { parseScript } from '../core/presets/edit'
import { getCharacter } from '../core/engine/registry'
import { fmtInt, fmtSecs, tr } from './i18n'
import { RotationTimeline } from './RotationTimeline'
import type { CondRow } from './calc'
import { useNarrow } from './narrow'
import { statusName } from '../core/gcsim/names'
import { fixtureFromLogs, windowFixture } from '../core/gcsim/fixture'
import { specFor, withSpec } from '../core/gcsim/charSpecs'
import { charTimed, gearTimed } from '../core/gcsim/gearMods'
import { rotationFromGcsim, type GcsimTimeline } from '../core/presets/gcsim'
import { simulate, type Rotation } from '../core/engine/rotation'
import { gcsimErrorText } from '../core/gcsim/errors'
import { actLabel, CAPS, gcsimAllows, RotationEditor } from './RotationEditor'
import { measuredFrom } from '../core/gcsim/estimate'
import { rotationAverages, statusWindows } from '../core/presets'
import type { Conds } from '../core/engine/types'

// the action list's editor (picker, timings, pauses) lives in RotationEditor; gcsimAllows stays importable from here
export { gcsimAllows } from './RotationEditor'

export function GcsimPanel({ ctx, conds, lang, eleColor, presetScript, timeline, ownRotation, actions, script, onActions, onScript, onAverages, onRotation, onText, onProgress }: {
  ctx: TeamCtx
  /** the team's condition rows (app/calc.ts condRows): the names of the timeline's buff rows */
  conds?: CondRow[]
  /** the run's progress for the rest of the page (null when no run is going) */
  onProgress?: (p: SimProgress | null) => void
  lang: Lang
  eleColor: Record<string, string>
  presetScript?: string
  /** the preset's gcsim spec (status -> condition mapping), for this engine's own computation of the run */
  timeline?: GcsimTimeline
  /** the page already shows this engine's own rotation for the team (a preset) */
  ownRotation?: boolean
  actions?: GcsimAction[]
  script?: string
  onActions: (a: GcsimAction[] | undefined) => void
  onScript: (s: string | undefined) => void
  /** the run's condition averages (this engine's per-hit conditions), to become the team's defaults */
  onAverages?: (avg: Conds) => void
  /** the script the panel runs (for runs elsewhere: the weapon comparison) */
  onText?: (script: string) => void
  /** the run as this engine's rotation, for a team without a preset */
  onRotation?: (rot: Rotation, windows: Record<string, { a: number; b: number }[]>) => void
}) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const narrow = useNarrow()
  const keys = ctx.members.map((m) => m.key)
  const base = useMemo(() => {
    if (presetScript) try { return parseScript(presetScript, keys) } catch { /* custom names: fall back */ }
    return defaultActions(ctx)
  }, [presetScript, keys.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  // (actions of a member no longer in the team are left out)
  const acts = (actions ?? base).filter((x) => x.member < ctx.members.length)
  // characters gcsim has no implementation of: such a team is not run (another character in their place would deal its
  // own kit's damage and give its own buffs: the numbers would not be this team's)
  const lacks = unsupported(ctx)
  const generated = actionsToScript(acts, ctx)
  const text = script ?? generated
  useEffect(() => { onText?.(text) }, [text]) // eslint-disable-line react-hooks/exhaustive-deps
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle')
  const [err, setErr] = useState('')
  const [run, setRun] = useState<GcsimRun | null>(null)
  const [waits, setWaits] = useState<GcsimWait[]>([])
  const [mine, setMine] = useState<{ total: number; unmatched: number } | null>(null)
  // the lengths gcsim gave the list's actions in its single pass (for actions of variable length), with the script run
  const [measured, setMeasured] = useState<{ text: string; m: (number | undefined)[] } | null>(null)
  const [live, setLive] = useState(false)
  const [progress, setProgressState] = useState<SimProgress | null>(null)
  const setProgress = (p: SimProgress | null) => { setProgressState(p); onProgress?.(p) }
  // (a panel that goes away mid-run, the team changed, takes its bar with it)
  useEffect(() => () => onProgress?.(null), []) // eslint-disable-line react-hooks/exhaustive-deps
  const lacking = ctx.members.flatMap((m) => [m.weapon.key, ...Object.keys(m.artifacts.sets)].filter((k) => GCSIM_LACKS.has(k)))
  const cfg = lacks.length ? '' : gcsimConfig(ctx, text, { duration: 40 })
  // damage: the script looped, one pass in steady state (up to where the rotation restarts, tails of the previous pass
  // included, as in gcsim's DPS); the single pass above only shows what gcsim had to wait for
  // (a nuke, Fixture.once: no loop, its single pass from the fight's start up to its last hit)
  const once = !!timeline?.fixture.once
  const loopCfg = lacks.length || once ? '' : gcsimConfig(ctx, text, { duration: LOOP_SECONDS, loop: true })
  const seq = useRef(0)
  const go = async () => {
    if (!cfg) return
    const my = ++seq.current
    setState('loading'); setErr('')
    // stages on the bar (Max: a run without one looked like the page glitching); each is timed for the next run's bar
    const plan = simPlan(!gcsimLoaded())
    let stageAt = 0, stageName: SimStage | undefined
    const stage = async (s: SimStage) => {
      if (stageName) noteStage(stageName, performance.now() - stageAt)
      if (my !== seq.current) return
      const st = plan.find((x) => x.stage === s)
      if (st) setProgress(st)
      stageName = s; stageAt = performance.now()
      await nextPaint()
    }
    const done = () => {
      if (stageName) noteStage(stageName, performance.now() - stageAt)
      if (my !== seq.current) return
      setProgress({ stage: 'page', from: 100, to: 100, ms: 0 })
      setTimeout(() => { if (my === seq.current) setProgress(null) }, 250)
    }
    try {
      if (!gcsimLoaded()) { await stage('load'); await loadGcsim() }
      await stage('single')
      const single = await gcsimSample(cfg, 1)
      await stage('loop')
      const s = loopCfg ? await gcsimSample(loopCfg, 1) : single
      if (my !== seq.current) return
      await stage('engine')
      // (a script too long to loop three times in the run falls back to the single pass)
      const parsed = passWindow(s) ? parseRun(s, ctx.members.length, LOOP_SECONDS) : parseRun(single, ctx.members.length, 40, once)
      const src = passWindow(s) ? s : single
      // the same run computed by this engine: gcsim's hits matched to the kits, conditions from the preset's status
      // mapping (or the defaults for other teams); everything is put on the page together at the end, so nothing jumps
      // in piece by piece
      let engine: { mine: { total: number; unmatched: number }; rotation: Rotation; windows: Record<string, { a: number; b: number }[]> } | null = null
      try {
        const fx = passWindow(src) ? windowFixture(fixtureFromLogs(src), parsed.startFrame, parsed.endFrame)
          : once ? { ...windowFixture(fixtureFromLogs(src), 0, parsed.endFrame, true), len: undefined, once: true as const }
          : windowFixture(fixtureFromLogs(src), 0, parsed.endFrame, true)
        // the preset's status mapping, with the characters' own specs under it for what it leaves open (constellations
        // above the preset's); for other teams the specs alone
        const base: GcsimTimeline = timeline ? { ...withSpec(timeline, ctx), team: () => ctx, fixture: fx } : { fixture: fx, team: () => ctx, conds: {}, script: text, ...specFor(ctx) }
        // weapon and set effects per hit, as gcsim had them
        const gear = gearTimed(ctx), chars = charTimed(ctx)
        const tl: GcsimTimeline = { ...base, timed: (q) => ({ ...base.timed?.(q), ...gear(q), ...chars(q) }) }
        const r = rotationFromGcsim(tl)
        engine = { mine: { total: simulate(ctx, r.rotation).total, unmatched: r.unmatched.length }, rotation: r.rotation, windows: statusWindows(tl) }
      } catch { engine = null }
      await stage('page')
      if (my !== seq.current) return
      setRun(parsed); setWaits(parseWaits(single)); setState('idle'); setLive(true)
      // (the looped pass when there is one: Bursts there do not wait for Energy, so a gap is the action's own length)
      try { const m = (passWindow(s) ? measuredFrom(parsed.actions, acts, nextPassStart(s, parsed.endFrame) - parsed.startFrame) : undefined) ?? measuredFrom(parseRun(single, ctx.members.length, 40).actions, acts); setMeasured(m ? { text, m } : null) } catch { setMeasured(null) }
      setMine(engine?.mine ?? null)
      if (engine) {
        // a team without a preset, or with its own list, shows this run as its rotation (totals, breakdowns, chart and timeline)
        // (a preset's team too once its list or script is the player's own: the page then shows that rotation)
        if (!timeline || actions !== undefined || script !== undefined || (ctx.enemy.count ?? 1) > 1) onRotation?.(engine.rotation, engine.windows)
        onAverages?.(rotationAverages(engine.rotation))
      }
      await nextPaint()
      done()
    } catch (e) { if (my === seq.current) { setErr((e as Error).message); setState('error'); setProgress(null) } }
  }
  // after the first run, every change re-runs gcsim (half a second after the last edit)
  useEffect(() => {
    if (!live) return
    const h = setTimeout(go, 500)
    return () => clearTimeout(h)
  }, [cfg]) // eslint-disable-line react-hooks/exhaustive-deps

  const labelFor = useMemo(() => (k: string) => statusName(k, lang), [lang])
  const edit = (next: GcsimAction[]) => { onScript(undefined); onActions(next) }
  // actions of the list gcsim has no implementation of (an old link, a preset edited by hand)
  const refused = script === undefined ? acts.filter((x) => !gcsimAllows(keys[x.member], x.a)) : []
  const edited = actions !== undefined || script !== undefined
  if (lacks.length) {
    const who = lacks.map((k) => getCharacter(k).name[lang]).join(', ')
    return (
      <section className="gcsim-panel">
        <div className="actions-head"><b>{t('Rotation', 'Ротация')}</b></div>
        <p className="warn gcsim-lacks">
          {t(`Not in gcsim: ${who}. So this team is not run in gcsim: other characters would have to take their place, and the damage and buffs would then be theirs.`,
            `В gcsim нет: ${who}. Поэтому отряд в gcsim не прогоняем: на их место пришлось бы ставить других персонажей, а с ними урон и баффы были бы чужими.`)}
          {' '}{ownRotation
            ? t('This preset’s rotation is computed by this site’s engine without gcsim (the results above).', 'Ротацию этого пресета считает наш движок без gcsim (результат выше).')
            : t('This site’s engine computes every hit of theirs with the team’s buffs (in “Hits”); damage per rotation for such a team is not computed yet.', 'Каждый их удар с баффами отряда наш движок считает в блоке «Удары»; урон отряда за ротацию для такого состава пока не считаем.')}
        </p>
      </section>
    )
  }
  return (
    <section className="gcsim-panel">
      <div className="actions-head">
        <b>{t('Rotation', 'Ротация')}</b>
        <span>{t('Part of Nukvah’s calculations runs gcsim right in your browser. The first run downloads it (~8 MB).', 'Часть расчётов Nukvah выполняет gcsim прямо в браузере. Первый запуск скачивает его (~8 МБ).')}</span>
        {edited && <button onClick={() => { onActions(undefined); onScript(undefined) }}>{presetScript ? t('↺ as in the preset', '↺ как в пресете') : t('↺ default', '↺ по умолчанию')}</button>}
      </div>
      {lacking.length > 0 && <p className="warn">{t('Not in gcsim (left out of the run)', 'Нет в gcsim (в прогоне не учтены)')}: {lacking.join(', ')}</p>}
      {script !== undefined
        ? <p className="note">{t('The script below was edited by hand; the action list is not used.', 'Скрипт ниже изменён вручную; список действий не используется.')}</p>
        : (
          <RotationEditor ctx={ctx} lang={lang} eleColor={eleColor} narrow={narrow} acts={acts} onEdit={edit} runSeconds={run ? (run.endFrame - run.startFrame) / 60 : undefined}
            measured={measured?.text === text ? measured.m : undefined} />
        )}
      {refused.length > 0 && <p className="warn">{t('gcsim has no such action', 'В gcsim нет такого действия')}: {[...new Set(refused.map((x) => `${getCharacter(keys[x.member]).name[lang]} — ${actLabel(x.a, lang, keys[x.member])}${x.a === 'charge' && CAPS[keys[x.member]]?.aim ? t(' (a bow’s Charged Attack is “aim”)', ' (заряженная атака лучника — «прицел»)') : ''}`))].join('; ')}.</p>}
      <div className="row">
        <button className="primary" onClick={go} disabled={state === 'loading' || !cfg}>{state === 'loading' ? t('Running…', 'Считаю…') : live ? t('Run again', 'Пересчитать') : t('Run simulation', 'Запустить симуляцию')}</button>
        {err && <span className="warn" title={err}>{gcsimErrorText(err, lang)}</span>}
      </div>
      <SimProgressBar p={progress} lang={lang} />
      <details className="advanced">
        <summary>{t('Advanced: gcsim script', 'Расширенно: скрипт gcsim')}</summary>
        <textarea className="script" rows={Math.min(14, text.split('\n').length + 1)} value={text} spellCheck={false} onChange={(e) => onScript(e.target.value)} />
        <p className="license">gcsim © gcsim contributors, <a href="https://github.com/genshinsim/gcsim/blob/cc504297b85e86172a4744a94ef55522bed2644f/LICENSE" target="_blank" rel="noreferrer">AGPLv3</a>; {t('built from', 'собран из')} <a href="https://github.com/genshinsim/gcsim/tree/cc504297b85e86172a4744a94ef55522bed2644f" target="_blank" rel="noreferrer">{t('source at cc50429', 'исходников cc50429')}</a> {t('with our changes', 'с нашими изменениями')} (<a href="https://github.com/leghoste/nukvah/tree/main/tools/gcsim-patches" target="_blank" rel="noreferrer">tools/gcsim-patches</a>: {t('Mitya, Valeriy, Vesna, Lohen, Anastasya and Danica, whom gcsim does not have yet; Vodyanitsa, Linnea, Kachina and Nefer from open gcsim pull requests by Charlie-Zheng, comfsim, danieldlc01 and Matoba004, with our fixes', 'Митя, Валерий, Весна, Лохен, Анастасия и Даника, которых в gcsim пока нет; Водяница, Линнея, Качина и Нефер из открытых запросов в gcsim от Charlie-Zheng, comfsim, danieldlc01 и Matoba004 с нашими исправлениями')}) {t('by', 'скриптом')} <a href="https://github.com/leghoste/nukvah/blob/main/tools/build-gcsim.sh" target="_blank" rel="noreferrer">build-gcsim.sh</a>.</p>
      </details>
      {run && (
        <div className={`gcsim-result${progress ? ' stale' : ''}`}>
          {/* (the rotation's damage, then its DPS; each member's share is damage over the same rotation, not DPS) */}
          {once
            ? <p className="gcsim-total" title={tr(lang, 'nukeNote')}><b>{fmtInt(run.sim.total, lang)}</b> {t('nuke damage in', 'урона нюка за')} {fmtSecs(run.rotation.duration, lang)} {t('s', 'с')}</p>
            : <p className="gcsim-total"><b>{fmtInt(run.sim.total, lang)}</b> {t('damage per rotation', 'урона за ротацию')} ({(run.rotation.duration).toFixed(1).replace('.', lang === 'ru' ? ',' : '.')} {t('s', 'с')}) · <b>{fmtInt(run.sim.dps, lang)}</b> DPS</p>}
          <p className="note">{t('Per character, damage per rotation', 'По персонажам, урон за ротацию')}: {ctx.members.map((m, i) => `${getCharacter(m.key).name[lang]} ${fmtInt(run.sim.byMember[i], lang)} (${run.sim.total ? Math.round(run.sim.byMember[i] / run.sim.total * 100) : 0}%)`).join(' · ')}</p>
          {mine && <p className="note">{t('This site’s engine on the same run', 'Наш движок на том же прогоне')}: <b>{fmtInt(mine.total, lang)}</b> ({((mine.total / run.sim.total - 1) * 100).toFixed(1)}%){timeline ? '' : t(' — buffs of characters without a mapping yet keep their default uptime', ' — баффы персонажей, для которых ещё нет сопоставления, с аптаймом по умолчанию')}{mine.unmatched ? t(`; ${mine.unmatched} gcsim hits have no row in our kits and are counted with gcsim’s own damage`, `; ${mine.unmatched} ударов gcsim не нашли строки в наших китах и посчитаны уроном самого gcsim`) : ''}</p>}
          {waits.length > 0 && (
            <ul className="waits">
              {waits.map((w, i) => (
                <li key={i} className={w.done ? '' : 'warn'}>
                  {getCharacter(keys[w.c]).name[lang]} {actLabel(w.action, lang, keys[w.c])} · {(w.f / 60).toFixed(1)} {t('s', 'с')}: {w.done
                    ? t(`waited ${(w.frames / 60).toFixed(1)} s for its ${w.reason === 'energy' ? 'Energy' : 'cooldown'}`, `ждал ${(w.frames / 60).toFixed(1)} с (${w.reason === 'energy' ? 'не хватало энергии' : 'откат'})`)
                    : t(`never ready (${w.reason === 'energy' ? 'not enough Energy' : 'cooldown'}): the rest of the script did not run`, `так и не стал готов (${w.reason === 'energy' ? 'не хватило энергии' : 'откат'}): дальше скрипт не выполнялся`)}
                </li>
              ))}
            </ul>
          )}
          {!narrow && <RotationTimeline team={{ ...ctx, active: run.rotation.active }} rotation={run.rotation} sim={run.sim} conds={conds ?? []} lang={lang} eleColor={eleColor} windows={run.windows} labelFor={labelFor}
            {...(script === undefined ? { actions: run.actions, acts, onActs: edit } : {})} />}
        </div>
      )}
    </section>
  )
}
