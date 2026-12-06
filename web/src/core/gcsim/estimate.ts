// The rotation's timing before any run: each action's length from gcsim's own frame data (data/frames.json: the
// cancel tables parsed from gcsim's sources, and gcsim runs of each character's basic strings for the hitlag and for
// characters whose tables could not be parsed), how much of its animation the next action cuts, the swaps between
// characters (gcsim: 12 frames, and a swap at most once a second) and the waits for a Skill or Burst still on
// cooldown (the game's CD from the talent tables; charges as gcsim gives them). Energy is not counted: the site's
// looped runs assume Bursts are ready, as KQM standards do. gcsim's run is what counts; this is the estimate shown
// before it.
import framesData from '../../data/frames.json'
import { getCharacter } from '../engine/registry'
import type { GcsimAction } from './config'
import { formsOf, type Form, type Txt } from './forms'

type Table = Record<string, number>
interface Frames { cancels?: Record<string, Table | Table[]>; measured?: { seq: Record<string, [string, number, number, number, string][]> } }
const FRAMES = (framesData as unknown as { chars: Record<string, Frames> }).chars

export const SWAP_FRAMES = 12
const SWAP_CD = 60
/** gcsim's cancel-table key for the next action */
const NEXT: Record<string, string> = { attack: 'Attack', charge: 'Charge', aim: 'Aim', skill: 'Skill', burst: 'Burst', dash: 'Dash', jump: 'Jump', walk: 'Walk', high_plunge: 'HighPlunge', low_plunge: 'LowPlunge' }
export const baseOf = (a: string) => a.replace(/[:[].*$/, '')
const holdOf = (a: string) => +(a.match(/hold=(\d)/)?.[1] ?? NaN)
/** cooldowns a move resets (gcsim ResetActionCooldown): Arlecchino's Burst her Skill's, Kazuha's at C1 */
const RESETS: Record<string, (c: number) => Record<string, string[]>> = {
  Arlecchino: () => ({ burst: ['skill'] }), KaedeharaKazuha: (c): Record<string, string[]> => (c >= 1 ? { burst: ['skill'] } : {}),
}
/** skill charges gcsim gives (SetNumCharges in internal/characters) */
const CHARGES: Record<string, (c: number) => number> = {
  Amber: (c) => (c >= 4 ? 2 : 1), Baizhu: (c) => (c >= 1 ? 2 : 1), Ganyu: (c) => (c >= 2 ? 2 : 1), Lynette: (c) => (c >= 4 ? 2 : 1),
  Shenhe: (c) => (c >= 1 ? 2 : 1), Sucrose: (c) => (c >= 1 ? 2 : 1), Xianyun: (c) => (c >= 1 ? 2 : 1), Xiao: (c) => (c >= 1 ? 3 : 2),
  Yelan: (c) => (c >= 1 ? 2 : 1), LanYan: (c) => (c >= 6 ? 2 : 1), Klee: () => 2, Navia: () => 2, YaeMiko: () => 3, Varesa: () => 2,
}

type Row = { label: { en: string }; parts: { values: number[] }[] }
/** the Skill's (press, hold) and the Burst's CD in seconds from the talent tables */
function cdsOf(key: string): { skill?: number; hold?: number; burst?: number } {
  let t: Record<string, { rows: unknown[] }> = {}
  try { t = getCharacter(key).talents } catch { return {} }
  const find = (tal: string, re: RegExp) => (t[tal]?.rows as Row[] | undefined)?.find((r) => re.test(r.label.en))
  const skill = find('skill', /^(Skill |Elemental Skill |Press )?CD$/i) ?? find('skill', /^CD\b/i)
  const hold = find('skill', /hold.*CD|CD.*hold/i)
  const burst = find('burst', /^CD$/i)
  return {
    skill: skill?.parts[0]?.values[0],
    hold: hold?.parts[0]?.values[0] ?? skill?.parts[1]?.values[0] ?? skill?.parts[0]?.values[0],
    burst: burst?.parts[0]?.values[0],
  }
}

/** a table named in the character's cancels (a hit or a charge level of a list) */
function table(f: Frames, name: string, idx = 0): Table | undefined {
  const t = f.cancels?.[name]
  if (!t) return undefined
  return Array.isArray(t) ? t[Math.min(idx, t.length - 1)] : t
}
const first = (f: Frames, names: string[], idx = 0) => { for (const n of names) { const t = table(f, n, idx); if (t) return t } return undefined }
/** what the gcsim runs of the character's strings measured (expected frames, hitlag) */
function measured(f: Frames, seq: string, i = 0): { exp: number; lag: number } | undefined {
  const s = f.measured?.seq[seq]?.[i]
  return s ? { exp: s[1], lag: s[3] } : undefined
}

/** the cancel table of one action (attack: hit `hit` of the string) */
export function tableOf(key: string, a: string, hit: number, form: Form | undefined): { t: Table; lag: number; hits: number } {
  const f = FRAMES[key] ?? {}
  const b = baseOf(a)
  const named = form?.frames ?? (form?.table ? table(f, form.table, b === 'aim' ? holdOf(a) || 0 : hit) : undefined)
  const hits = Array.isArray(f.cancels?.attackFrames) ? f.cancels!.attackFrames.length : Array.isArray(f.cancels?.attackFramesNormal) ? (f.cancels!.attackFramesNormal as Table[]).length : (f.measured?.seq['attack:6']?.length ?? 6)
  const fallback = (seq: string, i: number, toAttack?: string): Table => {
    const m = measured(f, seq, i), n = toAttack ? measured(f, toAttack, 0) : undefined
    return { default: m?.exp ?? 30, ...(n ? { Attack: n.exp } : {}) }
  }
  const lagOf = (seq: string, i = 0) => measured(f, seq, i)?.lag ?? 0
  switch (b) {
    case 'attack': {
      const t = named ?? first(f, ['attackFrames', 'attackFramesNormal'], hit)
      return { t: t ?? { default: measured(f, 'attack:6', hit % 6)?.exp ?? 25, Attack: measured(f, 'attack:6', hit % 6)?.exp ?? 25 }, lag: lagOf('attack:6', hit % 6), hits }
    }
    case 'charge': return { t: named ?? first(f, ['chargeFrames', 'chargeFramesNormal', 'swordCAFrames']) ?? fallback('attack, charge', 1), lag: lagOf('attack, charge', 1), hits }
    case 'aim': {
      const lv = Number.isNaN(holdOf(a)) ? 1 : holdOf(a)
      return { t: named ?? first(f, ['aimedFrames'], lv) ?? fallback('aim', 0), lag: 0, hits }
    }
    case 'skill': {
      const hold = holdOf(a) > 0
      const t = named ?? (hold ? first(f, ['skillHoldFrames', 'skillFramesHold', 'skillLeapFrames']) : first(f, ['skillFrames', 'skillPressFrames', 'skillTapFrames', 'skillFramesNormal']))
      return { t: t ?? fallback(hold ? 'skill[hold=1]' : 'skill', 0, hold ? undefined : 'skill, attack:6'), lag: lagOf(hold ? 'skill[hold=1]' : 'skill'), hits }
    }
    case 'burst': return { t: named ?? first(f, ['burstFrames', 'burstFramesNormal', 'burstFramesGrounded', 'burstFramesNS']) ?? fallback('burst', 0, 'burst, attack:6'), lag: lagOf('burst'), hits }
    case 'high_plunge': return { t: named ?? first(f, ['highPlungeFrames']) ?? { default: 70 }, lag: 0, hits }
    case 'low_plunge': return { t: named ?? first(f, ['lowPlungeFrames']) ?? { default: 70 }, lag: 0, hits }
    case 'dash': return { t: named ?? first(f, ['dashFrames']) ?? { default: measured(f, 'dash')?.exp ?? 20 }, lag: 0, hits }
    case 'jump': return { t: named ?? { default: measured(f, 'jump')?.exp ?? 30 }, lag: 0, hits }
    default: return { t: { default: 30 }, lag: 0, hits }
  }
}

/** Actions whose length gcsim decides as the fight goes (Max, 6 Dec 2026: mark them, let their length be set, take it
 * from a run): Neuvillette's Judgment lasts until it is let go or runs out, Mavuika's Flamestrider spin until a hit
 * lands, Chasca's Multitarget Fire by the shells charged, held Skills by how long they are held. Where gcsim takes the
 * length as a parameter, `param` says which and its frames, measured with gcsim's own runs (action start to the next
 * one, cc50429 + our patches): Judgment 9 frames for one tick, then 25 a tick (6 + 25 × (ticks − 1)), the whole
 * beam 176; Multitarget Fire 40, 57, 75, 89, 110, 127 frames for 1..6 shells; Nahida's held Skill 58 + hold,
 * Sayu's 110 + hold, Kirara's 72 + hold frames. */
export interface Variable {
  why: Txt
  param?: { key: string; label: Txt; min: number; max: number; step: number; def: number; seconds?: boolean; frames: (v: number) => number }
}
const HOLD = (base: number, max: number, why: Txt): Variable => ({ why, param: { key: 'hold', label: { en: 'held', ru: 'удержание' }, min: 1, max, step: 6, def: 1, seconds: true, frames: (v) => base + v } })
const CHASCA_SHELLS = [40, 57, 75, 89, 110, 127]
export function variableOf(key: string, a: string, form?: Form): Variable | undefined {
  const b = baseOf(a)
  if (key === 'Neuvillette' && b === 'charge' && !/short=1/.test(a)) return { why: { en: 'Judgment: its charging (up to 3.5 s) is shorter for every Sourcewater Droplet it takes, then the beam (up to 2.9 s) lasts until it is let go', ru: 'Суд: зарядка (до 3,5 с) короче на каждую взятую Каплю источника, затем луч (до 2,9 с) длится, пока его держат' }, param: { key: 'ticks', label: { en: 'ticks', ru: 'тиков' }, min: 1, max: 7, step: 1, def: 7, frames: (v) => Math.min(176, v <= 1 ? 9 : 6 + 25 * (v - 1)) } }
  if (key === 'Chasca' && b === 'aim' && form?.short?.en === 'Multitarget Fire') return { why: { en: 'Multitarget Fire lasts as long as shells are charged', ru: 'Огонь по множеству целей длится, пока заряжаются пули' }, param: { key: 'bullets', label: { en: 'shells', ru: 'пуль' }, min: 1, max: 6, step: 1, def: 6, frames: (v) => CHASCA_SHELLS[Math.min(6, Math.max(1, v)) - 1] } }
  if (key === 'Mavuika' && b === 'charge' && form?.table?.startsWith('bike')) return { why: { en: 'Flamestrider spins until a hit lands and Fighting Spirit lasts', ru: 'Байк крутится, пока не попадёт и пока хватает Боевого духа' } }
  if (b === 'skill' && /hold=/.test(a)) {
    if (key === 'Nahida') return HOLD(58, 300, { en: 'held as long as the mark is aimed', ru: 'держится, пока ведётся прицел' })
    if (key === 'Sayu') return HOLD(110, 600, { en: 'the roll lasts as long as it is held', ru: 'катится, пока навык удерживают' })
    if (key === 'Kirara') return HOLD(72, 600, { en: 'the dash lasts as long as it is held', ru: 'бежит, пока навык удерживают' })
  }
  if (form?.variable) return { why: form.variable }
  return undefined
}
/** an action's parameter value (`charge[ticks=4]` -> 4), undefined when not set */
export const paramOf = (a: string, k: string) => { const m = a.match(new RegExp('[[,]' + k + '=(\\d+)')); return m ? +m[1] : undefined }
/** the action with a parameter set (`charge` -> `charge[ticks=4]`) */
export function withParam(a: string, k: string, v: number): string {
  const m = a.match(/^([a-z_]+)(\[[^\]]*\])?(:\d+)?$/)
  if (!m) return a
  const ps = (m[2] ? m[2].slice(1, -1).split(',').filter(Boolean) : []).filter((x) => !x.startsWith(k + '='))
  return `${m[1]}[${[...ps, `${k}=${v}`].join(',')}]${m[3] ?? ''}`
}

