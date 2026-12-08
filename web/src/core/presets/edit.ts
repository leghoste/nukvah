// Editing a preset's actions (timeline stage 5): delete, duplicate and reorder the actions of a gcsim sample.
//
// The sample is cut into actions (its gcsim script: "raiden skill; xingqiu burst, attack, skill; ..."). Every hit and
// reaction of the rotation, and every buff window, belongs to the action that caused it and keeps its offset from that
// action's start. An edited list is scheduled again: a pair of actions that followed each other in the sample keeps
// gcsim's gap; a new pair takes the first action's gap corrected by its cancel table (frames.json: cancel into the new
// next action instead of the old one), and must respect the 1 s swap cooldown and Skill/Burst cooldowns.
// Energy is not modelled (plan: Bursts are available by cooldown).
// ATK SPD (engine/atkSpd.ts): the sample's gaps already have gcsim's. A Normal Attack step (or a sped-up Charged Attack)
// whose ATK SPD differs from the sample's, by the hit's buffs where it now lands or by the player's gear, gets the gap
// gcsim gives at that ATK SPD; its later steps and what they make move with it. A new pair after such a step takes its
// cancel frames at that ATK SPD too.
import { gcsimChar } from '../gcsim/config'
import { formsOf } from '../gcsim/forms'
import { hitsOf, tableOf } from '../gcsim/estimate'
import { spedFrames, spedUp } from '../engine/atkSpd'
import type { AuraSample, ReactionMark, Rotation, RotationEvent } from '../engine/rotation'
import { replayAuras, type AuraReaction } from '../engine/aura'
import type { AmpOrCatalyze } from '../engine/damage'
import { getCharacter, getKit } from '../engine/registry'
import type { Conds, Talent } from '../engine/types'
import framesData from '../../data/frames.json'
import type { GcsimTimeline } from './gcsim'

const AMP = ['vaporize', 'melt', 'aggravate', 'spread']
type Table = Record<string, number>
interface FrameChar { measured: { abil: string[]; seq: Record<string, [string, number, number, number, string][]> }; cancels: Record<string, Table | Table[]> }
const FRAMES = (framesData as unknown as { chars: Record<string, FrameChar> }).chars

export interface Unit {
  member: number
  /** gcsim action: skill, skill[hold=1], burst, attack:N, charge, aim, high_plunge, dash */
  a: string
  /** start frame in the sample */
  f: number
  /** "member|frame" of the sample hits this action made, where they could be told apart (Normal/Charged/aimed) */
  own?: string[]
  /** the steps ATK SPD shortens (each Normal Attack of the string, a sped-up Charged Attack) as gcsim ran them: start
   * frame and the string's hit it was; where gcsim recorded them */
  steps?: { f: number; hit: number }[]
}
/** ATK SPD of member `m` (fraction) with a hit's conditions: with the team as gcsim ran the sample (its gear), and as the
 * player has it now */
export interface Speed {
  sample: (m: number, conds: Conds | undefined) => number
  now: (m: number, conds: Conds | undefined) => number
}
export type Windows = Record<string, { a: number; b: number }[]>

/** "raiden skill; xingqiu burst, attack:3 x2, (attack, charge) x2" -> [{member, a}] in order */
export function parseScript(script: string, keys: string[]): { member: number; a: string }[] {
  const out: { member: number; a: string }[] = []
  for (const part of script.split(';').map((s) => s.trim()).filter(Boolean)) {
    // ("wait 200" stands by: no action of anyone)
    if (/^wait \d+$/.test(part)) continue
    const sp = part.indexOf(' ')
    const name = part.slice(0, sp).toLowerCase()
    // (by key, or by gcsim's name for it: "luminecryo" is TravelerCryo)
    const member = keys.findIndex((k) => k.toLowerCase().includes(name) || gcsimChar(k) === name)
    if (member < 0) throw new Error(`script: unknown character ${name}`)
    // split on commas outside parentheses
    const items: string[] = []
    let depth = 0, cur = ''
    for (const ch of part.slice(sp + 1)) {
      if (ch === '(') depth++
      if (ch === ')') depth--
      if (ch === ',' && !depth) { items.push(cur.trim()); cur = '' } else cur += ch
    }
    if (cur.trim()) items.push(cur.trim())
    for (const it of items) {
      const m = it.match(/^(.*?)\s+x(\d+)$/)
      const body = m ? m[1] : it
      const n = m ? +m[2] : 1
      const acts = body.startsWith('(') ? body.slice(1, -1).split(',').map((s) => s.trim()) : [body]
      for (let i = 0; i < n; i++) for (const a of acts) out.push({ member, a })
    }
  }
  return out
}

