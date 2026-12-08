// What the bots show, computed here when the data is sent (Max, 8 Dec 2026: the site computes, the bot only keeps
// and shows; the engine does not fit a free Cloudflare Worker). For each saved team: its damage over the rotation,
// each member's share and a short link that opens it in the calculator; for each library build: the character
// screen's stats and the Crit Value. Names go in both languages, since a bot answers in its reader's.
import { getCharacter, getWeapon } from '../core/engine/registry'
import { screenOf } from '../core/engine/screen'
import type { Lang, MemberInput } from '../core/engine/types'
import { buildToMember, critValue } from '../core/library/build'
import { SLOTS, type LibArt, type Library } from '../core/library/types'
import setsJson from '../data/artifactSets.json'
import { calculate } from './calc'
import type { SavedTeam } from './savedTeams'
import { shorten } from './shortLink'
import { defaultMember, encodeState, fixTeam } from './state'

type Names = Record<Lang, string>
const SETS = setsJson as unknown as Record<string, { name: Names }>

export interface BotMember {
  key: string
  name: Names
  level: number
  c: number
  weapon: { key: string; name: Names; level: number; r: number }
  sets: { n: number; name: Names }[]
  /** damage over the rotation */
  dmg?: number
}
export interface BotTeam {
  name: string
  members: BotMember[]
  /** damage over one rotation, and the rotation's length in seconds (none when the team has no rotation here yet) */
  total?: number
  duration?: number
  preset?: string
  enemy: { level: number; res: number }
  /** the calculator with this team: …/nukvah/#p/<id> */
  link?: string
}
export interface BotBuild {
  name: Names
  key: string
  char: Names
  level: number
  c: number
  talents: [number, number, number]
  weapon?: { name: Names; level: number; r: number }
  sets: { n: number; name: Names }[]
  /** the character screen: HP, ATK, DEF, EM, ER, CRIT and the character's DMG bonus, as the site shows them */
  stats: Record<string, number>
  cv: number
  ingame?: boolean
}
export interface BotSummary { teams: BotTeam[]; builds: BotBuild[] }

const both = (f: (l: Lang) => string): Names => ({ ru: f('ru'), en: f('en') })
const round = (x: number, d = 1) => Math.round(x * 10 ** d) / 10 ** d

function setsOf(sets: Record<string, number>) {
  return Object.entries(sets).filter(([, n]) => n >= 2).map(([k, n]) => ({ n: n >= 4 ? 4 : 2, name: SETS[k]?.name ?? { ru: k, en: k } }))
}

function member(m: MemberInput): Omit<BotMember, 'dmg'> {
  const c = getCharacter(m.key), w = getWeapon(m.weapon.key)
  return {
    key: m.key, name: c.name as Names, level: m.level, c: m.constellation,
    weapon: { key: m.weapon.key, name: w.name as Names, level: m.weapon.level, r: m.weapon.refinement },
    sets: setsOf(m.artifacts.sets),
  }
}

/** one saved team: the calculator's own result for it (the rotation it would show) */
export function teamSummary(s: SavedTeam): BotTeam {
  const team = fixTeam(s.team)
  const out: BotTeam = { name: s.name, members: team.members.map(member), enemy: { level: team.enemy.level, res: team.enemy.res }, ...(team.preset ? { preset: team.preset } : {}) }
  try {
    const r = calculate(team, 'en')
    if (r.sim && r.rotation) {
      out.total = Math.round(r.sim.total)
      out.duration = round(r.rotation.duration, 2)
      out.members.forEach((m, i) => { m.dmg = Math.round(r.sim!.byMember[i] ?? 0) })
    }
  } catch { /* a team the engine cannot run here goes without numbers */ }
  return out
}

export function buildSummary(b: Library['builds'][number], lib: Library): BotBuild | null {
  const slot = buildToMember(b, lib, defaultMember(b.charKey).weapon)
  if (!slot) return null
  const m = slot.member
  const c = getCharacter(b.charKey)
  const pieces = SLOTS.map((s) => (b.arts[s] ? lib.arts.find((a) => a.id === b.arts[s]) : undefined)).filter((a): a is LibArt => !!a)
  const screen = screenOf(m)
  return {
    name: b.name ? { ru: b.name, en: b.name } : both((l) => (b.ingame ? `${c.name[l]}: ${l === 'ru' ? 'как в игре' : 'as in the game'}` : c.name[l])),
    key: b.charKey, char: c.name as Names, level: m.level, c: m.constellation,
    talents: [m.talents.auto, m.talents.skill, m.talents.burst],
    ...(slot.noWeapon ? {} : { weapon: { name: getWeapon(m.weapon.key).name as Names, level: m.weapon.level, r: m.weapon.refinement } }),
    sets: setsOf(m.artifacts.sets),
    stats: Object.fromEntries(Object.entries(screen).map(([k, v]) => [k, k.endsWith('_') ? round((v ?? 0) * 100, 1) : Math.round(v ?? 0)])),
    cv: round(pieces.reduce((a, p) => a + critValue(p), 0), 1),
    ...(b.ingame ? { ingame: true } : {}),
  }
}

/** everything the bots show; `step` reports progress (teams take the longest: each runs the engine's rotation) */
export async function botSummary(lib: Library, teams: SavedTeam[], step?: (done: number, of: number) => void): Promise<BotSummary> {
  const list = teams.slice(0, 50)
  const out: BotSummary = { teams: [], builds: [] }
  for (let i = 0; i < list.length; i++) {
    step?.(i, list.length)
    // let the page draw the progress between teams
    await new Promise((r) => setTimeout(r, 0))
    out.teams.push(teamSummary(list[i]))
  }
  step?.(list.length, list.length)
  // short links: the same team always gets the same one; a team whose link fails goes without
  await Promise.all(list.map(async (s, i) => {
    try { out.teams[i].link = `${location.origin}${location.pathname}#p/${await shorten(encodeState({ lang: 'ru', team: fixTeam(s.team), pool: [] }))}` } catch { /* no link */ }
  }))
  for (const b of lib.builds.slice(0, 300)) {
    try { const x = buildSummary(b, lib); if (x) out.builds.push(x) } catch { /* a build of a character this version lacks */ }
  }
  return out
}
