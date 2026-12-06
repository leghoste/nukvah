// T1 of the build optimizer: a scenario (team + frozen rotation) compiled into a function of one member's artifact
// stats. The rotation's events are grouped by condition state as simulate() does. In each state a buff is split by what
// it reads: one that reads no stat which can move with the member's artifacts is added once; the others run again for
// every candidate, through the same four fixed-point passes computeTeamStats() makes. Which stats can move is worked out
// key by key (Kazuha's A4 moves his teammates' Elemental DMG Bonus, not their ATK). Damage terms that read no moving
// stat are summed once; equal hits in one state are merged.
// The result must equal simulate() with those artifacts (compile.test.ts holds it to 1e-9 on every preset); whatever
// this file cannot prove constant, it recomputes.
import { condDefaults, condKey, condValue, finalize, ITERATIONS, memberBase, scaleStats, tallyOf, targets, teamBuffs } from '../engine/aggregate'
import { add } from '../engine/statsUtil'
import { ampMulti, catalyzeAdd, combineRolled, enemyRes, evalHit, lunarReactionPart, stellarSwirlPart, transformativeHit, type AmpOrCatalyze } from '../engine/damage'
import { critMult, defMult, resMult } from '../formulas'
import { rowOf } from '../engine/rows'
import { getKit, param } from '../engine/registry'
import { hitTalentLevel } from '../kits/util'
import { artifactStatsOf } from '../engine/kqms'
import { isFlat, isReaction, isTrans, timedSets, type Rotation, type RotationEvent } from '../engine/rotation'
import type { Buff, BuffCtx, Conds, HitDef, Stats, StatsOut, TeamCtx } from '../engine/types'

/** the stats an artifact can carry (main or sub), in the order of an artifact vector */
export const ART_KEYS = ['hp', 'hp_', 'atk', 'atk_', 'def', 'def_', 'eleMas', 'enerRech_', 'critRate_', 'critDMG_', 'heal_',
  'physical_dmg_', 'pyro_dmg_', 'hydro_dmg_', 'electro_dmg_', 'cryo_dmg_', 'anemo_dmg_', 'geo_dmg_', 'dendro_dmg_'] as const
/** a vector's keys: the artifact stats first, then any the scenario adds (static 2-piece bonuses: burst_dmg_...) */
export type VecKeys = readonly string[]
export const vectorOf = (s: Stats, keys: VecKeys = ART_KEYS): Float64Array => { const v = new Float64Array(keys.length); keys.forEach((k, i) => { v[i] = s[k] ?? 0 }); return v }
export const statsOfVector = (v: ArrayLike<number>, keys: VecKeys = ART_KEYS): Stats => { const s: Stats = {}; keys.forEach((k, i) => { if (v[i]) s[k] = v[i] }); return s }
const FINAL = new Set(['hp', 'atk', 'def', 'eleMas'])

interface Pair { buff: Buff; owner: number; target: number; scale: number }

interface State {
  team: TeamCtx
  tally: BuffCtx['tally']
  base: BuffCtx['base']
  readCond: (owner: number, id: string) => number | boolean | string | undefined
  /** flat stats per member (the optimised member's without its artifacts) */
  flat: Stats[]
  /** totals and premods going into each pass (the non-dependent members' are what every candidate sees) */
  inTotal: Stats[][]
  inPremod: Stats[][]
  /** per pass, the sum of the constant buffs on each dependent member */
  fixed: Stats[][]
  /** buffs that must run again per candidate */
  pairs: Pair[]
  /** final totals and premods of the reference candidate */
  total: Stats[]
  premod: Stats[]
  /** a state with nothing to re-run: the member's accumulated stats without its artifacts, and scratch totals that an
   * evaluation overwrites in place (no allocation per candidate) */
  fast?: { pre: Stats; acc: Stats; tot: Stats; pm: Stats; total: Stats[]; premod: Stats[] }
  /** evaluation number whose totals `cur` holds */
  gen: number
  /** the pass from which the non-dependent members' inputs and the constant sums no longer change: once the dependent
   * members' totals repeat after such a pass, the remaining passes would repeat them too */
  stableFrom?: number
  cur?: { total: Stats[]; premod: Stats[] }
}

type Get = (si: number) => { total: Stats[]; premod: Stats[] }
type Term =
  | { kind: 'hit'; state: number; member: number; lender: number; hit: HitDef; reaction?: AmpOrCatalyze; share: number; count: number; live?: number }
  | { kind: 'lunar'; state: number; reaction: RotationEvent & { contributors: number[] }; by: number[]; count: number }
  | { kind: 'trans'; state: number; member: number; trans: Parameters<typeof transformativeHit>[1]; swirlEle?: Parameters<typeof transformativeHit>[4]; count: number }
  | { kind: 'flat'; state: number; member: number; flat: number; element: Parameters<typeof enemyRes>[2] }

export interface Compiled {
  member: number
  /** members whose stats follow the optimised member's artifacts (itself included) */
  dependent: number[]
  states: number
  /** buffs re-run per candidate, summed over states */
  livePairs: number
  /** damage terms re-evaluated per candidate (equal hits merged) */
  liveTerms: number
  /** of those, the ones computed straight from the vector */
  pureTerms: number
  /** damage that no candidate changes */
  constant: number
  /** the rotation's total damage with `real` as the member's artifact stats (mains + subs, engine fractions; a Stats
   * object or a vector in the compiled keys' order, ART_KEYS unless given) */
  evaluate: (real: Stats | ArrayLike<number>) => number
  /** the same, with each member's share (index = member) */
  evaluateBy: (real: Stats | ArrayLike<number>) => number[]
  /** the member's final stats in a state (the first by default) for `real` (a copy) */
  statsOf: (real: Stats | ArrayLike<number>, state?: number) => Stats
  /** bounds over every vector between lo and hi: `top`, the damage at hi (damage only rises with stats), and a linear
   * one, c + u·v (u written into `u`): the pure terms' McCormick bounds plus everything else at hi */
  bounds: (lo: ArrayLike<number>, hi: ArrayLike<number>, u: Float64Array) => { top: number; c: number }
}

