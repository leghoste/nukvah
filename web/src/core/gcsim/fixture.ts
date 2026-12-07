// A gcsim run in the presets' fixture format (core/presets/gcsim.ts), so this engine can match its hits to the kits and
// compute them itself: hits from gcsim's calc entries, reactions from damage entries, actions and status timers.
import type { Fixture } from '../presets/gcsim'
import { combineRolled, REACTION_LVL_MULT, type LunarPart } from '../engine/damage'
import type { GcsimSample } from './runner'

const TRANS: Record<string, string> = { overload: 'overload', electrocharged: 'electrocharged', superconduct: 'superconduct', shatter: 'shatter', bloom: 'bloom', burgeon: 'burgeon', hyperbloom: 'hyperbloom', burning: 'burning' }
const transOf = (abil: string): { r: string; ele: string } | undefined => {
  const a = abil.toLowerCase()
  if (a.includes('(self damage)')) return undefined
  const sw = a.match(/^swirl-(\w+)/)
  if (sw) return { r: 'swirl', ele: sw[1] }
  // exact reaction names only: "Burning Shadowhunt Shell" is Chasca's attack, not Burning
  const k = Object.keys(TRANS).find((t) => a === t || a === t + 'ed')
  return k ? { r: TRANS[k], ele: '' } : undefined
}

const SNAP_AT_SOURCE = new Set(['Pyrotechnic Strike'])

