// Glue between UI state and the core engine.
import { buffCtx, cappedCond, computeTeamStats, condKey, condPickable, defaultOf, teamBuffs } from '../core/engine/aggregate'
import { evalHit, REACTIONS_FOR, talentHit, transformativeHit, type Transformative } from '../core/engine/damage'
import { getCharacter, getWeapon } from '../core/engine/registry'
import type { Element } from '../core/engine/types'
import { getKit } from '../core/engine/registry'
import { simulate, type Rotation, type RotationResult } from '../core/engine/rotation'
import type { CondDef, Conds, Lang, Stats, TeamCtx } from '../core/engine/types'
import { rowCtx, rowLevel, rowsOf } from '../core/engine/rows'
import { STELLAR_CONDUCT_ENABLERS } from '../core/engine/resonance'
import { presetAverages, presetFor, type Preset } from '../core/presets'
import type { Speed } from '../core/presets/edit'
import { atkSpdOf } from '../core/engine/atkSpd'
import { gearUptimes } from '../core/gear/uptime'
import { enemyHpThreshold, goProcs } from '../core/gear/goGear'
import { gcsimSample } from '../core/gcsim/runner'
import { parseRun } from '../core/gcsim/parse'
import { GCSIM_LACKS, gcsimConfig } from '../core/gcsim/config'
import type { TeamState } from './state'
import { tidyText, trackLabel } from './trackLabel'

const REACTION_LABEL = {
  vaporize: { en: 'Vaporize', ru: 'пар' }, melt: { en: 'Melt', ru: 'таяние' },
  aggravate: { en: 'Aggravate', ru: 'обострение' }, spread: { en: 'Spread', ru: 'разрастание' },
} as const

const TRANS_LABEL: Record<Transformative, { en: string; ru: string }> = {
  overloaded: { en: 'Overloaded', ru: 'Перегрузка' }, shattered: { en: 'Shattered', ru: 'Разбит' },
  electrocharged: { en: 'Electro-Charged', ru: 'Заряжен' }, superconduct: { en: 'Superconduct', ru: 'Сверхпроводник' },
  swirl: { en: 'Swirl', ru: 'Рассеивание' }, burning: { en: 'Burning (tick)', ru: 'Горение (тик)' },
  bloom: { en: 'Bloom', ru: 'Бутонизация' }, burgeon: { en: 'Burgeon', ru: 'Цветение' }, hyperbloom: { en: 'Hyperbloom', ru: 'Вегетация' },
}

/** the team's preset: the one it was picked as, else the first with its members; its variant for a member's
 * constellation (Mualani's C2 rotation), or the rotation the player switched to */
export const presetOf = (t: TeamState): Preset | undefined => presetFor(t.members.map((m) => m.key), t.preset, t.members.map((m) => m.constellation), t.rotationPick)

/** Defaults for a preset team: each condition's average over the gcsim timeline (toggles as uptime 0..1, stacks rounded). */
function averageDefaults(t: TeamState): Conds {
  const preset = presetOf(t)
  if (!preset) return {}
  const avg = presetAverages(preset)
  const base: TeamCtx = { members: preset.team().members, active: 0, conds: {}, enemy: { level: 100, res: 0.1 } }
  const out: Conds = {}
  for (const { owner, buff } of teamBuffs(base)) {
    if (!buff.cond) continue
    const k = condKey(base, owner, buff.cond.id)
    const v = avg[k]
    if (typeof v !== 'number') continue
    out[k] = buff.cond.kind === 'stacks' ? Math.round(v) : v >= 0.995 ? true : v <= 0.005 ? false : Math.round(v * 100) / 100
  }
  // weapon and set effects: their uptime on this rotation with the team's own gear
  Object.assign(out, gearUptimes({ ...base, members: t.members }, preset.rotation(), preset.units?.()))
  return out
}
/** cache key: the team and its gear (gear effects' uptimes depend on what is equipped) */
const avgId = (t: TeamState) => (presetOf(t)?.id ?? '') + '|' + t.members.map((m) => `${m.key}:${m.weapon.key}:${Object.entries(m.artifacts.sets).filter(([, n]) => n >= 2).map(([k]) => k).join('+')}`).join('|')
const avgCache = new Map<string, Conds>()
/** averages from the team's own gcsim run (the rotation panel): they win over a preset's, the player's choices over both */
const runCache = new Map<string, Conds>()

