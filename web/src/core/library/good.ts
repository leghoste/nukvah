// GOOD files in and out of the library (spec §3.3): reading a file, matching it against what the library has (GOOD
// has no stable ids), the update plan the wizard shows, applying the player's choices, and the export.
import artifactStats from '../../data/artifactStats.json'
import site from '../../data/site.json'
import { newId, SLOTS, type ArtTag, type LibArt, type LibChar, type Library, type LibWeapon, type Slot } from './types'

const SUB = (artifactStats as unknown as { sub: Record<string, Record<string, number[]>> }).sub

interface GoodChar { key: string; level: number; constellation: number; ascension?: number; talent: { auto: number; skill: number; burst: number }; element?: string }
interface GoodWeapon { id?: string; key: string; level: number; ascension?: number; refinement: number; location?: string; lock?: boolean }
interface GoodArtifact { id?: string; setKey: string; slotKey: string; level: number; rarity: number; mainStatKey: string; location?: string; lock?: boolean; substats?: { key: string; value: number }[] }
export interface Good { format?: string; version?: number; source?: string; characters?: GoodChar[]; weapons?: GoodWeapon[]; artifacts?: GoodArtifact[]; nukvah?: { builds: FileBuild[]; worn?: Worn[]; teams?: unknown[]; artTags?: ArtTag[]; artMeta?: Record<string, ArtMeta>; weaponMeta?: Record<string, { tags?: string[] }>; goTeams?: GoTeam[] } }
/** a team from Genshin Optimizer (go.ts): its members by character and, when they wear one of GO's builds, that
 * build's name in the file's `nukvah.builds`; no build: what the character wears */
export interface GoTeam { name: string; updatedAt: number; members: { charKey: string; build?: string }[] }
/** what the player gave an artifact on this site (its name, its tags), by its index in the file's artifacts */
export interface ArtMeta { name?: string; tags?: string[] }
/** a build in an exported file: its parts as indexes into the file's own lists (library ids do not travel) */
/** what a character wears beyond its GOOD locations: a weapon or piece whose one location is another character's
 * (indexes into the file's lists). Akasha's newest builds of two characters can share a piece, and this site's "As in
 * the game" builds can too; without this the import left all but one of them without it */
export interface Worn { char: number; weapon?: number; arts: Partial<Record<Slot, number>> }
export interface FileBuild { name: string; charKey: string; note?: string; tags?: string[]; char: number; weapon?: number; arts: Partial<Record<Slot, number>> }

const ELE: Record<string, string> = { anemo: 'Anemo', geo: 'Geo', electro: 'Electro', dendro: 'Dendro', hydro: 'Hydro', pyro: 'Pyro', cryo: 'Cryo' }
/** this site's character key for a GOOD one (one "Traveler", the element a field) */
export const siteKey = (c: { key: string; element?: string }) => (c.key === 'Traveler' ? `Traveler${ELE[(c.element ?? '').toLowerCase()] ?? 'Anemo'}` : c.key)
/** the ascension of a level when the file does not say: ascended at a cap (as the calculator's default) */
const ascFor = (level: number) => { const caps = [20, 40, 50, 60, 70, 80, 90]; let a = caps.findIndex((c) => level <= c); if (a === -1) a = 6; return Math.min(6, a + (caps[a] === level && a < 6 ? 1 : 0)) }

export function readGood(text: string): Good {
  const g = JSON.parse(text) as Good
  if (g.format && g.format !== 'GOOD') throw new Error(`not a GOOD file (format ${g.format})`)
  if (!Array.isArray(g.characters) && !Array.isArray(g.artifacts) && !Array.isArray(g.weapons)) throw new Error('no characters, weapons or artifacts in the file')
  return g
}

// ---- matching ----