/** the action without a parameter (back to gcsim's own length) */
export function withoutParam(a: string, k: string): string {
  const m = a.match(/^([a-z_]+)(\[[^\]]*\])?(:\d+)?$/)
  if (!m || !m[2]) return a
  const ps = m[2].slice(1, -1).split(',').filter((x) => x && !x.startsWith(k + '='))
  return `${m[1]}${ps.length ? `[${ps.join(',')}]` : ''}${m[3] ?? ''}`
}
/** frames each action of the list took in a gcsim run of it (its executed actions in order; an `attack:4` is four),
 * for the actions of variable length; undefined where the run does not match the list */
export function measuredFrom(executed: { f: number; c: number; a: string }[], acts: GcsimAction[],
  /** where the pass ends (frames, as the actions'): the last action runs up to it (the swap back to the first one's character off) */
  end?: number): (number | undefined)[] | undefined {
  // (swaps and waits are gcsim's own between the list's actions)
  const ex = executed.filter((x) => !/^(swap|wait|delay)/.test(x.a))
  const starts: number[] = []
  let j = 0
  for (const x of acts) {
    if (ex[j]?.c !== x.member || baseOf(ex[j].a) !== baseOf(x.a)) return undefined
    starts.push(ex[j].f)
    j += countOf(x.a)
  }
  return acts.map((x, i) => (i + 1 < acts.length ? starts[i + 1] - starts[i] - (acts[i + 1].member !== x.member ? SWAP_FRAMES : 0)
    : end !== undefined ? end - starts[i] - (acts[0].member !== x.member ? SWAP_FRAMES : 0) : undefined))
}

