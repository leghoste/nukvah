// The build optimizer's side of the page: what the calculator's team becomes as an optimizer job (the scenario frozen as
// the calculator simulates it, the pool from the library with the player's filters), and what a found build means
// against the member's current one.
import type { Lang, MemberInput, TeamCtx, WeaponInput } from '../core/engine/types'
import { getCharacter, getWeapon } from '../core/engine/registry'
import { ascensionFor } from '../core/stats'
import type { Rotation } from '../core/engine/rotation'
import { isFlat, isReaction, isTrans, simulate } from '../core/engine/rotation'
import { memberBase } from '../core/engine/aggregate'
import { recFor } from '../core/recs'
import { SLOTS, type Build, type LibArt, type Library } from '../core/library/types'
import { artifactsOf } from '../core/library/build'
import { filterPool } from '../core/optimizer/pieces'
import type { Job } from '../core/optimizer/job'
import { rotationOf, toCtx } from './calc'
import { soloScenario, type SoloError } from './soloScenario'
import type { TeamState } from './state'

/** the team's damage, the member's own share of it, or the member alone on its standard rotation (soloScenario.ts) */
export type Goal = 'team' | 'own' | 'solo'

export interface OptSettings {
  goal: Goal
  /** Energy Recharge the build must reach, %: 'auto' takes the KQM guide's, 'off' none */
  er: 'auto' | 'off' | number
  /** a 4-piece set the build must have ('' = any) */
  four: string
  /** sets whose pieces stay out */
  noSets: string[]
  mains: Partial<Record<'sands' | 'goblet' | 'circlet', string[]>>
  minLevel: number
  minRarity: 4 | 5
  tagsAny: string[]
  tagsNone: string[]
  lockedOnly: boolean
  /** only pieces no other character wears in the game */
  notInGame: boolean
  /** leave the pieces of the teammates' builds alone */
  keepTeam: boolean
  /** seconds before the search stops with what it has */
  budget: number
  /** the weapon: as the member holds it, or each of the library's that fits (the search tries them all) */
  weapon: 'current' | 'library'
}

export const defaultSettings = (): OptSettings => ({
  goal: 'team', er: 'auto', four: '', noSets: [], mains: {}, minLevel: 0, minRarity: 5, tagsAny: [], tagsNone: [],
  lockedOnly: false, notInGame: false, keepTeam: true, budget: 30, weapon: 'current',
})

