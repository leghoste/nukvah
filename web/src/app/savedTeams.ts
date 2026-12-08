// Teams the player saved in the calculator: kept on this device in the library's database (record "teams" of its
// meta store), shown in the team menu. Shared by every copy of the hook, like the library itself (useLibrary.ts).
import { useEffect, useState } from 'react'
import { loadRecord, saveMeta, saveRecord } from '../core/library/store'
import { newId, type Library } from '../core/library/types'
import type { GoTeam } from '../core/library/good'
import { buildToMember } from '../core/library/build'
import { getCharacter } from '../core/engine/registry'
import type { Lang, MemberInput } from '../core/engine/types'
import { DEFAULT_ENEMY, defaultMember, fixTeam, type TeamState } from './state'

export interface SavedTeam {
  id: string
  name: string
  team: TeamState
  updatedAt: number
  /** the player's tags (app/artTags.ts: the one list of artifacts, weapons, builds and teams) */
  tags?: string[]
}

/** tag ids as stored: strings only, each once */
const tagList = (raw: unknown): string[] | undefined => {
  if (!Array.isArray(raw)) return undefined
  const xs = [...new Set(raw.filter((x): x is string => typeof x === 'string' && !!x))]
  return xs.length ? xs : undefined
}

const KEY = 'teams'
let current: SavedTeam[] = []
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((f) => f())

function load() {
  if (!loading) loading = loadRecord<SavedTeam[]>(KEY).then((v) => { current = Array.isArray(v) ? v : [] }, () => { current = [] }).then(notify)
  return loading
}

// another tab of the site saved its teams (or a transfer from another device replaced them): read them again, so this
// tab shows them and does not write its old list over them (as the library does, useLibrary.ts)
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('nukvah-teams') : null
if (channel) channel.onmessage = () => { loading = null; void load() }

async function write(next: SavedTeam[]) {
  current = next
  notify()
  await saveRecord(KEY, next)
  channel?.postMessage('saved')
  // a change the library's backup reminder should know about
  await saveMeta({ dirty: true }).catch(() => {})
}

const norm = (s: string) => s.trim().toLowerCase()

/** the same name saves over the old team; a new name adds one. Returns the saved entry */
export function saveTeam(name: string, team: TeamState, now = Date.now()): SavedTeam {
  const old = current.find((x) => norm(x.name) === norm(name))
  // (a team saved over keeps its tags)
  const entry: SavedTeam = { id: old?.id ?? newId(), name: name.trim(), team: structuredClone({ ...team, name: name.trim() }), updatedAt: now, ...(old?.tags ? { tags: old.tags } : {}) }
  void write(old ? current.map((x) => (x.id === old.id ? entry : x)) : [...current, entry])
  return entry
}

/** the saved teams for the library's export file: links to library builds stay behind (their ids do not travel; the
 * stats are in the team itself) */
export async function teamsForFile(): Promise<SavedTeam[]> {
  await load()
  return current.map((x) => ({ ...x, team: { ...x.team, members: x.team.members.map(({ buildId: _b, buildRev: _r, ...m }) => m) } }))
}

/** a saved team read from outside (a file, another device): its team made fit for this version, or null when it does
 * not read as one */
function readTeam(x: Partial<SavedTeam> | null | undefined): TeamState | null {
  if (!x || typeof x.name !== 'string' || !x.name.trim() || !x.team || !Array.isArray(x.team.members)) return null
  let team: TeamState
  try { team = fixTeam({ ...x.team, name: x.name.trim(), conds: x.team.conds ?? {}, enemy: x.team.enemy ?? { level: 100, res: 0.1 } }) } catch { return null }
  return team.members.length ? team : null
}

/** every saved team as it is, links to library builds included (a transfer that replaces the library keeps the ids) */
export async function allTeams(): Promise<SavedTeam[]> {
  await load()
  return current
}

/** the saved teams replaced by another device's (a transfer's "Replace"): what does not read as a team is left out */
export async function replaceTeams(raw: unknown): Promise<number> {
  const next: SavedTeam[] = []
  for (const x of Array.isArray(raw) ? (raw as Partial<SavedTeam>[]) : []) {
    const team = readTeam(x)
    const tags = tagList(x.tags)
    if (team) next.push({ id: typeof x.id === 'string' ? x.id : newId(), name: x.name!.trim(), team, updatedAt: Number.isFinite(x.updatedAt) ? x.updatedAt! : Date.now(), ...(tags ? { tags } : {}) })
  }
  await load()
  await write(next)
  return next.length
}

/** teams from an exported file (`nukvah.teams`): a new name is added, the same name keeps the newer copy. Anything
 * that does not read as a team is skipped. `tagIds`: how the file's tag ids map onto this device's (mergeTags).
 * Returns how many were added or replaced */
