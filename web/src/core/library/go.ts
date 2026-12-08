// Import straight from Genshin Optimizer (frzyc.github.io/genshin-optimizer). GO keeps its database in the browser's
// localStorage on its own page: the active database as one entry per item (char_<Key>, weapon_<n>, artifact_<n>, each
// a GOOD object), the four database slots as gzipped snapshots under extraDatabase_<1-4> (checked on GO's page,
// 3 Dec 2026). No other site can read that storage, so a bookmarklet run on GO's page reads it, turns it into a GOOD
// file and hands it to this site by postMessage, the way the Akasha export does; GO's own Settings > Database >
// Download gives the same file by hand.
import { siteKey, type FileBuild, type Good, type GoTeam } from './good'

/** GO's storage (key -> stored string) to a GOOD file. Self-contained on purpose: its source goes into the bookmarklet
 * as it is, so it uses nothing from outside itself. GO keeps one character per Traveler element (TravelerAnemo...);
 * the library keeps one Traveler: the highest level one, under GOOD's key "Traveler" with its element. */
export function goToGood(S: Record<string, string | null>): Good & GoParts {
  const P = (s: string | null) => { try { return s ? JSON.parse(s) : null } catch { return null } }
  const characters: NonNullable<Good['characters']> = [], weapons: NonNullable<Good['weapons']> = [], artifacts: NonNullable<Good['artifacts']> = []
  const builds: GoBuild[] = [], teamchars: { id: string; key: string }[] = [], teams: GoTeamRaw[] = []
  let trav: (NonNullable<Good['characters']>[number]) | null = null
  for (const k of Object.keys(S)) {
    const v = P(S[k])
    if (!v || typeof v !== 'object') continue
    if (k.indexOf('char_') === 0 && typeof v.key === 'string') {
      const c = { key: v.key, level: v.level, ascension: v.ascension, constellation: v.constellation || 0, talent: v.talent }
      const m = /^Traveler(Anemo|Geo|Electro|Dendro|Hydro|Pyro|Cryo)$/.exec(v.key)
      if (m) { if (!trav || c.level > trav.level) trav = { ...c, key: 'Traveler', element: m[1] } } else characters.push(c)
    } else if (k.indexOf('weapon_') === 0 && typeof v.key === 'string') {
      weapons.push({ id: k, key: v.key, level: v.level, ascension: v.ascension, refinement: v.refinement, location: v.location || '', lock: !!v.lock })
    } else if (k.indexOf('artifact_') === 0 && typeof v.setKey === 'string') {
      artifacts.push({ id: k, setKey: v.setKey, slotKey: v.slotKey, rarity: v.rarity, level: v.level, mainStatKey: v.mainStatKey, location: v.location || '', lock: !!v.lock,
        substats: (v.substats || []).filter((s: { key?: string }) => s && s.key) })
    } else if (k.indexOf('build_') === 0 && typeof v.characterKey === 'string') {
      builds.push({ id: k, name: v.name, description: v.description, characterKey: v.characterKey, weaponId: v.weaponId, artifactIds: v.artifactIds || {} })
    } else if (k.indexOf('teamchar_') === 0 && typeof v.key === 'string') {
      teamchars.push({ id: k, key: v.key })
    } else if (k.indexOf('team_') === 0 && Array.isArray(v.loadoutData)) {
      teams.push({ id: k, name: v.name, lastEdit: v.lastEdit, loadoutData: v.loadoutData })
    }
  }
  if (trav) characters.push(trav)
  return { format: 'GOOD', version: 2, source: 'Genshin Optimizer', characters, weapons, artifacts, builds, teamchars, teams }
}

/** GO's own parts of its file (Settings > Database > Download, or the bookmarklet): ids on weapons and artifacts
 * ("weapon_3", "artifact_12", as GO stores them), its builds, the characters of its teams (teamchars) and its teams,
 * whose members point at a teamchar and say which build they wear: "equipped" (what the character wears), "real"
 * (one of GO's builds) or "tc" (a theorycraft build, made of stats with no real pieces). Read from GO's source,
 * libs/gi/db/src/Database/DataManagers (Team, TeamCharacter, Build), 3 Dec 2026. */
export interface GoBuild { id: string; name?: string; description?: string; characterKey: string; weaponId?: string; artifactIds?: Partial<Record<string, string>> }
export interface GoTeamRaw { id: string; name?: string; lastEdit?: number; loadoutData?: ({ teamCharId?: string; buildType?: string; buildId?: string } | null | undefined)[] }
export interface GoParts { builds?: GoBuild[]; teamchars?: { id: string; key: string }[]; teams?: GoTeamRaw[] }

const NK = 'https://leghoste.github.io'
/** The bookmarklet: the active database, or the first database slot with anything in it when the active one is
 * empty; sent to this site's library tab, or saved as genshin-optimizer.json when the tab does not answer. */
