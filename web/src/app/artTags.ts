// The player's tags (Allogenes: artifacts, weapons, builds, saved teams): a name and a colour each, kept on this device in the
// library's database (record "artTags" of its meta store, named when only artifacts had tags); the items carry the tag
// ids (LibArt.tags, LibWeapon.tags, Build.tags). One list for all three, so a tag like «Абисс» marks the whole kit. Shared by
// every copy of the hook, like the library itself (useLibrary.ts).
import { useEffect, useState } from 'react'
import { loadRecord, saveMeta, saveRecord } from '../core/library/store'
import { newId, type ArtTag, type Library } from '../core/library/types'
import { dropTeamTag, teamTagUses, type SavedTeam } from './savedTeams'

/** the palette a tag picks from: the elements' colours (bright, for the dark cards), then a few more */
export const TAG_PALETTE = ['#ff8a5c', '#ffcf5a', '#b1e04a', '#74e8c4', '#4cc2ff', '#a4ecff', '#cf9bff', '#ff7fb0', '#e8e2d2', '#9a93b8']

const KEY = 'artTags'
let current: ArtTag[] = []
/** the tags have been read once (until then a filter's tag cannot be told gone) */
let ready = false
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((f) => f())

function load() {
  if (!loading) loading = loadRecord<ArtTag[]>(KEY).then((v) => { current = Array.isArray(v) ? v.filter(ok) : [] }, () => { current = [] }).then(() => { ready = true; notify() })
  return loading
}
const ok = (x: unknown): x is ArtTag => !!x && typeof (x as ArtTag).id === 'string' && typeof (x as ArtTag).name === 'string' && typeof (x as ArtTag).color === 'string'

// another tab changed the tags (or a transfer replaced them): read them again (as the library does, useLibrary.ts)
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('nukvah-tags') : null
if (channel) channel.onmessage = () => { loading = null; void load() }

async function write(next: ArtTag[]) {
  current = next
  notify()
  await saveRecord(KEY, next)
  channel?.postMessage('saved')
  await saveMeta({ dirty: true }).catch(() => {})
}

export function useArtTags(): ArtTag[] {
  const [, tick] = useState(0)
  useEffect(() => {
    const f = () => tick((n) => n + 1)
    listeners.add(f)
    void load()
    return () => { listeners.delete(f) }
  }, [])
  return current
}

const norm = (s: string) => s.trim().toLowerCase()

/** a new tag (a name already taken returns that tag) */
export function addTag(name: string, color: string): ArtTag {
  const old = current.find((x) => norm(x.name) === norm(name))
  if (old) return old
  const tag: ArtTag = { id: newId(), name: name.trim(), color }
  void write([...current, tag])
  return tag
}
export function updateTag(id: string, patch: Partial<Omit<ArtTag, 'id'>>) {
  void write(current.map((x) => (x.id === id ? { ...x, ...patch, ...(patch.name !== undefined ? { name: patch.name.trim() || x.name } : {}) } : x)))
}
/** the tag gone, and gone from every artifact, weapon, build and saved team */
export function removeTag(id: string, lib: Library): Library {
  void write(current.filter((x) => x.id !== id))
  dropTeamTag(id)
  const off = <T extends { tags?: string[] }>(xs: T[]) => xs.map((x) => (x.tags?.includes(id) ? { ...x, tags: x.tags.filter((t) => t !== id) } : x))
  return { ...lib, arts: off(lib.arts), weapons: off(lib.weapons), builds: off(lib.builds) }
}

/** how many items carry each tag (artifacts, weapons, builds and saved teams together) */
export function tagUses(lib: Library, teams: SavedTeam[] = []): Map<string, number> {
  const m = teamTagUses(teams)
  for (const x of [...lib.arts, ...lib.weapons, ...lib.builds]) for (const id of x.tags ?? []) m.set(id, (m.get(id) ?? 0) + 1)
  return m
}

/** an import's tag ids mapped onto this device's (mergeTags), on every tagged item */
export function remapTags(lib: Library, ids: Map<string, string>): Library {
  if (!ids.size) return lib
  const on = <T extends { tags?: string[] }>(xs: T[]) => xs.map((x) => (x.tags?.length ? { ...x, tags: x.tags.map((t) => ids.get(t) ?? t) } : x))
  return { ...lib, arts: on(lib.arts), weapons: on(lib.weapons), builds: on(lib.builds) }
}

/** a tag filter's value as it applies now: a tag that is gone (removed here, in another tab, by a transfer) filters
 * nothing, so a list never stays empty behind a choice the tag menu no longer shows (Max, 4 Dec 2026) */
export const liveTag = (value: string, tags: ArtTag[]) => (!value || value === '~none' || !ready || tags.some((x) => x.id === value) ? value : '')

/** an item passes the tag filter */
export const tagPass = (value: string, ids?: string[]) => !value || (value === '~none' ? !ids?.length : !!ids?.includes(value))

/** the tags for the library's export file */
export async function tagsForFile(): Promise<ArtTag[]> {
  await load()
  return current
}

/** the tags replaced by another device's (a transfer's "Replace"; the items there carry these same ids) */
export async function replaceTags(raw: unknown): Promise<void> {
  await load()
  await write(Array.isArray(raw) ? raw.filter(ok) : [])
}

/** tags from an exported file (`nukvah.artTags`): kept by id; a new name under a new id is added. Returns how the
 * file's ids map onto this device's (a name already here keeps the tag that has it) */
export async function mergeTags(raw: unknown): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  if (!Array.isArray(raw)) return map
  await load()
  let next = [...current]
  for (const x of raw) {
    if (!ok(x) || !x.name.trim()) continue
    const same = next.find((y) => y.id === x.id) ?? next.find((y) => norm(y.name) === norm(x.name))
    if (same) { map.set(x.id, same.id); continue }
    next = [...next, { id: x.id, name: x.name.trim(), color: x.color }]
    map.set(x.id, x.id)
  }
  if (next.length !== current.length) await write(next)
  return map
}
