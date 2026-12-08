// Rotation simulation: a list of timed events, each a hit, a lunar reaction or a transformative reaction, with condition overrides.
import { computeTeamStats, type TeamStats } from './aggregate'
import { combineRolled, enemyRes, evalHit, lunarReactionPart, stellarSwirlPart, transformativeHit, type AmpOrCatalyze, type Transformative } from './damage'
import { resMult } from '../formulas'
import { rowCtx, rowLevel, rowOf } from './rows'
import type { Conds, Element, Lunar, TeamCtx } from './types'

export interface HitEvent {
  t: number
  member: number
  hit: string
  /** number of identical hits (e.g. 2 for a ×2 row) */
  count?: number
  conds?: Conds
  /** on-field character at this moment; defaults to the rotation's */
  active?: number
  /** the character on the field as the hit lands, where `active` is another: the state its buffs are read in (a hit
   * built while its own character was on the field keeps that character's on-field values) */
  field?: number
  /** amplifying or catalyze reaction this hit triggers */
  reaction?: AmpOrCatalyze
  /** this event is one of several equal parts of the hit ("67.6%+67.6%"): its multiplier is scaled by `share`, while
   * flat additions (Aggravate/Spread, dmgInc) count in full, as they do per game hit */
  share?: number
  /** the hit's element when it differs from the kit row's: a Normal/Charged/Plunging Attack infused by someone else
   * (Candace's Burst, Chongyun's field, Bennett C6), as gcsim logged it */
  element?: Element
  /** seconds into the rotation when this hit's buffs were read, when that is earlier than the hit (a snapshot) */
  snap?: number
  /** a snapshotting hit that triggers Aggravate or Spread: the conditions and on-field character at the hit itself.
   * The reaction's bonus uses the character's Elemental Mastery of that moment, not the snapshot's */
  live?: { conds: Conds; active: number }
}

export interface ReactionEvent {
  t: number
  reaction: Lunar | 'stellarswirl' | 'stellardetonation'
  /** Stellar Swirl: the hit's multiplier (0.75 for the reaction; 2 or 3 for the vortex's Detonation, by its stacks) */
  mult?: number
  /** members whose individual hits are combined (0.6 / 0.3 / 0.05 / 0.05) */
  contributors: number[]
  /** number of reaction hits at this moment (may be fractional when a rate is averaged) */
  count: number
  /** member credited in breakdowns */
  owner: number
  conds?: Conds
  /** conditions of a contributor other than the owner, where its own state differs (a rotation run by gcsim) */
  condsBy?: Record<number, Conds>
  active?: number
}

/** A transformative reaction (Overloaded, Swirl, ...) triggered by `member` */
export interface TransEvent {
  t: number
  trans: Transformative
  member: number
  /** element swirled (Swirl only) */
  swirlEle?: Element
  count?: number
  conds?: Conds
  active?: number
}

/** Damage from a flat amount that only the enemy's RES reduces (no DEF, crit or bonuses): Ocean-Hued Clam's Sea-Dyed
 * Foam, 90% of the healing it gathered, as gcsim logs it for that foam */
export interface FlatEvent {
  t: number
  member: number
  flat: number
  element: Element
  label: string
  conds?: Conds
  active?: number
  /** `flat` is gcsim's own expected damage of a hit no kit row matches: counted as it is (RES already applied), so
   * the hit is not lost; the page says how many such hits a run has */
  raw?: boolean
  /** the amplifying or catalyze reaction gcsim logged for a `raw` hit (already in its damage; kept for the counts) */
  reaction?: AmpOrCatalyze
}

/** One elemental application on the (first) enemy, as the run logged it: who applied what, how much gauge, and the
 * auras on the enemy just before and just after, in gauge units (1U = gcsim durability 25) */
export interface AuraSample {
  t: number
  member: number
  element: string
  /** gauge of the application itself (1U, 2U, 4U) */
  gauge: number
  before: Record<string, number>
  after: Record<string, number>
  abil: string
}