export function fixtureFromLogs(s: GcsimSample, note = 'gcsim run in the browser'): Fixture {
  const logs = s.logs
  const names = (s as unknown as { character_details?: { name: string }[] }).character_details?.map((c) => c.name) ?? []
  const init = (s as unknown as { initial_character?: string }).initial_character
  const swaps: { f: number; to: number }[] = []
  // the character on field changes when the swap is executed (swap_delay frames after it is ordered, 12 here): until
  // then the one leaving is still the active character for buffs such as Yelan's A4 or Starcaller's Watch
  for (const e of logs) if (e.event === 'action' && e.msg === 'executed swap') { const to = names.indexOf(String((e.logs as { target?: string }).target)); if (to >= 0) swaps.push({ f: e.frame, to }) }
  if (!swaps.length) for (const e of logs) if (e.event === 'action' && /^swapping /.test(e.msg)) { const to = names.indexOf(e.msg.split(' to ')[1].replace(/ \(.*$/, '')); if (to >= 0) swaps.push({ f: e.frame, to }) }
  const activeAt = (f: number) => { let a = init ? Math.max(0, names.indexOf(init)) : 0; for (const w of swaps) if (w.f <= f) a = w.to; return a }

  // rejected pre-damage modifiers and the amp/catalyze of each damage event, by frame|char|ability
  // (several hits of one ability in one frame, as Clorinde's 3 thrusts, each have their own: kept in order)
  const dmgInfo = new Map<string, { off: string[]; amp: string; mods: string[]; src: number; stats: Record<string, Record<string, number>> }[]>()
  for (const e of logs) if (e.event === 'damage') {
    const L = e.logs as Record<string, unknown>
    const off: string[] = []
    const pre = L.pre_damage_mods
    if (Array.isArray(pre)) for (let i = 0; i < pre.length; i += 2) if (String(pre[i + 1]).includes('not met')) off.push(String(pre[i]))
    // modifiers active on the hit (statuses, pre-damage and resist mods), by gcsim key
    const mods: string[] = []
    // and the stats each modifier added ("em: 187.5")
    const stats: Record<string, Record<string, number>> = {}
    const statsOf = (k: string, v: unknown[]) => { for (const x of v) { const m = String(x).match(/^([a-z%_]+): (-?[\d.]+)$/); if (m) (stats[k] ??= {})[m[1]] = +m[2] } }
    for (const [k, v] of Object.entries(L)) if (Array.isArray(v) && !['pre_damage_mods', 'resist_mods', 'def_mods'].includes(k) && !v.some((x) => String(x).includes('not met'))) { mods.push(k); statsOf(k, v) }
    // (also tagged by kind: an attack mod and a RES mod may share a key, as Geo Resonance's do)
    for (const [arr, tag] of [[pre, 'pre:'], [L.resist_mods, 'res:'], [L.def_mods, 'def:']] as const) if (Array.isArray(arr)) for (let i = 0; i < arr.length; i += 2) if (!String(arr[i + 1]).includes('not met')) { mods.push(String(arr[i]), tag + String(arr[i])); if (Array.isArray(arr[i + 1])) statsOf(String(arr[i]), arr[i + 1] as unknown[]) }
    const key = `${e.frame}|${e.char_index}|${L.abil}`
    dmgInfo.set(key, [...(dmgInfo.get(key) ?? []), { off, amp: String(L.amp || L.cata || ''), mods, src: Number(L.source_frame), stats }])
  }
  // Illuga's Nightingale's Song adds flat damage to the on-field character's Geo hits, one stack a hit
  const song = new Map<string, number[]>()
  for (const e of logs) if (e.msg === 'Illuga Song proc dmg add') { const k = `${e.frame}|${e.char_index}`; song.set(k, [...(song.get(k) ?? []), Number((e.logs as { addition?: number }).addition) || 0]) }
  // Ascendant Gleam (the Moonsign bonus a non-Moonsign character's Skill or Burst gives every Lunar hit): gcsim logs
  // the reaction bonuses of each attack, this one with its amount while it is up
  const gleam = new Map<string, number>()
  // (every reaction bonus gcsim lists for a reaction-type hit, by modifier key: Sandrone's C1 in Decoding mode...)
  const reactBonus = new Map<string, Record<string, number>>()
  for (const e of logs) if (e.msg.endsWith(' [React Bonus]')) {
    gleam.set(`${e.frame}|${e.msg.slice(0, -14)}`, Number((e.logs as Record<string, number>)['ascendant-gleam']) || 0)
    reactBonus.set(`${e.frame}|${e.char_index}|${e.msg.slice(0, -14)}`, e.logs as Record<string, number>)
  }
  // Stellar Swirl (and its vortex's Detonation): each contributor's part is worked out from a snapshot of its own, which
  // gcsim logs with the stat modifiers in it and, next to it, the reaction bonuses
  const sswInfo = new Map<string, { mods: string[]; modStats: Record<string, Record<string, number>> }>()
  // (the contributor's CRIT Rate as gcsim rolled its part, attack modifiers included: Cryo Resonance's +15% against a
  // Cryo-affected enemy shows only here)
  const sswCr = new Map<string, number>()
  // (a vortex Detonation's multiplier, 2 or 3 by its stacks, as our build logs it: the stacks may predate a window)
  const detMult = new Map<number, number>()
  for (const e of logs) if (e.msg === 'stellar vortex detonation' && typeof (e.logs as { mult?: unknown }).mult === 'number') detMult.set(e.frame, (e.logs as { mult: number }).mult)
  for (const e of logs) if (/^stellar swirl contributor \d+$/.test(e.msg) && typeof (e.logs as { cr?: unknown }).cr === 'number') sswCr.set(`${e.frame}|${e.char_index}`, (e.logs as { cr: number }).cr)
  for (const e of logs) {
    const L = e.logs as Record<string, unknown>
    if (e.char_index < 0 || !/^Stellar Swirl/.test(String(L.abil)) || !Array.isArray(L.final_stats)) continue
    const mods: string[] = [], modStats: Record<string, Record<string, number>> = {}
    for (const [k, v] of Object.entries(L)) if (k !== 'final_stats' && Array.isArray(v) && !v.some((x) => String(x).includes('not met'))) {
      mods.push(k)
      for (const x of v) { const m = String(x).match(/^([a-z%_]+): (-?[\d.]+)$/); if (m) (modStats[k] ??= {})[m[1]] = +m[2] }
    }
    const rb = reactBonus.get(`${e.frame}|${e.char_index}|${String(L.abil)}`)
    modStats['react-bonus'] = { amt: 1 }
    for (const [k, v] of Object.entries(rb ?? {})) if (typeof v === 'number' && v > 0) modStats[k] = { ...modStats[k], amt: v }
    const fcr = (L.final_stats as unknown[]).map((x) => String(x).match(/^cr: (-?[\d.]+)$/)?.[1]).find((x) => x !== undefined)
    const rolled = sswCr.get(`${e.frame}|${e.char_index}`)
    if (fcr !== undefined && rolled !== undefined) modStats['ssw-crit'] = { cr: rolled - +fcr }
    sswInfo.set(`${e.frame}|${e.char_index}`, { mods, modStats })
  }
  // Shenhe's quill adds flat damage to a hit (logged as its own pre-damage event at the hit)
  const quill = new Map<string, number>()
  for (const e of logs) if (e.msg === 'Shenhe Quill proc dmg add') quill.set(`${e.frame}|${e.char_index}`, Number((e.logs as { addition?: number }).addition) || 0)
  // Citlali C1 Stellar Blades likewise (only the on-field character's hits spend them, 10 per Skill); in a run where
  // a blade was spent, every other hit is marked as without one
  // (two hits of one character on one frame, as Furina's Burst and a Salon Member: the one whose flat DMG is what the
  // log had before plus the addition took it)
  const blade = new Map<string, number[]>()
  for (const e of logs) if (e.msg === 'Citlali C1 proc dmg add') { const k = `${e.frame}|${e.char_index}`, L = e.logs as { before?: number; addition?: number }; blade.set(k, [...(blade.get(k) ?? []), (Number(L.before) || 0) + (Number(L.addition) || 0)]) }
  // (the hits of each character on each frame, by their flat DMG: an addition logged with what the hit had before is
  // told to the one it went to)
  const calcAt = new Map<string, number>(), calcFl = new Map<string, number[]>()
  for (const e of logs) if (e.event === 'calc' && e.char_index >= 0) { const k = `${e.frame}|${e.char_index}`; calcAt.set(k, (calcAt.get(k) ?? 0) + 1); calcFl.set(k, [...(calcFl.get(k) ?? []), Number((e.logs as { flat_dmg?: number }).flat_dmg) || 0]) }
  const nearFl = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.5, Math.abs(b) * 1e-6)
  const tookBlade = (k: string, fl: number) => {
    const l = blade.get(k)
    if (!l?.length) return false
    const i = l.findIndex((x) => nearFl(fl, x))
    if (i >= 0) { l.splice(i, 1); return true }
    return (calcAt.get(k) ?? 0) <= 1
  }
  // (several hits on the frame and the proc logged its sum: the hit whose flat DMG is that sum, unless none is)
  // (another addition logged after it on the same hit, as Shenhe's Quill after Vodyanitsa's Lead Vocal, starts from that
  // sum: the hit's flat DMG is where the chain ends)
  const endOf = (k: string, x: number) => { let y = x; for (let n = 0; n < 8; n++) { const nx = chain.get(k)?.find((c) => nearFl(c.before, y) && c.sum !== y); if (!nx) break; y = nx.sum } return y }
  // (and what it added to the hit that took it: procTook, read right after)
  const procTook = new Map<string, number>()
  const tookProc = (k: string, name: string, fl: number) => {
    const sums = procSum.get(k)?.get(name), adds = procAdd.get(k)?.get(name)
    if (!sums?.length || (calcAt.get(k) ?? 0) <= 1 || !sums.some((x) => calcFl.get(k)?.some((f) => nearFl(f, endOf(k, x))))) { if (adds?.length) procTook.set(`${k}|${name}`, adds[0]); return true }
    const i = sums.findIndex((x) => nearFl(fl, endOf(k, x)))
    if (i < 0) return false
    sums.splice(i, 1)
    const a = adds?.splice(i, 1)[0]
    if (a !== undefined) procTook.set(`${k}|${name}`, a)
    return true
  }
  // any other "<Name> proc dmg add" (Escoffier's C2 Cold Dishes): the hits it was added to list "proc:<name>"
  const procs = new Map<string, string[]>()
  // (what a proc that logs the hit's flat DMG before it and its addition adds up to, by frame and name)
  const procSum = new Map<string, Map<string, number[]>>()
  const procAdd = new Map<string, Map<string, number[]>>()
  // (every logged addition with its "before", the excluded ones too: what a sum continues into)
  const chain = new Map<string, { before: number; sum: number }[]>()
  for (const e of logs) { const L = e.logs as { before?: number; addition?: number }; if (/ proc dmg add$/.test(e.msg) && typeof L.before === 'number' && typeof L.addition === 'number') { const k = `${e.frame}|${e.char_index}`; chain.set(k, [...(chain.get(k) ?? []), { before: L.before, sum: L.before + L.addition }]) } }
  const dawn = new Map<string, number>()
  // (Durin C1's addition to a hit that is flat damage already, a Salon Member's: taken back out of it, as the row has none)
  const cycle = new Map<string, number[]>()
  // Nicole C4: what Pathfinder's Blessing added (from her ATK as the hit lands, a hit's own snapshot aside)
  const blessing = new Map<string, number[]>()
  // Mizuki C1: what it added to a Swirl (from her EM as the mark was placed)
  const mizC1 = new Map<string, number[]>()
  for (const e of logs) if (e.msg === 'mizuki c1 proc') { const k = `${e.frame}|${e.char_index}`; mizC1.set(k, [...(mizC1.get(k) ?? []), Number((e.logs as { addition?: number }).addition) || 0]) }
  for (const e of logs) { const m = /^(.+) proc dmg add$/.exec(e.msg) ?? /^(layla c4) adding damage$/.exec(e.msg) ?? /^(charlotte c4) adding dmg%$/.exec(e.msg); if (m && !/^(Illuga Song|Shenhe Quill|Citlali C1|Xianyun A4|foliarincision)$/.test(m[1])) { const k = `${e.frame}|${e.char_index}`, nm = `proc:${m[1].toLowerCase().replace(/ /g, '-')}`; procs.set(k, [...(procs.get(k) ?? []), nm]) ; { const L = e.logs as { before?: number; addition?: number }; if (typeof L.before === 'number' && typeof L.addition === 'number') { const by = procSum.get(k) ?? new Map<string, number[]>(); by.set(nm, [...(by.get(nm) ?? []), L.before + L.addition]); procSum.set(k, by); const ad = procAdd.get(k) ?? new Map<string, number[]>(); ad.set(nm, [...(ad.get(nm) ?? []), L.addition]); procAdd.set(k, ad) } } const d = (e.logs as { damage_added?: number }).damage_added; if (m[1] === 'layla c4' && d) dawn.set(k, d); const ad = (e.logs as { addition?: number }).addition; if (m[1] === 'Durin C1' && ad) cycle.set(k, [...(cycle.get(k) ?? []), ad]); if (m[1] === 'Nicole c4' && ad) blessing.set(k, [...(blessing.get(k) ?? []), ad]) } }
  // Crit DMG a constellation writes into one attack's snapshot ("c6 adding crit dmg", Chasca's Fatal Rounds): the hits
  // whose calc has that Crit DMG list "proc:c6-crit"
  const critAdds = new Map<number, number[]>()
  for (const e of logs) if (/ adding crit dmg$/.test(e.msg)) critAdds.set(e.char_index, [...(critAdds.get(e.char_index) ?? []), Number((e.logs as { new?: number }).new)])
  // Lunar reactions: who contributed to each one (gcsim logs "lunarcharged contributor N" before the hit)
  // The Verdict's Seals: a pre-damage addition logged as its own event, not as a modifier
  const seals = new Map<string, number>()
  for (const e of logs) if (e.msg === 'verdict adding skill dmg') seals.set(`${e.frame}|${e.char_index}`, Number((e.logs as { skill_dmg_added?: number }).skill_dmg_added) || 0)
  const contrib = new Map<string, number[]>()
  for (const e of logs) { const m = e.msg.match(/^(lunar\w+|stellar swirl) contributor (\d+)$/); if (m) { const k = `${e.frame}|${m[1]}`; const l = contrib.get(k) ?? []; if (!l.includes(e.char_index)) l.push(e.char_index); contrib.set(k, l) } }
  // gcsim rolls each contributor's crit even in its expected-damage log and ranks the contributions by what they
  // rolled: the hit's logged damage is set right by the share that the mean over the crit outcomes makes of that roll
  const rolledParts = new Map<string, { dmg: number; mult: number; part: LunarPart }[][]>()
  for (const e of logs) {
    const m = e.msg.match(/^(lunar\w+|stellar swirl) contributor (\d+)$/)
    const L = e.logs as { damage?: number; mult?: number; cr?: number; cd?: number; crit?: boolean; target?: number }
    if (!m || typeof L.damage !== 'number' || typeof L.mult !== 'number' || typeof L.cd !== 'number') continue
    const k = `${e.frame}|${m[1]}|${L.target ?? 0}`
    // (several reactions of one frame are logged one after another, each from its "contributor 1")
    const groups = rolledParts.get(k) ?? []
    if (m[2] === '1' || !groups.length) groups.push([])
    groups[groups.length - 1].push({ dmg: L.damage, mult: L.mult, part: { plain: L.crit ? L.damage / (1 + L.cd) : L.damage, cr: Math.min(1, Math.max(0, L.cr ?? 0)), cd: L.cd } })
    rolledParts.set(k, groups)
  }
  const rolled = new Map<string, { roll: number; exp: number }[]>()
  for (const [k, groups] of rolledParts) rolled.set(k, groups.map((l) => ({ roll: l.reduce((a, x) => a + x.mult * x.dmg, 0), exp: combineRolled(l.map((x) => x.part)) })))
  const hatSrc = new Map<number, number>()
  for (const e of logs) if (e.msg === 'Lyney Grin-Malkin Hat removed') hatSrc.set(e.frame, Number((e.logs as { src?: number }).src))
  // Zhongli's stele ticks with the stats of the cast that raised it (a held Skill leaves a standing stele alone), which
  // gcsim logs with each tick
  const steleSrc = new Map<number, number>()
  for (const e of logs) if (e.msg === 'Stele ticked') steleSrc.set(e.frame, Number((e.logs as { src?: number }).src))
  // Furina's Salon Members: each attack counts the party members above 50% HP as it is sent off and drains them then
  // (one "Salon Solitaire" drain per member, 1.6% / 2.4% / 3.6% of Max HP by attacker), some frames before it lands
  const SALON: [RegExp, number][] = [[/Chevalmarin/, 0.016], [/Usher/, 0.024], [/Crabaletta/, 0.036]]
  // (the on-field character is counted but not drained during its Burst's invulnerability: no log for it then)
  const drains: { f: number; r: number; n: number; who: number[]; used?: boolean }[] = []
  const hpLog: { f: number; c: number; v: number }[] = []
  for (const e of logs) {
    const L = e.logs as { amount?: number; max_hp?: number; current_hp_ratio?: number }
    if (typeof L?.current_hp_ratio === 'number' && e.char_index >= 0) hpLog.push({ f: e.frame, c: e.char_index, v: L.current_hp_ratio })
    if (e.msg !== 'Salon Solitaire' || !L.amount || !L.max_hp) continue
    const r = SALON.map(([, x]) => x).find((x) => Math.abs(L.amount! / L.max_hp! - x) < 0.002)
    if (!r) continue
    const last = drains.at(-1)
    if (last && last.f === e.frame && last.r === r) { last.n++; last.who.push(e.char_index) } else drains.push({ f: e.frame, r, n: 1, who: [e.char_index] })
  }
  const hpBefore = (c: number, f: number) => hpLog.filter((x) => x.c === c && x.f < f).at(-1)?.v ?? 1
  // Xianyun's A4: the flat DMG a plunge got from a Starwicker stack (worked out from her ATK as it lands)
  const starwicker = new Map<string, number>()
  for (const e of logs) if (e.msg === 'Xianyun A4 proc dmg add') starwicker.set(`${e.frame}|${e.char_index}`, Number((e.logs as { addition?: number }).addition) || 0)
  const foliar = new Map<string, number[]>()
  for (const e of logs) if (e.msg === 'foliarincision proc dmg add') { const k = `${e.frame}|${e.char_index}`; foliar.set(k, [...(foliar.get(k) ?? []), Number((e.logs as { base_added_dmg?: number }).base_added_dmg) || 0]) }
  const plainFl = new Map<string, number>()
  const hits: Fixture['hits'] = []
  const trans: Fixture['trans'] = []
  // (the reaction bonuses gcsim worked a reaction's damage out with, logged at the frame its damage log names as the source; a later tick of the same reaction keeps them)
  const rbOf = (f: number, c: number, abil: string) => { for (let x = f; x >= f - 120; x--) { const rb = reactBonus.get(`${x}|${c}|${abil}`); if (rb) return rb } return undefined }
  const transCrit = new Map<string, number[]>()
  for (const e of logs) {
    if (e.event !== 'calc') continue
    const L = e.logs as Record<string, number | string | boolean>
    const abil = String(L.abil)
    // (a transformative reaction that can crit, as Bloom with Nahida's C2: gcsim rolls it in the damage it logs; the
    // share the mean makes of that roll sets it right below)
    if (transOf(abil) && e.char_index >= 0 && (L.cr as number) > 0 && (L.pre_crit_dmg as number) > 0) {
      const k = `${e.frame}|${e.char_index}|${abil}`
      transCrit.set(k, [...(transCrit.get(k) ?? []), (L.avg_crit_dmg as number) / (L.is_crit ? (L.dmg_if_crit as number) : (L.pre_crit_dmg as number))])
    }
  }
  for (const e of logs) {
    const L = e.logs as Record<string, number | string | boolean>
    const abil = String(L.abil)
    if (e.event === 'calc') {
      if (transOf(abil) || e.char_index < 0 || abil.includes('(self damage)')) continue
      // zero-damage entries (Xingqiu's Orbital, Freeze broken, Ayaka's dash) carry nothing to match
      if (!((L.avg_crit_dmg_react as number) || (L.avg_crit_dmg as number))) continue
      const infos = dmgInfo.get(`${e.frame}|${e.char_index}|${abil}`)
      const info = infos && infos.length > 1 ? infos.shift() : infos?.[0]
      const hp = (L.base_hp as number) * (1 + (L.hp_per as number)) + (L.flat_hp as number)
      const avg = (L.avg_crit_dmg_react as number) || (L.avg_crit_dmg as number)
      const h: Fixture['hits'][number] = { f: e.frame, c: e.char_index, a: activeAt(e.frame), e: L.ele as number, mv: L.talent as number, avg, amp: info?.amp ?? '', abil }
      if (L.flat_dmg) {
        // a catalyzed hit's flat damage includes the Aggravate/Spread addition: an HP-scaling hit (talent 0) keeps only
        // its own scaled part, as in the samples' format
        let fl = L.flat_dmg as number
        const pk = `${e.char_index}|${abil}`
        if (L.catalyzed && !(L.talent as number)) {
          // the same ability's last uncatalyzed hit gives its own part; else the Aggravate/Spread formula
          const em = L.em as number
          fl = plainFl.get(pk) ?? fl - REACTION_LVL_MULT[L.char_lvl as number] * ((L.ele as number) === 18 ? 1.25 : 1.15) * (1 + 5 * em / (em + 1200) + ((L.react_bonus as number) || 0))
        } else if (!(L.talent as number)) plainFl.set(pk, fl)
        h.fl = fl; h.hp = hp
      }
      if (info?.off.length) h.off = info.off
      if (info) h.mods = quill.has(`${e.frame}|${e.char_index}`) ? [...info.mods, 'shenhe-quill'] : info.mods
      { const pk = `${e.frame}|${e.char_index}`, pl = procs.get(pk); if (info && pl?.length && !/^(lunar|Stellar Swirl)/.test(abil)) { /* (a Lunar or Stellar Swirl reaction's own hit takes none: procs on its frame belong to the parts, its own or of another being worked out) */ /* (Dawn Star's addition is on the Normal/Charged hit, not on a Shooting Star of the same frame) */ const u = [...new Set(pl)].filter((x) => (x !== 'proc:layla-c4' || (h.fl ?? 0) >= (dawn.get(pk) ?? 0) - 1) && tookProc(pk, x, Number(L.flat_dmg) || 0)); h.mods = [...h.mods!, ...u]; for (const x of u) { const a = procTook.get(`${pk}|${x}`); procTook.delete(`${pk}|${x}`); if (a !== undefined && x !== 'proc:nicole-c4' && x !== 'proc:durin-c1') h.modStats = { ...h.modStats, [x]: { amt: a } } } if (u.includes('proc:nicole-c4')) { const amt = blessing.get(pk)?.shift(); if (amt) h.modStats = { ...h.modStats, 'proc:nicole-c4': { amt } } } if (u.includes('proc:durin-c1')) { const amt = cycle.get(pk)?.shift(); if (amt) h.modStats = { ...h.modStats, 'proc:durin-c1': { amt } }; if (amt && h.fl && h.fl > amt && !(L.talent as number)) h.fl -= amt } const rest = [...pl]; for (const x of u) rest.splice(rest.indexOf(x), 1); procs.set(pk, rest) } }
      // (DEF the hit ignores: Nicole's C6 gives it by the state of the moment the hit lands)
      if (info && (L.ignore_def as number) > 0) h.mods = [...h.mods!, `ign:${+(L.ignore_def as number).toFixed(3)}`]
      if (info && critAdds.get(e.char_index)?.some((x) => Math.abs(x - (L.cd as number)) < 1e-6)) h.mods = [...h.mods!, 'proc:c6-crit']
      if (info && blade.size) h.mods = [...h.mods!, tookBlade(`${e.frame}|${e.char_index}`, Number(L.flat_dmg) || 0) ? 'citlali-c1-blade' : 'citlali-c1-none']
      if (info && Object.keys(info.stats).length) h.modStats = { ...info.stats, ...h.modStats }
      // (the quill's amount is Shenhe's ATK as the hit lands, whatever stats the hit itself carries)
      const salon = SALON.find(([re]) => abil.startsWith('Salon Member') && re.test(abil))
      if (info && salon) {
        const d = drains.find((x) => !x.used && x.r === salon[1] && x.f <= e.frame && x.f > e.frame - 120)
        if (d) {
          d.used = true
          const act = activeAt(d.f)
          h.modStats = { ...h.modStats, 'furina-salon': { n: d.n + (!d.who.includes(act) && hpBefore(act, d.f) > 0.5 ? 1 : 0) } }
        }
      }
      const sw = starwicker.get(`${e.frame}|${e.char_index}`)
      if (info && sw) h.modStats = { ...h.modStats, 'xianyun-a4': { flat: sw } }
      const qa = quill.get(`${e.frame}|${e.char_index}`)
      if (info && qa) h.modStats = { ...h.modStats, 'shenhe-quill': { flat: qa } }
      const seal = seals.get(`${e.frame}|${e.char_index}`)
      if (info && seal) { h.mods = [...h.mods!, 'verdict-seal']; h.modStats = { ...h.modStats, 'verdict-seal': { 'dmg%': seal } } }
      // Light of Foliar Incision's flat DMG: gcsim logs each hit it was added to (28 at most per Whitemoon Bristle)
      // (its amount is 120% of the EM as the hit lands: a projection sent while Nahida's A1 was up may land after it)
      const sg = song.get(`${e.frame}|${e.char_index}`)
      if (info && sg?.length) { const amt = sg.shift()!; h.mods = [...h.mods!, 'illuga-song']; h.modStats = { ...h.modStats, 'illuga-song': { flat: amt } }; if (h.fl && h.fl > amt) h.fl -= amt }
      const fa = foliar.get(`${e.frame}|${e.char_index}`)
      if (info && fa?.length) { h.mods = [...h.mods!, 'foliar-proc']; h.modStats = { ...h.modStats, 'foliar-proc': { flat: fa.shift()! } } }
      // (a Lunar-Crystallize hit lands some frames after its contributors are logged: the last ones before it)
      // (a Stellar Swirl hit lands 3 frames after its contributors are logged, its vortex's Detonation on their frame;
      // both are logged as "stellar swirl contributor N")
      const ck = /^Stellar Swirl/.test(abil) ? 'stellar swirl' : abil, back = ck === 'stellar swirl' ? 3 : 60
      let lc = contrib.get(`${e.frame}|${ck}`), lcAt = e.frame
      // (a Lunar reaction names the frame its parts were worked out on: its source frame, when another reaction's parts
      // were logged in between)
      const lsrc = Number((L as { source_frame?: number }).source_frame)
      if (!lc && /^lunar/.test(ck) && Number.isFinite(lsrc) && contrib.get(`${lsrc}|${ck}`)) { lc = contrib.get(`${lsrc}|${ck}`); lcAt = lsrc }
      if (!lc && /^(lunar|stellar)/.test(ck)) for (let f = e.frame - 1; f >= e.frame - back && !lc; f--) { lc = contrib.get(`${f}|${ck}`); lcAt = f }
      if (/^(lunar|stellar)/.test(ck)) for (let f = e.frame; f >= e.frame - back; f--) {
        const rs = rolled.get(`${f}|${ck}|${(L as { target?: number }).target ?? 0}`) ?? rolled.get(`${f}|${ck}|1`) ?? rolled.get(`${f}|${ck}|0`)
        const r = rs && (rs.length > 1 ? rs.shift() : rs[0])
        if (r) { if (r.roll > 0) h.avg *= r.exp / r.roll; break }
      }
      for (let f = e.frame; f >= e.frame - 60; f--) { const g = gleam.get(`${f}|${abil}`); if (g !== undefined) { if (g > 0) h.modStats = { ...h.modStats, 'ascendant-gleam': { amt: g } }; break } }
      for (let f = e.frame; f >= e.frame - 60; f--) {
        const rb = reactBonus.get(`${f}|${e.char_index}|${abil}`)
        if (!rb) continue
        h.modStats = { ...h.modStats, 'react-bonus': { amt: 1 } }
        for (const [k, v] of Object.entries(rb)) if (typeof v === 'number' && v > 0 && k !== 'ascendant-gleam') h.modStats[k] = { ...h.modStats[k], amt: v }
        break
      }
      if (abil === 'Stellar Swirl Detonation' && detMult.has(e.frame)) h.modStats = { ...h.modStats, 'ssw-det': { mult: detMult.get(e.frame)! } }
      if (lc) h.contrib = lc
      // (a Lunar reaction's parts: what a proc added to each contributor's part, logged on that contributor as the parts
      // are worked out, as Linnea's C1 Field Catalog)
      if (lc && /^lunar/.test(ck)) {
        const ci = Object.fromEntries(lc.map((c) => {
          const k = `${lcAt}|${c}`, pl = procs.get(k) ?? [], st: Record<string, Record<string, number>> = {}
          for (const x of new Set(pl)) { const a = procAdd.get(k)?.get(x)?.[0]; if (a !== undefined) st[x] = { amt: a } }
          return [c, Object.keys(st).length ? { modStats: { ...(h.modStats?.['ascendant-gleam'] ? { 'ascendant-gleam': h.modStats['ascendant-gleam'] } : {}), ...st } } : undefined]
        }).filter(([, v]) => v))
        if (Object.keys(ci).length) h.contribInfo = Object.fromEntries(lc.map((c) => [c, ci[c] ?? { modStats: h.modStats?.['ascendant-gleam'] ? { 'ascendant-gleam': h.modStats['ascendant-gleam'] } : {} }]))
      }
      if (lc && ck === 'stellar swirl') for (let f = e.frame; f >= e.frame - back; f--) {
        const ci = Object.fromEntries(lc.map((c) => [c, sswInfo.get(`${f}|${c}`)]).filter(([, v]) => v))
        if (!Object.keys(ci).length) continue
        // (a proc that adds flat damage to a contributor's part, Vodyanitsa's Lead Vocal and Chorus: logged on that
        // contributor as the reaction is worked out, at its own frame or the snapshot's)
        for (const c of Object.keys(ci)) for (const at of new Set([e.frame, f])) {
          const k = `${at}|${c}`, pl = procs.get(k)
          if (!pl?.length) continue
          const info = ci[c]!
          ci[c] = { mods: [...info.mods, ...pl.filter((x) => !info.mods.includes(x))], modStats: { ...info.modStats, ...Object.fromEntries([...new Set(pl)].map((x) => [x, { amt: procAdd.get(k)?.get(x)?.[0] ?? 0 }])) } }
        }
        h.contribInfo = ci
        break
      }
      // abilities that read the buffs of the moment they were created (Lyney's Pyrotechnic Strike: its hat appearing)
      // (the strike leaves when its hat goes; the hat's own creation frame is logged with that removal)
      if (SNAP_AT_SOURCE.has(abil) && info && Number.isFinite(info.src)) h.snap = hatSrc.get(info.src) ?? info.src
      // every other hit: the frame gcsim built the attack on (its stats are of that frame at the latest) and who was on the field then
      else if (abil === 'Stone Stele (Tick)' && Number.isFinite(steleSrc.get(e.frame))) { h.src = steleSrc.get(e.frame)!; h.sa = activeAt(h.src) }
      else if (info && Number.isFinite(info.src) && info.src < e.frame - 1) { h.src = info.src; h.sa = activeAt(info.src) }
      hits.push(h)
    } else if (e.event === 'damage' && e.char_index >= 0) {
      const t = transOf(abil)
      const rolled = transCrit.get(`${e.frame}|${e.char_index}|${abil}`)?.shift()
      const roll = rolled ?? 1
      if (t && (L.damage as number) > 0) trans.push({ f: e.frame, c: e.char_index, a: activeAt(e.frame), r: t.r, ele: t.ele || String(L.ele), avg: (L.damage as number) * roll, ...(rolled !== undefined ? { crit: true } : {}), ...(rbOf(Number(L.source_frame ?? e.frame), e.char_index, abil) ? { rb: rbOf(Number(L.source_frame ?? e.frame), e.char_index, abil) } : {}), ...(abil.includes('(Mizuki C1)') ? { proc: 'mizuki-c1', procAdd: mizC1.get(`${e.frame}|${e.char_index}`)?.shift() } : {}) })
    }
  }
  const actions = logs.filter((e) => e.event === 'action' && /^executed /.test(e.msg)).map((e) => ({ f: e.frame, c: e.char_index, a: String((e.logs as { action?: string }).action ?? '') }))
  const status: Fixture['status'] = []
  for (const e of logs) if (e.event === 'status' && /added|extended|refreshed/.test(e.msg)) {
    const L = e.logs as { key?: string; expiry?: number }
    if (L.key) status.push({ f: e.frame, c: e.char_index, k: L.key, x: L.expiry ?? -1 })
  }
  // Mizuki's Revelation: her Swirl in Dreamdrifter readies the next Continuous Attack for +1000% EM (gcsim's own
  // status for it has no end in the logs): up from "Dream Drifter state enhanced" to that attack or the state's end
  for (const e of logs) if (e.msg === 'Dream Drifter state enhanced') {
    const hit = hits.find((h) => h.c === e.char_index && h.f >= e.frame && h.abil.startsWith('Dreamdrifter Continuous Attack'))
    const end = logs.find((x) => x.frame >= e.frame && x.char_index === e.char_index && x.msg === 'DreamDrifter effect cancelled')
    status.push({ f: e.frame, c: e.char_index, k: 'mizuki-rev-next', x: Math.min(hit ? hit.f + 1 : Infinity, end ? end.frame : Infinity, e.frame + 600) })
  }
  // Lauma's Pale Hymn: a stack a hit, so it is there from each gain (gcsim's statuses per source) to the hit that took
  // the last stack, or to its end
  const hymnOut = logs.filter((e) => e.msg === 'lauma pale hymn consumed' && Number((e.logs as { remaining?: number }).remaining) === 0).map((e) => e.frame)
  for (const st of [...status]) if (/^lauma-pale-hymn-/.test(st.k)) {
    const out = hymnOut.find((f) => f >= st.f)
    status.push({ f: st.f, c: st.c, k: 'lauma-hymn', x: Math.min(st.x < 0 ? Infinity : st.x, out === undefined ? Infinity : out + 1, st.f + 900) })
  }
  status.sort((a, b) => a.f - b.f)
  const modKeys = [...new Set(logs.filter((e) => e.event === 'status' && e.char_index >= 0 && /^(stat|attack) mod (added|refreshed)/.test(e.msg)).map((e) => String((e.logs as { key?: string }).key ?? '')).filter(Boolean))].sort()
  const counters = countersFromLogs(s)
  // Nahida's A1 holds the EM it took as the Burst was cast: gcsim lists the amount only with the hits of the character
  // it is on, while what others take from that character's EM (Lauma's Pale Hymn) needs it too
  const a1Seen = new Set<number>()
  for (const st of status) if (st.k === 'nahida-a1' && !a1Seen.has(st.f)) {
    a1Seen.add(st.f)
    const em = hits.find((h) => h.f >= st.f && typeof h.modStats?.['nahida-a1']?.em === 'number')?.modStats?.['nahida-a1'].em
    if (typeof em === 'number') counters.push({ f: st.f - 1, c: 0, k: 'nahida-a1-em', v: em })
  }
  // Sucrose's A4 likewise holds the EM she had as her Skill or Burst hit: the amount is listed only with hits that carry
  // it, while a reaction of an off-field member needs it too
  // (gcsim logs it as the A4 triggers, "em snapshot": that first; a hit listing the status may still carry the last one)
  const a4Seen = new Set<number>()
  for (const e of logs) if (e.msg === 'sucrose a4 triggered' && typeof (e.logs as Record<string, unknown>)['em snapshot'] === 'number') {
    a4Seen.add(e.frame)
    counters.push({ f: e.frame - 1, c: 0, k: 'sucrose-a4-em', v: (e.logs as Record<string, number>)['em snapshot'] })
  }
  // (older samples without that log: the first hit after the status that lists the amount)
  if (!a4Seen.size) for (const st of status) if (st.k === 'sucrose-a4' && !a4Seen.has(st.f)) {
    a4Seen.add(st.f)
    const em = hits.find((h) => h.f >= st.f && (h.src ?? h.f) >= st.f && typeof h.modStats?.['sucrose-a4']?.em === 'number')?.modStats?.['sucrose-a4'].em
    if (typeof em === 'number') counters.push({ f: st.f - 1, c: 0, k: 'sucrose-a4-em', v: em })
  }
  // Columbina's A1: a stack of Crit Rate at each Gravity tick while the previous ones last (three at most)
  const a1Stacks = new Map<number, { n: number; x: number }>()
  for (const st of status) if (st.k === 'columbina-a1') {
    const was = a1Stacks.get(st.c)
    const n = was && was.x > st.f ? Math.min(3, was.n + 1) : 1
    a1Stacks.set(st.c, { n, x: st.x })
    counters.push({ f: st.f - 1, c: st.c, k: 'columbina-a1', v: n })
  }
  counters.sort((a, b) => a.f - b.f)
  return { note, hits, trans, actions, status, ...(modKeys.length ? { modKeys } : {}), counters, ...aurasFromLogs(s) }
}

