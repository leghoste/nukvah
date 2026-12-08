// A gcsim run as this site's rotation views: every damage event with gcsim's expected (crit-averaged) damage, the
// modifiers active on it, and gcsim's status timers as buff windows. The damage here is gcsim's own.
import type { Rotation, RotationEvent, RotationResult } from '../engine/rotation'
import type { GcsimSample } from './runner'
import { PASS_MARK } from './config'
import type { AmpOrCatalyze } from '../engine/damage'
import { aurasOf } from '../presets/gcsim'
import { aurasFromLogs, windowFixture } from './fixture'

const SKIP = new Set(['abil', 'amp', 'attack-tag', 'cata', 'crit', 'damage', 'ele', 'source_frame', 'target', 'pre_damage_mods', 'resist_mods', 'def_mods'])

export interface GcsimRun {
  rotation: Rotation
  sim: RotationResult
  /** status windows (seconds) per "gcsim:<key>" */
  windows: Record<string, { a: number; b: number }[]>
  /** executed actions: frame, member, action */
  actions: { f: number; c: number; a: string }[]
  /** frames counted: [startFrame, endFrame) of the run; the rotation's times start at startFrame */
  startFrame: number
  endFrame: number
}

/** One pass of a looped run in steady state: from the second pass mark to the third (the rotation restarts there, and
 * what the previous pass left ticking counts, as in gcsim's DPS). Undefined for a run with fewer passes. */
export function passWindow(s: GcsimSample): { a: number; b: number } | undefined {
  const marks = s.logs.filter((e) => e.msg === PASS_MARK).map((e) => e.frame)
  return marks.length >= 3 ? { a: marks[1], b: marks[2] } : undefined
}

/** The end of a nuke's single pass (Fixture.once): the last hit of its last action (gcsim's source_frame: the frame
 * the hit was queued, so a Burst's hits after its animation count and a summon's later ticks, queued as they come,
 * do not) */
export function onceEnd(s: GcsimSample): number {
  const lastAction = Math.max(0, ...s.logs.filter((e) => e.event === 'action' && /^executed /.test(e.msg)).map((e) => e.frame))
  return Math.max(lastAction, ...s.logs.filter((e) => e.event === 'damage' && e.char_index >= 0 && Number((e.logs as Record<string, unknown>).damage) > 0 && Number((e.logs as Record<string, unknown>).source_frame ?? -1) === lastAction).map((e) => e.frame))
}

export function parseRun(s: GcsimSample, members: number, duration: number, once = false): GcsimRun {
  const logs = s.logs
  // expected damage of each hit: gcsim's calc event for it (average over crit), else the damage itself (reactions)
  const calc = new Map<string, number>()
  // transformative reactions are logged with their damage (no crit); their calc entries and party self-damage are skipped
  const TRANS = /^(overload|electrocharged|superconduct|swirl|shatter|bloom|burgeon|hyperbloom|burning)/
  for (const e of logs) if (e.event === 'calc' && !TRANS.test(String((e.logs as Record<string, unknown>).abil))) {
    const L = e.logs as Record<string, number | string>
    const avg = (L.avg_crit_dmg_react as number) || (L.avg_crit_dmg as number)
    calc.set(`${e.frame}|${e.char_index}|${L.abil}`, avg)
  }
  // on-field character over time
  let active = 0
  const swaps: { f: number; to: number }[] = []
  const names = (s as unknown as { character_details?: { name: string }[] }).character_details?.map((c) => c.name) ?? []
  for (const e of logs) if (e.event === 'action' && /^swapping /.test(e.msg)) {
    const to = names.indexOf(e.msg.split(' to ')[1])
    if (to >= 0) swaps.push({ f: e.frame, to })
  }
  const activeAt = (f: number) => { let a = (s as unknown as { initial_character?: string }).initial_character ? Math.max(0, names.indexOf((s as unknown as { initial_character: string }).initial_character)) : 0; for (const w of swaps) if (w.f <= f) a = w.to; return a }

  // one pass of the script ends a second after its last action: damage later than that (lingering DoTs, summons) would
  // belong to the next pass of a looping rotation, so it is left out, as the presets' gcsim samples did
  const lastAction = Math.max(0, ...logs.filter((e) => e.event === 'action' && /^executed /.test(e.msg)).map((e) => e.frame))
  // a looped run: one pass in steady state (passWindow); a single pass: up to a second after its last action
  const pass = passWindow(s)
  const startFrame = pass?.a ?? 0
  // (a nuke: up to its last hit, onceEnd)
  const endFrame = pass?.b ?? (once ? onceEnd(s) : lastAction ? lastAction + 60 : duration * 60)
  active = activeAt(startFrame)
  const events: RotationEvent[] = []
  const results: RotationResult['events'] = []
  const byMember = new Array(members).fill(0)
  for (const e of logs) {
    if (e.event !== 'damage' || e.char_index < 0 || e.frame > endFrame || e.frame < startFrame || (pass && e.frame === endFrame)) continue
    const L = e.logs
    const abil = String(L.abil)
    if (abil.includes('(self damage)')) continue
    const avg = calc.get(`${e.frame}|${e.char_index}|${abil}`) ?? (L.damage as number)
    if (!avg) continue
    const conds: Record<string, boolean> = {}
    const mods = (arr: unknown) => { if (Array.isArray(arr)) for (let i = 0; i < arr.length; i += 2) if (typeof arr[i] === 'string' && !String(arr[i + 1]).includes('not met')) conds[`gcsim:${arr[i]}`] = true }
    for (const [k, v] of Object.entries(L)) if (!SKIP.has(k) && Array.isArray(v) && !v.some((x) => String(x).includes('not met'))) conds[`gcsim:${k}`] = true
    mods(L.pre_damage_mods); mods(L.resist_mods); mods(L.def_mods)
    const t = (e.frame - startFrame) / 60
    const amp = String(L.amp || L.cata || '')
    events.push({ t, member: e.char_index, hit: `gcsim:${abil}`, conds, active: activeAt(e.frame), ...(amp ? { reaction: amp as AmpOrCatalyze } : {}) })
    results.push({ t, member: e.char_index, id: abil, label: abil, dmg: avg, base: 0 })
    byMember[e.char_index] += avg
  }
  // status timers (added / extended), merged per key
  const raw = new Map<string, { a: number; b: number }[]>()
  for (const e of logs) if (e.event === 'status' && /added|extended|refreshed/.test(e.msg)) {
    const L = e.logs as { key?: string; expiry?: number }
    if (!L.key) continue
    const b = L.expiry === undefined || L.expiry < 0 ? duration * 60 : L.expiry
    const list = raw.get(L.key) ?? []
    list.push({ a: (e.frame - startFrame) / 60, b: (b - startFrame) / 60 })
    raw.set(L.key, list)
  }
  const windows: GcsimRun['windows'] = {}
  for (const [k, ws] of raw) {
    const m: { a: number; b: number }[] = []
    for (const w of ws.sort((p, q) => p.a - q.a)) { const last = m.at(-1); if (last && w.a <= last.b) last.b = Math.max(last.b, w.b); else m.push({ ...w }) }
    windows[`gcsim:${k}`] = m
  }
  const actions = logs.filter((e) => e.event === 'action' && /^executed /.test(e.msg) && e.frame >= startFrame && (!pass || e.frame < endFrame)).map((e) => ({ f: e.frame - startFrame, c: e.char_index, a: String((e.logs as { action?: string }).action ?? e.msg.slice(9)) }))
  const total = byMember.reduce((a, b) => a + b, 0)
  // (a nuke: up to the frame after its last hit, as its preset's sample, core/presets/gcsim.ts sampleSeconds)
  const end = once ? (endFrame + 1 - startFrame) / 60 : Math.max(1, (endFrame - startFrame) / 60, ...results.map((r) => r.t))
  return {
    rotation: { duration: once ? end : Math.ceil(end), ...(once ? { once: true as const } : {}), rotations: 1, active, events, ...aurasOf(windowFixture({ note: '', hits: [], trans: [], actions: [], status: [], counters: [], ...aurasFromLogs(s) }, startFrame, endFrame, !pass)) },
    sim: { total, dps: total / end, events: results, byMember },
    windows,
    actions,
    startFrame,
    endFrame,
  }
}