const subsOf = (a: { substats?: { key: string; value: number }[] }) => (a.substats ?? []).filter((s) => s.key)
const sameKind = (a: LibArt, b: GoodArtifact) => a.setKey === b.setKey && a.slotKey === b.slotKey && a.rarity === b.rarity && a.mainStatKey === b.mainStatKey
const near = (x: number, y: number) => Math.abs(x - y) < 0.051
/** the same artifact: kind, level and substats equal */
export function sameArt(a: LibArt, b: GoodArtifact): boolean {
  if (!sameKind(a, b) || a.level !== b.level) return false
  const sb = subsOf(b)
  return a.substats.length === sb.length && a.substats.every((s) => sb.some((t) => t.key === s.key && near(t.value, s.value)))
}
/** b can be a later state of a: same kind, level not lower, every old substat kept and not lower, and the gain fits
 * the rolls of the levels between (one roll per 4 levels, each at most the substat's largest roll) */
export function upgradeOf(a: LibArt, b: GoodArtifact): boolean {
  if (!sameKind(a, b) || b.level < a.level) return false
  const sb = subsOf(b)
  if (!a.substats.every((s) => sb.some((t) => t.key === s.key && t.value >= s.value - 0.051))) return false
  const rolls = Math.floor(b.level / 4) - Math.floor(a.level / 4)
  if (rolls <= 0) return false
  const top = (k: string) => { const r = SUB[String(b.rarity)]?.[k]; return r ? r[r.length - 1] * (k.endsWith('_') ? 100 : 1) : Infinity }
  let need = 0
  for (const t of sb) {
    const old = a.substats.find((s) => s.key === t.key)
    const gain = t.value - (old?.value ?? 0)
    if (gain > 0.051) need += Math.max(1, Math.ceil((gain - 0.051) / top(t.key)))
  }
  return need <= rolls
}
const sameWeapon = (a: LibWeapon, b: GoodWeapon) => a.key === b.key && a.level === b.level && a.refinement === b.refinement
const weaponUp = (a: LibWeapon, b: GoodWeapon) => a.key === b.key && b.level >= a.level && b.refinement >= a.refinement && !sameWeapon(a, b)
const sameChar = (a: LibChar, b: GoodChar) => a.level === b.level && a.constellation === (b.constellation ?? 0) && a.talent.auto === b.talent?.auto && a.talent.skill === b.talent?.skill && a.talent.burst === b.talent?.burst && a.ascension === (b.ascension ?? ascFor(b.level))

// ---- plan ----

export type Kind = 'chars' | 'weapons' | 'arts'
export interface PlanItem<T, G> {
  /** what happens: a new item, an upgrade of one the library has (old), or nothing (same) */
  kind: 'new' | 'upgrade' | 'same'
  file: G
  old?: T
  /** more than one library item could be the one this file item became: the player picks (ids) */
  choices?: string[]
  /** the wizard's default */
  accept: boolean
}
export interface IngameChange {
  charKey: string
  /** the "As in the game" build that exists, or none yet */
  buildId?: string
  /** the library character, when the file brings gear for one it does not list itself (a weapons-only file) */
  charId?: string
  /** what the file says the character wears: indexes into plan.weapons / plan.arts */
  weapon?: number
  arts: Partial<Record<Slot, number>>
  /** the file has no weapons (or artifacts) at all: the build keeps what it wears instead of losing it */
  keepWeapon?: boolean
  keepArts?: boolean
  changed: boolean
  accept: boolean
}
export interface ImportPlan {
  chars: PlanItem<LibChar, GoodChar>[]
  weapons: PlanItem<LibWeapon, GoodWeapon>[]
  arts: PlanItem<LibArt, GoodArtifact>[]
  /** library items the file does not have (ids): marked gone, never deleted by the import */
  gone: { kind: Kind; id: string }[]
  ingame: IngameChange[]
  /** characters of the file this site does not know (not released here, or a typo) */
  skipped: string[]
  /** this site's own builds saved in the file (an export): indexes into the plan's lists */
  builds: { name: string; charKey: string; note?: string; tags?: string[]; char: number; weapon?: number; arts: Partial<Record<Slot, number>>; accept: boolean }[]
  /** the names and tags this site's export gave the artifacts, by plan.arts index */
  artMeta?: (ArtMeta | undefined)[]
  /** the tags this site's export gave the weapons, by plan.weapons index */
  weaponMeta?: ({ tags?: string[] } | undefined)[]
  /** Genshin Optimizer's teams, made into saved teams once the import is in (app/savedTeams.ts teamsFromGo) */
  goTeams?: GoTeam[]
  /** weapons left out as stand-ins: every weapon of the file a 1-star starter at level 1 on a character, which a
   * scanner writes when it did not read the weapons (Inventory Kamera with its weapon scan off or failed) */
  stubWeapons?: number
}

