/// <reference types="node" />
// Special mechanics, hit by hit against gcsim: effects that switch on mid-rotation and change later hits (Crit Rate
// gained after a shot, DEF ignored or shredded, Crit shared with the party). Each case is a short script on 1-star
// gear; every member's damage must be within 1% of gcsim's. SPECIAL=<name part> prints the hits of one case.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { rotationFromGcsim } from '../presets/gcsim'
import { expandScript, gcsimConfig } from './config'
import { fixtureFromLogs, windowFixture } from './fixture'
import { charTimed, gearTimed } from './gearMods'
import { specFor, withSpec } from './charSpecs'
import { PRESETS } from '../presets'
import { passWindow } from './parse'
import { simulate } from '../engine/rotation'
import { auditMember } from './actionAudit.test'
import { condDefaults } from '../engine/aggregate'
import type { TeamCtx } from '../engine/types'

const DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../../public/gcsim')
type G = { sample?: (cfg: string, seed: string) => string; Go: new () => { importObject: WebAssembly.Imports; run: (i: WebAssembly.Instance) => void } }
const proc = (globalThis as unknown as { process: { env: Record<string, string>; stdout: { write: (s: string) => void } } }).process
const have = fs.existsSync(path.join(DIR, 'main.wasm.gz'))

/** [name, members as Key or Key:constellation, script] */
const CASES: [string, string[], string, [RegExp, number][]?][] = [
  ['Ganyu: Frostflake Arrow, its Bloom and the A1 Crit Rate after a shot', ['Ganyu'], 'ganyu aim, aim, aim, aim;'],
  ['Ganyu C1: Cryo RES shred by Frostflake hits', ['Ganyu:1'], 'ganyu aim, aim, aim;'],
  ['Ganyu Burst field: A4 Cryo DMG for the party', ['Ganyu', 'Rosaria'], 'ganyu burst; rosaria skill, attack:5; ganyu aim, aim;'],
  ['Raiden C2: Burst hits ignore 60% DEF', ['RaidenShogun:2'], 'raidenshogun skill, burst, attack:5, attack:2, charge;'],
  ['Raiden C0 next to it', ['RaidenShogun'], 'raidenshogun skill, burst, attack:5, attack:2, charge;'],
  ['Lisa A4: DEF shred after her Burst, for everyone', ['Lisa', 'Fischl', 'Beidou'], 'fischl skill; lisa attack:2, burst; beidou skill, attack:4; fischl attack:3; lisa attack:3, charge;'],
  ['Rosaria A4: Crit Rate shared after her Burst', ['Rosaria', 'Eula', 'Fischl'], 'fischl skill; rosaria skill, burst; eula skill, attack:4; fischl attack:3; rosaria attack:3;'],
  ['Rosaria A1: Crit Rate after a Skill from behind; C1 and C6', ['Rosaria:6', 'Eula'], 'rosaria skill, attack:5, burst; eula attack:5, skill;'],
  ['Hu Tao C4 and C6 states do not leak into a plain rotation', ['HuTao:6', 'Xingqiu'], 'xingqiu skill, burst, attack; hutao skill, attack:1, charge, attack:1, charge, attack:1, charge, burst;'],
  ['Hu Tao A1: Crit Rate for the party when Paramita ends', ['HuTao', 'Xingqiu', 'Fischl'], 'hutao skill, attack:1, charge, attack:1, charge, attack:1, charge, attack:1, charge, attack:1, charge, attack:1, charge, attack:1, charge; fischl skill, attack:3; xingqiu skill, attack:3;'],
  ['Zhongli shield: universal RES shred', ['Zhongli', 'Fischl'], 'zhongli skill[hold=1]; fischl skill, attack:5, burst;'],
  ['Eula: Grimheart DEF and stacks, Lightfall Sword, RES shred by Icetide Vortex', ['Eula'], 'eula skill, burst, attack:4, skill[hold=1], attack:4, attack:4;'],
  ['Kazuha A4: Elemental DMG from his EM after a Swirl', ['KaedeharaKazuha', 'Bennett', 'Xiangling'], 'bennett skill, burst; xiangling skill, burst; kaedeharakazuha skill, high_plunge, burst; xiangling attack:3;'],
  ['Nahida: Tri-Karma, A1 EM in the Shrine, A4 Crit and DMG from EM', ['Nahida', 'Fischl'], 'nahida skill, burst; fischl skill, attack:3; nahida attack:4, attack:4;'],
  ['Yelan: A4 ramping DMG bonus for the active character', ['Yelan', 'Xiangling'], 'yelan skill, burst; xiangling attack:5, attack:5, attack:5, attack:5, attack:5;'],
  ['Shenhe: Icy Quills and Skill/Burst buffs', ['Shenhe', 'KamisatoAyaka'], 'shenhe skill, burst; kamisatoayaka dash, attack:4, skill, burst;'],
  ['Faruzan C6: Anemo RES shred, DMG bonus and Crit DMG', ['Faruzan:6', 'Wanderer'], 'faruzan skill, burst; wanderer skill, attack:3, attack:3, attack:3;'],
  ['Chevreuse: A1 RES shred after Overloaded, A4 ATK from HP', ['Chevreuse', 'Fischl', 'Xiangling'], 'fischl skill; chevreuse skill[hold=1], burst; xiangling skill, burst, attack:5; fischl attack:3;'],
  ['Xianyun: Starwicker flat DMG on a plunge after her Burst, A1 Crit Rate', ['Diluc', 'Xianyun'], 'xianyun skill, high_plunge, burst; diluc jump, high_plunge, jump, high_plunge;'],
  // gcsim has Venti's Burst multipliers for it (37.6% / 18.8% at level 1); the game's are 80.8% / 24.8%
  ['Anemo Traveler: Gust Surge with the game\'s multipliers, absorbed element', ['TravelerAnemo', 'Bennett'], 'bennett skill, burst; lumineanemo burst, attack:5;', [[/^TravelerAnemo\.burst0/, 0.808 / 0.376], [/^TravelerAnemo\.absorb_/, 0.248 / 0.188]]],
  // the characters our gcsim build adds from open gcsim pull requests (tools/gcsim-patches 0002-0005)
  ['Vodyanitsa C6 (HP build): Song, Lead Vocal/Chorus by hit, C1/C2/C4/C6', ['Vodyanitsa:6::hp_/hp_/hp_', 'KamisatoAyaka', 'Sucrose', 'Shenhe'], 'vodyanitsa skill; shenhe skill; sucrose skill; kamisatoayaka skill, burst, attack:3, charge, attack:3; vodyanitsa burst; kamisatoayaka attack:3, charge;'],
  ['Vodyanitsa C0 with Neuvillette', ['Vodyanitsa', 'Neuvillette', 'Furina', 'KaedeharaKazuha'], 'vodyanitsa skill, burst; furina skill, burst; kaedeharakazuha skill, high_plunge; neuvillette skill, charge, charge, charge, burst, charge;'],
  ['Linnea C2: Field Catalog on Lunar-Crystallize parts, C2 CRIT DMG, Crush', ['Linnea:2', 'Columbina', 'Zhongli', 'Furina'], 'zhongli skill[hold=1]; furina skill; columbina skill, burst; linnea skill, burst, aim, aim; columbina attack:3, charge; linnea skill, skill, skill, skill, aim;'],
  // C6: the Skill gives the maximum Field Catalog stacks too (game text; our 0011 patch, upstream PR #2596 3043250)
  ['Linnea C6: Field Catalog at max on the Skill, doubled consumption, Ascendant Gleam elevation', ['Linnea:6', 'Columbina', 'Zhongli', 'Furina'], 'zhongli skill[hold=1]; furina skill; columbina skill, burst; linnea skill, burst, aim, aim; columbina attack:3, charge; linnea skill, skill, skill, skill, aim;'],
  // Breezeborne Refrain in the first slot: its Stellar buff reaches the members after it (our 0014, upstream #3299)
  ['Breezeborne Refrain on the first member: party Stellar buff', ['Faruzan:6:BreezeborneRefrain', 'Vesna', 'Odette', 'TravelerCryo'], 'faruzan skill, burst; luminecryo skill; odette skill, skill; vesna skill, attack, charge, skill, attack, charge, skill, burst, skill, attack, charge, skill;'],
  ['Kachina C6: A1 on herself, C4 DEF, C6 hit', ['Kachina:6', 'Navia', 'Xilonen', 'Zhongli'], 'zhongli skill[hold=1]; xilonen skill, attack:2; kachina skill, attack:3, burst; navia burst, skill, attack:3, skill; kachina skill[hold=1], attack:2, charge; zhongli skill[hold=1]; kachina attack:3;'],
  ['Vesna: Armed for Action, Spirit Blades as Stellar Swirl, Stellar Swirl parts', ['Vesna', 'Faruzan:6', 'Odette', 'TravelerCryo'], 'faruzan skill, burst; luminecryo skill; odette skill, skill; vesna skill, attack, charge, skill, attack, charge, skill, burst, skill, attack, charge, skill, attack, charge, skill;'],
  ['Lohen C2: Masterstroke, Joy, Will to Win, Etched, Evilsbane Blade', ['Lohen:2', 'Bennett', 'Xiangling', 'Sucrose'], 'bennett skill, burst; xiangling skill, burst; sucrose skill; lohen skill, attack, charge, attack, charge, skill, attack, charge, attack, charge, burst, attack, charge, attack, charge, skill;'],
  ['Nefer C6: Veils, Phantasm EM at the hit, C1/C6, Nahida C2 Lunar-Bloom crit', ['Nefer:6', 'Columbina', 'Nahida:2', 'Xingqiu'], 'nahida skill; columbina skill, burst; xingqiu skill, burst; nefer skill, charge, charge, burst, charge, charge, charge, attack:2;'],
  // Lauma's A1 at Nascent Gleam; her A4 is 0.04% per EM in the game and 0.4% in gcsim, the same 32% from 800 EM on
  ['Lauma A1 (Nascent Gleam): crit of the party\'s Bloom, Verdant Dew of the held Skill', ['Lauma:0:SacrificialFragments:eleMas/eleMas/eleMas', 'Xingqiu', 'Nahida', 'SangonomiyaKokomi'], 'lauma skill, burst; nahida skill; xingqiu skill, burst; sangonomiyakokomi skill; lauma attack:3, attack:3, skill[hold=1], attack:3;'],
  ['Lauma A1 with Nahida C2: Hyperbloom crit 35% / 100%', ['Lauma:0:SacrificialFragments:eleMas/eleMas/eleMas', 'Xingqiu', 'Nahida:2', 'Fischl'], 'lauma skill, burst; nahida skill; xingqiu skill, burst; fischl skill; lauma attack:3, attack:3, skill[hold=1], attack:3, attack:3;'],
  ['Durin C2 (Dark): dragons, A4 stacks, A1 Vaporize from the Burst on', ['Durin:2', 'Xiangling', 'Bennett', 'Xingqiu'], 'bennett skill, burst; xingqiu skill, burst; xiangling skill, burst; durin skill, attack, burst, attack:3, attack:3; xingqiu attack:3; durin attack:3, skill, skill, attack:3;'],
  ['Durin C6: White then Dark, A1 RES by element, C6 DEF kept after the switch', ['Durin:6', 'Fischl', 'Bennett', 'KaedeharaKazuha'], 'bennett skill, burst; fischl skill; durin skill, skill, burst; kaedeharakazuha skill, high_plunge; durin attack:3, attack:3, skill, attack, attack:3, attack:3, burst, attack:3;'],
]