/** the rotation of a team's own gcsim run (teams without a preset), by its members */
const runRotations = new Map<string, { rotation: Rotation; windows: Record<string, { a: number; b: number }[]> }>()
const teamKey = (t: TeamState) => t.members.map((m) => m.key).join('|') + `|x${t.enemy.count ?? 1}`
export function setRunRotation(t: TeamState, rotation: Rotation, windows: Record<string, { a: number; b: number }[]>) {
  runRotations.set(teamKey(t), { rotation, windows })
}

/** Store a gcsim run's condition averages as this team's defaults (toggles as uptime; stacks as their mean rounded to a
 * whole count, as a preset's are: kits read a count as an index into their talent tables, where 2.54 Void Rifts is no
 * row, and Skirk's Burst bonus crashed the page on it, 9 Dec 2026). */
export function setRunAverages(t: TeamState, avg: Conds) {
  const ctx: TeamCtx = { members: t.members, active: 0, conds: {}, enemy: t.enemy }
  const out: Conds = {}
  for (const { owner, buff } of teamBuffs(ctx))
    for (const c of [buff.cond, ...(buff.conds ?? [])]) {
      if (!c) continue
      const k = condKey(ctx, owner, c.id)
      const v = avg[k]
      if (typeof v !== 'number' && typeof v !== 'boolean') continue
      const n = typeof v === 'boolean' ? (v ? 1 : 0) : v
      out[k] = c.kind === 'stacks' ? Math.round(n) : n >= 0.995 ? true : n <= 0.005 ? false : Math.round(n * 100) / 100
    }
  runCache.set(avgId(t), out)
}
const defaultsOf = (t: TeamState): Conds => {
  const id = avgId(t)
  if (!avgCache.has(id)) avgCache.set(id, averageDefaults(t))
  return { ...avgCache.get(id), ...runCache.get(id) }
}

export function toCtx(t: TeamState): TeamCtx {
  return { members: t.members, active: 0, conds: { ...defaultsOf(t), ...t.conds }, enemy: t.enemy }
}

export interface HitRow {
  member: number
  id: string
  label: string
  avg: number
  /** the hit's element, for its icon (none for transformative reactions) */
  element?: string
}

export interface CalcResult {
  preset?: Preset
  rotation?: Rotation
  /** buff windows of the (possibly edited) rotation, and the edited actions' start frames */
  windows?: Record<string, { a: number; b: number }[]>
  starts?: number[]
  sim?: RotationResult
  stats: Stats[]
  hits: HitRow[]
  /** cumulative series sampled every 0.25 s */
  series?: { t: number[]; dmg: number[]; base: number[]; dps: (number | null)[] }
}

