// Akasha (akasha.cv) into the library. Akasha's API cannot be called from this site: it sends no CORS headers and sits
// behind a Cloudflare check, and a public CORS proxy is not an option. So the player runs a small export on their own
// Akasha profile page (a bookmarklet: AKASHA_EXPORT below, the same requests the profile page makes itself), which
// saves a file; this module turns that file into a GOOD file with this site's builds, which the usual import wizard
// then matches against the library (new / upgraded / unchanged).
//
// Akasha keeps every build it has seen of a character (the showcase as it was, and builds the player named). The
// newest one of each character is what they wear now ("As in the game"); the others come in as named builds.
import charIndex from '../../data/characterIndex.json'
import weaponsJson from '../../data/weapons.json'
import setsJson from '../../data/artifactSets.json'
import type { FileBuild, Good, Worn } from './good'
import type { Slot } from './types'

/** the export file the bookmarklet saves */
export interface AkashaExport {
  format: 'nukvah-akasha'
  v: 1
  uid: string
  builds: AkashaBuild[]
}
export interface AkashaBuild {
  /** Akasha's build label ("current", or the player's own name for it) */
  type: string
  name: string
  element?: string
  level: number
  ascension: number
  constellation: number
  /** talent levels without constellation boosts */
  talents: { auto: number; skill: number; burst: number }
  weapon?: { name: string; level: number; ascension: number; refinement: number }
  /** when Akasha last saw it (ms) */
  updated: number
  /** the build's place on its best Akasha leaderboard, as a share from the top (0.03 = top 3%); absent when the
   *  export does not carry it */
  top?: number
  /** that leaderboard's short name on Akasha's cards (VAPE, BURST, LUNAR...) */
  board?: string
  arts: AkashaArt[]
}
export interface AkashaArt {
  /** Akasha's id of the piece: the same piece in two builds has the same id */
  id: string
  setName: string
  equipType: string
  /** Enka's level: +20 is 21 */
  level: number
  stars: number
  mainStatKey: string
  substats: Record<string, number>
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const CHAR = new Map((charIndex as { key: string; name: { en: string } }[]).filter((c) => !c.key.startsWith('Traveler')).map((c) => [norm(c.name.en), c.key]))
const WEAPON = new Map(Object.entries(weaponsJson as unknown as Record<string, { name: { en: string } }>).map(([k, w]) => [norm(w.name.en), k]))
const SET = new Map(Object.entries(setsJson as unknown as Record<string, { name: { en: string } }>).map(([k, s]) => [norm(s.name.en), k]))
const SLOT: Record<string, Slot> = { EQUIP_BRACER: 'flower', EQUIP_NECKLACE: 'plume', EQUIP_SHOES: 'sands', EQUIP_RING: 'goblet', EQUIP_DRESS: 'circlet' }
const STAT: Record<string, string> = {
  flathp: 'hp', flatatk: 'atk', flatdef: 'def', hp: 'hp_', atk: 'atk_', def: 'def_', elementalmastery: 'eleMas', energyrecharge: 'enerRech_',
  critrate: 'critRate_', critdmg: 'critDMG_', healingbonus: 'heal_', physicaldmgbonus: 'physical_dmg_',
  pyrodmgbonus: 'pyro_dmg_', hydrodmgbonus: 'hydro_dmg_', electrodmgbonus: 'electro_dmg_', cryodmgbonus: 'cryo_dmg_',
  anemodmgbonus: 'anemo_dmg_', geodmgbonus: 'geo_dmg_', dendrodmgbonus: 'dendro_dmg_',
}
/** a stat name as Akasha writes it ("Crit RATE", "ATK%", "Flat HP", "Pyro DMG Bonus") as a GOOD key */
export const statKey = (s: string): string | undefined => STAT[norm(s.replace('%', ''))]
const isTraveler = (name: string) => /^(traveler|traveller|aether|lumine)$/.test(norm(name))

/** the GOOD key of an Akasha character (the Traveler is one "Traveler" with an element, as in GOOD) */
function charOf(b: AkashaBuild): { key: string; element?: string } | null {
  if (isTraveler(b.name)) return { key: 'Traveler', element: (b.element ?? 'anemo').toLowerCase() }
  const k = CHAR.get(norm(b.name))
  return k ? { key: k } : null
}

/** this site's keys for a build's character, weapon and pieces (undefined where the site does not know the name) */
export function akashaKeys(b: AkashaBuild): { char?: string; weapon?: string; arts: Partial<Record<Slot, { set?: string; rarity: number; level: number }>> } {
  const c = charOf(b)
  const arts: Partial<Record<Slot, { set?: string; rarity: number; level: number }>> = {}
  for (const a of b.arts) { const slot = SLOT[a.equipType]; if (slot) arts[slot] = { set: SET.get(norm(a.setName)), rarity: a.stars, level: Math.max(0, a.level - 1) } }
  return {
    char: c ? (c.key === 'Traveler' ? `Traveler${c.element![0].toUpperCase()}${c.element!.slice(1)}` : c.key) : undefined,
    weapon: b.weapon ? WEAPON.get(norm(b.weapon.name)) : undefined,
    arts,
  }
}

export interface AkashaResult {
  good: Good
  /** names Akasha has that this site does not (a newer release, or a spelling): left out */
  unknown: string[]
}

export function readAkasha(text: string): AkashaExport {
  const x = JSON.parse(text) as AkashaExport
  if (x.format !== 'nukvah-akasha' || !Array.isArray(x.builds)) throw new Error('not an Akasha export from this site')
  return x
}

/** the export as a GOOD file: each character once (from its newest build), each weapon and piece once, the newest
 * build of each character wearing its gear (GOOD locations), the other builds as this site's builds by index. A piece
 * in two characters' newest builds (Akasha's snapshots are of different days) has one location, so the others wear it
 * through `nukvah.worn` (a tester, 9 Dec 2026: such characters came in without those pieces) */
export function akashaToGood(x: AkashaExport): AkashaResult {
  const unknown = new Set<string>()
  const good: Required<Pick<Good, 'characters' | 'weapons' | 'artifacts'>> & Good = { format: 'GOOD', version: 2, source: 'Akasha', characters: [], weapons: [], artifacts: [], nukvah: { builds: [] } }
  // newest build first, so each character's first build is the one it wears now
  const builds = [...x.builds].sort((a, b) => b.updated - a.updated)
  const charIdx = new Map<string, number>()
  const artIdx = new Map<string, number>()
  const weaponIdx = new Map<string, number>()
  const worn: Worn[] = []
  for (const b of builds) {
    const c = charOf(b)
    if (!c) { unknown.add(b.name); continue }
    const goodKey = c.key
    // one Traveler in GOOD: the newest element wins; the other elements' builds still come in as builds
    const site = c.key === 'Traveler' ? `Traveler${c.element![0].toUpperCase()}${c.element!.slice(1)}` : c.key
    const first = !charIdx.has(goodKey)
    if (first) {
      charIdx.set(goodKey, good.characters.length)
      good.characters.push({ key: goodKey, level: b.level, ascension: b.ascension, constellation: b.constellation, talent: { ...b.talents }, ...(c.element ? { element: c.element } : {}) })
    }
    // the weapon: one per build in Akasha, with no id; the same key, level and refinement in a character's builds is
    // taken as the same weapon, another character's as a copy of its own (two Favonius Swords R5 are two weapons, and
    // the second character came in without one)
    let weapon: number | undefined
    if (b.weapon) {
      const wk = WEAPON.get(norm(b.weapon.name))
      if (!wk) unknown.add(b.weapon.name)
      else {
        const id = `${goodKey}|${wk}|${b.weapon.level}|${b.weapon.refinement}`
        if (!weaponIdx.has(id)) { weaponIdx.set(id, good.weapons.length); good.weapons.push({ key: wk, level: b.weapon.level, ascension: b.weapon.ascension, refinement: b.weapon.refinement, location: '' }) }
        weapon = weaponIdx.get(id)
        if (first && !good.weapons[weapon!].location) good.weapons[weapon!].location = goodKey
      }
    }
    const arts: Partial<Record<Slot, number>> = {}
    for (const a of b.arts) {
      const set = SET.get(norm(a.setName)), slot = SLOT[a.equipType], main = statKey(a.mainStatKey)
      if (!set) { unknown.add(a.setName); continue }
      if (!slot || !main) continue
      if (!artIdx.has(a.id)) {
        artIdx.set(a.id, good.artifacts.length)
        const substats = Object.entries(a.substats).map(([k, v]) => ({ key: statKey(k) ?? '', value: Math.round(v * 10) / 10 })).filter((s) => s.key)
        good.artifacts.push({ setKey: set, slotKey: slot, rarity: a.stars, level: Math.max(0, a.level - 1), mainStatKey: main, location: '', substats })
      }
      const i = artIdx.get(a.id)!
      arts[slot] = i
      if (first && !good.artifacts[i].location) good.artifacts[i].location = goodKey
    }
    // (the newest build's pieces another character's newest build took first)
    const elsewhere = Object.fromEntries(Object.entries(arts).filter(([, i]) => good.artifacts[i!].location !== goodKey))
    if (first && Object.keys(elsewhere).length) worn.push({ char: charIdx.get(goodKey)!, arts: elsewhere })
    // the newest build is "As in the game" (made by the import from the locations); the others are named builds
    if (!first) good.nukvah!.builds.push({ name: b.type || 'Akasha', charKey: site, char: charIdx.get(goodKey)!, ...(weapon !== undefined ? { weapon } : {}), arts } as FileBuild)
  }
  if (worn.length) good.nukvah!.worn = worn
  return { good, unknown: [...unknown] }
}

/** The bookmarklet the player runs on their Akasha profile page: the profile page's own requests (the builds, then
 * each build's artifacts), a short pause between them, and the result saved as a file. A box on the page shows the
 * progress (build n of N), and a second click while it runs is refused. Each build carries its best Akasha leaderboard
 * place (getCalculationsForUser: calculations.fit ranking / outOf, joined by the build's md5) when it has one. */
export const AKASHA_EXPORT = `javascript:(async()=>{if(window.__nkv){alert('Nukvah: the export is already running / выгрузка уже идёт');return}const m=location.pathname.match(/profile\\/(\\d+)/);const uid=m?m[1]:prompt('UID');if(!uid)return;window.__nkv=1;const NK='https://leghoste.github.io';const w=window.open(NK+'/nukvah/#/library','nukvah');const box=document.createElement('div');box.style.cssText='position:fixed;z-index:2147483647;top:16px;right:16px;max-width:320px;background:#1d1b2e;color:#f3ead6;padding:12px 16px;border-radius:10px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px #000a;border:1px solid #f0cf86';const bar=document.createElement('div');bar.style.cssText='height:6px;margin-top:8px;border-radius:3px;background:#f0cf86;width:0;transition:width .2s';const txt=document.createElement('div');box.append(txt,bar);document.body.appendChild(box);const say=(t,f)=>{txt.textContent='Nukvah: '+t;if(f!==undefined)bar.style.width=Math.round(f*100)+'%'};try{say('builds / сборки…',0);const q='sort=critValue&order=-1&size=1000&page=1&filter=&uids=&p=&fromId=&li=&uid='+uid;const j=async u=>(await(await fetch(u)).json()).data;const B=await j('/api/builds/?'+q);const C={};try{for(const c of (await j('/api/getCalculationsForUser/'+uid))||[]){const f=c.calculations&&c.calculations.fit;if(f&&f.outOf)C[c.md5]=f}}catch(_){}const out={format:'nukvah-akasha',v:1,uid,builds:[]};for(let i=0;i<B.length;i++){const b=B[i];say((i+1)+' / '+B.length+' · '+b.name+(b.type?' ('+b.type+')':''),(i+1)/B.length);await new Promise(r=>setTimeout(r,250));const A=await j('/api/artifacts/'+uid+'/'+b.md5);const t=b.talentsLevelMap||{};out.builds.push({type:b.type,name:b.name,element:b.characterMetadata&&b.characterMetadata.element,level:+b.propMap.level.val,ascension:+b.propMap.ascension.val,constellation:b.constellation||0,talents:{auto:(t.normalAttacks||{}).rawLevel||1,skill:(t.elementalSkill||{}).rawLevel||1,burst:(t.elementalBurst||{}).rawLevel||1},weapon:b.weapon&&{name:b.weapon.name,level:b.weapon.weaponInfo.level,ascension:b.weapon.weaponInfo.promoteLevel,refinement:((b.weapon.weaponInfo.refinementLevel||{}).value||0)+1},updated:b.lastBuildUpdate||0,top:C[b.md5]?C[b.md5].ranking/C[b.md5].outOf:undefined,board:C[b.md5]?C[b.md5].short:undefined,arts:(A||[]).map(a=>({id:a._id,setName:a.setName,equipType:a.equipType,level:a.level,stars:a.stars,mainStatKey:a.mainStatKey,substats:a.substats}))})}let ok=false;const ack=e=>{if(e.origin===NK&&e.data==='nukvah-ok')ok=true};window.addEventListener('message',ack);if(w){say(out.builds.length+' builds → Nukvah…',1);for(let k=0;k<60&&!ok;k++){try{w.postMessage(out,NK)}catch(_){}await new Promise(r=>setTimeout(r,500))}}window.removeEventListener('message',ack);if(ok){say(out.builds.length+' builds sent to Nukvah / сборок передано в Nukvah',1);try{w.focus()}catch(_){}}else{const f=new Blob([JSON.stringify(out)],{type:'application/json'});const l=document.createElement('a');l.href=URL.createObjectURL(f);l.download='akasha-'+uid+'.json';l.click();say('Nukvah did not answer: akasha-'+uid+'.json is in Downloads / Nukvah не ответил: файл akasha-'+uid+'.json в «Загрузках»',1)}setTimeout(()=>box.remove(),10000)}catch(e){say('error / ошибка: '+e.message);setTimeout(()=>box.remove(),12000)}finally{window.__nkv=0}})()`