/** Sourcewater Droplets, things on the field in gcsim (template/sourcewaterdroplet, 878 frames each): Neuvillette's
 * Skill makes 3, his Burst 6, Sigewinne's Skill 2, the Hydro Traveler's held Skill 5 in gcsim's runs (A1: a Dewdrop
 * hit makes one a second, up to four, plus one). His Judgment takes up to 3 of any source at its start: its Legal
 * Evaluation (209 frames) is 57, 111 or all 209 frames shorter for 1, 2, 3 (gcsim neuvillette/charge.go); then 3
 * frames, the beam's ticks (173 frames whole) and its end lag before the next action; 14 frames of wind-up from a dash,
 * jump, walk or swap. Checked against gcsim runs: 210 frames Judgment to Judgment with 3 Droplets, 415 with none. */
const DROPLET_LIFE = 878
const DROPLETS: Record<string, (a: string) => number> = {
  Neuvillette: (a) => (baseOf(a) === 'skill' ? 3 : baseOf(a) === 'burst' ? 6 : 0),
  Sigewinne: (a) => (baseOf(a) === 'skill' ? 2 : 0),
  TravelerHydro: (a) => (baseOf(a) === 'skill' && /hold=[1-9]/.test(a) ? 5 : 0),
}
const LEGAL_EVAL = 209, LEGAL_CUT = [0, 57, 111, 209]
const JUDGMENT_END: Record<string, number> = { default: 51, Walk: 36, Charge: 30, Swap: 27, Burst: 0, Skill: 0, Dash: 0, Jump: 0 }
/** the Judgment's ticks as gcsim times them: 6 frames to the first, 22 to the second, 25 each after; 173 the whole beam */
const judgmentTicks = (t?: number) => (t === undefined ? 173 : Math.min(173, t <= 1 ? 6 : 6 + 22 + 25 * (t - 2)))