/** the member's artifact stats as the engine has them now (a library build's `real`, or the KQM standard's) */
export const currentReal = (team: TeamCtx, i: number): Stats => ({ ...artifactStatsOf(team.members[i].artifacts) })

const stateKey = (active: number, conds: Conds | undefined) => `${active}|${conds ? JSON.stringify(conds) : ''}`

/** what a piece of code read: per member, the stat keys (ALL when it listed them: a spread, Object.entries) */
const ALL = '*'
type Reads = Map<number, Set<string>>
const noteRead = (r: Reads, i: number, k: string) => { let s = r.get(i); if (!s) r.set(i, (s = new Set())); s.add(k) }

/** a Stats array whose reads are written down, member by member and key by key */
function watched(arr: Stats[], r: Reads): Stats[] {
  const wrap = (s: Stats, i: number) => new Proxy(s, {
    get(t, p, rcv) { if (typeof p === 'string') noteRead(r, i, p); return Reflect.get(t, p, rcv) },
    has(t, p) { if (typeof p === 'string') noteRead(r, i, p); return Reflect.has(t, p) },
    ownKeys(t) { noteRead(r, i, ALL); return Reflect.ownKeys(t) },
  })
  const items = arr.map((s, i) => (s ? wrap(s, i) : s))
  return new Proxy(items, {
    get(t, p, rcv) {
      if (p === 'map' || p === 'forEach' || p === 'reduce' || p === 'filter' || p === 'some' || p === 'every' || p === 'find' || p === Symbol.iterator) t.forEach((_, i) => noteRead(r, i, ALL))
      return Reflect.get(t, p, rcv)
    },
  })
}

/** stat keys whose change moves another key of the totals (finalize makes hp, atk, def, eleMas from these) */
const DERIVED: [string, string[]][] = [['hp', ['hp_', 'hp', 'base_hp']], ['atk', ['atk_', 'atk', 'base_atk', 'atk_total']], ['def', ['def_', 'def']], ['eleMas', ['eleMas', 'eleMas_total']]]

/** the keys of each member that can change with the optimised member's artifacts */
class Dep {
  keys = new Map<number, Set<string>>()
  constructor(member: number) { this.keys.set(member, new Set([ALL])) }
  has(i: number) { return !!this.keys.get(i)?.size }
  members() { return [...this.keys.keys()].filter((i) => this.has(i)).sort((a, b) => a - b) }
  /** does code with these reads see a changing key? */
  touches(r: Reads) {
    for (const [i, ks] of r) {
      const d = this.keys.get(i)
      if (!d?.size) continue
      if (d.has(ALL) || ks.has(ALL)) return true
      for (const k of ks) if (d.has(k)) return true
    }
    return false
  }
  /** keys a changing buff writes on its target; false when nothing new */
  add(i: number, ks: Iterable<string>) {
    let d = this.keys.get(i)
    if (!d) this.keys.set(i, (d = new Set()))
    if (d.has(ALL)) return false
    let changed = false
    for (const k of ks) if (!d.has(k)) { d.add(k); changed = true }
    for (const [out, from] of DERIVED) if (!d.has(out) && from.some((k) => d!.has(k))) { d.add(out); changed = true }
    return changed
  }
}