/** the five 1-star starter weapons */
const STARTERS = new Set(['DullBlade', 'WasterGreatsword', 'BeginnersProtector', 'ApprenticesNotes', 'HuntersBow'])
/** a file's weapons are stand-ins, not a scan: three or more, all starters at level 1, all on a character */
export const stubWeapons = (ws: GoodWeapon[]) => ws.length >= 3 && ws.every((w) => STARTERS.has(w.key) && w.level <= 1 && !!w.location)

function planList<T extends { id: string; gone?: number }, G>(have: T[], file: G[], same: (a: T, b: G) => boolean, up: (a: T, b: G) => boolean, marksGone = true): { items: PlanItem<T, G>[]; gone: string[] } {
  const used = new Set<string>()
  const items: PlanItem<T, G>[] = file.map((g) => ({ kind: 'new' as const, file: g, accept: true }))
  // exact matches first, so an unchanged item is never taken as another's upgrade
  items.forEach((it) => { const a = have.find((x) => !used.has(x.id) && same(x, it.file)); if (a) { used.add(a.id); it.kind = 'same'; it.old = a } })
  for (const it of items) {
    if (it.kind !== 'new') continue
    const cands = have.filter((x) => !used.has(x.id) && up(x, it.file))
    if (cands.length === 1) { used.add(cands[0].id); it.kind = 'upgrade'; it.old = cands[0] }
    else if (cands.length > 1) { it.kind = 'upgrade'; it.old = cands[0]; it.choices = cands.map((c) => c.id); used.add(cands[0].id) }
  }
  return { items, gone: marksGone ? have.filter((x) => !used.has(x.id) && !x.gone).map((x) => x.id) : [] }
}

/** `gear`, when given, says which weapons and artifact sets this site has: the rest (Genshin Optimizer's joke items
 * such as Somnia and Cat-a-lyst, or anything not released here yet) is left out and named in `skipped` */