export interface EstStep {
  /** frame the action starts (after its swap and its wait) */
  start: number
  /** frames until the next action starts (the last action: its whole animation) */
  dur: number
  /** its whole animation (a string of attacks: up to its last hit's whole animation) */
  full: number
  /** frames of the animation the next action cuts (0 when the next one simply follows on) */
  cut: number
  /** the swap to this action's character before it */
  swap: number
  /** waiting for the Skill or Burst to come off cooldown before it */
  wait: number
  waitFor?: 'skill' | 'burst' | string
  /** a length gcsim decides as the fight goes (see Variable) */
  variable?: Variable
  /** its length taken from gcsim's last run of this list */
  fromRun?: boolean
  /** Neuvillette's Judgment: the Sourcewater Droplets it took (each shortens its Legal Evaluation) */
  drops?: number
}
export interface Estimate { steps: EstStep[]; total: number; cut: number; swaps: number; waits: number }

/** the rotation's estimated timing (frames, 60 a second) */
export function estimate(acts: GcsimAction[], keys: string[], cons: number[], forms: (Form | undefined)[] = formsOf(acts, keys, cons),
  /** frames each action took in gcsim's last run of this very list (for the actions of variable length) */
  measured?: (number | undefined)[]): Estimate {
  const steps: EstStep[] = []
  const counter = keys.map(() => 0)
  // cooldown state per member and key: charges left, when the running recharge ends
  const cd = keys.map(() => new Map<string, { left: number; max: number; end: number | null; len: number }>())
  const cds = keys.map(cdsOf)
  let t = 0, active = acts[0]?.member ?? 0, lastSwap = -Infinity
  // Sourcewater Droplets on the field: the frame each runs out
  let droplets: number[] = []
  let cutAll = 0, swaps = 0, waits = 0
  for (let i = 0; i < acts.length; i++) {
    const x = acts[i], key = keys[x.member], form = forms[i]
    const b = baseOf(x.a)
    let swap = 0
    if (x.member !== active) {
      // (a second swap within a second of the last waits for the swap cooldown)
      swap = SWAP_FRAMES + Math.max(0, lastSwap + SWAP_CD - t)
      t += swap; lastSwap = t - SWAP_FRAMES; swaps += swap
      counter[active] = 0
      active = x.member
    }
    // cooldowns: the form's own (Flins's Spearstorm), none (his short Burst), or the Skill's / Burst's
    let wait = 0, waitFor: string | undefined
    const ck = form?.cd === null ? undefined : form?.cd?.key ?? (b === 'skill' || b === 'burst' ? b : undefined)
    if (ck) {
      const len = Math.round(60 * (form?.cd?.s ?? (ck === 'burst' ? cds[x.member].burst : holdOf(x.a) > 0 ? cds[x.member].hold : cds[x.member].skill) ?? 0))
      if (len > 0) {
        const max = ck === 'skill' ? CHARGES[key]?.(cons[x.member] ?? 0) ?? 1 : 1
        const s = cd[x.member].get(ck) ?? { left: max, max, end: null, len }
        const settle = (at: number) => { while (s.end !== null && s.end <= at) { s.left++; s.end = s.left < s.max ? s.end + s.len : null } }
        settle(t)
        if (s.left === 0 && s.end !== null) { wait = s.end - t; t = s.end; settle(t); waitFor = ck }
        s.left--
        if (s.end === null) { s.end = t + len; s.len = len }
        cd[x.member].set(ck, s)
        waits += wait
      }
    }
    // the action's frames: to the next action's start (by the next action's kind), or the swap, or all of it
    const next = acts[i + 1]
    const nk = !next ? undefined : next.member !== x.member ? 'Swap' : NEXT[baseOf(next.a)] ?? 'default'
    let dur = 0, full = 0
    // (`attack:4` is four Normal Attacks, `charge:3` three Charged Attacks)
    const n = Math.max(1, +(x.a.match(/^[a-z_]+:(\d+)/)?.[1] ?? 1))
    const again = NEXT[b] ?? 'default'
    for (let k = 0; k < n; k++) {
      const hit = b === 'attack' ? counter[x.member] : 0
      const { t: tb, lag, hits } = tableOf(key, x.a, hit, form)
      const last = k === n - 1
      const to = !last ? (tb[again] ?? tb.default) : nk ? (tb[nk] ?? tb.default) - (form?.less?.[nk] ?? 0) : tb.default
      dur += to + lag
      full += (!last ? (tb[again] ?? tb.default) : tb.default) + lag
      if (b === 'attack') counter[x.member] = (hit + 1) % hits
    }
    if (b !== 'attack') counter[x.member] = 0
    for (const k of RESETS[key]?.(cons[x.member] ?? 0)[b] ?? []) cd[x.member].delete(k)
    // what a cancel cuts: an attack's, a Charged Attack's, an aimed shot's or a plunge's animation cut by anything but
    // its own string going on, and any animation cut by a dash or a jump (a Skill flowing into the Burst is not counted)
    const cancels = nk === 'Dash' || nk === 'Jump' || (['attack', 'charge', 'aim', 'high_plunge', 'low_plunge'].includes(b) && nk !== again && nk !== 'default')
    const cut = nk && cancels ? Math.max(0, full - dur) : 0
    cutAll += cut
    // (a length gcsim decides: its parameter's frames, or the last run's)
    const variable = variableOf(key, x.a, form)
    let fromRun = false
    if (variable) {
      const v = variable.param ? paramOf(x.a, variable.param.key) : undefined
      if (v !== undefined && variable.param) { dur = full = n * variable.param.frames(v) }
      if (measured?.[i] !== undefined) { dur = measured[i]!; full = Math.max(full, dur); fromRun = true }
    }
    // Neuvillette's Judgment: its Legal Evaluation shortened by the Droplets on the field when it starts
    let drops: number | undefined
    if (key === 'Neuvillette' && b === 'charge' && !/short=1/.test(x.a) && !fromRun) {
      dur = 0; full = 0
      for (let k = 0; k < n; k++) {
        droplets = droplets.filter((e) => e > t + dur).sort((p, q) => p - q)
        const took = Math.min(3, droplets.length)
        droplets = droplets.slice(took)
        drops = (drops ?? 0) + took
        const prev = k > 0 ? 'charge' : acts[i - 1] && acts[i - 1].member === x.member ? baseOf(acts[i - 1].a) : 'swap'
        const windup = ['dash', 'jump', 'walk', 'swap'].includes(prev) ? 14 : 0
        const core = windup + 3 + LEGAL_EVAL - LEGAL_CUT[took] + judgmentTicks(paramOf(x.a, 'ticks'))
        const last = k === n - 1
        dur += core + (last ? (nk ? JUDGMENT_END[nk] ?? JUDGMENT_END.default : JUDGMENT_END.default) : JUDGMENT_END.Charge)
        full += core + (last ? JUDGMENT_END.default : JUDGMENT_END.Charge)
      }
    }
    // (Droplets this action makes, for a Judgment later on)
    const made = DROPLETS[key]?.(x.a) ?? 0
    for (let k = 0; k < made; k++) droplets.push(t + DROPLET_LIFE)
    steps.push({ start: t, dur, full, cut, swap, wait, waitFor, ...(variable ? { variable } : {}), ...(fromRun ? { fromRun } : {}), ...(drops !== undefined ? { drops } : {}) })
    t += dur
  }
  return { steps, total: t, cut: cutAll, swaps, waits }
}