const KEY = 'optimizer.settings'
export function loadSettings(): OptSettings {
  try { return { ...defaultSettings(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return defaultSettings() }
}
export function saveSettings(s: OptSettings) { try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* private mode */ } }

/** the rotation with only the member's own damage (hits, its reactions) */
export function ownOnly(rot: Rotation, i: number): Rotation {
  return { ...rot, events: rot.events.filter((e) => (isReaction(e) ? e.owner === i : isTrans(e) || isFlat(e) ? e.member === i : e.member === i)) }
}

/** the pieces each teammate's build uses (members in "Mine" mode that came from a library build) */
export function teammatePieces(members: MemberInput[], member: number, lib: Library): Map<string, number> {
  const out = new Map<string, number>()
  members.forEach((m, j) => {
    if (j === member || !m.buildId) return
    const b = lib.builds.find((x) => x.id === m.buildId)
    for (const s of SLOTS) if (b?.arts[s]) out.set(b.arts[s]!, j)
  })
  return out
}

/** pieces the game has on other characters ("as in the game" builds) */
function wornInGame(lib: Library, charKey: string): Set<string> {
  const out = new Set<string>()
  for (const b of lib.builds) if (b.ingame && b.charKey !== charKey) for (const s of SLOTS) if (b.arts[s]) out.add(b.arts[s]!)
  return out
}

/** what else stays out of a search's pool: pieces by id, weapons by kind (weaponKind) */
export interface PoolExtra { exclude?: Set<string>; noWeapons?: Set<string> }

/** a weapon's kind as the whole-team search counts copies: key, refinement, level */
export const weaponKind = (w: { key: string; refinement: number; level: number }) => `w:${w.key}|${w.refinement}|${w.level}`

export function poolOf(members: MemberInput[], member: number, lib: Library, s: OptSettings, extra?: PoolExtra): LibArt[] {
  const exclude = new Set<string>(extra?.exclude)
  if (s.keepTeam) for (const id of teammatePieces(members, member, lib).keys()) exclude.add(id)
  if (s.notInGame) for (const id of wornInGame(lib, members[member].key)) exclude.add(id)
  return filterPool(lib.arts, { minLevel: s.minLevel, minRarity: s.minRarity, mains: s.mains, exclude, tagsAny: s.tagsAny, tagsNone: s.tagsNone, lockedOnly: s.lockedOnly })
    .filter((a) => !s.noSets.includes(a.setKey))
}

/** Energy Recharge outside the artifacts: character, weapon (the screen's, before set bonuses) */
export const erOutside = (m: MemberInput) => memberBase({ ...m, artifacts: { ...m.artifacts, real: {} } }).flat.enerRech_ ?? 1

export function erTarget(m: MemberInput, s: OptSettings): number | undefined {
  if (s.er === 'off') return undefined
  const pct = s.er === 'auto' ? recFor(m.key).er : s.er
  return pct ? pct / 100 : undefined
}

export interface Prepared {
  job: Job
  ctx: TeamCtx
  rotation: Rotation
  /** the member's damage now (the goal's), per the same rotation */
  current: number
  /** Energy Recharge the build must reach (fraction), and what the rest of the character gives */
  er?: number
  erBase: number
  pool: LibArt[]
  /** the weapons tried (job.weapons), with the library weapon each came from */
  weapons?: { input: WeaponInput; id?: string }[]
  /** the scenario is the member alone (job.member is 0 there, not its place in the team) */
  solo?: boolean
}

/** the library's weapons the member can hold, one per kind, refinement and level, rarest first (16 at most), and the
 * one it holds now */
export function weaponCandidates(m: MemberInput, lib: Library): { input: WeaponInput; id?: string }[] {
  const type = getCharacter(m.key).weaponType
  const out: { input: WeaponInput; id?: string }[] = [{ input: m.weapon, id: lib.weapons.find((w) => w.key === m.weapon.key && w.refinement === m.weapon.refinement && w.level === m.weapon.level && !w.gone)?.id }]
  const seen = new Set([`${m.weapon.key}|${m.weapon.refinement}|${m.weapon.level}`])
  const fits = lib.weapons.filter((w) => !w.gone && (() => { try { return getWeapon(w.key).weaponType === type } catch { return false } })())
  fits.sort((a, b) => ((getWeapon(b.key) as unknown as { rarity: number }).rarity - (getWeapon(a.key) as unknown as { rarity: number }).rarity) || b.refinement - a.refinement || b.level - a.level)
  for (const w of fits) {
    const k = `${w.key}|${w.refinement}|${w.level}`
    if (seen.has(k)) continue
    seen.add(k)
    out.push({ input: { key: w.key, level: w.level, refinement: w.refinement, ...(w.ascension < ascensionFor(w.level) ? { ascended: false } : {}) }, id: w.id })
    if (out.length >= 16) break
  }
  return out
}

export type PrepareError = 'noRotation' | 'noPieces'

/** a scenario the page already has (Alchemy's single hit) */
export interface Fixed { ctx: TeamCtx; rotation: Rotation }

export function prepareJob(t: TeamState | Fixed, member: number, lib: Library, s: OptSettings, lang: Lang, extra?: PoolExtra): Prepared | PrepareError {
  let ctx: TeamCtx, base: Rotation, units: Job['units']
  if ('ctx' in t) { ctx = t.ctx; base = t.rotation }
  else {
    ctx = toCtx(t)
    const r = rotationOf(t, ctx, lang)
    if (!r) return 'noRotation'
    base = r.rotation; units = r.units
  }
  return jobFor(ctx, s.goal === 'own' ? ownOnly(base, member) : base, units, member, ctx.members, lib, s, lang, member, extra)
}

/** «Сам по себе»: the member alone on its standard rotation (a gcsim run, so it takes a moment); the pool still leaves
 * the teammates' pieces alone when asked */
export async function prepareSolo(t: TeamState, member: number, lib: Library, s: OptSettings, lang: Lang): Promise<Prepared | PrepareError | SoloError> {
  const ctx0 = toCtx(t)
  const r = await soloScenario(ctx0.members[member], ctx0.enemy)
  if (typeof r === 'string') return r
  return jobFor(r.ctx, r.rotation, undefined, 0, ctx0.members, lib, s, lang, member)
}

function jobFor(ctx: TeamCtx, rotation: Rotation, units: Job['units'], member: number, poolMembers: MemberInput[], lib: Library, s: OptSettings, lang: Lang, poolMember = member, extra?: PoolExtra): Prepared | PrepareError {
  const pool = poolOf(poolMembers, poolMember, lib, s, extra)
  if (!SLOTS.every((slot) => pool.some((a) => a.slotKey === slot))) return 'noPieces'
  const m = ctx.members[member]
  const er = erTarget(m, s)
  const erBase = erOutside(m)
  const sim = simulate(ctx, rotation, lang)
  // (the whole-team search leaves out the kinds its other members took every copy of; the held one too, when taken)
  const free = s.weapon === 'library' ? weaponCandidates(m, lib).filter((w) => !extra?.noWeapons?.has(weaponKind(w.input))) : undefined
  const weapons = free?.length ? free : undefined
  const choose = !!weapons && (weapons.length > 1 || weapons[0].input !== m.weapon)
  const job: Job = {
    team: ctx, rotation, member, units, arts: pool, top: 10, budgetMs: s.budget * 1000,
    // (Energy Recharge outside the artifacts: the character's and each weapon's)
    minimums: er !== undefined ? { enerRech_: er } : undefined,
    outside: er !== undefined ? (choose ? weapons!.map((w) => ({ enerRech_: erOutside({ ...m, weapon: w.input }) })) : [{ enerRech_: erBase }]) : undefined,
    sets4: s.four ? [s.four] : undefined, free: s.four ? false : undefined,
    weapons: choose ? weapons!.map((w) => w.input) : undefined,
    // (the member's own library build, when all five of its pieces are in the pool: the list starts no worse than it)
    seed: (() => { const b = m.buildId ? lib.builds.find((x) => x.id === m.buildId) : undefined; const ids = b ? SLOTS.map((sl) => b.arts[sl]) : []; return ids.length === 5 && ids.every((id) => id && pool.some((a) => a.id === id)) ? ids as string[] : undefined })(),
  }
  return { job, ctx, rotation, current: sim.total, er, erBase, pool, weapons: job.weapons ? weapons : undefined, solo: poolMember !== member || ctx.members.length === 1 && poolMembers.length > 1 }
}

/** the member wearing a found build (Mine mode, a draft: no library build behind it yet), with its weapon */
export function memberWith(m: MemberInput, b: { ids: string[]; weapon?: number }, lib: Library, weapons?: Prepared['weapons']): MemberInput {
  const pieces = b.ids.map((id) => lib.arts.find((a) => a.id === id)).filter((a): a is LibArt => !!a)
  const w = b.weapon !== undefined ? weapons?.[b.weapon]?.input : undefined
  return { ...m, ...(w ? { weapon: { ...w } } : {}), mode: 'mine', artifacts: artifactsOf(pieces), buildId: undefined, buildRev: undefined, screenLocked: undefined }
}

/** a library build of the found pieces: a new one, or the given one with its pieces replaced */
export function buildFrom(b: { ids: string[]; weapon?: number }, m: MemberInput, lib: Library, name: string, replace?: Build, weapons?: Prepared['weapons']): Build | null {
  const ch = lib.chars.find((c) => c.key === m.key || (m.key.startsWith('Traveler') && c.key === 'Traveler'))
  if (!ch && !replace) return null
  const arts: Build['arts'] = {}
  b.ids.forEach((id, i) => { if (id) arts[SLOTS[i]] = id })
  const chosen = b.weapon !== undefined ? weapons?.[b.weapon] : undefined
  const weaponId = chosen?.id ?? replace?.weaponId ?? lib.weapons.find((w) => w.key === m.weapon.key && w.refinement === m.weapon.refinement)?.id
  const now = Date.now()
  if (replace) return { ...replace, arts, rev: replace.rev + 1, updatedAt: now }
  return { id: globalThis.crypto?.randomUUID?.() ?? `${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`, name, charId: ch!.id, charKey: m.key, weaponId, arts, rev: 1, updatedAt: now }
}

/** the builds a piece is in (other than `but`) */
export function buildsWith(lib: Library, id: string, but?: string): Build[] {
  return lib.builds.filter((b) => b.id !== but && SLOTS.some((s) => b.arts[s] === id))
}