export function compileScenario(team0: TeamCtx, rot: Rotation, member: number, opts: { probes?: Stats[]; keys?: VecKeys } = {}): Compiled {
  // (set effects timed by the rotation's own events, as simulate() has them)
  rot = timedSets(team0, rot)
  const keys = opts.keys ?? ART_KEYS
  const real0 = currentReal(team0, member)
  // the member without its artifacts' own stats (sets stay: they are part of the compiled scenario)
  const team: TeamCtx = { ...team0, members: team0.members.map((m, i) => (i === member ? { ...m, artifacts: { ...m.artifacts, real: {} } } : m)) }
  const bases = team.members.map(memberBase)
  const baseArr = bases.map((b) => b.base)
  const probes = opts.probes ?? [real0, boosted(real0)]

  // states: as simulate() keys them, plus those another event borrows stats from (live EM, a contributor's own state)
  const states: State[] = []
  const index = new Map<string, number>()
  const stateOf = (active: number, conds: Conds | undefined): number => {
    const k = stateKey(active, conds)
    let i = index.get(k)
    if (i === undefined) { i = states.length; index.set(k, i); states.push(prepare(team, active, conds, bases, baseArr)) }
    return i
  }
  for (const e of rot.events) stateOf(e.active ?? rot.active, e.conds)
  for (const e of rot.events) {
    if (isReaction(e)) for (const c of Object.values(e.condsBy ?? {})) stateOf(e.active ?? rot.active, c)
    else if (!isTrans(e) && !isFlat(e) && e.live) stateOf(e.live.active, e.live.conds)
  }

  // which stats follow the optimised member's artifacts: all of its own, then every key a buff writes when it reads one
  // of them (and what finalize makes of those keys)
  const dep = new Dep(member)
  const reads = new Map<string, Reads>()
  const outs = new Map<string, Set<string>>()
  states.forEach((st, si) => {
    for (const probe of probes) instrument(st, member, probe, (pi, seen, out) => {
      const k = `${si}:${pi}`
      const r = reads.get(k) ?? new Map<number, Set<string>>()
      for (const [i, ks] of seen) for (const x of ks) noteRead(r, i, x)
      reads.set(k, r)
      const o = outs.get(k) ?? new Set<string>()
      for (const x of Object.keys(out)) o.add(x)
      outs.set(k, o)
    })
  })
  const liveSet = new Set<string>()
  for (let changed = true; changed;) {
    changed = false
    states.forEach((st, si) => st.pairs.forEach((p, pi) => {
      const k = `${si}:${pi}`
      if (liveSet.has(k)) return
      const r = reads.get(k)
      if (!r || !dep.touches(r)) return
      liveSet.add(k)
      dep.add(p.target, outs.get(k) ?? [])
      changed = true
    }))
  }
  const dependent = dep.members()
  const depSet = new Set(dependent)

  // per state: the reference run, the constant sums per pass, the pairs to re-run
  let livePairs = 0
  states.forEach((st, si) => {
    const all = st.pairs
    const live = new Set<number>()
    all.forEach((_, pi) => { if (liveSet.has(`${si}:${pi}`)) live.add(pi) })
    reference(st, member, real0, live, depSet)
    st.pairs = all.filter((_, pi) => live.has(pi))
    livePairs += st.pairs.length
    if (!st.pairs.length) {
      // only the member itself moves here (another member moves only through a buff that must re-run)
      const pre = add({ ...st.flat[member] }, st.fixed[ITERATIONS - 1][member])
      const acc: Stats = { ...pre }
      for (const k of keys) acc[k] = pre[k] ?? 0
      const tot = finalize(st.base[member], acc), pm = finalize(st.base[member], acc, false)
      const total = st.total.slice(), premod = st.premod.slice()
      total[member] = tot; premod[member] = pm
      st.fast = { pre, acc, tot, pm, total, premod }
    }
  })

  // damage terms: each event is worked out once with its reads written down; those that read a moving key are kept
  // (equal hits in one state merged), the rest are summed now
  const constBy = team.members.map(() => 0)
  const terms: Term[] = []
  const hitTerms = new Map<string, Term & { kind: 'hit' }>()
  const ownerOf = (t: Term) => (t.kind === 'lunar' ? (t.reaction as unknown as { owner: number }).owner : t.member)
  for (const e of rot.events) {
    const active = e.active ?? rot.active
    const si = stateOf(active, e.conds)
    let t: Term
    if (isTrans(e)) t = { kind: 'trans', state: si, member: e.member, trans: e.trans, swirlEle: e.swirlEle, count: e.count ?? 1 }
    else if (isFlat(e)) {
      if (e.raw) { constBy[e.member] += e.flat; continue }
      t = { kind: 'flat', state: si, member: e.member, flat: e.flat, element: e.element }
    } else if (isReaction(e)) t = { kind: 'lunar', state: si, reaction: e, by: e.contributors.map((c) => (e.condsBy?.[c] ? stateOf(active, e.condsBy[c]) : si)), count: e.count }
    else {
      const row = rowOf(states[si].team, e.member, e.hit)
      if (!row) throw new Error(`Unknown hit ${team.members[e.member].key}.${e.hit}`)
      const hit = e.element ? { ...row.hit, element: e.element } : row.hit
      const live = e.live && (e.reaction === 'aggravate' || e.reaction === 'spread') ? stateOf(e.live.active, e.live.conds) : undefined
      t = { kind: 'hit', state: si, member: e.member, lender: row.lender, hit, reaction: e.reaction, share: e.share ?? 1, count: e.count ?? 1, live }
    }
    const r: Reads = new Map()
    const v = termValue(t, (x) => ({ total: watched(states[x].total, r), premod: watched(states[x].premod, r) }), states, team)
    if (!dep.touches(r)) { constBy[ownerOf(t)] += v; continue }
    if (t.kind === 'hit') {
      const k = `${si}|${t.member}|${t.hit.id}|${t.hit.element}|${t.reaction ?? ''}|${t.share}|${t.live ?? ''}`
      const was = hitTerms.get(k)
      if (was) { was.count += t.count; continue }
      hitTerms.set(k, t)
    }
    terms.push(t)
  }
  const constant = constBy.reduce((a, x) => a + x, 0)
  // a talent hit of the member itself in a state with nothing to re-run, whose own code reads none of its stats, is a
  // plain function of the vector; the rest read the state's totals
  const pures: { f: (v: ArrayLike<number>) => number; lin: Pure['lin']; owner: number }[] = []
  const generics: { f: (get: Get) => number; owner: number; state: number; lin?: ReturnType<typeof semiBound> }[] = []
  for (const t of terms) {
    const k = pureKernel(t, states, member, keys)
    if (k) pures.push({ ...k, owner: ownerOf(t) })
    else generics.push({ f: kernelOf(t, states, team), owner: ownerOf(t), state: t.state,
      lin: talentKind(t, states, member) === 'semi' ? semiBound(t as Term & { kind: 'hit' }, states[t.state], member, keys) : undefined })
  }
  states.forEach((st) => { if (!st.fast) st.stableFrom = stableFrom(st, depSet) })

  let gen = 0
  const vec = new Float64Array(keys.length)
  const toVec = (real: Stats | ArrayLike<number>): ArrayLike<number> => {
    if (typeof (real as ArrayLike<number>).length === 'number') return real as ArrayLike<number>
    keys.forEach((k, i) => { vec[i] = (real as Stats)[k] ?? 0 })
    return vec
  }
  const begin = (real: Stats | ArrayLike<number>): Get => {
    const v = toVec(real) // (a Stats object is copied into `vec`, which evaluate() then reads again)
    const g = ++gen
    let realStats: Stats | undefined
    return (si) => {
      const st = states[si]
      if (st.gen === g) return st.cur!
      st.gen = g
      if (st.fast) st.cur = updateFast(st, member, v, keys)
      else st.cur = run(st, member, (realStats ??= statsOfVector(v, keys)), dependent)
      return st.cur
    }
  }
  return {
    member,
    dependent,
    states: states.length,
    livePairs,
    liveTerms: terms.length,
    pureTerms: pures.length,
    constant,
    evaluate: (real) => {
      const get = begin(real)
      const v = toVec(real)
      let sum = constant
      for (const k of pures) sum += k.f(v)
      for (const k of generics) sum += k.f(get)
      return sum
    },
    evaluateBy: (real) => {
      const get = begin(real)
      const v = toVec(real)
      const out = [...constBy]
      for (const k of pures) out[k.owner] += k.f(v)
      for (const k of generics) out[k.owner] += k.f(get)
      return out
    },
    statsOf: (real, si = 0) => ({ ...begin(real)(si).total[member] }),
    bounds: (lo, hi, u) => {
      u.fill(0)
      const get = begin(hi)
      let top = constant, c = constant
      for (const k of generics) {
        const v = k.f(get)
        top += v
        c += k.lin ? k.lin(lo, hi, u, get(k.state)) : v
      }
      for (const k of pures) { top += k.f(hi); c += k.lin(lo, hi, u) }
      return { top, c }
    },
  }
}