/** Normal Attacks to fill a wait before action `i`: whole strings first, then the longest part of one that still fits,
 * so the rotation gets no longer than it was with the wait (6 frames of slack); none for a short wait, or when an
 * attack there would change what a later action does (Durin's Normal Attack in his Skill's window is a Transmutation) */
export function fillFor(acts: GcsimAction[], keys: string[], cons: number[], i: number): { a: string[]; frames: number } | undefined {
  const base = estimate(acts, keys, cons)
  if ((base.steps[i]?.wait ?? 0) < 15) return undefined
  const member = acts[i].member, hits = Math.min(6, hitsOf(keys[member]))
  const forms0 = formsOf(acts, keys, cons).map((f) => f?.short?.en)
  const fill: string[] = []
  for (let round = 0; round < 3; round++) {
    let best: string | undefined
    for (let n = 1; n <= hits; n++) {
      const a = n === 1 ? 'attack' : `attack:${n}`
      const next = [...acts.slice(0, i), ...[...fill, a].map((x) => ({ member, a: x })), ...acts.slice(i)]
      const f1 = formsOf(next, keys, cons).map((f) => f?.short?.en)
      const j = i + fill.length + 1
      if (f1.slice(j).some((s, k) => s !== forms0[i + k]) || f1.slice(i, j).some((s) => s !== undefined)) break
      if (estimate(next, keys, cons).total > base.total + 6) break
      best = a
    }
    if (!best) break
    fill.push(best)
    if (best !== (hits === 1 ? 'attack' : `attack:${hits}`)) break
  }
  if (!fill.length) return undefined
  const e = estimate([...acts.slice(0, i), ...fill.map((a) => ({ member, a })), ...acts.slice(i)], keys, cons)
  return { a: fill, frames: e.steps.slice(i, i + fill.length).reduce((t, s) => t + s.dur, 0) }
}

