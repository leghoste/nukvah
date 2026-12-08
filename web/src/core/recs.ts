// Recommended gear and KQMS defaults per character, from the KQM quick guides (data/recs.json, built by tools/kqm-recs
// from keqingmains.com/q/*): weapons and 4-piece sets in the guide's order, main stats, substat priority, and the
// lowest Energy Recharge the guide asks for. Characters without a guide get generic defaults, with our own pick of
// weapon and set where we have one (OWN_PICKS).
import recsJson from '../data/recs.json'
import type { MemberInput, SubKey } from './engine/types'
import weaponsJson from '../data/weapons.json'
import { KQMS_FIXED_PER_SUB, KQMS_LIQUID, KQMS_SUB, liquidCap, mainValue } from './engine/kqms'

export interface Rec {
  weapons: string[]
  sets: string[]
  mains: { sands: string; goblet: string; circlet: string }
  /** substats the optimiser may use */
  subs: SubKey[]
  /** fixed liquid rolls (e.g. ER requirement) */
  fixed?: Partial<Record<SubKey, number>>
  /** starting liquid allocation before optimisation */
  liquid: Partial<Record<SubKey, number>>
  constellation?: number
  /** the guide's substat priority (Energy Recharge first when it has a requirement) */
  priority?: string[]
  /** the guide's lowest Energy Recharge requirement, % */
  er?: number
  /** the guide and when it was last updated */
  src?: string
  updated?: string
}

interface Raw { weapons: string[]; sets: string[]; mains: Rec['mains']; priority?: string[]; er?: number; src?: string; updated?: string }

const SUBS = new Set(Object.keys(KQMS_SUB))
const WEAPONS = weaponsJson as unknown as Record<string, { rarity?: number }>

/** Liquid rolls for a guide: Energy Recharge up to its requirement, then the guide's substats in its order, CRIT
 * Rate and DMG 1 : 1. KQMS: 20 liquid rolls on top of 2 fixed rolls of every substat, at most 10 per substat less 2
 * per main stat of that kind. */
export function recFromGuide(r: Raw, constellation?: number): Rec {
  const pri = (r.priority ?? []).filter((k) => SUBS.has(k)) as SubKey[]
  const fromMain = r.mains.sands === 'enerRech_' ? mainValue('enerRech_') : 0
  const need = Math.max(0, (r.er ?? 100) / 100 - 1 - fromMain - KQMS_FIXED_PER_SUB * KQMS_SUB.enerRech_)
  const erRolls = Math.min(liquidCap(r.mains, 'enerRech_'), Math.ceil(need / KQMS_SUB.enerRech_ - 1e-9))
  const subs: SubKey[] = pri.filter((k) => k !== 'enerRech_')
  if (subs.includes('critRate_') && !subs.includes('critDMG_')) subs.splice(subs.indexOf('critRate_') + 1, 0, 'critDMG_')
  if (subs.includes('critDMG_') && !subs.includes('critRate_')) subs.splice(subs.indexOf('critDMG_'), 0, 'critRate_')
  if (!subs.length) subs.push(...GENERIC_REC.subs)
  const liquid: Partial<Record<SubKey, number>> = {}
  if (erRolls > 0) liquid.enerRech_ = erRolls
  let left = KQMS_LIQUID - erRolls
  const put = (k: SubKey, n: number) => { const v = Math.max(0, Math.min(n, liquidCap(r.mains, k) - (liquid[k] ?? 0), left)); if (v) { liquid[k] = (liquid[k] ?? 0) + v; left -= v } }
  const other = subs.find((k) => k !== 'critRate_' && k !== 'critDMG_')
  // a stat the guide puts above CRIT gets its rolls first (Bennett's HP%, Nahida's EM)
  if (other && subs[0] === other) put(other, left)
  if (subs.includes('critRate_')) {
    const c = Math.floor((left * (other ? 0.8 : 1)) / 2)
    put('critRate_', c); put('critDMG_', c)
  }
  for (const k of [other, ...subs].filter(Boolean) as SubKey[]) put(k, left)
  return {
    weapons: r.weapons, sets: r.sets, mains: r.mains, subs, liquid, constellation,
    fixed: erRolls > 0 ? { enerRech_: erRolls } : undefined,
    priority: r.priority, er: r.er, src: r.src, updated: r.updated,
  }
}