export function planImport(lib: Library, g: Good, known: (siteKey: string) => boolean, gear?: { weapon: (k: string) => boolean; set: (k: string) => boolean }): ImportPlan {
  const skipped: string[] = []
  // builds and artifact names point into the file's lists as they are, before anything is left out
  const fileC = g.characters ?? [], fileW = g.weapons ?? [], fileA = g.artifacts ?? []
  if (gear) {
    const out = new Set<string>()
    const ws = (g.weapons ?? []).filter((w) => gear.weapon(w.key) || (out.add(w.key), false))
    const as = (g.artifacts ?? []).filter((a) => gear.set(a.setKey) || (out.add(a.setKey), false))
    if (out.size) { g = { ...g, ...(g.weapons ? { weapons: ws } : {}), ...(g.artifacts ? { artifacts: as } : {}) }; skipped.push(...out) }
  }
  const fileChars = (g.characters ?? []).filter((c) => { const ok = known(siteKey(c)); if (!ok) skipped.push(c.key); return ok })
  // the library keeps one Traveler; GOOD files list one too
  const stub = stubWeapons(g.weapons ?? [])
  const fileWeapons = stub ? [] : g.weapons ?? []
  const fileArts = (g.artifacts ?? []).filter((a) => SLOTS.includes(a.slotKey as Slot))
  // a file speaks only for the sections it has: a weapons-only file marks no character or artifact as gone
  const has = { chars: (g.characters ?? []).length > 0, weapons: fileWeapons.length > 0, arts: fileArts.length > 0 }
  const chars = planList(lib.chars, fileChars, (a, b) => a.key === b.key && sameChar(a, b), (a, b) => a.key === b.key, has.chars)
  const weapons = planList(lib.weapons, fileWeapons, sameWeapon, weaponUp, has.weapons)
  const arts = planList(lib.arts, fileArts, sameArt, upgradeOf, has.arts)
  const ingame: IngameChange[] = []
  const artIndex = new Map(arts.items.map((it, i) => [it.file, i]))
  const wIndex = new Map(weapons.items.map((it, i) => [it.file, i]))
  // whose "As in the game" build the file speaks for: its characters, or, in a file without characters, the
  // library's characters its weapons and artifacts are on
  const holders = new Set([...fileWeapons, ...fileArts].map((x) => x.location).filter(Boolean))
  const whose: { c: { key: string; element?: string }; charId?: string }[] = has.chars ? fileChars.map((c) => ({ c }))
    : lib.chars.filter((c) => !c.gone && holders.has(c.key)).map((c) => ({ c, charId: c.id }))
  for (const { c, charId } of whose) {
    const key = siteKey(c)
    // GOOD locations are the GOOD character key (the Traveler: "Traveler")
    const wFile = fileWeapons.find((w) => w.location === c.key)
    let wIdx = wFile ? wIndex.get(wFile) : undefined
    const artIdx: Partial<Record<Slot, number>> = {}
    for (const a of fileArts) if (a.location === c.key && artIndex.has(a)) artIdx[a.slotKey as Slot] = artIndex.get(a)
    // (what it wears whose location is another character's)
    for (const w of g.nukvah?.worn ?? []) {
      if (fileC[w.char] !== c) continue
      const wf = w.weapon !== undefined ? fileW[w.weapon] : undefined
      if (wIdx === undefined && wf && wIndex.has(wf)) wIdx = wIndex.get(wf)
      for (const sl of SLOTS) { const a = w.arts[sl] !== undefined ? fileA[w.arts[sl]!] : undefined; if (artIdx[sl] === undefined && a && artIndex.has(a)) artIdx[sl] = artIndex.get(a) }
    }
    const b = lib.builds.find((x) => x.ingame && x.charKey === key)
    // a new item is never what the build wears now, even when it wears nothing there
    const idOf = <T extends { id: string }>(it: PlanItem<T, unknown> | undefined) => (!it ? undefined : it.kind !== 'new' ? it.old?.id : '\u0000new')
    const keepWeapon = !has.weapons, keepArts = !has.arts
    const changed = !b || (!keepWeapon && idOf(wIdx === undefined ? undefined : weapons.items[wIdx]) !== b.weaponId)
      || (!keepArts && SLOTS.some((s) => (artIdx[s] === undefined ? undefined : idOf(arts.items[artIdx[s]!])) !== b.arts[s]))
    ingame.push({ charKey: key, buildId: b?.id, ...(charId ? { charId } : {}), weapon: wIdx, arts: artIdx, ...(keepWeapon ? { keepWeapon } : {}), ...(keepArts ? { keepArts } : {}), changed, accept: true })
  }
  const builds: ImportPlan['builds'] = []
  for (const b of g.nukvah?.builds ?? []) {
    const char = chars.items.findIndex((it) => it.file === fileC[b.char])
    if (char < 0) continue
    const weapon = b.weapon !== undefined ? weapons.items.findIndex((it) => it.file === fileW[b.weapon!]) : -1
    const artIdx: Partial<Record<Slot, number>> = {}
    for (const sl of SLOTS) { const i = b.arts[sl]; const j = i !== undefined ? arts.items.findIndex((it) => it.file === fileA[i]) : -1; if (j >= 0) artIdx[sl] = j }
    builds.push({ name: b.name, charKey: b.charKey, ...(b.note ? { note: b.note } : {}), ...(tagList(b.tags).length ? { tags: tagList(b.tags) } : {}), char, ...(weapon >= 0 ? { weapon } : {}), arts: artIdx, accept: !lib.builds.some((x) => x.charKey === b.charKey && x.name === b.name && !x.ingame) })
  }
  const metaOf = new Map(fileA.map((a, i) => [a, g.nukvah?.artMeta?.[i]]))
  const artMeta = arts.items.map((it) => metaOf.get(it.file))
  const wMetaOf = new Map(fileW.map((w, i) => [w, g.nukvah?.weaponMeta?.[i]]))
  const weaponMeta = weapons.items.map((it) => wMetaOf.get(it.file))
  return {
    chars: chars.items, weapons: weapons.items, arts: arts.items, skipped, ingame, builds, ...(artMeta.some(Boolean) ? { artMeta } : {}), ...(weaponMeta.some((m) => tagList(m?.tags).length) ? { weaponMeta } : {}), ...(stub ? { stubWeapons: g.weapons!.length } : {}), ...(g.nukvah?.goTeams?.length ? { goTeams: g.nukvah.goTeams } : {}),
    gone: [...chars.gone.map((id) => ({ kind: 'chars' as const, id })), ...weapons.gone.map((id) => ({ kind: 'weapons' as const, id })), ...arts.gone.map((id) => ({ kind: 'arts' as const, id }))],
  }
}