const kind = (a: string) => a.replace(/[:[].*$/, '')
const AUTO = new Set(['attack', 'charge', 'aim', 'high_plunge', 'low_plunge', 'dash', 'jump'])
const talentOf = (memberKey: string, hit: string): Talent | undefined => getKit(memberKey)?.hits.find((h) => h.id === hit)?.talent
const fitsTalent = (u: Unit, t: Talent | undefined) =>
  t === undefined ? true : t === 'auto' ? AUTO.has(kind(u.a)) : kind(u.a) === t

/** abilities (gcsim names) an action kind produces for this character, from the frame survey: abilities logged
 * after `attack`/`charge`/`aim` steps in any state, minus those that Skill/Burst steps log (coordinated attacks) */
function abilSet(key: string, k: string): { names: Set<string>; skip: Set<string>; offset: number } {
  const fc = FRAMES[key]
  const names = new Set<string>(), skip = new Set<string>(), extra = new Set<string>()
  let offset = Infinity
  for (const seq of Object.values(fc?.measured.seq ?? {}))
    for (const [act, , , , offs] of seq) {
      const ids = offs.split(' ').filter(Boolean).map((x) => { const [o, a] = x.split('.'); return { o: +o, a: fc!.measured.abil[+a] } })
      // a step's own ability is its first; others logged in the same step are extras (coordinated attacks, Surging Blade)
      if (kind(act) === k && ids.length) { names.add(ids[0].a); ids.slice(1).forEach((x) => x.a !== ids[0].a && extra.add(x.a)); offset = Math.min(offset, ids[0].o) }
      if (act === 'skill' || act === 'burst' || act.startsWith('skill[')) ids.forEach((x) => skip.add(x.a))
    }
  for (const x of skip) names.delete(x)
  for (const x of extra) if (!names.has(x) && !STEP.test(x)) skip.add(x)
  return { names, skip, offset: Number.isFinite(offset) ? offset : 0 }
}
const STEP = /Normal|Isshin \d$|Shot\) \d$/
const LIKE: Record<string, RegExp> = { attack: STEP, charge: /Charge/i, aim: /Aim|Arrow|Shell/i }