/** the member's stats in a state with nothing to re-run: written into the state's scratch objects */
function updateFast(st: State, member: number, v: ArrayLike<number>, keys: VecKeys) {
  const f = st.fast!
  const { pre, acc, tot, pm } = f
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i]
    const x = (pre[k] ?? 0) + v[i]
    acc[k] = x
    if (!FINAL.has(k)) { tot[k] = x; pm[k] = x }
  }
  // finalize(), in place
  const b = st.base[member]
  const hp = (b.hp + (acc.base_hp ?? 0)) * (1 + (acc.hp_ ?? 0)) + (acc.hp ?? 0)
  const atk0 = (b.atk + (acc.base_atk ?? 0)) * (1 + (acc.atk_ ?? 0)) + (acc.atk ?? 0)
  const def = b.def * (1 + (acc.def_ ?? 0)) + (acc.def ?? 0)
  tot.hp = hp; pm.hp = hp
  tot.atk = atk0 + (acc.atk_total ?? 0); pm.atk = atk0
  tot.def = def; pm.def = def
  tot.eleMas = (acc.eleMas ?? 0) + (acc.eleMas_total ?? 0); pm.eleMas = acc.eleMas ?? 0
  return f
}

/** a second probe: every stat of the member's artifacts raised, so a buff that reads a stat only above some value is
 * seen reading it */
function boosted(real: Stats): Stats {
  const out: Stats = {}
  for (const [k, v] of Object.entries(real)) out[k] = v * 1.5
  for (const k of ['hp', 'hp_', 'atk', 'atk_', 'def', 'def_', 'eleMas', 'enerRech_', 'critRate_', 'critDMG_']) out[k] = (out[k] ?? 0) + (k.endsWith('_') ? 0.3 : k === 'eleMas' ? 200 : 1000)
  return out
}

function prepare(team0: TeamCtx, active: number, conds: Conds | undefined, bases: ReturnType<typeof memberBase>[], baseArr: BuffCtx['base']): State {
  const team: TeamCtx = { ...team0, active, conds: { ...team0.conds, ...conds } }
  const defaults = condDefaults(team)
  const readCond = (owner: number, id: string) => { const k = condKey(team, owner, id); return team.conds[k] ?? defaults[k] }
  const pairs: Pair[] = []
  for (const { owner, buff } of teamBuffs(team)) {
    const cv = condValue(team, owner, buff)
    if (cv === false || cv === 0 || cv === undefined) continue
    const scale = buff.cond?.kind === 'toggle' && typeof cv === 'number' && cv > 0 && cv < 1 ? cv : 1
    for (const target of targets(buff, owner, team)) pairs.push({ buff, owner, target, scale })
  }
  return { team, tally: tallyOf(team), base: baseArr, readCond, flat: bases.map((b) => b.flat), inTotal: [], inPremod: [], fixed: [], pairs, total: [], premod: [], gen: 0 }
}

const ctxOf = (st: State, owner: number, target: number, total: Stats[], premod: Stats[]): BuffCtx => ({
  team: st.team, owner, target, total, premod, tally: st.tally, base: st.base, member: (i) => st.team.members[i], cond: (id) => st.readCond(owner, id),
})

const flatsWith = (st: State, member: number, real: Stats) => st.flat.map((f, i) => (i === member ? add({ ...f }, real) : f))

/** computeTeamStats() for one candidate, writing down what each pair reads and writes */
function instrument(st: State, member: number, real: Stats, note: (pair: number, seen: Reads, out: StatsOut) => void) {
  const flats = flatsWith(st, member, real)
  let total = flats.map((f, i) => finalize(st.base[i], f))
  let premod = flats.map((f, i) => finalize(st.base[i], f, false))
  for (let it = 0; it < ITERATIONS; it++) {
    const acc = flats.map((f) => ({ ...f }))
    st.pairs.forEach((p, pi) => {
      const seen: Reads = new Map()
      const s = p.buff.value(ctxOf(st, p.owner, p.target, watched(total, seen), watched(premod, seen)))
      note(pi, seen, s)
      if (!Object.keys(s).length) return
      add(acc[p.target], p.scale !== 1 ? scaleStats(s, p.scale) : s)
    })
    total = acc.map((s, i) => finalize(st.base[i], s))
    premod = acc.map((s, i) => finalize(st.base[i], s, false))
  }
}

/** the reference run: the totals going into each pass, the constant sums on dependent members, the final stats */
function reference(st: State, member: number, real: Stats, live: Set<number>, dep: Set<number>) {
  const flats = flatsWith(st, member, real)
  let total = flats.map((f, i) => finalize(st.base[i], f))
  let premod = flats.map((f, i) => finalize(st.base[i], f, false))
  for (let it = 0; it < ITERATIONS; it++) {
    st.inTotal.push(total); st.inPremod.push(premod)
    const acc = flats.map((f) => ({ ...f }))
    const fixed: Stats[] = flats.map(() => ({}))
    st.pairs.forEach((p, pi) => {
      const s = p.buff.value(ctxOf(st, p.owner, p.target, total, premod))
      if (!Object.keys(s).length) return
      const v = p.scale !== 1 ? scaleStats(s, p.scale) : s
      add(acc[p.target], v)
      if (dep.has(p.target) && !live.has(pi)) add(fixed[p.target], v)
    })
    st.fixed.push(fixed)
    total = acc.map((s, i) => finalize(st.base[i], s))
    premod = acc.map((s, i) => finalize(st.base[i], s, false))
  }
  st.total = total; st.premod = premod
}