// ---- apply ----

const toChar = (c: GoodChar, id: string, now: number): LibChar => ({
  id, key: c.key, level: c.level, ascension: c.ascension ?? ascFor(c.level), constellation: c.constellation ?? 0,
  talent: { auto: c.talent?.auto ?? 1, skill: c.talent?.skill ?? 1, burst: c.talent?.burst ?? 1 }, ...(c.element ? { element: c.element } : {}), src: 'good', updatedAt: now,
})
/** tag ids from a file: strings only */
const tagList = (x: unknown): string[] => (Array.isArray(x) ? x.filter((t): t is string => typeof t === 'string') : [])
const toWeapon = (w: GoodWeapon, id: string, now: number, meta?: { tags?: string[] }): LibWeapon => ({ id, key: w.key, level: w.level, ascension: w.ascension ?? ascFor(w.level), refinement: w.refinement, ...(w.lock ? { lock: true } : {}), src: 'good', updatedAt: now,
  ...(tagList(meta?.tags).length ? { tags: tagList(meta?.tags) } : {}) })
const toArt = (a: GoodArtifact, id: string, now: number, meta?: ArtMeta): LibArt => ({
  id, setKey: a.setKey, slotKey: a.slotKey as Slot, rarity: a.rarity, level: a.level, mainStatKey: a.mainStatKey,
  substats: subsOf(a).map((s) => ({ key: s.key, value: s.value })), ...(a.lock ? { lock: true } : {}), src: 'good', updatedAt: now,
  ...(meta?.name?.trim() ? { name: meta.name.trim() } : {}), ...(meta?.tags?.length ? { tags: meta.tags.filter((t) => typeof t === 'string') } : {}),
})
/** what the player gave an item on this site, which an upgrade from a file keeps: the lock, an artifact's name and tags */
const own = (x: { lock?: boolean; name?: string; tags?: string[] }) => ({ ...(x.lock ? { lock: true } : {}), ...(x.name ? { name: x.name } : {}), ...(x.tags?.length ? { tags: x.tags } : {}) })

/** the library after the player's choices: accepted new items added, accepted upgrades written over their old item
 * (same id, so builds keep pointing at it), items not in the file marked gone, "As in the game" builds updated. */