/** gcsim's element log: every application on an enemy with the auras before and after it, and the reactions that deal
 * no damage of their own (the damaging ones are hits and `trans`). */
export function aurasFromLogs(s: GcsimSample): Pick<Fixture, 'auras' | 'reacts'> {
  const auras: NonNullable<Fixture['auras']> = []
  const reacts: NonNullable<Fixture['reacts']> = []
  const pack = (v: unknown) => (Array.isArray(v) ? v.map((x) => { const [k, d] = String(x).split(': '); return `${k}:${+(+d).toFixed(2)}` }).join(',') : '')
  const amount = (packed: string, k: string) => { const m = packed.split(',').find((x) => x.startsWith(k + ':')); return m ? +m.split(':')[1] : 0 }
  for (const e of s.logs) {
    if (e.event !== 'element') continue
    const L = e.logs as Record<string, unknown>
    if (e.msg === 'application' && typeof L.target === 'number') {
      const before = pack(L.existing), after = pack(L.after), ele = String(L.applied_ele)
      auras.push([e.frame, e.char_index, L.target, ele, Number(L.dur) || 0, before, after, String(L.abil ?? '')])
      if (e.char_index < 0) continue
      // Frozen and Quicken are auras of their own: the application that raised one triggered the reaction
      if (amount(after, 'frozen') > amount(before, 'frozen') + 1e-6 && (ele === 'hydro' || ele === 'cryo')) reacts.push([e.frame, e.char_index, 'freeze'])
      if (amount(after, 'quicken') > amount(before, 'quicken') + 1e-6 && (ele === 'dendro' || ele === 'electro')) reacts.push([e.frame, e.char_index, 'quicken'])
      if (amount(after, 'burning') > 0 && amount(before, 'burning') === 0 && (ele === 'dendro' || ele === 'pyro')) reacts.push([e.frame, e.char_index, 'burning'])
    }
    const cr = e.msg.match(/^(\w+) crystallize shard spawned$/)
    if (cr && e.char_index >= 0) reacts.push([e.frame, e.char_index, `crystallize-${cr[1]}`])
  }
  return { auras, reacts }
}