/** one candidate's totals in a state with buffs to re-run: the dependent members' four passes, the rest as referenced */
function run(st: State, member: number, real: Stats, dep: number[]): { total: Stats[]; premod: Stats[] } {
  const flatK = add({ ...st.flat[member] }, real)
  const flatOf = (j: number) => (j === member ? flatK : st.flat[j])
  let total = st.inTotal[0].slice(), premod = st.inPremod[0].slice()
  for (const j of dep) { total[j] = finalize(st.base[j], flatOf(j)); premod[j] = finalize(st.base[j], flatOf(j), false) }
  for (let it = 0; it < ITERATIONS; it++) {
    if (it > 0) {
      const t = st.inTotal[it].slice(), p = st.inPremod[it].slice()
      for (const j of dep) { t[j] = total[j]; p[j] = premod[j] }
      total = t; premod = p
    }
    const acc: Stats[] = []
    for (const j of dep) acc[j] = add({ ...flatOf(j) }, st.fixed[it][j])
    for (const p of st.pairs) {
      const s = p.buff.value(ctxOf(st, p.owner, p.target, total, premod))
      if (!Object.keys(s).length) continue
      add(acc[p.target], p.scale !== 1 ? scaleStats(s, p.scale) : s)
    }
    const nt = total.slice(), np = premod.slice()
    for (const j of dep) { nt[j] = finalize(st.base[j], acc[j]); np[j] = finalize(st.base[j], acc[j], false) }
    const repeat = st.stableFrom !== undefined && it + 1 >= st.stableFrom && it + 1 < ITERATIONS && dep.every((j) => sameStats(nt[j], total[j]) && sameStats(np[j], premod[j]))
    total = nt; premod = np
    if (repeat) break
  }
  return { total, premod }
}

function sameStats(a: Stats, b: Stats) {
  let n = 0
  for (const k in a) { if (a[k] !== b[k]) return false; n++ }
  for (const k in b) { void k; n-- }
  return n === 0
}

/** the first pass from which every later pass gets the same non-dependent inputs and constant sums */
function stableFrom(st: State, dep: Set<number>): number | undefined {
  const same = (a: number, b: number) => st.inTotal[a].every((x, j) => dep.has(j) || (sameStats(x, st.inTotal[b][j]) && sameStats(st.inPremod[a][j], st.inPremod[b][j])))
    && [...dep].every((j) => sameStats(st.fixed[a][j], st.fixed[b][j]))
  let from = ITERATIONS - 1
  while (from > 0 && same(from - 1, ITERATIONS - 1)) from--
  for (let a = from; a < ITERATIONS - 1; a++) if (!same(a, ITERATIONS - 1)) return undefined
  return from
}

function termValue(t: Term, get: Get, states: State[], team: TeamCtx): number {
  switch (t.kind) {
    case 'hit': { const s = get(t.state); return hitValue(t, states[t.state], s.total, s.premod, t.live !== undefined ? get(t.live).total : undefined) }
    case 'trans': return transformativeHit(get(t.state).total[t.member], t.trans, team.members[t.member].level, team.enemy, t.swirlEle) * t.count
    case 'flat': return t.flat * resMult(enemyRes(get(t.state).total[t.member], team.enemy, t.element))
    case 'lunar': return lunarValue(t, (s) => get(s).total, team)
  }
}

const hitCtx = (t: Term & { kind: 'hit' }, st: State, total: Stats[], premod: Stats[]): BuffCtx =>
  t.lender === t.member ? ctxOf(st, t.member, t.member, total, premod) : { ...ctxOf(st, t.lender, t.lender, total, premod), target: t.member }

function hitValue(t: Term & { kind: 'hit' }, st: State, total: Stats[], premod: Stats[], liveTotal: Stats[] | undefined): number {
  const ctx = hitCtx(t, st, total, premod)
  if (t.hit.enabled && !t.hit.enabled(ctx)) return 0
  const extra: StatsOut | undefined = t.hit.extra?.(ctx)
  const special = (t.hit.special?.(ctx) ?? 1) * t.share
  const lm = st.team.members[t.lender]
  const lv = hitTalentLevel(lm, getKit(lm.key)!, t.hit.talent, total[t.lender])
  let stats = total[t.member]
  if (liveTotal) stats = { ...stats, reactEleMas: liveTotal[t.member].eleMas ?? 0 }
  const m = st.team.members[t.member]
  return evalHit(t.hit, stats, extra, lv, st.team.enemy, m.level, special, t.reaction).avg * t.count
}

/** a term as a function of the evaluation's totals: talent hits with plain multipliers get their own arithmetic (the
 * same steps, in the same order, as damage.ts talentParts), everything else goes through the engine's functions */
function kernelOf(t: Term, states: State[], team: TeamCtx): (get: Get) => number {
  if (t.kind !== 'hit') return (get) => termValue(t, get, states, team)
  const h = t.hit, k = h.kind
  if (k.type !== 'talent' || typeof k.scaling === 'function') return (get) => termValue(t, get, states, team)
  const st = states[t.state]
  const scal = Object.entries(k.scaling) as [string, number[]][]
  const ele = h.element, move = h.move
  const K = {
    dmg: `${ele}_dmg_`, mdmg: `${move}_dmg_`, cr: `${ele}_critRate_`, mcr: `${move}_critRate_`, cd: `${ele}_critDMG_`, mcd: `${move}_critDMG_`,
    inc: `${ele}_dmgInc`, minc: `${move}_dmgInc`, mult: `${move}_dmg_mult`,
  }
  const normalEle = move === 'normal' && ele !== 'physical'
  const lm = st.team.members[t.lender], kit = getKit(lm.key)!
  const charLevel = st.team.members[t.member].level
  const enemy = st.team.enemy
  const closures = !!(h.enabled || h.extra || h.special)
  return (get) => {
    const { total, premod } = get(t.state)
    let s = total[t.member]
    let extra: StatsOut | undefined, special = t.share
    if (closures) {
      const ctx = hitCtx(t, st, total, premod)
      if (h.enabled && !h.enabled(ctx)) return 0
      extra = h.extra?.(ctx)
      special = (h.special?.(ctx) ?? 1) * t.share
    }
    if (t.live !== undefined) s = { ...s, reactEleMas: get(t.live).total[t.member].eleMas ?? 0 }
    if (extra) s = add({ ...s }, extra)
    const lv = hitTalentLevel(lm, kit, h.talent, total[t.lender])
    let mvStat = 0
    for (let i = 0; i < scal.length; i++) mvStat = mvStat + param(scal[i][1], lv) * (s[scal[i][0]] ?? 0)
    const mult = special * (1 + (s[K.mult] ?? 0))
    const dmgBonus = (s.dmg_ ?? 0) + (s[K.dmg] ?? 0) + (s[K.mdmg] ?? 0) + (normalEle ? s.normalEle_dmg_ ?? 0 : 0)
    const cr = (s.critRate_ ?? 0) + (s[K.cr] ?? 0) + (s[K.mcr] ?? 0)
    const cd = (s.critDMG_ ?? 0) + (s[K.cd] ?? 0) + (s[K.mcd] ?? 0)
    const def = defMult(charLevel, { level: enemy.level, res: 0, defReduction: Math.min(s.enemyDefRed_ ?? 0, 0.9), defIgnore: s.enemyDefIgn_ ?? 0 })
    let v = mvStat * mult
    v = v + ((s[K.inc] ?? 0) + (s[K.minc] ?? 0) + (s.all_dmgInc ?? 0))
    v = v + catalyzeAdd(s, ele, t.reaction, charLevel)
    v = v * (1 + dmgBonus)
    v = v * def
    v = v * resMult(enemyRes(s, enemy, ele))
    v = v * ampMulti(s, ele, t.reaction)
    return v * critMult(cr, cd) * t.count
  }
}