export function calculate(t: TeamState, lang: Lang): CalcResult {
  const ctx = toCtx(t)
  const ts = computeTeamStats(ctx)
  const hits: HitRow[] = []
  const partyEles = new Set(ctx.members.map((m) => getCharacter(m.key).element))
  // an amplifying/catalyze variant is listed only when the party can make it
  const possible = (ele: string, rx: string) => {
    if (rx === 'vaporize') return partyEles.has(ele === 'pyro' ? 'hydro' : 'pyro')
    if (rx === 'melt') return partyEles.has(ele === 'pyro' ? 'cryo' : 'pyro')
    return partyEles.has('dendro') && partyEles.has('electro')
  }
  ctx.members.forEach((m, i) => {
    const kit = getKit(m.key)
    if (!kit) return
    const bc = buffCtx(ctx, ts, i)
    // weapon damage procs (GO sheets): no talent bonus applies to them
    for (const p of goProcs(bc, (k) => getWeapon(k).name as { en: string; ru: string })) {
      const r = talentHit(ts.total[i], (p.ele ?? getCharacter(m.key).element) as Element, 'other', p.base, ctx.enemy, m.level)
      hits.push({ member: i, id: `proc:${p.id}`, label: p.label[lang], avg: r.avg, element: p.ele ?? getCharacter(m.key).element })
    }
    // (its own kit's rows and those a teammate lends it: Nicole's Arcane Projections)
    for (const row of rowsOf(ctx, i)) {
      const h = row.hit, hc = rowCtx(ctx, ts, i, row, bc)
      if (h.enabled && !h.enabled(hc)) continue
      const lv = rowLevel(ctx, ts, row)
      const r = evalHit(h, ts.total[i], h.extra?.(hc), lv, ctx.enemy, m.level, h.special?.(hc) ?? 1)
      hits.push({ member: i, id: h.id, label: h.label[lang], avg: r.avg, element: h.element })
      // (Nicole's Coordinated Attacks, her own and lent, apply no aura and trigger no reactions: Fandom gameplay notes, 0U)
      if (h.kind.type !== 'talent' || h.lend) continue
      for (const rx of REACTIONS_FOR[h.element] ?? []) {
        if (!possible(h.element, rx)) continue
        const rr = evalHit(h, ts.total[i], h.extra?.(hc), lv, ctx.enemy, m.level, h.special?.(hc) ?? 1, rx)
        hits.push({ member: i, id: `${h.id}:${rx}`, label: `${h.label[lang]} · ${REACTION_LABEL[rx][lang]}`, avg: rr.avg, element: h.element })
      }
    }
  })
  // transformative reactions each member can trigger with the party's elements
  const eles = new Set(ctx.members.map((m) => getCharacter(m.key).element))
  const stellarConduct = ctx.members.some((m) => STELLAR_CONDUCT_ENABLERS.includes(m.key))
  ctx.members.forEach((m, i) => {
    const e = getCharacter(m.key).element
    const add = (r: Transformative, swirlEle?: Element) => hits.push({
      member: i, id: `${r}${swirlEle ?? ''}`, avg: transformativeHit(ts.total[i], r, m.level, ctx.enemy, swirlEle),
      label: `${TRANS_LABEL[r][lang]}${swirlEle ? ` (${swirlEle})` : ''}`,
    })
    if (e === 'anemo') for (const x of ['pyro', 'hydro', 'electro', 'cryo'] as const) if (eles.has(x)) add('swirl', x)
    const pair = (a: string, b: string) => (e === a && eles.has(b)) || (e === b && eles.has(a))
    if (pair('pyro', 'electro')) add('overloaded')
    if (pair('hydro', 'electro')) add('electrocharged')
    // (with Mitya, Odette, Sandrone or the Cryo Traveler in the party, Superconduct becomes Stellar-Conduct: the reaction
    // makes a Polestar Field and deals no damage of its own; game text, gcsim reactable/superconduct.go TryStellarConduct)
    if (pair('cryo', 'electro') && !stellarConduct) add('superconduct')
    if (pair('dendro', 'hydro')) add('bloom')
    if (e === 'electro' && eles.has('dendro') && eles.has('hydro')) add('hyperbloom')
    if (e === 'pyro' && eles.has('dendro') && eles.has('hydro')) add('burgeon')
    if (pair('dendro', 'pyro')) add('burning')
  })
  const r = rotationOf(t, ctx, lang)
  if (!r) return { stats: ts.total, hits }
  const { preset, rotation, windows, edited } = r
  const sim = simulate(ctx, rotation, lang)
  const step = 0.25
  const n = Math.floor(rotation.duration / step) + 1
  const ev = [...sim.events].sort((a, b) => a.t - b.t)
  const tArr: number[] = [], dmg: number[] = [], base: number[] = [], dps: (number | null)[] = []
  let j = 0, cd = 0, cb = 0
  for (let i = 0; i < n; i++) {
    const time = i * step
    while (j < ev.length && ev[j].t <= time) { cd += ev[j].dmg; cb += ev[j].base; j++ }
    tArr.push(time); dmg.push(cd); base.push(cb); dps.push(time >= 1 ? cd / time : null)
  }
  return { preset, rotation, windows, starts: edited?.starts, sim, stats: ts.total, hits, series: { t: tArr, dmg, base, dps } }
}

/** the team has its own rotation in the panel: an action list or a script made for these members (gcsimFor) */
export const ownList = (t: TeamState) =>
  t.gcsimFor === t.members.map((m) => m.key).join('|') && (t.gcsimActions !== undefined || t.script !== undefined)

/** The rotation the calculator simulates for this team: the preset's (as the player edited it), or the team's own gcsim
 * run (a team without a preset, or several enemies), with the moved buff windows and the enemy's HP; undefined when
 * there is none yet. `units`: the actions with their start frames, where known (set effects' uptimes) */
export function rotationOf(t: TeamState, ctx: TeamCtx, lang: Lang) {
  const preset = presetOf(t)
  // a team without a preset, a preset's team with its own action list or script (a shared link opens that rotation, not
  // the preset's), or a fight with several enemies (a preset's sample has one): the rotation of the team's own gcsim run
  // (the rotation panel), once there is one
  const run = !preset || ownList(t) || (t.enemy.count ?? 1) > 1 ? runRotations.get(teamKey(t)) : undefined
  if (preset && ownList(t) && !run) return undefined
  if (!preset && !run) return undefined
  // (the preset's sample keeps gcsim's timing unless the list was edited or a Normal Attack's ATK SPD differs from the
  // sample's: the player's gear, constellations, or the buffs a moved hit has)
  const speed = preset && !run ? speedOf(preset, ctx) : undefined
  const edited = !preset ? undefined : t.actions && preset.edit ? preset.edit(t.actions, speed) : speed && preset.retime ? preset.retime(speed) : undefined
  const windows = run ? run.windows : edited ? edited.windows : preset!.windows?.()
  const rotation = untilKill(ctx, withMovedWindows(run ? run.rotation : edited ? edited.rotation : preset!.rotation(), windows, t.windows), lang)
  const units = !run && !edited ? preset?.units?.() : undefined
  return { preset, rotation, windows, edited, units }
}