/** The sample's actions with their start frames. */
export function presetUnits(tl: GcsimTimeline): Unit[] {
  const keys = tl.team().members.map((m) => m.key)
  const used = new Set<number>()
  // the Normal Attack hit each recorded attack was: gcsim starts every string again after any other action or a swap
  const counter = keys.map(() => 0)
  const hitOf = tl.fixture.actions.map((x) => {
    if (x.a !== 'attack') { counter.fill(0); return 0 }
    const h = counter[x.c]
    counter[x.c] = (h + 1) % Math.max(1, hitsOf(keys[x.c]))
    return h
  })
  const takenHit = new Set<number>()
  const units: Unit[] = []
  let prev = 0
  for (const { member, a } of parseScript(tl.script, keys)) {
    const k = kind(a)
    // recorded by gcsim (Skill, Burst, some Charged, plunge, dash): its frame
    const exact = tl.fixture.actions.findIndex((x, j) => !used.has(j) && x.c === member && x.a === a.replace(/:\d+$/, '') && x.f >= prev)
    const j = exact >= 0 || !['skill', 'burst'].includes(k) ? exact : tl.fixture.actions.findIndex((x, j) => !used.has(j) && x.c === member && kind(x.a) === k && x.f >= prev)
    let f: number
    const own0: string[] = []
    let steps: Unit['steps']
    if (j >= 0) {
      used.add(j); f = tl.fixture.actions[j].f
      // (a string's steps are gcsim's actions in a row: attack:3 is three)
      if (spedUp(keys[member], a)) {
        const n = k === 'attack' ? +(a.split(':')[1] ?? 1) || 1 : 1
        const run = tl.fixture.actions.slice(j, j + n)
        if (run.length === n && run.every((x) => x.c === member && x.a === tl.fixture.actions[j].a)) {
          steps = run.map((x, i) => ({ f: x.f, hit: k === 'attack' ? hitOf[j + i] : 0 }))
          for (let i = 1; i < n; i++) used.add(j + i)
        }
      }
    }
    else {
      // not recorded (Normal combos, aimed shots, Charged in some states): its own hits, from the first one less its offset
      const { names, skip, offset } = abilSet(keys[member], k)
      const own = (h: GcsimTimeline['fixture']['hits'][number], i: number) => !takenHit.has(i) && h.c === member && h.f > prev && !skip.has(h.abil) && (names.has(h.abil) || !!LIKE[k]?.test(h.abil))
      const first = tl.fixture.hits.findIndex(own)
      if (first < 0) f = prev + 1
      else {
        f = Math.max(prev + 1, tl.fixture.hits[first].f - offset)
        // consume this action's hits: N steps for attack:N (a step = a run of one ability) up to the character's next
        // Charged/aimed hit; the hits within half a second for a Charged or aimed shot
        const t0 = tl.fixture.hits[first].f
        if (k !== 'attack') tl.fixture.hits.forEach((h, i) => { if (own(h, i) && h.f <= t0 + 30) { takenHit.add(i); own0.push(`${h.c}|${h.f}`) } })
        else {
          const steps = +(a.split(':')[1] ?? 1) || 1
          const other = new Set([...abilSet(keys[member], 'charge').names, ...abilSet(keys[member], 'aim').names].filter((x) => !names.has(x) && !LIKE.attack.test(x)))
          let n = 0, last = '', stop = false, lastStep = t0
          tl.fixture.hits.forEach((h, i) => {
            if (stop || h.c !== member || h.f < t0) return
            if (other.has(h.abil) || ((LIKE.charge.test(h.abil) || LIKE.aim.test(h.abil)) && !names.has(h.abil) && !LIKE.attack.test(h.abil))) { stop = true; return }
            if (!own(h, i)) return
            // a step is a new Normal Attack hit name; other hits of the combo (mirrors) ride along while it lasts
            if (STEP.test(h.abil) || names.has(h.abil)) { if (h.abil !== last) { n++; last = h.abil }; lastStep = h.f }
            else if (h.f > lastStep + 30) return
            if (n > steps) { stop = true; return }
            takenHit.add(i); own0.push(`${h.c}|${h.f}`)
          })
        }
      }
    }
    f = Math.max(f, prev)
    units.push({ member, a, f, own: own0.length ? own0 : undefined, ...(steps ? { steps } : {}) })
    prev = f
  }
  return units
}

/** cancel table of an action (attack:N -> the N-th hit's row) */
function table(key: string, a: string): Table | undefined {
  const c = FRAMES[key]?.cancels
  if (!c) return undefined
  const pick = (v: Table | Table[] | undefined, i: number) => (Array.isArray(v) ? v[Math.min(i, v.length - 1)] : v)
  const k = kind(a)
  if (k === 'attack') return pick(c.attackFrames, (+(a.split(':')[1] ?? 1) || 1) - 1)
  if (k === 'charge') return pick(c.chargeFrames, 0)
  if (k === 'aim') return pick(c.aimedFrames, 99)
  if (k === 'high_plunge') return pick(c.highPlungeFrames, 0)
  if (k === 'low_plunge') return pick(c.lowPlungeFrames, 0)
  if (k === 'dash') return pick(c.dashFrames, 0)
  if (k === 'burst') return pick(c.burstFrames, 0)
  if (k === 'skill') return a.includes('hold') ? pick(c.skillHoldFrames, 0) ?? pick(c.skillFrames, 1) : pick(c.skillPressFrames, 0) ?? pick(c.skillFrames, 0)
  return undefined
}
const NEXT: Record<string, string> = { attack: 'Attack', charge: 'Charge', aim: 'Aim', skill: 'Skill', burst: 'Burst', dash: 'Dash', jump: 'Jump', high_plunge: 'Attack', low_plunge: 'Attack' }
const cancelInto = (t: Table, prev: Unit, next: Unit | undefined) =>
  !next ? t.default : t[prev.member === next.member ? NEXT[kind(next.a)] ?? 'default' : 'Swap'] ?? t.default