/** The numeric timelines the presets' specs read (q.counter): HP %, Fanfare, Bond of Life, mirrors, stacks... taken
 * from gcsim's log messages, as the preset samples were. */
function countersFromLogs(s: GcsimSample): Fixture['counters'] {
  const out: Fixture['counters'] = []
  const add = (f: number, c: number, k: string, v: number) => out.push({ f, c, k, v: Math.round(v * 100) / 100 })
  const a1Off: { c: number }[] = []
  let lyney = -1
  const extinctionAt = new Map<number, number>()
  const a1Amt = new Map<number, { f: number; amt: number; c2: boolean }>()
  // Odette A1: the Marvelous Splendor stacks she has passed to the party, which gcsim does not log: from the summon of
  // her Dance Double, every 59.25 frames spent off the field (1 stack, 2 at C1; 4 in all, 6 at C1), as odette/asc.go
  {
    const od = s.logs.find((e) => /^stat calc done for odette$/.test(e.msg))
    const base = (od?.logs as { char_base?: { cons?: number; ascension?: number } } | undefined)?.char_base
    if (od && (base?.ascension ?? 6) >= 1) {
      const me = od.char_index, c1 = (base?.cons ?? 0) >= 1, max = c1 ? 6 : 4
      const first = s.logs.find((e) => e.event === 'action' && e.char_index >= 0)?.char_index ?? 0
      const swaps = s.logs.filter((e) => e.event === 'action' && e.msg === 'executed swap').map((e) => ({ f: e.frame, c: e.char_index }))
      const activeAt = (f: number) => { let a = first; for (const w of swaps) if (w.f <= f) a = w.c; return a }
      const doubles = s.logs.filter((e) => e.event === 'status' && e.char_index === me && / added$/.test(e.msg) && (e.logs as { key?: string }).key === 'odette-dance-double')
      doubles.forEach((d, n) => {
        const end = Math.min((d.logs as { expiry?: number }).expiry ?? Infinity, doubles[n + 1]?.frame ?? Infinity)
        add(d.frame, me, 'OS', 0)
        let others = 0, frac = 0
        for (let f = d.frame; f < end && others < max;) {
          if (activeAt(f) !== me) { others = Math.min(max, others + (c1 ? 2 : 1)); add(f, me, 'OS', others) }
          frac += 0.25
          f += 59 + Math.floor(frac); frac -= Math.floor(frac)
        }
        if (Number.isFinite(end)) add(end, me, 'OS', 0)
      })
    }
  }
  for (const e of s.logs) {
    const L = e.logs as Record<string, unknown>
    const c = e.char_index
    if (e.msg === 'Updating polestar field buff stacks' && typeof L.new_stacks === 'number') add(e.frame - 0.5, 0, 'PS', L.new_stacks)   // (the hits of that frame already see the new count)
    // Lyney C2: a stack every 2s on the field, lost when he leaves it (a Hat keeps the Crit DMG of the moment it appeared,
    // while its hit lists the modifier as it is when the Hat goes off)
    if (/^Lyney C2 (started|stack added)$/.test(e.msg) && typeof L.c2_stacks === 'number') { lyney = c; add(e.frame, c, 'lyney-c2', L.c2_stacks) }
    if (lyney >= 0 && c !== lyney && e.event === 'action' && e.msg === 'executed swap') add(e.frame, lyney, 'lyney-c2', 0)
    // Shenhe C4: the Skyfrost Mantra stacks a Skill spends, logged as it is cast (read by that Skill's hit)
    if (e.msg === 'shenhe-c4 adding dmg bonus' && typeof L.stacks === 'number') add(e.frame - 1, c, 'shenhe-c4', L.stacks)
    // Husk of Opulent Dreams' Curiosity stacks, which gcsim logs as they come and go (off field too)
    if (/^Husk (gained (on|off)-field stack|lost stack)$/.test(e.msg) && typeof L.stacks === 'number') add(e.frame, c, 'HK', L.stacks)
    // Flower of Paradise Lost's stacks (they act on reactions only, so no hit lists them)
    if (e.msg === 'flower of paradise lost 4pc adding stack' && typeof L.stacks === 'number') add(e.frame, c, 'FP', L.stacks)
    // Calamity Queller's Consummation stacks (its holder's ATK feeds Shenhe's quills on another's hit)
    if (e.msg === 'calamity gained stack' && typeof L.stacks === 'number') add(e.frame, c, 'CQ', L.stacks)
    if (e.msg === 'calamity buff expired') add(e.frame, c, 'CQ', 0)
    if (e.event === 'calc' && a1Amt.get(c)?.f === e.frame) {
      const p = a1Amt.get(c)!
      a1Amt.delete(c)
      const atk = (L.base_atk as number) * (1 + (L.atk_per as number)) + (L.flat_atk as number)
      const n = p.amt >= (p.c2 ? 2700 : 1800) - 0.5 ? 3 : Math.round(p.amt / (atk * (p.c2 ? 0.3 : 0.2)))
      // (read by that frame's hits only, as counters are read before a hit's frame: set a frame earlier, cleared at it)
      add(e.frame - 1, c, 'C', Math.max(0, Math.min(3, n))); add(e.frame, c, 'C', 0)
    }
    if (e.event === 'damage') {
      // Yoimiya A1: its Pyro DMG mod on her hits, 2% a stack
      const y = L['yoimiya-a1']
      if (Array.isArray(y)) { const m = y.map(String).find((x) => x.startsWith('pyro%:')); if (m) add(e.frame, c, 'Y', parseFloat(m.split(':')[1]) / 0.02) }
      // Lightfall Sword's explosion uses up the stacks
      if (String(L.abil) === 'Glacial Illumination (Lightfall)') add(e.frame + 1, c, 'L', 0)
      // Eula's hold Skill consumes her Grimheart stacks
      if (String(L.abil) === 'Icetide Vortex (Hold)' && !out.some((x) => x.k === 'G' && x.f === e.frame)) add(e.frame, c, 'G', 0)
      // Ganyu A1 lasts for the arrow it was added to and that arrow's bloom
      if (String(L.abil) === 'Frostflake Arrow Bloom' && a1Off.some((x) => x.c === c)) { add(e.frame + 1, c, 'A', 0); a1Off.splice(a1Off.findIndex((x) => x.c === c), 1) }
      continue
    }
    if (c < 0) continue
    if (typeof L.current_hp_ratio === 'number') add(e.frame, c, 'h', L.current_hp_ratio * 100)
    // Bond of Life (% of Max HP) as healing logs it; healing received (for the timeline)
    if (typeof L.current_hp_debt === 'number' && typeof L.max_hp === 'number' && (L.max_hp as number) > 0) add(e.frame, c, 'D', (L.current_hp_debt as number) / (L.max_hp as number) * 100)
    if (e.event === 'heal' && typeof L['received amount'] === 'number' && (L['received amount'] as number) > 0) add(e.frame, c, 'HL', L['received amount'] as number)
    if (typeof L['current fanfare'] === 'number') add(e.frame, c, 'F', L['current fanfare'] as number)
    // Skirk's Havoc: Extinction: the Void Rifts it absorbed at its start (8 Serpent's Subtlety each) set its Normal
    // Attack bonus; none absorbed, none logged
    if (e.event === 'status' && / added$/.test(e.msg) && (L as { key?: string }).key === 'skirk-burst-extinction') { add(e.frame, c, 'V', 0); extinctionAt.set(c, e.frame) }
    if (e.event === 'energy' && L.source === 'a1-void-rifts' && extinctionAt.get(c) === e.frame) add(e.frame, c, 'V', (L.added as number) / 8)
    // a new Burst starts Fanfare from 0 again (gcsim does not log it; a looped run would carry the last pass's count)
    if (e.event === 'status' && / added$/.test(e.msg) && (L as { key?: string }).key === 'furina-burst') add(e.frame, c, 'F', 0)
    if (typeof L['arle_hp_debt%'] === 'number') add(e.frame, c, 'B', (L['arle_hp_debt%'] as number) * 100)
    if (typeof L['current mirrors'] === 'number') add(e.frame, c, 'M', L['current mirrors'] as number)
    if (e.msg === 'a4 triggered' && typeof L.stacks === 'number') add(e.frame, c, 'S', L.stacks)
    let m = e.msg.match(/^firing (\d+) crystal shrapnel/)
    if (m) add(e.frame, c, 'K', +m[1])
    m = e.msg.match(/^target \d+ hit (\d+) times/)
    if (m) add(e.frame, c, 'P', +m[1])
    if (e.msg === 'a1 adding crit rate') { add(e.frame, c, 'A', 1); a1Off.push({ c }) }
    if (e.msg === 'eula: grimheart stack' && typeof L['current count'] === 'number') add(e.frame, c, 'G', L['current count'] as number)
    // (C6: the Sword starts with 5 stacks and a hit may add a second one; the count it is released with is the last word)
    if ((e.msg === 'eula burst add stack' || e.msg === 'eula c6 add additional stack') && typeof L['stack count'] === 'number') add(e.frame, c, 'L', L['stack count'] as number)
    // Skirk: the Serpent's Subtlety Havoc: Ruin spends (the points over 50 raise it)
    if (e.msg === "draining serpent's subtlety" && L.source === 'skirk-burst-ruin' && typeof L.pre_drain === 'number') add(e.frame, c, 'SS', L.pre_drain as number)
    if (e.msg === 'eula burst triggering' && typeof L.stacks === 'number') add(e.frame, c, 'L', L.stacks as number)
    // Valeriy (our gcsim build): the Impact Momentum his last Mortar consumed (his A4 adds to Offensive Directive by it)
    if (e.msg === 'offensive directive' && typeof L.momentum_consumed === 'number') add(e.frame, c, 'VM', L.momentum_consumed as number)
    // Lohen (our gcsim build): the Will to Win his Etched Into Bone and Soul or Burst consumed (their DMG +0.4% a point)
    if (e.msg === 'lohen will consumed' && typeof L.will === 'number') add(e.frame, c, 'LW', L.will as number)
    // Raiden: the Resolve her Burst uses (logged as it hits; a frame earlier so that hit reads it)
    if (e.msg === 'resolve stacks' && typeof L.stacks === 'number') add(e.frame - 1, c, 'R', L.stacks as number)
    // Clorinde A1: gcsim logs the flat DMG it adds to the hit being dealt, then that hit's calc entry has its ATK; the
    // stacks are the amount over 20% ATK (30% at C2), all 3 when capped (1800 / 2700)
    if (e.msg === 'a1 adding flat dmg' && typeof L.amt === 'number') a1Amt.set(c, { f: e.frame, amt: L.amt as number, c2: !!L.c2_applied })
  }
  return out.sort((a, b) => a.f - b.f)
}