/** a member's ATK SPD with a hit's conditions: on the preset's sample team (gcsim ran it with the KQM gear) and on the
 * player's (edit.ts) */
const sampleSpeed = new Map<string, (m: number, conds: Conds | undefined) => number>()
function speedMemo(team: TeamCtx) {
  const cache = new Map<string, number>()
  return (m: number, conds: Conds | undefined) => {
    const k = `${m}|${conds ? JSON.stringify(conds) : ''}`
    let v = cache.get(k)
    if (v === undefined) { v = atkSpdOf(computeTeamStats({ ...team, active: m, conds: { ...team.conds, ...conds } }).total[m]); cache.set(k, v) }
    return v
  }
}
export function speedOf(preset: Preset, ctx: TeamCtx): Speed {
  let sample = sampleSpeed.get(preset.id)
  if (!sample) { sample = speedMemo(preset.team()); sampleSpeed.set(preset.id, sample) }
  return { sample, now: speedMemo(ctx) }
}

/** An enemy with HP (enemy.hp set): the rotation stays whole (the headline is a full rotation's damage against this
 * enemy's RES and DEF); conditions on the enemy's HP follow the damage dealt before each hit (from a first pass of
 * the rotation), and the time to kill is reported apart: within the rotation, or estimated over repeated rotations. */
export function untilKill(ctx: TeamCtx, rot: Rotation, lang: Lang): Rotation {
  const hp = ctx.enemy.hp
  if (!hp || hp <= 0) return rot
  const conds: { key: string; below: boolean; x: number }[] = []
  for (const { owner, buff } of teamBuffs(ctx))
    for (const c of [buff.cond, ...(buff.conds ?? [])]) {
      if (!c) continue
      const th = enemyHpThreshold(`${buff.label.en} ${c.label.en}`)
      if (th) conds.push({ key: condKey(ctx, owner, c.id), ...th })
    }
  const first = simulate(ctx, rot, lang).events.slice().sort((a, b) => a.t - b.t)
  const before = (t: number) => first.filter((e) => e.t < t - 1e-9).reduce((a, e) => a + e.dmg, 0)
  let dealt = 0, kill: number | undefined
  for (const e of first) { dealt += e.dmg; if (dealt >= hp) { kill = e.t; break } }
  const events = !conds.length ? rot.events : rot.events.map((e) => {
    const left = Math.max(0, 1 - before(e.t) / hp)
    const c: Conds = { ...e.conds }
    for (const x of conds) c[x.key] = x.below ? left < x.x : left > x.x
    return { ...e, conds: c }
  })
  // not killed within one rotation: the rotation repeated until the HP is gone (an estimate: later rotations deal what
  // the first did)
  const rotations = kill === undefined && dealt > 0 ? hp / dealt : undefined
  return { ...rot, events, killedAt: kill ?? (rotations !== undefined ? rotations * rot.duration : undefined), killRotations: rotations }
}

/** Each weapon on member `i` (R5 at 4★ and below, R1 at 5★): the team's damage per rotation when the team has one,
 * else the sum of that member's hits. The weapon's own conditions start from their defaults (uptime estimates). */
export function rankWeapons(t: TeamState, i: number, keys: string[], lang: Lang): { kind: 'rotation' | 'hits'; rows: { key: string; v: number }[] } {
  let kind: 'rotation' | 'hits' = 'rotation'
  const rows = keys.map((key) => {
    const w = getWeapon(key) as unknown as { rarity?: number }
    const members = t.members.map((m, j) => (j === i ? { ...m, weapon: { ...m.weapon, key, refinement: (w.rarity ?? 5) <= 4 ? 5 : 1 } } : m))
    // the player's settings for the old weapon's conditions do not carry over
    const conds = Object.fromEntries(Object.entries(t.conds).filter(([k]) => !k.startsWith(`${t.members[i].key}.${t.members[i].weapon.key}.`)))
    const r = calculate({ ...t, members, conds }, lang)
    if (!r.sim) kind = 'hits'
    return { key, v: r.sim ? r.sim.total : r.hits.filter((h) => h.member === i && !h.id.includes(':')).reduce((a, h) => a + h.avg, 0) }
  })
  return { kind, rows }
}