export const GO_EXPORT = `javascript:(async()=>{if(!/genshin-optimizer/.test(location.href)){alert('Nukvah: open Genshin Optimizer first / сначала нужно открыть Genshin Optimizer');return}const NK='${NK}';const G=${goToGood.toString()};const gz=async b=>{if(b[0]==='{')return b;const u=Uint8Array.from(atob(b),c=>c.charCodeAt(0));return await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text()};const S={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);S[k]=localStorage.getItem(k)}const n=x=>x.characters.length+x.weapons.length+x.artifacts.length;let g=G(S);let db=(JSON.parse(S.dbMeta||'{}').name)||('Database '+(S.dbIndex||1));if(!n(g)){for(let i=1;i<=4;i++){const e=S['extraDatabase_'+i];if(!e)continue;try{const s=JSON.parse(await gz(e));const h=G(s);if(n(h)){g=h;db=(JSON.parse(s.dbMeta||'{}').name)||('Database '+i);break}}catch(_){}}}if(!n(g)){alert('Nukvah: Genshin Optimizer has no characters, weapons or artifacts here / в Genshin Optimizer здесь пусто');return}const box=document.createElement('div');box.style.cssText='position:fixed;z-index:2147483647;top:16px;right:16px;max-width:340px;background:#1d1b2e;color:#f3ead6;padding:12px 16px;border-radius:10px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px #000a;border:1px solid #f0cf86';document.body.appendChild(box);const say=t=>{box.textContent='Nukvah: '+t};const sum=db+': '+g.characters.length+' / '+g.weapons.length+' / '+g.artifacts.length;say(sum+' → Nukvah…');const w=window.open(NK+'/nukvah/#/library','nukvah');let ok=false;const ack=e=>{if(e.origin===NK&&e.data==='nukvah-ok')ok=true};window.addEventListener('message',ack);if(w){for(let k=0;k<60&&!ok;k++){try{w.postMessage(g,NK)}catch(_){}await new Promise(r=>setTimeout(r,500))}}window.removeEventListener('message',ack);if(ok){say(sum+' sent / передано');try{w.focus()}catch(_){}}else{const l=document.createElement('a');l.href=URL.createObjectURL(new Blob([JSON.stringify(g)],{type:'application/json'}));l.download='genshin-optimizer.json';l.click();say('Nukvah did not answer: genshin-optimizer.json is in Downloads / Nukvah не ответил: файл genshin-optimizer.json в «Загрузках»')}setTimeout(()=>box.remove(),10000)})()`

const SLOT_KEYS = ['flower', 'plume', 'sands', 'goblet', 'circlet'] as const
const TRAVELER = /^Traveler(Anemo|Geo|Electro|Dendro|Hydro|Pyro|Cryo)$/

/** a file from GO (its own download or the bookmarklet's) with GO's builds and teams turned into this site's: builds
 * into `nukvah.builds` (the pieces by their index in the file, as this site's export has them), teams into
 * `nukvah.goTeams`, each member by character and build name (none: what the character wears). GO keeps one
 * character per Traveler element; the library keeps one, the highest level, as the bookmarklet does. A theorycraft
 * build has no pieces, so its member comes as the character wears its gear. Any other file comes back as it is. */
export function fromGo(g0: Good & GoParts): Good {
  if (g0.source !== 'Genshin Optimizer' || (!g0.builds?.length && !g0.teams?.length && !g0.characters?.some((c) => TRAVELER.test(c.key)))) return g0
  let chars = g0.characters ?? []
  const travs = chars.filter((c) => TRAVELER.test(c.key))
  if (travs.length) {
    const top = travs.reduce((a, b) => (b.level > a.level ? b : a))
    chars = [...chars.filter((c) => !TRAVELER.test(c.key)), { ...top, key: 'Traveler', element: TRAVELER.exec(top.key)![1] }]
  }
  const g: Good = { ...g0, characters: chars }
  const weapons = (g.weapons ?? []) as { id?: string }[], arts = (g.artifacts ?? []) as { id?: string }[]
  const at = (list: { id?: string }[], id?: string) => (id ? list.findIndex((x) => x.id === id) : -1)
  const builds: FileBuild[] = [], names = new Map<string, string>()
  for (const b of g0.builds ?? []) {
    const char = chars.findIndex((c) => siteKey(c) === b.characterKey)
    if (char < 0) continue
    // names find the builds again after the import: one name per character
    const base = (b.name ?? '').trim() || 'GO'
    let name = base
    for (let n = 2; builds.some((x) => x.charKey === b.characterKey && x.name === name); n++) name = `${base} (${n})`
    names.set(b.id, name)
    const w = at(weapons, b.weaponId)
    const pieces: FileBuild['arts'] = {}
    for (const s of SLOT_KEYS) { const i = at(arts, b.artifactIds?.[s]); if (i >= 0) pieces[s] = i }
    builds.push({ name, charKey: b.characterKey, ...(b.description?.trim() ? { note: b.description.trim() } : {}), char, ...(w >= 0 ? { weapon: w } : {}), arts: pieces })
  }
  const who = new Map((g0.teamchars ?? []).map((c) => [c.id, c.key]))
  const goTeams: GoTeam[] = []
  for (const t of g0.teams ?? []) {
    const members = (t.loadoutData ?? []).flatMap((d) => {
      const charKey = d?.teamCharId ? who.get(d.teamCharId) : undefined
      if (!charKey) return []
      const build = d!.buildType === 'real' && d!.buildId ? names.get(d!.buildId) : undefined
      return [{ charKey, ...(build ? { build } : {}) }]
    })
    if (members.length) goTeams.push({ name: (t.name ?? '').trim(), updatedAt: t.lastEdit ?? 0, members })
  }
  return { ...g, nukvah: { ...g.nukvah, builds: [...(g.nukvah?.builds ?? []), ...builds], ...(goTeams.length ? { goTeams } : {}) } }
}