/** A reaction on the timeline. `kind`: vaporize, melt, aggravate, spread, the transformative ones (overloaded,
 * shattered, swirl...), the Lunar ones, and those without damage of their own (crystallize, freeze, quicken, burning) */
export interface ReactionMark { t: number; member: number; kind: string; ele?: string }

export type RotationEvent = HitEvent | ReactionEvent | TransEvent | FlatEvent
export const isReaction = (e: RotationEvent): e is ReactionEvent => 'contributors' in e
export const isTrans = (e: RotationEvent): e is TransEvent => 'trans' in e
export const isFlat = (e: RotationEvent): e is FlatEvent => 'flat' in e

export interface Rotation {
  /** seconds covered by `events` */
  duration: number
  /** how many rotations `events` contains (results are shown per rotation) */
  rotations: number
  /** one pass of a looped run, this long (s): its end leads into its start, so what it did in its last moments also
   *  happened this much before its start (the pass's own length, which an edit of its actions does not change) */
  looped?: number
  /** a nuke: one pass from the fight's start up to its last hit, not a loop (see Fixture.once): its damage is shown for
   * this window, not as DPS */
  once?: true
  active: number
  events: RotationEvent[]
  /** what gcsim logged over the rotation per character, for the timeline: HP % ('hp'), Bond of Life % of Max HP
   * ('bond'), Furina's Fanfare ('fanfare') and healing received ('heal', one point per heal) */
  /** seconds into the rotation when the enemy died (a fight until the kill, enemy.hp set) */
  killedAt?: number
  /** enemy not killed within the rotation: how many rotations it takes (estimate; killedAt is then that many rotations) */
  killRotations?: number
  meters?: { member: number; kind: 'hp' | 'bond' | 'fanfare' | 'heal'; pts: { t: number; v: number }[] }[]
  /** elemental applications on the first enemy with the auras around them (the run's element log) */
  auras?: AuraSample[]
  /** reactions that are not rotation events: no damage of their own (crystallize, freeze, quicken, burning) */
  marks?: ReactionMark[]
}

const TRANS_ABIL = /^(overload|electrocharged|superconduct|swirl|shatter|bloom|burgeon|hyperbloom|burning|lunarcharged|lunarbloom|lunarcrystallize)/
const TRANS_NAME: Record<string, string> = { overload: 'overloaded', shatter: 'shattered' }

/** Every reaction of the rotation in time order: the amplified and catalyzed hits, the transformative and Lunar
 * reaction events, and the marks without damage. This list is what the timeline shows and what the reaction counts
 * are checked against gcsim with. */
export function reactionMarks(rot: Rotation): ReactionMark[] {
  const out: ReactionMark[] = [...(rot.marks ?? [])]
  for (const e of rot.events) {
    if (isTrans(e)) out.push({ t: e.t, member: e.member, kind: e.trans, ...(e.swirlEle ? { ele: e.swirlEle } : {}) })
    else if (isReaction(e)) out.push({ t: e.t, member: e.owner, kind: e.reaction })
    else if (isFlat(e)) { if (e.reaction) out.push({ t: e.t, member: e.member, kind: e.reaction }) }
    else if (e.reaction) out.push({ t: e.t, member: e.member, kind: e.reaction })
    else if (e.hit.startsWith('gcsim:')) {
      // a gcsim run shown with gcsim's own damage (gcsim/parse.ts): reactions are damage entries named after them
      const m = e.hit.slice(6).toLowerCase().match(TRANS_ABIL)
      if (m && !e.hit.includes('(self damage)') && /^gcsim:(overload|electrocharged|superconduct|swirl-\w+|shatter|bloom|burgeon|hyperbloom|burning|lunar\w+)(ed)?( \(aoe\))?$/i.test(e.hit)) out.push({ t: e.t, member: e.member, kind: TRANS_NAME[m[1]] ?? m[1], ...(m[1] === 'swirl' ? { ele: e.hit.slice(6).toLowerCase().split('-')[1]?.split(' ')[0] } : {}) })
    }
  }
  return out.sort((a, b) => a.t - b.t)
}