/**
 * Rotation with the player's moved buff windows: a hit gets the buff when a moved window covers it and the hit
 * qualifies: it had the buff, or it lay outside gcsim's own window and comes from a character whose hits get the buff;
 * a hit inside gcsim's window without the buff (another character's hit, a move it does not apply to) stays without it.
 */
export function withMovedWindows(rot: Rotation, real?: Record<string, { a: number; b: number }[]>, moved?: Record<string, { a: number; b: number }[]>): Rotation {
  if (!moved || !real) return rot
  const keys = Object.keys(moved).filter((k) => real[k])
  if (!keys.length) return rot
  const inside = (ws: { a: number; b: number }[], t: number) => ws.some((w) => t >= w.a - 1e-6 && t <= w.b + 1e-6)
  // characters whose hits ever got the buff in gcsim's run: only their hits can gain it outside gcsim's window
  const gets = new Map(keys.map((k) => [k, new Set(rot.events.filter((e) => e.conds?.[k] === true).map((e) => ('member' in e ? e.member : -1)))]))
  return {
    ...rot,
    events: rot.events.map((e) => {
      if (!e.conds) return e
      const conds = { ...e.conds }
      for (const k of keys) {
        const orig = conds[k]
        if (typeof orig !== 'boolean') continue
        const qualifies = orig || (!inside(real[k], e.t) && gets.get(k)!.has('member' in e ? e.member : -1))
        conds[k] = inside(moved[k], e.t) && qualifies
      }
      return { ...e, conds }
    }),
  }
}

export interface CondRow {
  key: string
  owner: number
  def: CondDef
  label: string
  /** the name on the rotation timeline: the buff, and the condition only where it adds something (app/trackLabel.ts) */
  track?: string
  /** set per event by the rotation preset, so the toggle has no effect there */
  byRotation: boolean
  /** default value for this team */
  dflt?: number | boolean
}

export function condRows(t: TeamState, lang: Lang, rotation?: Rotation): CondRow[] {
  const ctx = toCtx(t)
  const rotKeys = new Set<string>()
  for (const e of rotation?.events ?? []) for (const k of Object.keys(e.conds ?? {})) rotKeys.add(k)
  const seen = new Set<string>()
  const out: CondRow[] = []
  for (const { owner, buff } of teamBuffs(ctx)) {
    // gear conditions (GO sheets) carry the item's name in their own label
    for (const c of [buff.cond, ...(buff.conds ?? [])]) {
      if (!c) continue
      const key = condKey(ctx, owner, c.id)
      if (seen.has(key)) continue
      seen.add(key)
      const def = cappedCond(c, ctx, owner)
      if (!condPickable(def)) continue
      const label = c === buff.cond ? `${buff.label[lang]}: ${c.label[lang]}` : c.label[lang]
      // the timeline's name: gear conditions carry the item's name in front of their own words
      const head = `${buff.label[lang]}: `
      const track = c === buff.cond ? trackLabel(buff.label[lang], c.label[lang]) : label.startsWith(head) ? trackLabel(buff.label[lang], label.slice(head.length)) : tidyText(label)
      out.push({ key, owner: key.startsWith('team.') ? -1 : owner, def, label, track, byRotation: rotKeys.has(key), dflt: (defaultsOf(t)[key] as number | boolean | undefined) ?? defaultOf(c, ctx, owner) })
    }
  }
  return out
}

export function condValue(t: TeamState, row: CondRow) {
  return t.conds[row.key] ?? row.dflt ?? false
}

/** Each weapon on member `i` in gcsim: the team's script run with that weapon (R5 at 4★ and below, R1 at 5★), gcsim's
 * own total damage. Weapons gcsim lacks are marked (it would run its 1-star stand-in). */
export async function rankWeaponsGcsim(t: TeamState, i: number, keys: string[], script: string): Promise<{ key: string; v: number; lacks?: boolean }[]> {
  const out: { key: string; v: number; lacks?: boolean }[] = []
  for (const key of keys) {
    const w = getWeapon(key) as unknown as { rarity?: number }
    const members = t.members.map((m, j) => (j === i ? { ...m, weapon: { ...m.weapon, key, refinement: (w.rarity ?? 5) <= 4 ? 5 : 1 } } : m))
    const ctx = { members, active: 0, conds: {}, enemy: t.enemy }
    const s = await gcsimSample(gcsimConfig(ctx, script, { duration: 40 }), 1)
    out.push({ key, v: parseRun(s, members.length, 40).sim.total, lacks: GCSIM_LACKS.has(key) || undefined })
  }
  return out
}
