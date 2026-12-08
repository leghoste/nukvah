// Lookup of game data, kits and gear passives.
import weaponsJson from '../../data/weapons.json'
import type { Buff, BuffCtx, CondDef, Element, Kit } from './types'
import { KITS } from '../kits'
import { genericKit } from '../kits/generic'
import { ELEMENT_RU } from '../kits/util'
import { SET_PASSIVES, WEAPON_PASSIVES } from '../gear'
import { goBuffs, goSet, goWeapon } from '../gear/goGear'
import setsJson from '../../data/artifactSets.json'

export interface CharacterData {
  key: string
  name: Record<string, string>
  element: string
  region: string | null
  weaponType: string
  rarity: number
  lvlCurves: { key: string; base: number; curve: string }[]
  ascensionBonus: Record<string, number[]>
  talents: Record<string, { name: Record<string, string>; rows: unknown[] }>
  skillParam: Record<string, number[][] | number[]>
  passives: Record<string, { name: Record<string, string>; description: Record<string, string> }>
}

export interface WeaponData {
  key: string
  name: Record<string, string>
  weaponType: string
  rarity: number
  lvlCurves: { key: string; base: number; curve: string }[]
  ascensionBonus: Record<string, number[]>
  refinementBonus: Record<string, number[]>
}

const charModules = import.meta.glob('../../data/characters/*.json', { eager: true, import: 'default' })
const characters: Record<string, CharacterData> = {}
for (const [path, mod] of Object.entries(charModules)) {
  const key = path.split('/').pop()!.replace('.json', '')
  characters[key] = mod as CharacterData
}
const weapons = weaponsJson as unknown as Record<string, WeaponData>

export function getCharacter(key: string): CharacterData {
  const c = characters[key]
  if (!c) throw new Error(`Unknown character ${key}`)
  return c
}

/**
 * Elemental Burst Energy cost: the last constant 40–90 row of GO's burst skillParam (the "Energy Cost" row; checked
 * against the game for the whole roster). 0 for Bursts without an Energy cost (Mavuika, Skirk).
 */
export function burstEnergyCost(key: string): number {
  const b = (getCharacter(key) as unknown as { skillParam?: { burst?: number[][] } }).skillParam?.burst ?? []
  for (let i = b.length - 1; i >= 0; i--) if (b[i].every((x) => x === b[i][0]) && [40, 50, 60, 70, 80, 90].includes(b[i][0])) return b[i][0]
  return 0
}

export function getWeapon(key: string): WeaponData {
  const w = weapons[key]
  if (!w) throw new Error(`Unknown weapon ${key}`)
  return w
}

const kitCache = new Map<string, Kit | undefined>()
export function getKit(key: string): Kit | undefined {
  if (!kitCache.has(key)) {
    const k = KITS[key] ?? (characters[key] ? genericKit(characters[key]) : undefined)
    kitCache.set(key, k && characters[key] ? withTeamInfusions(k, characters[key].weaponType) : k)
  }
  return kitCache.get(key)
}

// Infusions other characters give (Kit.teamInfusion), the one that cannot be overridden first: Chongyun's Cryo, then
// Bennett's C6 Pyro. A wielder's own infusion (Diluc's Dawn) stays above them.
// (read on first use: the kits import this module)
let givers: Kit[] | undefined
const GIVERS = () => (givers ??= Object.values(KITS).filter((k) => k.teamInfusion).sort((a, b) => (b.teamInfusion!.element === 'cryo' ? 1 : 0) - (a.teamInfusion!.element === 'cryo' ? 1 : 0)))

/** the element a teammate's infusion gives the member `c.owner` (who wields a `weapon`), if any */
function teamInfusionOf(c: BuffCtx, weapon: string): Element | undefined {
  for (const g of GIVERS()) {
    const ti = g.teamInfusion!
    if (!ti.weapons.includes(weapon)) continue
    const l = c.team.members.findIndex((m, j) => j !== c.owner && !m.ghost && m.key === g.key)
    if (l < 0) continue
    const conds = g.buffs.flatMap((b) => [b.cond, ...(b.conds ?? [])]).filter((x): x is CondDef => !!x)
    const cond = (id: string) => c.team.conds[`${g.key}.${id}`] ?? conds.find((x) => x.id === id)?.default
    if (ti.when({ ...c, owner: l, target: c.owner, cond })) return ti.element
  }
  return undefined
}

/** a wielder's kit with its physical attack rows twinned for each infusion a teammate can give it */
function withTeamInfusions(k: Kit, weapon: string): Kit {
  const els = [...new Set(GIVERS().filter((g) => g.teamInfusion!.weapons.includes(weapon)).map((g) => g.teamInfusion!.element))]
  if (!els.length) return k
  const hits = [...k.hits]
  for (const h of k.hits) {
    if (h.talent !== 'auto' || h.element !== 'physical') continue
    const own = h.enabled
    const ownOn = (c: BuffCtx) => own?.(c) ?? true
    hits[hits.indexOf(h)] = { ...h, enabled: (c) => ownOn(c) && !teamInfusionOf(c, weapon) }
    for (const el of els) {
      const id = `${h.id}_${el}`
      const i = hits.findIndex((x) => x.id === id)
      const on = (c: BuffCtx) => ownOn(c) && teamInfusionOf(c, weapon) === el
      if (i >= 0) { const tw = hits[i], twOn = tw.enabled; hits[i] = { ...tw, enabled: (c) => (twOn?.(c) ?? true) || on(c) } }
      else hits.push({ ...h, id, element: el, label: { en: `${h.label.en} (${el})`, ru: `${h.label.ru} (${ELEMENT_RU[el] ?? el})` }, enabled: on })
    }
  }
  return { ...k, hits }
}

const goWeaponCache = new Map<string, Buff[]>()
const goSetCache = new Map<string, Buff[]>()
const setNames = setsJson as unknown as Record<string, { name: Record<'en' | 'ru', string> }>

/** Weapon passive: hand-written (checked against gcsim) where we have one, else Genshin Optimizer's sheet. */
export function weaponBuffs(key: string, refinement: number): Buff[] {
  if (WEAPON_PASSIVES[key]) return WEAPON_PASSIVES[key](refinement)
  const it = goWeapon(key)
  if (!it) return []
  if (!goWeaponCache.has(key)) goWeaponCache.set(key, goBuffs(key, it, weapons[key]?.name as Record<'en' | 'ru', string> ?? { en: key, ru: key }))
  return goWeaponCache.get(key)!
}

/** our engine adds the weapon's stat-only refinement bonus itself unless GO's sheet (which includes it) is used */
export const usesGoWeapon = (key: string) => !WEAPON_PASSIVES[key] && !!goWeapon(key)

export function setBuffs(sets: Record<string, number>): Buff[] {
  const out: Buff[] = []
  for (const [key, pieces] of Object.entries(sets)) {
    const p = SET_PASSIVES[key]
    if (!p) {
      const it = goSet(key)
      if (!it || pieces < 2) continue
      if (!goSetCache.has(key)) goSetCache.set(key, goBuffs(key, it, setNames[key]?.name ?? { en: key, ru: key }))
      out.push(...goSetCache.get(key)!)
      continue
    }
    if (pieces >= 2) out.push(...(p[2] ?? []))
    if (pieces >= 4) out.push(...(p[4] ?? []))
  }
  return out
}

/** Talent parameter row from GO's skillParam arrays (talent level is 1-based). */
export function param(arr: number[], level: number): number {
  return arr[Math.min(level, arr.length) - 1]
}