/** The hits of frames [a, b) (b included when `incl`), with every frame of the sample moved so that a is 0: statuses,
 * counters and actions before a stay, at negative frames, so buffs and stacks carried over from the previous pass of a
 * looped run keep their state. */
export function windowFixture(fx: Fixture, a: number, b: number, incl = false): Fixture {
  const inW = (f: number) => f >= a && (incl ? f <= b : f < b)
  return {
    ...fx,
    len: b - a,
    hits: fx.hits.filter((h) => inW(h.f)).map((h) => ({ ...h, f: h.f - a, ...(h.snap !== undefined ? { snap: h.snap - a } : {}), ...(h.src !== undefined ? { src: h.src - a } : {}) })),
    trans: fx.trans.filter((h) => inW(h.f)).map((h) => ({ ...h, f: h.f - a })),
    actions: fx.actions.filter((x) => x.f < b || incl).map((x) => ({ ...x, f: x.f - a })),
    status: fx.status.filter((x) => x.f < b && (x.x < 0 || x.x > a)).map((x) => ({ ...x, f: x.f - a, x: x.x < 0 ? x.x : x.x - a })),
    counters: fx.counters.filter((x) => x.f <= b).map((x) => ({ ...x, f: x.f - a })),
    // (the last application before the window stays, at a negative frame: the aura the pass starts with)
    ...(fx.auras ? { auras: fx.auras.filter((x, i, l) => (inW(x[0]) || (x[0] < a && !l.slice(i + 1).some((y) => y[0] < a && y[2] === x[2]))) ).map((x) => [x[0] - a, ...x.slice(1)] as NonNullable<Fixture['auras']>[number]) } : {}),
    ...(fx.reacts ? { reacts: fx.reacts.filter((x) => inW(x[0])).map((x) => [x[0] - a, x[1], x[2]] as [number, number, string]) } : {}),
  }
}