/** Skill/Burst cooldown in frames from the talent's CD row (hold Skills use the second value when there is one) */
function cooldown(key: string, a: string): number {
  const k = kind(a)
  if (k !== 'skill' && k !== 'burst') return 0
  type Row = { label: { en: string }; parts: { values: number[] | null }[] }
  const tal = (getCharacter(key) as unknown as { talents: Record<string, { rows: Row[] } | undefined> }).talents[k]
  const row = tal?.rows.find((r) => r.label.en === 'CD')
  const parts = (row?.parts.filter((p) => p.values?.length) ?? []) as { values: number[] }[]
  const p = a.includes('hold') && parts[1] ? parts[1] : parts[0]
  return p ? Math.round(p.values[0] * 60) : 0
}

/** what ATK SPD changes for the action at one place of the edited order: frames its steps start later (negative:
 * sooner) than in the sample (cum, by step); `cancel`, the change to the frames from its last step to the next action
 * for another next action at the sample's ATK SPD (in place of the cancel tables' change); `speed`, what the ATK SPD it
 * has now adds to that (with its earlier steps) */
interface Retime { steps: number[]; cum: number[]; cancel: (next: Unit | undefined) => number; speed: (next: Unit | undefined) => number }
/** ATK SPD for a whole order: each place's Retime; the frames from the start of an action of the sample (index into
 * `units`) to the next one as gcsim's tables and measured hitlag give them, swap included (undefined: unknown), which
 * tells the sample's waits apart; and when each action starts without the ATK SPD change */
interface Plan { at: (Retime | undefined)[]; natural: (u: number, next: Unit | undefined) => number | undefined; base: number[] }
/** gcsim's swap: the frames between the swap's start (the cancel table's Swap) and the next character's action (seen
 * on 53 swaps of the 17 looped samples, 7 Dec 2026) */
const SWAP = 12
/** a sample's gap that much longer than its action's frames is a wait (a cooldown, energy, the loop's pace): a gap
 * between the samples' actions is either within a few frames of the tables or 14 and more longer */
const WAIT = 12

/** Rebuild the rotation for an edited action list (indices into `units`, in the new order; repeats allowed). With
 * `speed`, Normal Attack steps take the frames gcsim gives at the ATK SPD they now have (see the top of this file). */
export function editRotation(tl: GcsimTimeline, rot: Rotation, windows: Windows, units: Unit[], order: number[], speed?: Speed): { rotation: Rotation; windows: Windows; starts: number[] } {
  const owners = ownersOf(tl, rot, units)
  const first = editPass(tl, rot, windows, units, order, undefined, owners)
  if (!speed) return first.out
  // (where a step lands now, its hit has the conditions the first pass gave it)
  const plan = planFor(tl, rot, units, order, speed, owners, (i, j) => first.conds.get(`${i}|${j}`), first.out.starts)
  return plan ? editPass(tl, rot, windows, units, order, plan, owners).out : first.out
}

/** The sample as it is, at the ATK SPD the player's team has: undefined where no step's ATK SPD differs from the
 * sample's. A looped sample's pass gets longer or shorter by what its last action's end moves past the wait before
 * the next pass (as gcsim: a loop paced by a cooldown or energy keeps its length). */
export function retimeSample(tl: GcsimTimeline, rot: Rotation, windows: Windows, units: Unit[], speed: Speed): { rotation: Rotation; windows: Windows; starts: number[] } | undefined {
  const owners = ownersOf(tl, rot, units)
  const order = units.map((_, i) => i)
  const plan = planFor(tl, rot, units, order, speed, owners, (_, j) => rot.events[j].conds, units.map((u) => u.f))
  return plan ? editPass(tl, rot, windows, units, order, plan, owners, true).out : undefined
}