/** How many times each reaction happened, per member: { 0: { melt: 4 }, 2: { overloaded: 3 } } */
export function reactionCounts(rot: Rotation): Record<number, Record<string, number>> {
  const out: Record<number, Record<string, number>> = {}
  for (const m of reactionMarks(rot)) { const k = m.kind.replace(/-\w+$/, ''); (out[m.member] ??= {})[k] = (out[m.member][k] ?? 0) + 1 }
  return out
}

export interface EventResult {
  t: number
  member: number
  id: string
  label: string
  dmg: number
  base: number
}

export interface RotationResult {
  total: number
  dps: number
  events: EventResult[]
  byMember: number[]
}

const LUNAR_REACTIONS = new Set<string>(['lunarcharged', 'lunarbloom', 'lunarcrystallize'])
/** characters whose party turns Bloom into Lunar-Bloom (goGear LUNAR_BLOOMERS) */
const LUNAR_BLOOM_BY = new Set(['Lauma', 'Nefer'])

/**
 * Set effects whose uptime follows the rotation's own events, written onto each event as conditions (a condition the
 * event already carries, or one the player set for the team, stays as it is):
 * - Night of the Sky's Unveiling 4pc: Gleaming Moon: Intent lasts 4s after a party member triggers a Lunar reaction
 *   while the holder is on the field (game text). Damage that is only "considered Lunar-Charged DMG" (Flins's Burst)
 *   triggers nothing: the game words it apart ("trigger Lunar reactions or inflict Lunar Reaction DMG", Columbina's
 *   Skill), and gcsim listens to the reaction events only (nightoftheskysunveiling.go). The party's +10% Lunar
 *   Reaction DMG lasts while some holder has Intent (gcsim). Lunar reaction damage events stand for the triggers.
 * - Aubade of Morningstar and Moon 4pc: the off-field bonus stays for the holder's first 3s on the field ("This effect
 *   will disappear after the equipping character is active for 3s", game text; gcsim aubade.go).
 */