export function applyImport(lib: Library, plan: ImportPlan, now = Date.now()): Library {
  const out: Library = { chars: [...lib.chars], weapons: [...lib.weapons], arts: [...lib.arts], builds: [...lib.builds] }
  const ids = { chars: [] as (string | undefined)[], weapons: [] as (string | undefined)[], arts: [] as (string | undefined)[] }
  const run = <T extends { id: string; gone?: number }, G>(list: T[], items: PlanItem<T, G>[], make: (g: G, id: string, now: number, k: number) => T, idx: (string | undefined)[]) => {
    for (const [k, it] of items.entries()) {
      if (it.kind === 'same') { const i = list.findIndex((x) => x.id === it.old!.id); if (list[i].gone) list[i] = { ...list[i], gone: undefined }; idx.push(it.old!.id); continue }
      if (!it.accept) { idx.push(it.kind === 'upgrade' ? it.old!.id : undefined); continue }
      if (it.kind === 'upgrade') { const i = list.findIndex((x) => x.id === it.old!.id); list[i] = { ...make(it.file, it.old!.id, now, k), ...own(list[i] as { lock?: boolean }) } as T; idx.push(it.old!.id) }
      else { const id = newId(); list.push(make(it.file, id, now, k)); idx.push(id) }
    }
  }
  run(out.chars, plan.chars, toChar, ids.chars)
  run(out.weapons, plan.weapons, (g, id, now, k) => toWeapon(g, id, now, plan.weaponMeta?.[k]), ids.weapons)
  run(out.arts, plan.arts, (g, id, now, k) => toArt(g, id, now, plan.artMeta?.[k]), ids.arts)
  const goneSet = new Set(plan.gone.map((x) => x.id))
  for (const k of ['chars', 'weapons', 'arts'] as const) (out[k] as { id: string; gone?: number }[]).forEach((x, i, a) => { if (goneSet.has(x.id) && !x.gone) a[i] = { ...x, gone: now } })
  for (const ch of plan.ingame) {
    if (!ch.accept || !ch.changed) continue
    const fileChar = plan.chars.find((c) => siteKey(c.file) === ch.charKey)
    const charId = fileChar ? ids.chars[plan.chars.indexOf(fileChar)] : ch.charId
    if (!charId) continue
    const b = ch.buildId ? out.builds.find((x) => x.id === ch.buildId) : undefined
    let arts: Partial<Record<Slot, string>> = {}
    for (const s of SLOTS) { const i = ch.arts[s]; if (i !== undefined && ids.arts[i]) arts[s] = ids.arts[i] }
    if (ch.keepArts) arts = { ...b?.arts }
    const weaponId = ch.keepWeapon ? b?.weaponId : ch.weapon !== undefined ? ids.weapons[ch.weapon] : undefined
    if (b) out.builds[out.builds.indexOf(b)] = { ...b, charId, weaponId, arts, rev: b.rev + 1, updatedAt: now }
    else out.builds.push({ id: newId(), name: '', charId, charKey: ch.charKey, weaponId, arts, ingame: true, rev: 1, updatedAt: now })
  }
  for (const b of plan.builds ?? []) {
    if (!b.accept || !ids.chars[b.char]) continue
    const arts: Partial<Record<Slot, string>> = {}
    for (const sl of SLOTS) { const i = b.arts[sl]; if (i !== undefined && ids.arts[i]) arts[sl] = ids.arts[i] }
    out.builds.push({ id: newId(), name: b.name, charId: ids.chars[b.char]!, charKey: b.charKey, ...(b.note ? { note: b.note } : {}), ...(b.tags?.length ? { tags: b.tags } : {}), weaponId: b.weapon !== undefined ? ids.weapons[b.weapon] : undefined, arts, rev: 1, updatedAt: now })
  }
  return out
}

/** clear the "not in the last import" marks: everything comes back into the lists */
export function bringBack(lib: Library): Library {
  const back = <T extends { gone?: number }>(xs: T[]) => xs.map((x) => { if (!x.gone) return x; const { gone: _g, ...rest } = x; return rest as T })
  return { ...lib, chars: back(lib.chars), weapons: back(lib.weapons), arts: back(lib.arts) }
}

/** remove the items marked gone (the wizard's "Remove the missing (N)"); builds lose the pieces that went */
export function dropGone(lib: Library): Library {
  const gone = new Set([...lib.chars, ...lib.weapons, ...lib.arts].filter((x) => x.gone).map((x) => x.id))
  return {
    chars: lib.chars.filter((x) => !x.gone), weapons: lib.weapons.filter((x) => !x.gone), arts: lib.arts.filter((x) => !x.gone),
    builds: lib.builds.filter((b) => !gone.has(b.charId)).map((b) => ({
      ...b, weaponId: b.weaponId && gone.has(b.weaponId) ? undefined : b.weaponId,
      arts: Object.fromEntries(Object.entries(b.arts).filter(([, id]) => !gone.has(id!))),
    })),
  }
}