/** Actions gcsim had to wait for (it retries an action that is not ready every frame): who, what, from when, for how
 * long, and why — Energy for a Burst below full Energy, else the cooldown. `done` false: never executed in the run. */
export interface GcsimWait { c: number; action: string; f: number; frames: number; reason: 'energy' | 'cooldown'; done: boolean }

export function parseWaits(s: GcsimSample): GcsimWait[] {
  const energy = new Map<number, { now: number; max: number }>()
  const open = new Map<string, GcsimWait>()
  const out: GcsimWait[] = []
  let active = 0
  const names = (s as unknown as { character_details?: { name: string }[] }).character_details?.map((c) => c.name) ?? []
  const init = (s as unknown as { initial_character?: string }).initial_character
  if (init) active = Math.max(0, names.indexOf(init))
  for (const e of s.logs) {
    const L = e.logs as Record<string, unknown>
    if (e.event === 'energy' && typeof L.max_energy === 'number') {
      const now = typeof L.post_recovery === 'number' ? L.post_recovery : typeof L.post_drain === 'number' ? L.post_drain : undefined
      if (now !== undefined && e.char_index >= 0) energy.set(e.char_index, { now: now as number, max: L.max_energy as number })
    }
    if (e.event === 'action' && /^swapping /.test(e.msg)) { const to = names.indexOf(e.msg.split(' to ')[1]); if (to >= 0) active = to }
    const m = e.msg.match(/^could not execute (\S+); action not ready/)
    // (swaps wait on the swap cooldown by design, and their "executed" entry is logged for the incoming character)
    if (m && m[1] === 'swap') continue
    if (m) {
      const k = `${active}|${m[1]}`
      if (!open.has(k)) {
        const en = energy.get(active)
        open.set(k, { c: active, action: m[1], f: e.frame, frames: 0, reason: m[1].startsWith('burst') && en && en.now < en.max - 0.01 ? 'energy' : 'cooldown', done: false })
      }
      continue
    }
    const ex = e.event === 'action' && e.msg.match(/^executed (\S+)/)
    if (ex) {
      const k = `${e.char_index}|${ex[1]}`
      const w = open.get(k)
      if (w) { w.frames = e.frame - w.f; w.done = true; if (w.frames > 1) out.push(w); open.delete(k) }
    }
  }
  const last = s.logs.length ? s.logs[s.logs.length - 1].frame : 0
  for (const w of open.values()) { w.frames = last - w.f; out.push(w) }
  return out.sort((a, b) => a.f - b.f)
}