export function timedSets(team: TeamCtx, rot: Rotation): Rotation {
  const holders = (set: string) => team.members.map((m, i) => (!m.ghost && (m.artifacts.sets[set] ?? 0) >= 4 ? i : -1)).filter((i) => i >= 0)
  const nsu = holders('NightOfTheSkysUnveiling'), aubade = holders('AubadeOfMorningstarAndMoon')
  if (!nsu.length && !aubade.length) return rot
  const activeOf = (e: RotationEvent) => e.active ?? rot.active
  // (a snapshotting hit carries the moment its buffs were read, and the character on the field then)
  const at = (e: RotationEvent) => (!isReaction(e) && !isTrans(e) && !isFlat(e) && e.snap !== undefined ? e.snap : e.t)
  const sorted = [...rot.events].sort((a, b) => at(a) - at(b))
  const within = (ts: number[], t: number) => { let lo = 0, hi = ts.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ts[m] < t - 4 - 1e-9) lo = m + 1; else hi = m } return lo < ts.length && ts[lo] <= t + 1e-9 }
  // when the character on the field took it: the last event before its run (the swap lies between that and the run's
  // first event; the time to the first hit is mostly the new character's own animation). Hits and Lunar reactions
  // give the field (a transformative reaction gcsim logs without it has its trigger's name). The rotation is a loop: a
  // character on the field at its end and start never swapped in (Flins alone: no 3s at the start).
  const fieldOf = (e: RotationEvent) => (!isReaction(e) && !isTrans(e) && !isFlat(e) && e.field !== undefined ? e.field : activeOf(e))
  const field = sorted.filter((e) => !isTrans(e) && !isFlat(e))
  // (a run holds the moments after the previous run's last event, up to its own last one)
  const runs: { a: number; from: number; swap: number }[] = []
  const atEnd = field.length ? fieldOf(field[field.length - 1]) : undefined
  let last = 0
  for (const e of field) {
    const a = fieldOf(e)
    if (!runs.length) runs.push({ a, from: -Infinity, swap: a === atEnd ? -Infinity : 0 })
    else if (a !== runs[runs.length - 1].a) runs.push({ a, from: last, swap: last })
    last = at(e)
  }
  const runAt = (x: number) => {
    let lo = 0, hi = runs.length
    while (lo < hi) { const m = (lo + hi) >> 1; if (runs[m].from < x - 1e-9) lo = m + 1; else hi = m }
    return runs[lo - 1] as { a: number; from: number; swap: number } | undefined
  }
  const swapIn = (x: number, a: number) => { const r = runAt(x); return r && r.a === a ? r.swap : undefined }
  // Lunar reactions: the applications that trigger them, where the run logged its element applications (a reaction is
  // triggered on every application of one element onto the other's aura; its damage, a thundercloud's lightning,
  // comes later), else the Lunar reaction damage events. Intent windows per holder: those while it is on the field.
  const kinds = new Set(rot.events.filter(isReaction).map((e) => e.reaction).filter((r) => LUNAR_REACTIONS.has(r)))
  // (Lunar-Bloom deals no damage of its own, so no reaction event stands for it: with a Lunar-Bloom character in the
  // party, Dendro onto Hydro and Hydro onto Dendro are its triggers, as gcsim's OnLunarBloom; Columbina's off-field
  // Hydro on Lauma's Dendro gives an on-field Nefer her Gleaming Moon: Intent)
  if (team.members.some((m) => !m.ghost && LUNAR_BLOOM_BY.has(m.key))) kinds.add('lunarbloom')
  const PAIRS: Record<string, [string, string][]> = { lunarcharged: [['electro', 'hydro'], ['hydro', 'electro']], lunarbloom: [['dendro', 'hydro'], ['hydro', 'dendro']], lunarcrystallize: [['geo', 'hydro']] }
  const applied = (rot.auras ?? []).filter((a) => a.member >= 0 && [...kinds].some((k) => PAIRS[k].some(([el, on]) => a.element === el && (a.before[on] ?? 0) > 0))).map((a) => a.t)
  const lunarAt = (applied.length ? applied : rot.events.filter((e) => isReaction(e) && LUNAR_REACTIONS.has(e.reaction)).map((e) => e.t)).sort((a, b) => a - b)
  // (a looped pass, a preset's sample or the rotation panel's run: the triggers at its end reach into its start, as the
  // pass before it ended the same way)
  const trig = nsu.map((i) => { const own = lunarAt.filter((t) => runAt(t)?.a === i); return rot.looped ? [...own.map((t) => t - rot.looped!), ...own] : own })
  const key = (i: number, id: string) => `${team.members[i].key}.${id}`
  const own = (k: string) => k in team.conds
  const derive = (e: RotationEvent, conds: Conds | undefined): Conds | undefined => {
    const out: Conds = { ...conds }
    let changed = false
    const put = (k: string, v: boolean) => { if (own(k) || k in out) return; out[k] = v; changed = true }
    if (nsu.length) {
      const on = nsu.map((_, j) => within(trig[j], at(e)))
      nsu.forEach((i, j) => put(key(i, 'nsuIntent'), on[j]))
      // (only the first holder's copy of the party bonus counts: gear/index.ts gleamingMoonBuff)
      put(key(nsu[0], 'gleamingMoon_intent'), on.some(Boolean))
    }
    for (const i of aubade) {
      if (fieldOf(e) !== i) continue
      const from = swapIn(at(e), i)
      if (from !== undefined && at(e) - from < 3 - 1e-9) put(key(i, 'aubadeGrace'), true)
    }
    return changed ? out : conds
  }
  const events = rot.events.map((e): RotationEvent => {
    const conds = derive(e, e.conds)
    if (isReaction(e) && e.condsBy) return { ...e, conds, condsBy: Object.fromEntries(Object.entries(e.condsBy).map(([i, c]) => [i, derive(e, c) ?? {}])) }
    if (!isReaction(e) && !isTrans(e) && !isFlat(e) && e.live) return { ...e, conds, live: { ...e.live, conds: derive(e, e.live.conds) ?? {} } }
    return conds === e.conds ? e : { ...e, conds }
  })
  return { ...rot, events }
}