// ---- export ----

/** GOOD v2 of the whole library; locations from the "As in the game" builds; this site's builds (and the calculator's
 * saved teams, when there are any) under `nukvah`, which other GOOD readers skip */
export function toGood(lib: Library, teams: unknown[] = [], artTags: ArtTag[] = []): Good {
  const where = new Map<string, string>()
  for (const b of lib.builds) {
    if (!b.ingame) continue
    const c = lib.chars.find((x) => x.id === b.charId)
    if (!c) continue
    if (b.weaponId) where.set(b.weaponId, c.key)
    for (const id of Object.values(b.arts)) if (id) where.set(id, c.key)
  }
  // a weapon or piece on two "As in the game" builds: the one location above, the others through `worn`
  const worn: Worn[] = []
  for (const b of lib.builds) {
    const char = b.ingame ? lib.chars.findIndex((x) => x.id === b.charId) : -1
    if (char < 0) continue
    const key = lib.chars[char].key
    const weapon = b.weaponId && where.get(b.weaponId) !== key ? lib.weapons.findIndex((w) => w.id === b.weaponId) : -1
    const arts = Object.fromEntries(Object.entries(b.arts).filter(([, id]) => id && where.get(id) !== key).map(([sl, id]) => [sl, lib.arts.findIndex((a) => a.id === id)]).filter(([, i]) => (i as number) >= 0))
    if (weapon >= 0 || Object.keys(arts).length) worn.push({ char, ...(weapon >= 0 ? { weapon } : {}), arts })
  }
  return {
    format: 'GOOD', version: 2, source: `${site.name} (${site.url})`,
    characters: lib.chars.map((c) => ({ key: c.key, level: c.level, ascension: c.ascension, constellation: c.constellation, talent: { ...c.talent }, ...(c.element ? { element: c.element } : {}) })),
    weapons: lib.weapons.map((w) => ({ key: w.key, level: w.level, ascension: w.ascension, refinement: w.refinement, location: where.get(w.id) ?? '', lock: !!w.lock })),
    artifacts: lib.arts.map((a) => ({ setKey: a.setKey, slotKey: a.slotKey, rarity: a.rarity, level: a.level, mainStatKey: a.mainStatKey, location: where.get(a.id) ?? '', lock: !!a.lock, substats: a.substats.map((s) => ({ ...s })) })),
    nukvah: {
      builds: lib.builds.filter((b) => !b.ingame && lib.chars.some((c) => c.id === b.charId)).map((b) => ({
        name: b.name, charKey: b.charKey, ...(b.note ? { note: b.note } : {}), ...(b.tags?.length ? { tags: b.tags } : {}), char: lib.chars.findIndex((c) => c.id === b.charId),
        ...(b.weaponId && lib.weapons.some((w) => w.id === b.weaponId) ? { weapon: lib.weapons.findIndex((w) => w.id === b.weaponId) } : {}),
        arts: Object.fromEntries(Object.entries(b.arts).map(([sl, id]) => [sl, lib.arts.findIndex((a) => a.id === id)]).filter(([, i]) => (i as number) >= 0)),
      })),
      ...(worn.length ? { worn } : {}),
      ...(teams.length ? { teams } : {}),
      ...(artTags.length ? { artTags } : {}),
      ...(lib.weapons.some((w) => w.tags?.length) ? { weaponMeta: Object.fromEntries(lib.weapons.flatMap((w, i) => (w.tags?.length ? [[i, { tags: w.tags }]] : []))) } : {}),
      ...(lib.arts.some((a) => a.name || a.tags?.length) ? { artMeta: Object.fromEntries(lib.arts.map((a, i) => [i, { ...(a.name ? { name: a.name } : {}), ...(a.tags?.length ? { tags: a.tags } : {}) }] as const).filter(([, m]) => m.name || m.tags)) } : {}),
    },
  }
}