/** a talent hit of the optimised member in a state with nothing to re-run, as arithmetic on the vector: the stats
 * that the vector does not carry are this state's constants (the member's stats move only with its pieces here) */
/** a pure term: its value, and a linear upper bound over a box of vectors (c + u·v >= value for lo <= v <= hi; u is
 * added into `u`, c returned) */
interface Pure { f: (v: ArrayLike<number>) => number; lin: (lo: ArrayLike<number>, hi: ArrayLike<number>, u: Float64Array) => number }

/** a talent hit of the member in a state with nothing to re-run: 'pure' when its own code reads none of the member's
 * stats, 'semi' when it does (exact through the totals; bounded with that code's values at the box's top: the bonuses
 * a row's code adds only grow with stats) */
function talentKind(t: Term, states: State[], member: number): 'pure' | 'semi' | undefined {
  if (t.kind !== 'hit' || t.member !== member || t.lender !== member || t.live !== undefined) return undefined
  const st = states[t.state]
  const k = t.hit.kind
  if (!st.fast || k.type !== 'talent' || typeof k.scaling === 'function') return undefined
  const h = t.hit
  if (!(h.enabled || h.extra || h.special)) return 'pure'
  const r: Reads = new Map()
  const ctx = hitCtx(t, st, watched(st.total, r), watched(st.premod, r))
  if (h.enabled) h.enabled(ctx)
  h.extra?.(ctx); h.special?.(ctx)
  return r.has(member) ? 'semi' : 'pure'
}

function pureKernel(t: Term, states: State[], member: number, keys: VecKeys): Pure | undefined {
  if (t.kind !== 'hit' || talentKind(t, states, member) !== 'pure') return undefined
  const st = states[t.state]
  const h = t.hit
  let extra: StatsOut | undefined, special = t.share
  if (h.enabled || h.extra || h.special) {
    const ctx = hitCtx(t, st, st.total, st.premod)
    if (h.enabled && !h.enabled(ctx)) return { f: () => 0, lin: () => 0 }
    extra = h.extra?.(ctx)
    special = (h.special?.(ctx) ?? 1) * t.share
  }
  return talentArith(t, st, member, keys, extra, special)
}

/** the linear bound of a 'semi' term: its own code run at the box's top, then the pure arithmetic's bound */
function semiBound(t: Term & { kind: 'hit' }, st: State, member: number, keys: VecKeys) {
  return (lo: ArrayLike<number>, hi: ArrayLike<number>, u: Float64Array, atHi: { total: Stats[]; premod: Stats[] }) => {
    const ctx = hitCtx(t, st, atHi.total, atHi.premod)
    if (t.hit.enabled && !t.hit.enabled(ctx)) return 0
    return talentArith(t, st, member, keys, t.hit.extra?.(ctx), (t.hit.special?.(ctx) ?? 1) * t.share).lin(lo, hi, u)
  }
}