/** what ATK SPD changes at each place of the order (undefined: nothing anywhere) */
function planFor(tl: GcsimTimeline, rot: Rotation, units: Unit[], order: number[], speed: Speed, owners: ReturnType<typeof ownersOf>,
  condsNow: (i: number, j: number) => Conds | undefined, base: number[]): Plan | undefined {
  const keys = tl.team().members.map((m) => m.key)
  const forms = formsOf(units.map((u) => ({ member: u.member, a: u.a })), keys, tl.team().members.map((m) => m.constellation))
  const nextKey = (P: Unit, next: Unit | undefined) => (!next ? 'default' : P.member === next.member ? NEXT[kind(next.a)] ?? 'default' : 'Swap')
  // a step's own hit (its conditions are the buffs the step has): the first of its character's hits from the step's
  // start to the next step's, else the action's first
  const stepHit = (u: number, k: number) => {
    const U = units[u], st = U.steps!, a = st[k].f, b = st[k + 1]?.f ?? Infinity
    const mine = (j: number) => owners.evOwner[j] === u && !owners.evWrap[j] && 'hit' in rot.events[j] && (rot.events[j] as { member: number }).member === U.member
    let j = rot.events.findIndex((e, x) => mine(x) && e.t * 60 >= a - 1e-6 && e.t * 60 < b - 1e-6)
    if (j < 0) j = rot.events.findIndex((_, x) => mine(x))
    return j
  }
  const hitsOfUnit = units.map((U, u) => U.steps?.map((_, k) => stepHit(u, k)))
  const s0Of = units.map((U, u) => hitsOfUnit[u]?.map((j) => speed.sample(U.member, j >= 0 ? rot.events[j].conds : undefined)))
  const tables = units.map((U, u) => U.steps?.map((x) => tableOf(keys[U.member], U.a, x.hit, forms[u]).t))
  const sped = (t: Table, key: string, s: number) => spedFrames(t[key] ?? t.default, s, t.hitmark ?? 0)
  const natural = (u: number, next: Unit | undefined) => {
    const U = units[u], n = (U.steps?.length ?? 0) - 1
    const hit = n >= 0 ? U.steps![n].hit : kind(U.a) === 'attack' ? (+(U.a.split(':')[1] ?? 1) || 1) - 1 : 0
    const { t, lag } = tableOf(keys[U.member], U.a, hit, forms[u])
    if (!t) return undefined
    const key = nextKey(U, next)
    return (n >= 0 ? U.steps![n].f - U.f + sped(t, key, s0Of[u]![n]) : t[key] ?? t.default) + lag + (key === 'Swap' ? SWAP : 0)
  }
  let any = false
  const at = order.map((u, i): Retime | undefined => {
    const U = units[u]
    if (!U.steps?.length) return undefined
    const s0 = s0Of[u]!
    const s1 = hitsOfUnit[u]!.map((j) => speed.now(U.member, j >= 0 ? condsNow(i, j) : undefined))
    const n = U.steps.length - 1
    const moved = order[i + 1] !== undefined && order[i + 1] !== u + 1
    if (!s0.some((x, k) => x !== s1[k]) && !(moved && (s0[n] || s1[n]))) return undefined
    const tb = tables[u]!
    const q = (k: number, key: string, s: number) => sped(tb[k], key, s)
    const again = kind(U.a) === 'attack' ? 'Attack' : 'Charge'
    const cum = [0]
    for (let k = 0; k < n; k++) cum.push(cum[k] + q(k, again, s1[k]) - q(k, again, s0[k]))
    const orig = nextKey(U, units[u + 1])
    any = true
    return {
      steps: U.steps.map((x) => x.f), cum,
      cancel: (next) => q(n, nextKey(U, next), s0[n]) - q(n, orig, s0[n]),
      speed: (next) => cum[n] + q(n, nextKey(U, next), s1[n]) - q(n, nextKey(U, next), s0[n]),
    }
  })
  return any ? { at, natural, base } : undefined
}

/** the action each event of the sample belongs to (evOwner, an index into units), and whether it is the tail of the
 * previous pass of a looped sample (evWrap) */