/** Constellations the presets assume, where they differ from C0. */
const CONSTELLATION: Record<string, number> = { Illuga: 6 }

export const GENERIC_REC: Rec = {
  weapons: [],
  sets: [],
  mains: { sands: 'atk_', goblet: 'atk_', circlet: 'critRate_' },
  subs: ['critRate_', 'critDMG_', 'atk_', 'eleMas'],
  liquid: { critRate_: 8, critDMG_: 8, atk_: 4 },
}

const raw = (recsJson as unknown as { chars: Record<string, Raw> }).chars
export const RECS: Record<string, Rec> = Object.fromEntries(Object.entries(raw).map(([k, r]) => [k, recFromGuide(r, CONSTELLATION[k])]))

/** Our own picks for characters KQM has no guide on (Max's asks): a weapon and a 4-piece set, first in the calculator's
 * lists and on a new slot, and main stats where given; substats stay generic. The Atlas shows them apart from KQM's.
 * The presets do not use them (withRecGear takes the guides' gear only). */
export const OWN_PICKS: Record<string, { weapons: string[]; sets: string[]; mains?: Rec['mains'] }> = {
  // Max, 2026-12-02: the signature, and the set whose 4-piece raises Stellar-Conduct DMG (+40%; Fandom, Amber);
  // Elemental Mastery on Sands and Goblet (his Stellar-Conduct DMG and A0 scale with it)
  Mitya: { weapons: ['StarsealedEdict'], sets: ['DisenchantmentInDeepShadow'], mains: { sands: 'eleMas', goblet: 'eleMas', circlet: 'critRate_' } },
}

export const recFor = (key: string): Rec => RECS[key] ?? (OWN_PICKS[key] ? { ...GENERIC_REC, ...OWN_PICKS[key] } : GENERIC_REC)

// sets whose effect this engine does not compute yet (none: Ocean-Hued Clam's foam comes from gcsim's healing log)
const UNMODELLED_SETS = new Set<string>()

/** A member with the KQM guide's gear: its first weapon (R1 at 5★, R5 below), first 4-piece set this engine computes,
 * main stats and KQMS substats. Characters without a guide keep theirs. */
export function withRecGear(m: MemberInput, role?: Partial<Raw>): MemberInput {
  const r = role && raw[m.key] ? recFromGuide({ ...raw[m.key], ...role }, CONSTELLATION[m.key]) : RECS[m.key]
  return r ? withGear(m, r) : m
}

/** A member with this gear: its first weapon we have (R1 at 5★, R5 below), first 4-piece set this engine computes, main
 * stats and liquid substats. */
export function withGear(m: MemberInput, r: Pick<Rec, 'weapons' | 'sets' | 'mains' | 'liquid'>): MemberInput {
  const w = r.weapons.find((k) => WEAPONS[k])
  const set = r.sets.find((k) => !UNMODELLED_SETS.has(k))
  return {
    ...m,
    weapon: w ? { key: w, level: 90, refinement: (WEAPONS[w].rarity ?? 5) <= 4 ? 5 : 1 } : m.weapon,
    artifacts: { sets: set ? { [set]: 4 } : m.artifacts.sets, ...r.mains, liquid: { ...r.liquid } },
  }
}

/** Where a character's role in a preset is not the one its guide lists first, the guide's gear for that role (weapons
 * and sets in the guide's order for it): Ganyu in Melt, Rosaria as a support, Kuki Shinobu in Quicken teams. */
const ROLE_GEAR: Record<string, Record<string, Partial<Raw>>> = {
  ganyu: { Ganyu: { weapons: ['AstralVulturesCrimsonPlumage', 'HuntersPath'], sets: ['WanderersTroupe', 'ShimenawasReminiscence'] } },
  eula: { Rosaria: { weapons: ['FavoniusLance'], sets: ['NoblesseOblige'], mains: { sands: 'enerRech_', goblet: 'cryo_dmg_', circlet: 'critRate_' } } },
  clorinde: { KukiShinobu: { sets: ['Instructor', 'TenacityOfTheMillelith', 'ScrollOfTheHeroOfCinderCity'] } },
}
/** withRecGear for the members of a preset (the name of its timeline) */
export const presetGear = (preset: string) => (m: MemberInput): MemberInput => withRecGear(m, ROLE_GEAR[preset]?.[m.key])