/** a talent hit's damage as arithmetic on the vector, with its row's extra stats and special multiplier given */
function talentArith(t: Term & { kind: 'hit' }, st: State, member: number, keys: VecKeys, extra: StatsOut | undefined, special: number): Pure {
  const h = t.hit, k = h.kind as Extract<HitDef['kind'], { type: 'talent' }>
  const pre = st.fast!.pre, b = st.base[member]
  const idx = (key: string) => keys.indexOf(key)
  const ex = (key: string) => (extra?.[key] ?? 0)
  // a stat as the kernel reads it: the constant part, the vector's index (or -1), and the row's extra
  const term = (key: string) => ({ c: pre[key] ?? 0, i: idx(key), e: ex(key), has: extra ? key in extra : false })
  const read = (q: { c: number; i: number; e: number; has: boolean }, v: ArrayLike<number>) => {
    const x = q.i >= 0 ? q.c + v[q.i] : q.c
    return q.has ? x + q.e : x
  }
  const ele = h.element, move = h.move
  const lv = hitTalentLevel(st.team.members[member], getKit(st.team.members[member].key)!, h.talent, st.total[member])
  const mvs = (Object.entries(k.scaling as Record<string, number[]>)).map(([stat, arr]) => ({ stat, mv: param(arr, lv) }))
  const charLevel = st.team.members[member].level
  const enemy = st.team.enemy
  // what never moves here: flat additions, DMG% from buffs, crit from buffs, DEF and RES multipliers (read from the
  // reference totals with the row's extra on top, as evalHit does)
  const s0: Stats = extra ? add({ ...st.total[member] }, extra) : st.total[member]
  const g0 = (key: string) => s0[key] ?? 0
  const def = defMult(charLevel, { level: enemy.level, res: 0, defReduction: Math.min(g0('enemyDefRed_'), 0.9), defIgnore: g0('enemyDefIgn_') })
  const res = resMult(enemyRes(s0, enemy, ele))
  const flatInc = g0(`${ele}_dmgInc`) + g0(`${move}_dmgInc`) + g0('all_dmgInc')
  const multK = g0(`${move}_dmg_mult`)
  const qDmg = term('dmg_'), qEle = term(`${ele}_dmg_`), qMove = term(`${move}_dmg_`), qNE = term('normalEle_dmg_')
  const normalEle = move === 'normal' && ele !== 'physical'
  const qCr = term('critRate_'), qCrE = term(`${ele}_critRate_`), qCrM = term(`${move}_critRate_`)
  const qCd = term('critDMG_'), qCdE = term(`${ele}_critDMG_`), qCdM = term(`${move}_critDMG_`)
  // finalize's inputs
  const qHp_ = term('hp_'), qHp = term('hp'), qAtk_ = term('atk_'), qAtk = term('atk'), qDef_ = term('def_'), qDef = term('def'), qEm = term('eleMas')
  const baseHp = b.hp + (pre.base_hp ?? 0), baseAtk = b.atk + (pre.base_atk ?? 0), atkTotal = pre.atk_total ?? 0, emTotal = pre.eleMas_total ?? 0
  const accOf = (q: { c: number; i: number }, v: ArrayLike<number>) => (q.i >= 0 ? q.c + v[q.i] : q.c)
  const reaction = t.reaction
  const reactKey = reaction === 'vaporize' || reaction === 'melt' ? 'amp' : reaction === 'aggravate' || reaction === 'spread' ? 'cat' : ''
  const needEm = !!reactKey
  const exHp = ex('hp'), exAtk = ex('atk'), exDef = ex('def'), exEm = ex('eleMas')
  const has = (key: string) => (extra ? key in extra : false)
  const count = t.count
  const f = (v: ArrayLike<number>) => {
    // finalize(): hp, atk, def, eleMas from the accumulated stats (as updateFast), then the row's extra
    let mvStat = 0
    for (let i = 0; i < mvs.length; i++) {
      const st2 = mvs[i].stat
      let x: number
      if (st2 === 'hp') { x = baseHp * (1 + accOf(qHp_, v)) + accOf(qHp, v); if (has('hp')) x = x + exHp }
      else if (st2 === 'atk') { x = baseAtk * (1 + accOf(qAtk_, v)) + accOf(qAtk, v) + atkTotal; if (has('atk')) x = x + exAtk }
      else if (st2 === 'def') { x = b.def * (1 + accOf(qDef_, v)) + accOf(qDef, v); if (has('def')) x = x + exDef }
      else if (st2 === 'eleMas') { x = accOf(qEm, v) + emTotal; if (has('eleMas')) x = x + exEm }
      else x = read(term(st2), v)
      mvStat = mvStat + mvs[i].mv * x
    }
    const mult = special * (1 + multK)
    const dmgBonus = read(qDmg, v) + read(qEle, v) + read(qMove, v) + (normalEle ? read(qNE, v) : 0)
    const cr = read(qCr, v) + read(qCrE, v) + read(qCrM, v)
    const cd = read(qCd, v) + read(qCdE, v) + read(qCdM, v)
    let x = mvStat * mult
    x = x + flatInc
    if (needEm) {
      let em = accOf(qEm, v) + emTotal
      if (has('eleMas')) em = em + exEm
      const sEm: Stats = { eleMas: em, aggravate_dmg_: g0('aggravate_dmg_'), spread_dmg_: g0('spread_dmg_'), vaporize_dmg_: g0('vaporize_dmg_'), melt_dmg_: g0('melt_dmg_') }
      x = x + catalyzeAdd(sEm, ele, reaction, charLevel)
      x = x * (1 + dmgBonus)
      x = x * def
      x = x * res
      x = x * ampMulti(sEm, ele, reaction)
    } else {
      x = x + 0
      x = x * (1 + dmgBonus)
      x = x * def
      x = x * res
    }
    return x * critMult(cr, cd) * count
  }

  // --- the linear upper bound (McCormick over the box): every factor is increasing in the vector; products of two
  // positive factors p in [pL, pH], g in [gL, gH] satisfy p·g <= pH·g + gL·p - pH·gL ---
  const K = keys.length
  type Aff = Float64Array // [0..K-1] coefficients, [K] constant
  const aff = () => new Float64Array(K + 1)
  const addQ = (A: Aff, q: { c: number; i: number; e: number; has: boolean }, scale = 1) => { A[K] += (q.c + (q.has ? q.e : 0)) * scale; if (q.i >= 0) A[q.i] += scale }
  const at = (A: Aff, v: ArrayLike<number>) => { let x = A[K]; for (let i = 0; i < K; i++) if (A[i]) x += A[i] * v[i]; return x }
  const lo3 = (A: Aff, lo: ArrayLike<number>, hi: ArrayLike<number>) => { let x = A[K]; for (let i = 0; i < K; i++) if (A[i]) x += A[i] * (A[i] > 0 ? lo[i] : hi[i]); return x }
  const hi3 = (A: Aff, lo: ArrayLike<number>, hi: ArrayLike<number>) => { let x = A[K]; for (let i = 0; i < K; i++) if (A[i]) x += A[i] * (A[i] > 0 ? hi[i] : lo[i]); return x }
  // the parts that do not depend on the box
  const X1 = aff()
  for (const { stat, mv } of mvs) {
    const m = mv * special * (1 + multK)
    if (stat === 'hp') { X1[K] += m * (baseHp * (1 + qHp_.c) + qHp.c + (has('hp') ? exHp : 0)); if (qHp_.i >= 0) X1[qHp_.i] += m * baseHp; if (qHp.i >= 0) X1[qHp.i] += m }
    else if (stat === 'atk') { X1[K] += m * (baseAtk * (1 + qAtk_.c) + qAtk.c + atkTotal + (has('atk') ? exAtk : 0)); if (qAtk_.i >= 0) X1[qAtk_.i] += m * baseAtk; if (qAtk.i >= 0) X1[qAtk.i] += m }
    else if (stat === 'def') { X1[K] += m * (b.def * (1 + qDef_.c) + qDef.c + (has('def') ? exDef : 0)); if (qDef_.i >= 0) X1[qDef_.i] += m * b.def; if (qDef.i >= 0) X1[qDef.i] += m }
    else if (stat === 'eleMas') { X1[K] += m * (qEm.c + emTotal + (has('eleMas') ? exEm : 0)); if (qEm.i >= 0) X1[qEm.i] += m }
    else addQ(X1, term(stat), m)
  }
  X1[K] += flatInc
  const EM = aff(); EM[K] = qEm.c + emTotal + (has('eleMas') ? exEm : 0); if (qEm.i >= 0) EM[qEm.i] += 1
  const D = aff(); D[K] = 1; addQ(D, qDmg); addQ(D, qEle); addQ(D, qMove); if (normalEle) addQ(D, qNE)
  const CR = aff(); addQ(CR, qCr); addQ(CR, qCrE); addQ(CR, qCrM)
  const CD = aff(); addQ(CD, qCd); addQ(CD, qCdE); addQ(CD, qCdM)
  const bonusOfR = (r: string) => g0(`${r}_dmg_`)
  const emStats = (em: number): Stats => ({ eleMas: em, aggravate_dmg_: g0('aggravate_dmg_'), spread_dmg_: g0('spread_dmg_'), vaporize_dmg_: g0('vaporize_dmg_'), melt_dmg_: g0('melt_dmg_') })
  // catalyze and amplifying are concave in EM: the tangent at the box's middle lies above them
  const cat0 = reactKey === 'cat' ? catalyzeAdd(emStats(0), ele, reaction, charLevel) / (1 + bonusOfR(reaction!)) : 0
  const amp0 = reactKey === 'amp' ? ampMulti(emStats(0), ele, reaction) / (1 + bonusOfR(reaction!)) : 0
  const U = aff(), G = aff()
  // multiply the bound U (value in [pL, pH]) by a factor with upper bound G (value in [gL, gH])
  const mul = (pH: number, gL: number) => { for (let i = 0; i <= K; i++) U[i] = pH * G[i] + gL * U[i]; U[K] -= pH * gL }
  const lin = (lo: ArrayLike<number>, hi: ArrayLike<number>, u: Float64Array) => {
    // X = X1 + catalyze(EM)
    U.set(X1)
    let pL = lo3(X1, lo, hi), pH = hi3(X1, lo, hi)
    const emL = lo3(EM, lo, hi), emH = hi3(EM, lo, hi)
    if (reactKey === 'cat' && cat0) {
      const m = (emL + emH) / 2
      const cm = catalyzeAdd(emStats(m), ele, reaction, charLevel), slope = cat0 * 6000 / ((m + 1200) * (m + 1200))
      for (let i = 0; i <= K; i++) U[i] += slope * EM[i]
      U[K] += cm - slope * m
      pL += catalyzeAdd(emStats(emL), ele, reaction, charLevel); pH += catalyzeAdd(emStats(emH), ele, reaction, charLevel)
    }
    // × (1 + DMG%)
    G.set(D)
    let gL = lo3(D, lo, hi), gH = hi3(D, lo, hi)
    mul(pH, gL); pL *= gL; pH *= gH
    // × DEF × RES (constants)
    const kc = def * res
    for (let i = 0; i <= K; i++) U[i] *= kc
    pL *= kc; pH *= kc
    // × amplifying
    if (reactKey === 'amp' && amp0) {
      const m = (emL + emH) / 2
      const am = ampMulti(emStats(m), ele, reaction), slope = amp0 * (25 / 9) * 1400 / ((m + 1400) * (m + 1400))
      G.fill(0)
      for (let i = 0; i <= K; i++) G[i] = slope * EM[i]
      G[K] += am - slope * m
      gL = ampMulti(emStats(emL), ele, reaction); gH = ampMulti(emStats(emH), ele, reaction)
      mul(pH, gL); pL *= gL; pH *= gH
    }
    // × (1 + min(1, CR)·CD)
    const crL = lo3(CR, lo, hi), crH = hi3(CR, lo, hi), cdL = lo3(CD, lo, hi), cdH = hi3(CD, lo, hi)
    const rL = Math.min(1, Math.max(0, crL)), rH = Math.min(1, Math.max(0, crH))
    // R >= min(1, CR): CR itself when the box stays under 100% (or overshoots it less than it falls short), else 1
    const useCr = crL >= 0 && (crH <= 1 || crH - 1 <= 1 - crL)
    G.fill(0)
    for (let i = 0; i <= K; i++) G[i] = rH * CD[i] + (useCr ? cdL * CR[i] : 0)
    G[K] += 1 - rH * cdL + (useCr ? 0 : cdL)
    gL = 1 + rL * Math.max(0, cdL); gH = 1 + rH * cdH
    mul(pH, gL)
    for (let i = 0; i < K; i++) u[i] += U[i] * count
    return U[K] * count
  }
  void at
  return { f, lin }
}

function lunarValue(t: Term & { kind: 'lunar' }, totals: (si: number) => Stats[], team: TeamCtx): number {
  const e = t.reaction as unknown as { reaction: string; mult?: number; contributors: number[] }
  const r = e.reaction
  const one = combineRolled(e.contributors.map((i, j) => {
    const st = totals(t.by[j])[i]
    return r === 'stellarswirl' || r === 'stellardetonation' ? stellarSwirlPart(st, team.members[i].level, team.enemy, e.mult ?? (r === 'stellarswirl' ? 0.75 : 2), r === 'stellarswirl' ? 'anemo' : 'cryo')
      : lunarReactionPart(st, r as Parameters<typeof lunarReactionPart>[1], team.members[i].level, team.enemy)
  }))
  return one * t.count
}
