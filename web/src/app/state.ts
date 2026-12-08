import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string'
import type { Conds, Enemy, Lang, MemberInput } from '../core/engine/types'
import { getCharacter } from '../core/engine/registry'
import weaponsJson from '../data/weapons.json'
import { recFor } from '../core/recs'

export interface TeamState {
  name: string
  members: MemberInput[]
  conds: Conds
  enemy: Enemy
  /** buff windows the player moved on the rotation timeline, seconds, per condition key */
  /** the preset's actions as the player edited them: indices into the preset's actions, in order (undefined = as gcsim ran them) */
  actions?: number[]
  /** the rotation's actions as the player edited them (gcsim) */
  gcsimActions?: { member: number; a: string }[]
  /** the team the edited actions and script were made for (member keys joined by |); other teams ignore them */
  gcsimFor?: string
  /** the gcsim action script the player wrote (undefined = the preset's or a default one) */
  script?: string
  /** the preset the team was picked as (its id), where several presets have the same members; a team whose members
   * no longer fit it takes the first preset that fits (core/presets presetFor). Older links have none */
  preset?: string
  /** the rotation the player switched to among the preset's own (its base or a variant, core/presets presetRotations);
   * undefined = by the members' constellations */
  rotationPick?: string
  windows?: Record<string, { a: number; b: number }[]>
}

export interface AppState {
  lang: Lang
  team: TeamState
  /** frozen copies for comparison */
  pool: TeamState[]
}

const weapons = weaponsJson as unknown as Record<string, { key: string; weaponType: string; rarity: number; name: Record<string, string> }>

export function weaponsFor(type: string, rec: string[]): string[] {
  const all = Object.values(weapons).filter((w) => w.weaponType === type)
  const recSet = new Set(rec)
  const rest = all.filter((w) => !recSet.has(w.key)).sort((a, b) => b.rarity - a.rarity || a.name.en.localeCompare(b.name.en))
  return [...rec.filter((k) => weapons[k]), ...rest.map((w) => w.key)]
}

export function defaultMember(key: string): MemberInput {
  const c = getCharacter(key)
  const rec = recFor(key)
  const weapon = weaponsFor(c.weaponType, rec.weapons)[0]
  const w = weapons[weapon]
  return {
    key,
    level: 90,
    constellation: rec.constellation ?? 0,
    talents: { auto: 10, skill: 10, burst: 10 },
    weapon: { key: weapon, level: 90, refinement: w && w.rarity <= 4 ? 5 : 1 },
    // new slots: the Stats mode, filled with the KQM standard until the player types their own numbers (spec §2.5)
    mode: 'screen',
    screenLocked: false,
    artifacts: {
      sets: rec.sets[0] ? { [rec.sets[0]]: 4 } : {},
      ...rec.mains,
      liquid: { ...rec.liquid },
    },
  }
}

export const DEFAULT_ENEMY: Enemy = { level: 100, res: 0.1 }

export function encodeState(s: AppState): string {
  return compressToEncodedURIComponent(JSON.stringify({ v: 1, lang: s.lang, team: s.team, pool: s.pool }))
}

/** a team from an older link or file may name a character or weapon this version no longer has: those are dropped / reset */
export function fixTeam(t: TeamState): TeamState {
  return {
    ...t,
    members: (t.members ?? []).filter((m) => { try { getCharacter(m.key); return true } catch { return false } })
      .map((m) => (weapons[m.weapon?.key] ? m : { ...m, weapon: defaultMember(m.key).weapon })),
  }
}

export function decodeState(hash: string): Partial<AppState> | null {
  try {
    const raw = decompressFromEncodedURIComponent(hash.replace(/^#/, ''))
    if (!raw) return null
    const o = JSON.parse(raw)
    if (o.v !== 1) return null
    const fix = (t: TeamState | undefined) => t && fixTeam(t)
    return { lang: o.lang, team: fix(o.team), pool: (o.pool ?? []).map(fix).filter(Boolean) }
  } catch {
    return null
  }
}
