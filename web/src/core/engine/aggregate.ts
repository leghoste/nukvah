// Builds every member's total stats: base + weapon + artifacts + buffs (team-wide, fixed-point).
import { ascOf, charBaseStats, weaponBaseStats, type Leveled } from '../stats'
import { artifactStatsOf } from './kqms'
import { add } from './statsUtil'
import type { Buff, BuffCtx, CondDef, MemberInput, Stats, StatsOut, Tally, TeamCtx } from './types'
import { stateDefault } from '../gear/goGear'
import { getCharacter, getKit, getWeapon, setBuffs, usesGoWeapon, weaponBuffs } from './registry'
import { resonanceBuffs } from './resonance'
import { moonsignBuffs } from './moonsign'

export { add }

export interface MemberBase {
  /** character + weapon base hp/atk/def (what % bonuses multiply) */
  base: { hp: number; atk: number; def: number }
  /** everything else that does not depend on other buffs */
  flat: Stats
}

const baseCache = new Map<string, MemberBase>()

export function memberBase(m: MemberInput): MemberBase {
  const cacheKey = JSON.stringify(m)
  const hit = baseCache.get(cacheKey)
  if (hit) return hit
  const ch = getCharacter(m.key) as unknown as Leveled
  const cs = charBaseStats(ch, m.level, ascOf(m))
  const w = getWeapon(m.weapon.key)
  const ws = weaponBaseStats(w as unknown as Leveled, m.weapon.level, ascOf(m.weapon))
  const base = { hp: cs.hp ?? 0, atk: (cs.atk ?? 0) + (ws.atk ?? 0), def: cs.def ?? 0 }
  const flat: Stats = { critRate_: 0.05, critDMG_: 0.5, enerRech_: 1 }
  for (const [k, v] of Object.entries(cs)) if (!['hp', 'atk', 'def'].includes(k)) flat[k] = (flat[k] ?? 0) + v
  for (const [k, v] of Object.entries(ws)) if (k !== 'atk') flat[k] = (flat[k] ?? 0) + v
  // stat-only refinement bonus (e.g. Aquila's ATK%); GO's sheet includes it where that sheet is used
  if (!usesGoWeapon(m.weapon.key))
    for (const [k, arr] of Object.entries(w.refinementBonus ?? {}))
      flat[k] = (flat[k] ?? 0) + ((arr as number[])[m.weapon.refinement] ?? 0)
  add(flat, artifactStatsOf(m.artifacts))
  const out = { base, flat }
  baseCache.set(cacheKey, out)
  return out
}

/** hp/atk/def from base and percentage bonuses. */
export function finalize(b: MemberBase['base'], s: Stats, withTotalStage = true): Stats {
  return {
    ...s,
    // base_hp: bonuses that count as base HP (e.g. the Traveler quest reward), scaled by HP%
    hp: (b.hp + (s.base_hp ?? 0)) * (1 + (s.hp_ ?? 0)) + (s.hp ?? 0),
    // base_atk: bonuses that count as base ATK (e.g. Mavuika C2), scaled by ATK%
    // atk_total: flat ATK added after everything else (GO "total" stage, e.g. Iansan's Burst): left out of premod
    atk: (b.atk + (s.base_atk ?? 0)) * (1 + (s.atk_ ?? 0)) + (s.atk ?? 0) + (withTotalStage ? s.atk_total ?? 0 : 0),
    def: b.def * (1 + (s.def_ ?? 0)) + (s.def ?? 0),
    // eleMas_total: EM added at the GO "total" stage (e.g. Mizuki's Revelation party EM): left out of premod
    eleMas: (s.eleMas ?? 0) + (withTotalStage ? s.eleMas_total ?? 0 : 0),
  }
}

/** Characters that become Hexerei after their Witch's Homework quest (GO sheets with the lockHomework condition, game text). */
export const HEXEREI = new Set(['Albedo', 'Durin', 'Fischl', 'Klee', 'Lohen', 'Mona', 'Nicole', 'Prune', 'Razor', 'Sucrose', 'Varka', 'Venti'])