function ownersOf(tl: GcsimTimeline, rot: Rotation, units: Unit[]) {
  const keys = tl.team().members.map((m) => m.key)
  const byHit = new Map<string, number>()
  units.forEach((u, i) => u.own?.forEach((h) => byHit.set(h, i)))
  // owner unit of each event: the member's latest action of the matching talent at or before it
  const ownerAt = (e: RotationEvent, shift: number): number => {
    const f = e.t * 60 + shift + 1e-6
    const m = 'member' in e ? e.member : e.owner
    const t = 'hit' in e ? talentOf(keys[m], e.hit) : undefined
    const latest = (ok: (u: Unit) => boolean) => { let r = -1; units.forEach((u, i) => { if (u.f <= f && ok(u)) r = i }); return r }
    if ('trans' in e || 'contributors' in e) return latest(() => true)
    const tagged = byHit.get(`${m}|${Math.round(e.t * 60)}`)
    if (tagged !== undefined) return tagged
    const r = latest((u) => u.member === m && fitsTalent(u, t))
    return r >= 0 ? r : latest((u) => u.member === m) >= 0 ? latest((u) => u.member === m) : latest(() => true)
  }
  // A looped sample is one pass of the loop: what lands before its first action (a Burst still running, a summon) is
  // the tail of the previous pass. It belongs to the same action of this pass, a pass length later: it moves with
  // that action and goes when the action is deleted.
  const len = tl.fixture.len ?? 0
  const evWrap = rot.events.map((e) => ownerAt(e, 0) < 0 && len > 0)
  const evOwner = rot.events.map((e, j) => ownerAt(e, evWrap[j] ? len : 0))
  return { evWrap, evOwner }
}