export async function mergeTeams(raw: unknown, tagIds?: Map<string, string>): Promise<number> {
  if (!Array.isArray(raw) || !raw.length) return 0
  await load()
  let next = [...current], n = 0
  for (const x of raw as Partial<SavedTeam>[]) {
    const team = readTeam(x)
    if (!team) continue
    const at = Number.isFinite(x.updatedAt) ? x.updatedAt! : 0
    const old = next.find((y) => norm(y.name) === norm(x.name!))
    if (old && old.updatedAt >= at) continue
    const tags = tagList(x.tags)?.map((t) => tagIds?.get(t) ?? t)
    const entry: SavedTeam = { id: old?.id ?? newId(), name: team.name, team, updatedAt: at || Date.now(), ...(tags ? { tags } : {}) }
    next = old ? next.map((y) => (y.id === old.id ? entry : y)) : [...next, entry]
    n++
  }
  if (n) await write(next)
  return n
}

export function removeTeam(id: string) {
  void write(current.filter((x) => x.id !== id))
}

/** a saved team's tags (none: the field goes) */
export function setTeamTags(id: string, tags: string[]) {
  void write(current.map((x) => {
    if (x.id !== id) return x
    const { tags: _old, ...rest } = x
    return tags.length ? { ...rest, tags: [...new Set(tags)] } : rest
  }))
}

/** a tag removed from the list: off every saved team too (app/artTags.ts removeTag) */
export function dropTeamTag(tag: string) {
  if (!current.some((x) => x.tags?.includes(tag))) return
  void write(current.map((x) => (x.tags?.includes(tag) ? { ...x, tags: x.tags.filter((t) => t !== tag) } : x)))
}

/** how many saved teams carry each tag (the tag window's counts, with the library's items) */
export function teamTagUses(list: SavedTeam[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const x of list) for (const id of x.tags ?? []) m.set(id, (m.get(id) ?? 0) + 1)
  return m
}

/** a new name for a saved team; false when another team has it already (names are how saves find each other) */
export function renameTeam(id: string, name: string, now = Date.now()): boolean {
  const n = name.trim()
  if (!n || current.some((x) => x.id !== id && norm(x.name) === norm(n))) return false
  void write(current.map((x) => (x.id === id ? { ...x, name: n, team: { ...x.team, name: n }, updatedAt: now } : x)))
  return true
}

/** a saved team changed in place (its members, its name); false when another team has the name */
export function replaceTeam(id: string, name: string, team: TeamState, now = Date.now()): boolean {
  const n = name.trim()
  if (!n || current.some((x) => x.id !== id && norm(x.name) === norm(n))) return false
  void write(current.map((x) => (x.id === id ? { ...x, name: n, team: structuredClone({ ...team, name: n }), updatedAt: now } : x)))
  return true
}

/** the saved team with this name, if any (a save under it would replace that team) */
export const teamNamed = (list: SavedTeam[], name: string) => list.find((x) => norm(x.name) === norm(name))

/** the saved team the calculator now shows (same name, same characters), if any */
export function matchSaved(list: SavedTeam[], team: TeamState): SavedTeam | undefined {
  const sig = (t: TeamState) => t.members.map((m) => m.key).join('|')
  return team.name ? list.find((x) => x.name === team.name && sig(x.team) === sig(team)) : undefined
}

export function useSavedTeams(): SavedTeam[] {
  const [, tick] = useState(0)
  useEffect(() => {
    const f = () => tick((n) => n + 1)
    listeners.add(f)
    void load()
    return () => { listeners.delete(f) }
  }, [])
  return current
}

/** Genshin Optimizer's teams (ImportPlan.goTeams) as saved teams for mergeTeams, made once the import is in the
 * library: each member wears the build of that name (one of GO's builds, which came in as a library build) or, without
 * one, what the character wears ("As in the game"), and stays linked to it as a team made from builds does. A member
 * with neither, or of a character the library does not have, is left out. GO's default names ("Team Name 3") give way
 * to the members' names. */
export function teamsFromGo(lib: Library, teams: GoTeam[], lang: Lang): Omit<SavedTeam, 'id'>[] {
  const out: Omit<SavedTeam, 'id'>[] = []
  for (const x of teams) {
    const members = x.members.flatMap((m): MemberInput[] => {
      const live = lib.builds.filter((b) => b.charKey === m.charKey && lib.chars.some((c) => c.id === b.charId && !c.gone))
      const b = (m.build !== undefined && live.find((y) => !y.ingame && y.name === m.build)) || live.find((y) => y.ingame)
      if (!b) return []
      const s = buildToMember(b, lib, defaultMember(b.charKey).weapon)
      return s ? [{ ...s.member, buildId: b.id, buildRev: b.rev }] : []
    }).filter((m, i, a) => a.findIndex((y) => y.key === m.key) === i).slice(0, 4)
    if (!members.length) continue
    const base = x.name && !/^Team Name( \d+)?$/.test(x.name) ? x.name : members.map((m) => getCharacter(m.key).name[lang]).join(' / ')
    let name = base
    for (let n = 2; out.some((y) => norm(y.name) === norm(name)); n++) name = `${base} (${n})`
    out.push({ name, team: { name, members, conds: {}, enemy: DEFAULT_ENEMY }, updatedAt: x.updatedAt })
  }
  return out
}