/** how many hits the character's Normal Attack string has (gcsim's tables) */
export function hitsOf(key: string): number {
  const f = FRAMES[key] ?? {}
  const t = f.cancels?.attackFrames ?? f.cancels?.attackFramesNormal
  return Array.isArray(t) ? t.length : Math.min(6, f.measured?.seq['attack:6']?.length ?? 5)
}

/** where a dash can cut one Normal Attack hit at the earliest (its frame from the hit's start, gcsim's cancel table),
 * and the hit's whole animation */
export function dashCancel(key: string, a: string, hit: number, form?: Form): { at: number; full: number } {
  const { t, lag } = tableOf(key, a, hit, form)
  return { at: (t.Dash ?? t.default) + lag, full: t.default + lag }
}

/** `attack:4` is four Normal Attacks, `charge:3` three Charged Attacks: how many actions gcsim runs for one of the list */
export const countOf = (a: string) => +(a.match(/^[a-z_]+:(\d+)/)?.[1] ?? 1)
const attackOf = (n: number) => (n === 1 ? 'attack' : `attack:${n}`)
/** the list with a dash right after hit k (0-based) of the Normal Attack string at i (the string split there) */
export function dashAfter(list: GcsimAction[], i: number, k: number): GcsimAction[] {
  const x = list[i], n = countOf(x.a), dash = { member: x.member, a: 'dash' }
  if (k >= n - 1) return [...list.slice(0, i + 1), dash, ...list.slice(i + 1)]
  return [...list.slice(0, i), { member: x.member, a: attackOf(k + 1) }, dash, { member: x.member, a: attackOf(n - k - 1) }, ...list.slice(i + 1)]
}