function editPass(tl: GcsimTimeline, rot: Rotation, windows: Windows, units: Unit[], order: number[], plan?: Plan, owners = ownersOf(tl, rot, units), loop = false) {
  const keys = tl.team().members.map((m) => m.key)
  const len = tl.fixture.len ?? 0
  const { evWrap, evOwner } = owners
  const winOwner: Record<string, number[]> = {}
  for (const [k, ws] of Object.entries(windows)) winOwner[k] = ws.map((w) => { let r = 0; units.forEach((u, i) => { if (u.f <= w.a * 60 + 1e-6) r = i }); return r })

  // cooldowns as the sample shows them (A1/A4/constellation reductions): never longer than its shortest recast
  const effCd = (U: Unit) => {
    const raw = cooldown(keys[U.member], U.a)
    const same = units.filter((x) => x.member === U.member && kind(x.a) === kind(U.a))
    const seen = Math.min(...same.slice(1).map((x, i) => x.f - same[i].f))
    return Math.min(raw, seen)
  }
  // schedule
  const starts: number[] = []
  let lastSwap = -Infinity
  const lastCast = new Map<string, number>()
  // (ATK SPD: an action the sample waited for, a cooldown or energy, starts when the previous one now ends but not
  // before it was ready, when it started without the change: the wait takes what the speed gains or loses)
  let gained = 0, waited = 0
  const next = (i: number, p: number, U: Unit, gap: number, ready: number) => {
    const R = plan?.at[i - 1], P = units[p]
    const d = R?.speed(U) ?? 0
    let f = starts[i - 1] + Math.max(1, gap + d)
    const nat = plan?.natural(p, U)
    gained += d
    if (nat !== undefined && gap - nat >= WAIT) { f = Math.max(f - (gap - nat), ready); waited += gap - nat }
    // (the 1 s between swaps; the sample kept it, as far as these frames tell)
    if (plan && P.member !== U.member) f = Math.max(f, Math.min(lastSwap + 60, ready))
    return f
  }
  order.forEach((u, i) => {
    const U = units[u]
    let f: number
    if (i === 0) f = units[order[0]].f
    else {
      const p = order[i - 1], P = units[p]
      const origNext = units[p + 1]
      let gap = (origNext?.f ?? P.f + 60) - P.f
      const R = plan?.at[i - 1]
      if (R) gap += R.cancel(U)
      else if (p + 1 !== u) {
        const tb = table(keys[P.member], P.a)
        if (tb) gap += cancelInto(tb, P, U) - cancelInto(tb, P, origNext)
      }
      f = plan ? next(i, p, U, gap, plan.base[i]) : starts[i - 1] + Math.max(1, gap)
      if (P.member !== U.member && p + 1 !== u) f = Math.max(f, lastSwap + 60)
    }
    const cdKey = `${U.member}|${kind(U.a)}`
    const cd = effCd(U)
    if (cd && lastCast.has(cdKey)) f = Math.max(f, lastCast.get(cdKey)! + cd)
    if (i > 0 && units[order[i - 1]].member !== U.member) lastSwap = f
    if (cd) lastCast.set(cdKey, f)
    starts.push(f)
  })
  // (the sample as it is, looped: frames the pass gets longer, and with it what the previous pass left at the start of
  // this one moves. A loop that waited anywhere (a cooldown, energy) is paced by that: the next pass waits as long
  // less, or more, and the pass keeps its length unless the actions get longer than the waits were. A loop with no
  // wait gets all of it, but no shorter than any Skill's or Burst's cooldown from one pass to the next.)
  let passShift = 0
  if (loop && plan && len && order.length) {
    const p = order.at(-1)!, P = units[p], U = units[order[0]]
    next(order.length, p, U, len + U.f - P.f, len + U.f)
    passShift = waited > 0 ? Math.max(0, gained - waited) : gained
    const casts = new Map<string, number[]>()
    order.forEach((u, i) => { if (effCd(units[u])) { const k = `${units[u].member}|${kind(units[u].a)}`; casts.set(k, [...(casts.get(k) ?? []), i]) } })
    for (const is of casts.values()) {
      const a = is[0], b = is.at(-1)!
      const cd = Math.min(effCd(units[order[a]]), units[order[a]].f + len - units[order[b]].f)
      passShift = Math.max(passShift, cd - (starts[a] + len - starts[b]))
    }
  }

  // windowed buffs: a hit has the buff when a window covers it and it qualified in the sample (it had the buff, or
  // was outside the buff's windows while its character did get the buff elsewhere)
  const wkeys = Object.keys(windows)
  const inside = (ws: { a: number; b: number }[] | undefined, t: number) => !!ws?.some((w) => t >= w.a - 1e-6 && t <= w.b + 1e-6)
  const who = (e: RotationEvent) => ('member' in e ? e.member : e.owner)
  const gets = new Map(wkeys.map((k) => [k, new Set(rot.events.filter((e) => e.conds?.[k] === true).map(who))]))
  // (a snapshotting hit reads its buffs when it was cast: the window is looked up at that moment)
  const readAt = (e: RotationEvent) => ('snap' in e && e.snap !== undefined ? e.snap : e.t)
  const qual = rot.events.map((e) => Object.fromEntries(wkeys.map((k) => [k, e.conds?.[k] === true || (!inside(windows[k], readAt(e)) && gets.get(k)!.has(who(e)))])))
  // a hit that has the buff in the sample outside every window of it keeps it: the windows do not explain that hit
  const stuck = rot.events.map((e) => Object.fromEntries(wkeys.map((k) => [k, e.conds?.[k] === true && !inside(windows[k], readAt(e))])))

  // hits, reactions and windows move with their action
  const moved: { e: RotationEvent; q: Record<string, boolean>; st: Record<string, boolean>; key: string }[] = []
  // elemental applications move with the hit that made them (else with their character's action)
  const samples = rot.auras ?? []
  const hitAt = new Map<string, number>()
  rot.events.forEach((e, j) => { if ('hit' in e) hitAt.set(`${e.member}|${Math.round(e.t * 60)}`, j) })
  const sampleHit = samples.map((s) => hitAt.get(`${s.member}|${Math.round(s.t * 60)}`))
  const sampleAt = (s: AuraSample, shift: number) => {
    let r = -1, any = -1
    units.forEach((u, i) => { if (u.f <= s.t * 60 + shift + 1e-6) { any = i; if (u.member === s.member) r = i } })
    return r >= 0 ? r : any
  }
  const sampleWrap = samples.map((s, k) => (sampleHit[k] !== undefined ? evWrap[sampleHit[k]!] : sampleAt(s, 0) < 0 && len > 0))
  const sampleOwner = samples.map((s, k) => (sampleHit[k] !== undefined ? evOwner[sampleHit[k]!] : sampleAt(s, sampleWrap[k] ? len : 0)))
  const movedSamples: { s: AuraSample; k: number; hit?: { e: RotationEvent } }[] = []
  // (what the previous pass of the loop left on the enemy stays where it was)
  samples.forEach((s, k) => { if (sampleOwner[k] < 0) movedSamples.push({ s, k }) })
  const out: Windows = {}
  order.forEach((u, i) => {
    const dt0 = (starts[i] - units[u].f) / 60
    // (ATK SPD: what a later step of the action makes moves with that step; sample seconds, a pass later for the tail
    // of the previous pass)
    const R = plan?.at[i]
    const dtAt = (t: number, wrap = false) => {
      const d = dt0 - (wrap ? passShift / 60 : 0)
      if (!R) return d
      const f = t * 60 + (wrap ? len : 0) + 1e-6
      let k = 0
      R.steps.forEach((x, n) => { if (x <= f) k = n })
      return d + R.cum[k] / 60
    }
    const at = new Map<number, { e: RotationEvent }>()
    const lastOf = order.lastIndexOf(u) === i
    rot.events.forEach((e, j) => {
      if (evOwner[j] !== u || (evWrap[j] && !lastOf)) return
      const dt = dtAt(e.t, evWrap[j])
      moved.push({ e: { ...e, t: e.t + dt, ...('snap' in e && e.snap !== undefined ? { snap: e.snap + dt } : {}) }, q: qual[j], st: stuck[j], key: `${i}|${j}` })
      at.set(j, moved.at(-1)!)
    })
    samples.forEach((s, k) => { if (sampleOwner[k] === u && (!sampleWrap[k] || lastOf)) movedSamples.push({ s: { ...s, t: s.t + dtAt(s.t, sampleWrap[k]) }, k, hit: sampleHit[k] !== undefined ? at.get(sampleHit[k]!) : undefined }) })
    for (const [k, ws] of Object.entries(windows)) ws.forEach((w, j) => { if (winOwner[k][j] === u) { const dt = dtAt(w.a); (out[k] ??= []).push({ a: w.a + dt, b: w.b + dt }) } })
  })
  // the auras are worked out anew for the new order (engine/aura.ts). A hit whose amplifying or catalyze reaction the
  // model gives differently than for the sample's own order takes the new one: moved off its aura, a Vaporize is lost
  let auras: AuraSample[] | undefined, marks: ReactionMark[] | undefined
  if (samples.length) {
    const amp = (rs: AuraReaction[], m: number) => rs.find((x) => x.member === m && AMP.includes(x.kind))?.kind as AmpOrCatalyze | undefined
    const base = replayAuras(samples)
    const basePred = new Map(base.steps.map((st, i) => [base.index[i], amp(base.reactions[i], st.member)]))
    const kinds = (o: Record<string, number>) => Object.keys(o).sort().join()
    const baseAuras = new Map(base.steps.map((st, i) => [base.index[i], kinds(st.before)]))
    const sorted = [...movedSamples].sort((a, b) => a.s.t - b.s.t)
    const re = replayAuras(sorted.map((x) => x.s))
    auras = re.steps
    marks = []
    re.steps.forEach((st, i) => {
      for (const r of re.reactions[i]) if (['crystallize', 'freeze', 'quicken'].includes(r.kind) || (r.kind === 'burning' && !r.dmg)) marks!.push({ t: r.f / 60, member: r.member, kind: r.kind, ...(r.ele ? { ele: r.ele } : {}) })
      const x = sorted[i], now = amp(re.reactions[i], st.member)
      // (where the hit now meets other auras than in the sample's order, the model's answer stands even if it is the same)
      if (x.hit && 'hit' in x.hit.e && (now !== basePred.get(x.k) || kinds(st.before) !== baseAuras.get(x.k))) x.hit.e = { ...x.hit.e, reaction: now }
    })
  }
  moved.sort((a, b) => a.e.t - b.e.t)
  const merged: Windows = {}
  for (const [k, ws] of Object.entries(out)) {
    const m: { a: number; b: number }[] = []
    for (const w of ws.sort((p, q) => p.a - q.a)) { const last = m.at(-1); if (last && w.a <= last.b + 1e-6) last.b = Math.max(last.b, w.b); else m.push({ ...w }) }
    merged[k] = m
  }
  // (each moved event's conditions by its place in the order and its index in the sample: what ATK SPD reads)
  const conds = new Map<string, Conds | undefined>()
  const events = moved.map(({ e, q, st, key }) => {
    if (!e.conds) { conds.set(key, undefined); return e }
    const c = { ...e.conds }
    for (const k of wkeys) if (typeof c[k] === 'boolean' && !st[k]) c[k] = q[k] && inside(merged[k], readAt(e))
    conds.set(key, c)
    return { ...e, conds: c }
  })
  const end = Math.max(0, ...events.map((e) => e.t), ...starts.map((f) => f / 60))
  const duration = loop && len ? rot.duration + passShift / 60 : Math.max(1, Math.ceil(end))
  return { out: { rotation: { ...rot, duration, ...(loop && len && rot.looped ? { looped: duration } : {}), events, auras, marks }, windows: merged, starts }, evOwner, evWrap, conds }
}