export function tallyOf(team: TeamCtx): Tally {
  const element: Record<string, number> = {}
  let moonsign = 0
  let hexerei = 0
  for (const m of team.members) {
    if (m.ghost) continue
    const c = getCharacter(m.key)
    element[c.element] = (element[c.element] ?? 0) + 1
    if (getKit(m.key)?.isMoonsign) moonsign++
    if (HEXEREI.has(m.key)) hexerei++
  }
  return { element, moonsign: Math.max(moonsign, team.counts?.moonsign ?? 0), hexerei: Math.max(hexerei, team.counts?.hexerei ?? 0) }
}

interface OwnedBuff {
  owner: number
  buff: Buff
}

/** All buffs in the team with their owner, after constellation/ascension gating. */
export function teamBuffs(team: TeamCtx, opt: BuffOptions = {}): OwnedBuff[] {
  const out: OwnedBuff[] = []
  team.members.forEach((m, i) => {
    const asc = ascOf(m)
    for (const b of m.ghost ? [] : getKit(m.key)?.buffs ?? []) {
      if ((b.minConst ?? 0) > m.constellation || (b.maxConst ?? 6) < m.constellation) continue
      if ((b.minAsc ?? 0) > asc) continue
      out.push({ owner: i, buff: b })
    }
    for (const b of weaponBuffs(m.weapon.key, m.weapon.refinement)) out.push({ owner: i, buff: b })
    for (const b of setBuffs(m.artifacts.sets)) out.push({ owner: i, buff: b })
  })
  for (const b of resonanceBuffs(opt.resonanceOf ? tallyOf({ ...team, members: opt.resonanceOf }) : tallyOf(team))) out.push({ owner: 0, buff: b })
  for (const b of moonsignBuffs(tallyOf(team))) out.push({ owner: 0, buff: b })
  return opt.only ? out.filter((o) => opt.only!(o.buff)) : out
}

export interface BuffOptions {
  /** keep only these buffs (the character screen: engine/screen.ts) */
  only?: (b: Buff) => boolean
  /** the members whose elements make the resonance, when not the team's own (a slot's screen read in its team) */
  resonanceOf?: TeamCtx['members']
}

export function targets(b: Buff, owner: number, team: TeamCtx): number[] {
  const all = team.members.map((_, i) => i)
  switch (b.target) {
    case 'self':
      return [owner]
    case 'team':
      return all
    case 'others':
      return all.filter((i) => i !== owner)
    case 'active': {
      // an on-field effect may stay for a while on a character that has left the field (Bennett's field ATK on Navia
      // as her cannons fire): a rotation names that holder under HELD + the buff's condition
      const h = b.cond ? team.conds[HELD + (b.cond.id.startsWith('team.') ? b.cond.id : `${team.members[owner].key}.${b.cond.id}`)] : undefined
      return typeof h === 'number' && h !== team.active && team.members[h] ? [team.active, h] : [team.active]
    }
  }
}
/** prefix of a rotation's note in Conds: the off-field member that still holds an on-field effect */
export const HELD = '@held.'

export function condKey(team: TeamCtx, owner: number, id: string) {
  return id.startsWith('team.') ? id : `${team.members[owner].key}.${id}`
}

/** A condition's default: its own rule, else one read from its label for team-decided states (a shield in the party,
 * HP thresholds, the enemy's aura or HP), else its fixed default. */
export function defaultOf(c: CondDef, team: TeamCtx, owner: number) {
  if (c.defaultFor) return c.defaultFor(team, owner)
  if (c.kind === 'toggle') { const f = stateDefault(c.label.en); if (f) return f(team, owner) }
  return c.default
}

/** The condition as this team sees it: `max` is the cap of its owner (a stack limit raised by a constellation). */
export function cappedCond(c: CondDef, team: TeamCtx, owner: number): CondDef {
  return c.maxFor ? { ...c, max: c.maxFor(team, owner) } : c
}
/** a count capped at 0 for this owner has nothing to pick (Mavuika's A4 seconds from C4): the pickers leave it out */
export const condPickable = (c: CondDef) => c.kind !== 'stacks' || (c.max ?? 1) > 0