// (a member as Key:constellation:WeaponKey takes that weapon; Key:c:Weapon:sands/goblet/circlet those main stats, e.g. Vodyanitsa:6::hp_/hp_/hp_) SPECIAL_AD="Heizou,Bennett|bennett skill; heizou skill, attack:3;": one more case for a look (with SPECIAL=ad it prints)
if (proc.env.SPECIAL_AD) { const [m, sc] = proc.env.SPECIAL_AD.split('|'); CASES.push(['ad hoc', m.startsWith('@') ? [m.split(',')[0]] : m.split(','), sc ?? m.split(',')[1]]) }

describe.skipIf(!have)('special mechanics against gcsim', () => {
  for (const [name, members0, script, known] of CASES) {
    let members = members0
    it(name, async () => {
      if (!(globalThis as unknown as G).sample) {
        new Function(fs.readFileSync(path.join(DIR, 'wasm_exec.js'), 'utf8'))()
        const go = new (globalThis as unknown as G).Go()
        const { instance } = await WebAssembly.instantiate(zlib.gunzipSync(fs.readFileSync(path.join(DIR, 'main.wasm.gz'))), go.importObject)
        void go.run(instance)
      }
      // (SPECIAL_AD="@preset-id,Member:6": the preset's team, gear, looped script and mapping, one member at a constellation)
      const preset = members[0].startsWith('@') ? PRESETS.find((x) => x.id === members[0].slice(1)) : undefined
      if (preset) members = preset.team().members.map((m) => m.key)
      const team: TeamCtx = preset ? { ...preset.team(), members: preset.team().members.map((m) => (m.key === script.split(':')[0] ? { ...m, constellation: +script.split(':')[1] } : m)) }
        : { members: members.map((m) => { const [k, c, w, mains] = m.split(':'); const a = auditMember(k); const [sands, goblet, circlet] = (mains ?? '').split('/'); return { ...a, constellation: +(c ?? 0), weapon: w ? { ...a.weapon, key: w } : a.weapon, artifacts: { ...a.artifacts, ...(sands ? { sands } : {}), ...(goblet ? { goblet } : {}), ...(circlet ? { circlet } : {}) } } }), active: 0, conds: {}, enemy: { level: 100, res: 0.1 } }
      const res = JSON.parse(preset ? (globalThis as unknown as G).sample!(gcsimConfig(team, expandScript(preset.timeline!.script), { duration: 120, loop: true }), '1')
        : (globalThis as unknown as G).sample!(gcsimConfig(team, script, { duration: 40 }).replace('swap_delay=12', 'swap_delay=12 ignore_burst_energy=true'), '1'))
      if (res.error && proc.env.SPECIAL_CFG) console.log(gcsimConfig(team, script, { duration: 40 }))
      expect(res.error).toBeUndefined()
      const pass = preset ? passWindow(res)! : undefined
      const fx = pass ? windowFixture(fixtureFromLogs(res), pass.a, pass.b) : fixtureFromLogs(res)
      const sp = specFor(team), gear = gearTimed(team), chars = charTimed(team)
      const hand = preset ? withSpec(preset.timeline!, team) : undefined
      const r = hand ? rotationFromGcsim({ ...hand, team: () => team, fixture: fx, timed: (q) => ({ ...hand.timed?.(q), ...gear(q), ...chars(q) }) })
        : rotationFromGcsim({ fixture: fx, team: () => team, conds: {}, script: '', ...sp, timed: (q) => ({ ...sp.timed!(q), ...gear(q), ...chars(q) }) })
      const per = members.map(() => ({ g: 0, m: 0 }))
      const lines: string[] = []
      for (const mt of [...r.matches].sort((a, b) => a.event.t - b.event.t)) {
        const mem = 'member' in mt.event ? mt.event.member : mt.event.owner
        // (a row where gcsim's own multiplier is known to be off: this engine's damage over the stated factor)
        const mine = simulate(team, { ...r.rotation, events: [mt.event] }).total / (known?.find(([re]) => re.test(mt.label))?.[1] ?? 1)
        per[mem].g += mt.gcsim; per[mem].m += mine
        const d = (mine / mt.gcsim - 1) * 100
        lines.push(`${(mt.event.t * 60).toFixed(0).padStart(5)} ${members[mem].padEnd(16)} ${mt.label.padEnd(44)} gcsim ${mt.gcsim.toFixed(0).padStart(8)} here ${mine.toFixed(0).padStart(8)} ${Math.abs(d) > 0.5 || proc.env.SPECIAL_ALL ? d.toFixed(1) + '%  <<< ' + JSON.stringify(mt.event.conds) + ('condsBy' in mt.event && mt.event.condsBy ? ' BY ' + JSON.stringify(mt.event.condsBy) : '') : ''}`)
      }
      const off = per.map((p, i) => `${members[i]} ${p.g ? ((p.m / p.g - 1) * 100).toFixed(1) : '0.0'}%`)
      if (proc.env.SPECIAL && name.includes(proc.env.SPECIAL)) proc.stdout.write(lines.join('\n') + `\nunmatched: ${r.unmatched.join(' ; ')}\n`)
      // SPECIAL_AT=<frame>[,..]: gcsim's own record of the hits on those frames; SPECIAL_LOG=<regex>: its raw log lines
      if (proc.env.SPECIAL && name.includes(proc.env.SPECIAL)) {
        for (const f of (proc.env.SPECIAL_AT ?? '').split(',').filter(Boolean).map(Number)) for (const h of fx.hits.filter((x) => x.f === f))
          proc.stdout.write(`AT ${f} c=${h.c} ${h.abil} a=${h.a} src=${h.src ?? '-'} off=${JSON.stringify(h.off ?? [])} fl=${h.fl ?? '-'} mods=${(h.mods ?? []).filter((x) => /^(proc|ign):/.test(x)).join(',')} ${Object.entries(h.modStats ?? {}).map(([k, v]) => `${k}:${Object.entries(v).filter(([x]) => x !== 'expiry_frame').map(([x, y]) => `${x}=${y}`).join('/')}`).join(' ')}${h.contrib ? ` contrib=${h.contrib.join(',')}` : ''}${h.contribInfo ? ` parts=${JSON.stringify(h.contribInfo)}` : ''}\n`)
        if (proc.env.SPECIAL_LOG) for (const e of (res.logs as { frame: number; msg: string; char_index: number; logs: unknown }[]).filter((e) => new RegExp(proc.env.SPECIAL_LOG, 'i').test(e.msg)))
          proc.stdout.write(`LOG ${e.frame} c=${e.char_index} ${e.msg} ${JSON.stringify(e.logs).slice(0, +(proc.env.SPECIAL_LEN ?? 260))}\n`)
      }
      // SPECIAL_KEYS=1: the modifiers gcsim listed with hits, its statuses, and this engine's conditions for the team
      if (proc.env.SPECIAL_KEYS && proc.env.SPECIAL && name.includes(proc.env.SPECIAL)) {
        proc.stdout.write(`MODS ${[...new Set(fx.hits.flatMap((h) => [...(h.mods ?? []), ...(h.off ?? [])]))].join(' ')}\n`)
        proc.stdout.write(`STATUS ${[...new Set(fx.status.map((x) => `${x.k}@${x.c}`))].join(' ')}\n`)
        proc.stdout.write(`CONDS ${Object.entries(condDefaults(team)).filter(([k]) => !k.startsWith('team.')).map(([k, v]) => `${k}=${v}`).join(' ')}\n`)
        proc.stdout.write(`MAPPED ${(sp.status ?? []).map((x) => `${x.key}>${x.cond}`).join(' ')}\n`)
      }
      proc.stdout.write(`SPECIAL ${name}: ${off.join(', ')}${r.unmatched.length ? ` | unmatched ${r.unmatched.length}` : ''}\n`)
      expect(r.unmatched).toEqual([])
      for (const p of per) if (p.g) expect(Math.abs(p.m / p.g - 1)).toBeLessThan(0.01)
    }, 120000)
  }
})