export function simulate(team: TeamCtx, rot: Rotation, lang: 'en' | 'ru' = 'en'): RotationResult {
  rot = timedSets(team, rot)
  const cache = new Map<string, TeamStats>()
  const statsFor = (conds: Conds | undefined, active: number) => {
    const key = `${active}|${conds ? JSON.stringify(conds) : ''}`
    let ts = cache.get(key)
    if (!ts) {
      ts = computeTeamStats({ ...team, active, conds: { ...team.conds, ...conds } })
      cache.set(key, ts)
    }
    return { ts, ctxTeam: { ...team, active, conds: { ...team.conds, ...conds } } }
  }

  const events: EventResult[] = []
  for (const e of rot.events) {
    const active = e.active ?? rot.active
    const { ts, ctxTeam } = statsFor(e.conds, active)
    if (isTrans(e)) {
      const n = e.count ?? 1
      const dmg = transformativeHit(ts.total[e.member], e.trans, team.members[e.member].level, team.enemy, e.swirlEle) * n
      events.push({ t: e.t, member: e.member, id: e.trans, label: e.trans, dmg, base: dmg })
      continue
    }
    if (isFlat(e)) {
      // (gcsim's own damage for a hit no kit row matches: none against an enemy immune to its element)
      const dmg = e.raw ? (e.element && team.enemy.immune?.includes(e.element) ? 0 : e.flat) : e.flat * resMult(enemyRes(ts.total[e.member], team.enemy, e.element))
      events.push({ t: e.t, member: e.member, id: e.raw ? 'gcsim' : 'flat', label: e.label, dmg, base: dmg })
      continue
    }
    if (isReaction(e)) {
      const r = e.reaction
      const one = combineRolled(e.contributors.map((i) => {
        const st = (e.condsBy?.[i] ? statsFor(e.condsBy[i], active).ts : ts).total[i]
        return r === 'stellarswirl' || r === 'stellardetonation' ? stellarSwirlPart(st, team.members[i].level, team.enemy, e.mult ?? (r === 'stellarswirl' ? 0.75 : 2), r === 'stellarswirl' ? 'anemo' : 'cryo')
          : lunarReactionPart(st, r, team.members[i].level, team.enemy)
      }))
      events.push({ t: e.t, member: e.owner, id: e.reaction, label: e.reaction, dmg: one * e.count, base: 0 })
      continue
    }
    const m = team.members[e.member]
    // (its own kit's row, or one a teammate's kit lends it: Nicole's Arcane Projections)
    const row = rowOf(ctxTeam, e.member, e.hit)
    if (!row) throw new Error(`Unknown hit ${m.key}.${e.hit}`)
    const hit = row.hit
    const ctx = rowCtx(ctxTeam, ts, e.member, row)
    if (hit.enabled && !hit.enabled(ctx)) continue
    const extra = hit.extra?.(ctx)
    const special = (hit.special?.(ctx) ?? 1) * (e.share ?? 1)
    const lv = rowLevel(ctxTeam, ts, row)
    let stats = ts.total[e.member]
    if (e.live && (e.reaction === 'aggravate' || e.reaction === 'spread')) stats = { ...stats, reactEleMas: statsFor(e.live.conds, e.live.active).ts.total[e.member].eleMas ?? 0 }
    const r = evalHit(e.element ? { ...hit, element: e.element } : hit, stats, extra, lv, team.enemy, m.level, special, e.reaction)
    const n = e.count ?? 1
    events.push({ t: e.t, member: e.member, id: hit.id, label: hit.label[lang], dmg: r.avg * n, base: r.base * n })
  }
  const total = events.reduce((a, e) => a + e.dmg, 0)
  const byMember = team.members.map((_, i) => events.filter((e) => e.member === i).reduce((a, e) => a + e.dmg, 0))
  return { total, dps: total / rot.duration, events, byMember }
}