/** Default values of every condition declared by the team's buffs, keyed like team.conds. */
export function condDefaults(team: TeamCtx): Record<string, number | boolean | string | undefined> {
  const out: Record<string, number | boolean | string | undefined> = {}
  for (const { owner, buff } of teamBuffs(team)) {
    for (const c of [buff.cond, ...(buff.conds ?? [])]) {
      if (!c) continue
      const k = condKey(team, owner, c.id)
      if (!(k in out)) out[k] = defaultOf(c, team, owner)
    }
  }
  return out
}

export function scaleStats(s: StatsOut, k: number): StatsOut {
  const out: StatsOut = {}
  for (const [key, v] of Object.entries(s)) out[key] = (v as number) * k
  return out
}

export function condValue(team: TeamCtx, owner: number, b: Buff) {
  // stack-type conditions are read by the buff itself (0 can be a meaningful value, e.g. seconds since Burst)
  if (!b.cond || b.cond.kind === 'stacks') return true
  const key = condKey(team, owner, b.cond.id)
  return team.conds[key] ?? defaultOf(b.cond, team, owner) ?? false
}

export interface TeamStats {
  total: Stats[]
  /** like total, without total-stage bonuses (GO premod) */
  premod?: Stats[]
  /** per member, which buffs contributed (for the UI) */
  applied: { owner: number; target: number; id: string; stats: StatsOut }[][]
}

export const ITERATIONS = 4

export function computeTeamStats(team: TeamCtx, opt: BuffOptions = {}): TeamStats {
  const bases = team.members.map(memberBase)
  const tally = tallyOf(team)
  const buffs = teamBuffs(team, opt)
  const defaults = condDefaults(team)
  const readCond = (owner: number, id: string) => {
    const k = condKey(team, owner, id)
    return team.conds[k] ?? defaults[k]
  }
  let total = bases.map((b) => finalize(b.base, b.flat))
  let premod = bases.map((b) => finalize(b.base, b.flat, false))
  let applied: TeamStats['applied'] = []
  for (let it = 0; it < ITERATIONS; it++) {
    const acc: Stats[] = bases.map((b) => ({ ...b.flat }))
    applied = team.members.map(() => [])
    for (const { owner, buff } of buffs) {
      const cv = condValue(team, owner, buff)
      if (cv === false || cv === 0 || cv === undefined) continue
      for (const target of targets(buff, owner, team)) {
        const ctx: BuffCtx = {
          team,
          owner,
          target,
          total,
          premod,
          tally,
          base: bases.map((b) => b.base),
          member: (i) => team.members[i],
          cond: (id) => readCond(owner, id),
        }
        let s = buff.value(ctx)
        if (!Object.keys(s).length) continue
        // a toggle set to a fraction (0..1) is the buff's average uptime: the buff counts at that share
        if (buff.cond?.kind === 'toggle' && typeof cv === 'number' && cv > 0 && cv < 1) s = scaleStats(s, cv)
        add(acc[target], s)
        applied[target].push({ owner, target, id: buff.id, stats: s })
      }
    }
    total = acc.map((s, i) => finalize(bases[i].base, s))
    premod = acc.map((s, i) => finalize(bases[i].base, s, false))
  }
  return { total, premod, applied }
}

export function buffCtx(team: TeamCtx, ts: TeamStats, owner: number): BuffCtx {
  return {
    team,
    owner,
    target: owner,
    total: ts.total,
    premod: ts.premod ?? ts.total,
    tally: tallyOf(team),
    base: team.members.map((m) => memberBase(m).base),
    member: (i) => team.members[i],
    cond: (id) => {
      const k = condKey(team, owner, id)
      return team.conds[k] ?? condDefaults(team)[k]
    },
  }
}
