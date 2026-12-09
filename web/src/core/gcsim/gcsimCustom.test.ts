/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { rotationFromGcsim } from '../presets/gcsim'
import { actionsToScript, defaultActions, gcsimConfig } from './config'
import { fixtureFromLogs } from './fixture'
import { charTimed, gearTimed } from './gearMods'
import { specFor } from './charSpecs'
import { simulate } from '../engine/rotation'
import { getCharacter } from '../engine/registry'
import type { MemberInput, TeamCtx } from '../engine/types'
const DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../../public/gcsim')
type G = { sample?: (cfg: string, seed: string) => string; Go: new () => { importObject: WebAssembly.Imports; run: (i: WebAssembly.Instance) => void } }
const W: Record<string, string> = { sword: 'DullBlade', claymore: 'WasterGreatsword', polearm: 'BeginnersProtector', catalyst: 'ApprenticesNotes', bow: 'HuntersBow' }
const mem = (key: string): MemberInput => ({ key, level: 90, constellation: 0, talents: { auto: 9, skill: 9, burst: 9 }, weapon: { key: W[getCharacter(key).weaponType], level: 90, refinement: 1 }, artifacts: { sets: {}, sands: 'atk_', goblet: `${getCharacter(key).element === 'physical' ? 'physical' : getCharacter(key).element}_dmg_`, circlet: 'critRate_', liquid: { critRate_: 8, critDMG_: 8, atk_: 4 } } })
// teams no preset covers, default script (supports E Q, then the first member's E Q and three N3), 1-star gear
const TEAMS = [['Cyno', 'Nahida', 'Baizhu', 'KukiShinobu'], ['Noelle', 'Gorou', 'YunJin', 'Zhongli'], ['Yanfei', 'Xingqiu', 'Bennett', 'Sucrose'], ['Ningguang', 'Lisa', 'Fischl', 'Albedo'], ['Lauma', 'Columbina', 'Nahida', 'Ineffa'], ['Flins', 'Ineffa', 'Columbina', 'Aino'], ['Xiao', 'Furina', 'Faruzan', 'Bennett'], ['Keqing', 'Furina', 'KaedeharaKazuha', 'Bennett'], ['Wriothesley', 'Furina', 'Shenhe', 'Citlali'], ['KamisatoAyato', 'Bennett', 'Xiangling', 'KaedeharaKazuha'], ['Diluc', 'Sucrose', 'Xingqiu', 'Bennett'], ['AratakiItto', 'Gorou', 'Albedo', 'Zhongli'], ['Sethos', 'Fischl', 'Nahida', 'Baizhu'], ['Emilie', 'Lyney', 'Xiangling', 'Bennett'],
  // two Moonsign characters with others: the Ascendant Gleam bonus from a non-Moonsign character's Skill or Burst
  ['Zibai', 'Columbina', 'Illuga', 'Xilonen'], ['Flins', 'Ineffa', 'Columbina', 'Sucrose'], ['Lauma', 'Columbina', 'Nahida', 'Xingqiu']]
const have = fs.existsSync(path.join(DIR, 'main.wasm.gz'))
let loaded: Promise<void> | undefined
const load = () => (loaded ??= (async () => {
  new Function(fs.readFileSync(path.join(DIR, 'wasm_exec.js'), 'utf8'))()
  const g = globalThis as unknown as G
  const go = new g.Go()
  const { instance } = await WebAssembly.instantiate(zlib.gunzipSync(fs.readFileSync(path.join(DIR, 'main.wasm.gz'))), go.importObject)
  void go.run(instance)
})())

describe.skipIf(!have)('custom teams: this engine on gcsim runs with the per-character mapping', () => {
  for (const keys of TEAMS) {
    it(`${keys.join(', ')}: within 4% of gcsim`, async () => {
      await load()
      const g = globalThis as unknown as G
      const team: TeamCtx = { members: keys.map(mem), active: 0, conds: {}, enemy: { level: 100, res: 0.1 } }
      const res = JSON.parse(g.sample!(gcsimConfig(team, actionsToScript(defaultActions(team), team), { duration: 40 }), '1'))
      expect(res.error).toBeUndefined()
      const fx = fixtureFromLogs(res)
      const all = fx.hits.reduce((a, h) => a + h.avg, 0) + fx.trans.reduce((a, h) => a + h.avg, 0)
      const sp = specFor(team), gear = gearTimed(team), chars = charTimed(team)
      const r = rotationFromGcsim({ fixture: fx, team: () => team, conds: {}, script: '', ...sp, timed: (q) => ({ ...sp.timed!(q), ...gear(q), ...chars(q) }) })
      expect(Math.abs(simulate(team, r.rotation).total / all - 1)).toBeLessThan(0.04)
    }, 60000)
  }
})

// Shatter is a reaction like any other (Max, 1 Dec 2026): Geo and claymore hits on a Frozen enemy. Teams built around
// it ("Shatterbedo") must have their Shattered hits in the rotation, computed by this engine as gcsim computes them.
import { reactionCounts } from '../engine/rotation'
const SHATTER: [string[], string][] = [
  [['Albedo', 'Xingqiu', 'Kaeya', 'Rosaria'], 'xingqiu skill, burst, attack; kaeya skill, burst; rosaria skill, burst; albedo skill, attack:5, attack:5, attack:5;'],
  [['Diluc', 'Xingqiu', 'Kaeya', 'Layla'], 'xingqiu skill, burst, attack; kaeya skill, burst; layla skill; diluc attack:4, attack:4, attack:4;'],
  [['Noelle', 'Xingqiu', 'Kaeya', 'Albedo'], 'albedo skill; xingqiu skill, burst, attack; kaeya skill, burst; noelle skill, burst, attack:4, attack:4, attack:4;'],
  [['Zhongli', 'Mona', 'Ganyu', 'Xingqiu'], 'zhongli skill[hold=1]; mona skill; xingqiu skill, burst, attack; ganyu skill, burst; zhongli attack:6, attack:6;'],
]
describe.skipIf(!have)('Shatter teams: Shattered hits counted and computed', () => {
  for (const [keys, script] of SHATTER) {
    it(keys.join(', '), async () => {
      await load()
      const g = globalThis as unknown as G
      const team: TeamCtx = { members: keys.map(mem), active: 0, conds: {}, enemy: { level: 100, res: 0.1 } }
      const res = JSON.parse(g.sample!(gcsimConfig(team, script, { duration: 40 }).replace('swap_delay=12', 'swap_delay=12 ignore_burst_energy=true'), '1'))
      expect(res.error).toBeUndefined()
      const fx = fixtureFromLogs(res)
      const sp = specFor(team), gear = gearTimed(team), chars = charTimed(team)
      const r = rotationFromGcsim({ fixture: fx, team: () => team, conds: {}, script: '', ...sp, timed: (q) => ({ ...sp.timed!(q), ...gear(q), ...chars(q) }) })
      const counts = reactionCounts(r.rotation)
      const shatters = Object.values(counts).reduce((a, c) => a + (c.shattered ?? 0), 0)
      const gShat = fx.trans.filter((x) => x.r === 'shatter')
      const sim = simulate(team, r.rotation)
      const mineShat = sim.events.filter((e) => e.id === 'shattered').reduce((a, e) => a + e.dmg, 0)
      const all = fx.hits.reduce((a, h) => a + h.avg, 0) + fx.trans.reduce((a, h) => a + h.avg, 0)
      ;(globalThis as unknown as { process: { stdout: { write: (s: string) => void } } }).process.stdout.write(`SHATTER ${keys.join(',')}: ${shatters} shatters, gcsim ${gShat.reduce((a, x) => a + x.avg, 0).toFixed(0)} here ${mineShat.toFixed(0)}; team ${((sim.total / all - 1) * 100).toFixed(2)}%; freezes ${Object.values(counts).reduce((a, c) => a + (c.freeze ?? 0), 0)}; ${JSON.stringify(counts)}\n`)
      expect(shatters).toBe(gShat.length)
      expect(shatters).toBeGreaterThan(0)
      expect(Math.abs(mineShat / gShat.reduce((a, x) => a + x.avg, 0) - 1)).toBeLessThan(0.005)
    }, 60000)
  }
})

// Stellar gear on a looped run, as the rotation panel runs it: Whitelake Frostfeather's stacks (one gcsim modifier per
// stack), Heart of the Furnace's 4-piece Stellar DMG for the party and Disenchantment in Deep Shadow (reaction bonuses
// gcsim logs apart from the stat modifiers). Each member with its KQM gear, the site's default.
import { defaultMember } from '../../app/state'
import { parseRun } from './parse'
import { windowFixture } from './fixture'
const STELLAR = [['Odette', 'Keqing', 'Sucrose', 'YaeMiko'], ['Mitya', 'Odette', 'Diona', 'Bennett'], ['Mitya', 'Odette', 'Valeriy', 'Sucrose']]
describe.skipIf(!have)('Stellar teams with their gear, looped as the rotation panel runs them', () => {
  for (const keys of STELLAR) {
    it(`${keys.join(', ')}: within 1% of gcsim`, async () => {
      await load()
      const g = globalThis as unknown as G
      const team: TeamCtx = { members: keys.map((k) => defaultMember(k)), active: 0, conds: {}, enemy: { level: 100, res: 0.1 } }
      const script = actionsToScript(defaultActions(team), team)
      const res = JSON.parse(g.sample!(gcsimConfig(team, script, { duration: 120, loop: true }), '1'))
      expect(res.error).toBeUndefined()
      const run = parseRun(res, keys.length, 120)
      const fx = windowFixture(fixtureFromLogs(res), run.startFrame, run.endFrame)
      const sp = specFor(team), gear = gearTimed(team), chars = charTimed(team)
      const r = rotationFromGcsim({ fixture: fx, team: () => team, conds: {}, script, ...sp, timed: (q) => ({ ...sp.timed!(q), ...gear(q), ...chars(q) }) })
      expect(r.unmatched).toEqual([])
      expect(Math.abs(simulate(team, r.rotation).total / run.sim.total - 1)).toBeLessThan(0.01)
    }, 120000)
  }
})

// Artifact sets on one character with the same stats, gcsim against this engine and the build optimizer (Max, 6 Dec
// 2026: the optimizer put an off-set build above Flins's Night of the Sky's Unveiling). What a set adds must match
// gcsim's: Night of the Sky's Unveiling's Intent only after Lunar reactions while the holder is on the field (none for
// Flins alone: his Burst's Lunar-Charged DMG triggers nothing), Aubade of Morningstar and Moon for the first 3s on the
// field, Gilded Dreams' uptime the same in the optimizer as in the calculator.
import { SetScenario } from '../optimizer/scenario'
import { condsForSets } from '../optimizer/job'
import { currentReal, vectorOf } from '../optimizer/compile'
const SET_CASES: { name: string; others: MemberInput[]; script: string }[] = (() => {
  const T = { auto: 10, skill: 10, burst: 10 }
  const ineffa: MemberInput = { key: 'Ineffa', level: 90, constellation: 0, talents: T, weapon: { key: 'Deathmatch', level: 90, refinement: 1 }, artifacts: { sets: { AubadeOfMorningstarAndMoon: 4 }, sands: 'atk_', goblet: 'atk_', circlet: 'critRate_', liquid: { critRate_: 8, critDMG_: 8, atk_: 4 } } }
  const columbina: MemberInput = { key: 'Columbina', level: 90, constellation: 0, talents: T, weapon: { key: 'PrototypeAmber', level: 90, refinement: 5 }, artifacts: { sets: { SilkenMoonsSerenade: 4 }, sands: 'enerRech_', goblet: 'hp_', circlet: 'critRate_', liquid: { critRate_: 8, critDMG_: 8, hp_: 4 } } }
  const sucrose: MemberInput = { key: 'Sucrose', level: 90, constellation: 0, talents: T, weapon: { key: 'SacrificialFragments', level: 90, refinement: 3 }, artifacts: { sets: { ViridescentVenerer: 4 }, sands: 'eleMas', goblet: 'eleMas', circlet: 'eleMas', liquid: { eleMas: 8, enerRech_: 6, critRate_: 6 } } }
  const fischl: MemberInput = { key: 'Fischl', level: 90, constellation: 6, talents: T, weapon: { key: 'TheStringless', level: 90, refinement: 5 }, artifacts: { sets: { GoldenTroupe: 4 }, sands: 'atk_', goblet: 'electro_dmg_', circlet: 'critRate_', liquid: { critRate_: 8, critDMG_: 8, atk_: 4 } } }
  const xingqiu: MemberInput = { key: 'Xingqiu', level: 90, constellation: 6, talents: T, weapon: { key: 'SacrificialSword', level: 90, refinement: 5 }, artifacts: { sets: { NoblesseOblige: 4 }, sands: 'atk_', goblet: 'hydro_dmg_', circlet: 'critRate_', liquid: { critRate_: 8, critDMG_: 8, atk_: 4 } } }
  const combo = 'flins skill, skill, attack, burst, attack:4, attack:5, skill, burst, attack;'
  return [
    { name: 'Ascendant Gleam', others: [ineffa, columbina, sucrose], script: `ineffa skill, burst; columbina burst, skill; sucrose burst, attack; ${combo} sucrose attack, skill;` },
    { name: 'Nascent Gleam', others: [fischl, xingqiu, sucrose], script: `fischl skill; xingqiu skill, burst; sucrose skill, attack; ${combo}` },
    { name: 'alone', others: [], script: 'flins skill, burst, attack:3, attack:3, attack:3;' },
  ]
})()
const SETS: Record<string, number>[] = [{ NightOfTheSkysUnveiling: 4 }, { AubadeOfMorningstarAndMoon: 4 }, { GildedDreams: 4 }, { GladiatorsFinale: 2, ShimenawasReminiscence: 2 }, {}]
describe.skipIf(!have)('artifact sets on Flins: what each adds, against gcsim', () => {
  for (const c of SET_CASES) {
    it(`${c.name}: within 0.3% of gcsim's difference, optimizer equal to the calculator`, async () => {
      await load()
      const g = globalThis as unknown as G
      const flins = (sets: Record<string, number>): MemberInput => ({ key: 'Flins', level: 90, constellation: 0, talents: { auto: 10, skill: 10, burst: 10 }, weapon: { key: 'BloodsoakedRuins', level: 90, refinement: 1 }, artifacts: { sets, sands: 'atk_', goblet: 'atk_', circlet: 'critDMG_', liquid: { critRate_: 10, critDMG_: 6, atk_: 4 } } })
      const teamOf = (sets: Record<string, number>): TeamCtx => ({ members: [flins(sets), ...c.others], active: 0, conds: {}, enemy: { level: 100, res: 0.1 } })
      const run = (t: TeamCtx) => { const r = JSON.parse(g.sample!(gcsimConfig(t, c.script, { duration: 40 }).replace('swap_delay=12', 'swap_delay=12 ignore_burst_energy=true'), '1')); expect(r.error).toBeUndefined(); return r }
      const base = teamOf(SETS[0])
      const fx = fixtureFromLogs(run(base))
      const sp = specFor(base), gear = gearTimed(base), chars = charTimed(base)
      const rot = rotationFromGcsim({ fixture: fx, team: () => base, conds: {}, script: '', ...sp, timed: (q) => ({ ...sp.timed!(q), ...gear(q), ...chars(q) }) }).rotation
      const sc = new SetScenario(base, rot, 0, SETS.flatMap((s) => Object.keys(s)), { condsFor: condsForSets({ team: base, rotation: rot, member: 0 }) })
      const rows = SETS.map((sets) => {
        const t = teamOf(sets), f = fixtureFromLogs(run(t))
        const eng = simulate(t, rot).total
        return { sets, eng, opt: sc.exact(sets, vectorOf(currentReal(t, 0), sc.keys)), gc: f.hits.reduce((a, h) => a + h.avg, 0) + f.trans.reduce((a, h) => a + h.avg, 0) }
      })
      const none = rows[rows.length - 1]
      for (const r of rows) {
        expect(Math.abs(r.opt / r.eng - 1), `${JSON.stringify(r.sets)} optimizer vs calculator`).toBeLessThan(1e-9)
        expect(Math.abs(r.eng / none.eng - r.gc / none.gc), `${JSON.stringify(r.sets)}: engine +${((r.eng / none.eng - 1) * 100).toFixed(2)}%, gcsim +${((r.gc / none.gc - 1) * 100).toFixed(2)}%`).toBeLessThan(0.003)
      }
    }, 120000)
  }
})

// Vodyanitsa's Lead Vocal / Chorus add flat damage to each contributor's part of a Stellar Swirl (gcsim logs the
// addition on that contributor as the reaction is worked out): the parts must keep it (the reaction's own hit took it
// before 7 Dec, and the engine's Stellar Swirls then lacked it). With Hymn of the Maelstrom, in our gcsim build since 7 Dec.
describe.skipIf(!have)('Vodyanitsa in a Stellar Swirl team', () => {
  it("her A4 addition reaches the Stellar Swirl parts; her signature is in gcsim", async () => {
    await load()
    const g = globalThis as unknown as G
    const team: TeamCtx = { members: ['Vesna', 'Faruzan', 'Vodyanitsa', 'Odette'].map((k) => defaultMember(k)), active: 0, conds: {}, enemy: { level: 100, res: 0.1 } }
    team.members[2] = { ...team.members[2], weapon: { key: 'HymnOfTheMaelstrom', level: 90, refinement: 1 } }
    const res = JSON.parse(g.sample!(gcsimConfig(team, 'faruzan skill, burst; vodyanitsa skill; odette skill, skill; vesna skill, attack, charge, skill, attack, charge, skill, burst, attack:3, charge, skill, skill, skill;', { duration: 30 }), '1'))
    expect(res.error).toBeUndefined()
    expect((res.logs as { msg: string }[]).some((e) => e.msg === 'hymnofthemaelstrom stack')).toBe(true)
    const fx = fixtureFromLogs(res)
    const parts = fx.hits.filter((h) => /^Stellar Swirl/.test(h.abil)).flatMap((h) => Object.values(h.contribInfo ?? {}))
    expect(parts.some((p) => (p?.modStats?.['proc:vodyanitsa-chorus']?.amt ?? p?.modStats?.['proc:vodyanitsa-lead-vocal']?.amt ?? 0) > 0)).toBe(true)
  }, 60000)
})

// Lunar-Charged ticks meet the enemy's RES as gcsim has it: Viridescent Venerer's Electro shred only after a Swirl with
// its holder on the field. The ticks' parts list no modifiers, and before 7 Dec they took the set's default (shred on
// for every element): with Sucrose first and her Swirls off the field (her Burst) the engine's ticks were 27.8% above
// gcsim's. In a Moonsign team the default actions put the Anemo supports last, right before the first member.
describe.skipIf(!have)('Lunar-Charged ticks and Viridescent Venerer', () => {
  const team: TeamCtx = { members: ['Flins', 'Columbina', 'Ineffa', 'Sucrose'].map(mem), active: 0, conds: {}, enemy: { level: 100, res: 0.1 } }
  team.members[3] = { ...team.members[3], artifacts: { ...team.members[3].artifacts, sets: { ViridescentVenerer: 4 }, goblet: 'eleMas', sands: 'eleMas', circlet: 'eleMas' } }
  it('each tick within 1% of gcsim, with no shred until Sucrose swirls on the field', async () => {
    await load()
    const g = globalThis as unknown as G
    const script = 'sucrose skill, burst; columbina skill, burst; ineffa skill, burst; flins skill, attack, skill, burst, attack:4, dash, attack:4; sucrose skill; flins attack:4;'
    const res = JSON.parse(g.sample!(gcsimConfig(team, script, { duration: 40 }), '1'))
    expect(res.error).toBeUndefined()
    const fx = fixtureFromLogs(res)
    const sp = specFor(team), gear = gearTimed(team), chars = charTimed(team)
    const r = rotationFromGcsim({ fixture: fx, team: () => team, conds: {}, script: '', ...sp, timed: (q) => ({ ...sp.timed!(q), ...gear(q), ...chars(q) }) })
    const lc = r.matches.filter((m) => /\.lunarcharged$/.test(m.label))
    expect(lc.length).toBeGreaterThan(4)
    const shred = (m: (typeof lc)[number]) => (m.event as { conds?: Record<string, unknown> }).conds?.['Sucrose.ViridescentVenerer.swirlelectro']
    expect(lc.some((m) => shred(m) === false) && lc.some((m) => shred(m) === true)).toBe(true)
    for (const m of lc) expect(Math.abs(simulate(team, { ...r.rotation, events: [m.event] }).total / m.gcsim - 1), `${m.label} at ${(m.event.t).toFixed(2)}s`).toBeLessThan(0.01)
  }, 60000)
  it('default actions: the Anemo support last, before the first member', () => {
    const t: TeamCtx = { ...team, members: ['Flins', 'Sucrose', 'Columbina', 'Ineffa'].map(mem) }
    const order = [...new Set(defaultActions(t).map((a) => t.members[a.member].key))]
    expect(order).toEqual(['Columbina', 'Ineffa', 'Sucrose', 'Flins'])
    const other: TeamCtx = { ...team, members: ['Diluc', 'Sucrose', 'Xingqiu', 'Bennett'].map(mem) }
    expect([...new Set(defaultActions(other).map((a) => other.members[a.member].key))]).toEqual(['Sucrose', 'Xingqiu', 'Bennett', 'Diluc'])
  })
})

describe.skipIf(!have)("Sucrose's Burst absorbs, and her C6 follows the absorbed element", () => {
  // (gcsim looks for the element in a box in front of her: the enemy stands there when she is in the party; the game's
  // priority, Pyro > Hydro > Electro > Cryo (KQM TCL), takes Hydro over Electro once both are on the enemy)
  const team: TeamCtx = { members: ['Flins', 'Sucrose', 'Columbina', 'Ineffa'].map(mem), active: 0, conds: {}, enemy: { level: 100, res: 0.1 } }
  team.members[1] = { ...team.members[1], constellation: 6 }
  const run = async (script: string) => {
    await load()
    const res = JSON.parse((globalThis as unknown as G).sample!(gcsimConfig(team, script, { duration: 25 }), '1'))
    expect(res.error).toBeUndefined()
    const sp = specFor(team), gear = gearTimed(team), chars = charTimed(team)
    return rotationFromGcsim({ fixture: fixtureFromLogs(res), team: () => team, conds: {}, script: '', ...sp, timed: (q) => ({ ...sp.timed!(q), ...gear(q), ...chars(q) }) })
  }
  const flins = 'flins skill, attack, skill, burst, attack:4, dash, attack:4;'
  it.each([
    ['Electro, right after Ineffa\'s Skill with no Hydro yet', `ineffa skill; sucrose skill, burst; ineffa burst; columbina skill, burst; ${flins}`, 'electro', 3],
    ['Hydro, once Columbina has put Hydro on', `columbina skill, burst; ineffa skill, burst; sucrose skill, burst; ${flins}`, 'hydro', 2],
  ])('%s', async (_, script, ele, idx) => {
    const r = await run(script)
    const cond = (m: (typeof r.matches)[number], k: string) => (m.event as { conds?: Record<string, unknown> }).conds?.[k]
    expect(r.matches.some((m) => m.label === `Sucrose.absorb_${ele}`)).toBe(true)
    const flame = r.matches.filter((m) => /^Flins\.flameN/.test(m.label))
    expect(flame.some((m) => cond(m, 'Sucrose.c6Active') === true && cond(m, 'Sucrose.absorbed') === idx)).toBe(true)
    for (const m of flame) expect(Math.abs(simulate(team, { ...r.rotation, events: [m.event] }).total / m.gcsim - 1), `${m.label} at ${m.event.t.toFixed(2)}s`).toBeLessThan(0.01)
  }, 60000)
})

import { passWindow } from './parse'
// A tester's Arlecchino / Bennett / Kazuha / Xilonen with their own builds (shared link, 9 Dec 2026): the in-game dummy
// (level 100, 10% RES) gave 1.67M in 17.4s, 96k DPS, Arlecchino 1.53M (91%); the old default (E Q N3x3) 494k in 15.6s,
// all Normals Physical: the Burst absorbed the Directive and its heal cleared the Bond before them.
describe.skipIf(!have)('Arlecchino’s default: Skill first, the Charged Attack absorbs the Directive, Masque Normals', () => {
  const real = (key: string, cons: number, talents: [number, number, number], weapon: string, ref: number, set: string, main: [string, string, string], r: Record<string, number>): MemberInput =>
    ({ key, level: 90, constellation: cons, talents: { auto: talents[0], skill: talents[1], burst: talents[2] }, weapon: { key: weapon, level: 90, refinement: ref }, artifacts: { sets: { [set]: 4 }, sands: main[0], goblet: main[1], circlet: main[2], liquid: {}, real: r } })
  const team: TeamCtx = {
    members: [
      real('Arlecchino', 0, [10, 8, 8], 'CrimsonMoonsSemblance', 1, 'FragmentOfHarmonicWhimsy', ['atk_', 'pyro_dmg_', 'critDMG_'], { hp: 5497, atk_: 0.834, critDMG_: 1.096, critRate_: 0.486, eleMas: 81, atk: 348, def: 60, enerRech_: 0.065, pyro_dmg_: 0.466, def_: 0.073 }),
      real('Bennett', 6, [4, 7, 10], 'AquilaFavonia', 1, 'NoblesseOblige', ['enerRech_', 'hp_', 'heal_'], { hp: 4780, eleMas: 108, atk_: 0.181, critDMG_: 0.862, enerRech_: 0.79, atk: 340, critRate_: 0.252, def: 16, hp_: 0.571, heal_: 0.359 }),
      real('KaedeharaKazuha', 0, [1, 9, 9], 'FreedomSworn', 1, 'ViridescentVenerer', ['eleMas', 'eleMas', 'eleMas'], { hp: 4780, def_: 0.24, eleMas: 723.5, enerRech_: 0.504, critRate_: 0.303, atk: 365, hp_: 0.053, atk_: 0.146, def: 21, critDMG_: 0.218 }),
      real('Xilonen', 0, [1, 9, 7], 'FavoniusSword', 5, 'ScrollOfTheHeroOfCinderCity', ['def_', 'def_', 'critRate_'], { hp: 4780, enerRech_: 0.518, def_: 1.604, atk: 367, critRate_: 0.536, eleMas: 19, def: 42, critDMG_: 0.287, atk_: 0.239, hp_: 0.087 }),
    ],
    active: 0, conds: { 'Arlecchino.bondPercent': 100 }, enemy: { level: 100, res: 0.1 },
  }
  it('the list: her Skill before the supports, a Charged Attack before her first Normal, no Burst', () => {
    const acts = defaultActions(team)
    expect(acts[0]).toEqual({ member: 0, a: 'skill' })
    const own = acts.filter((x) => x.member === 0).map((x) => x.a)
    expect(own.indexOf('charge')).toBeLessThan(own.findIndex((a) => a.startsWith('attack')))
    expect(own).not.toContain('burst')
  })
  it('the looped pass as the page runs it: Masque Normals, no Skill CD wait, the dummy’s DPS, this engine on gcsim', async () => {
    await load()
    const g = globalThis as unknown as G
    const script = actionsToScript(defaultActions(team), team)
    const s = JSON.parse(g.sample!(gcsimConfig(team, script, { duration: 120, loop: true }), '1'))
    expect(s.error).toBeUndefined()
    const w = passWindow(s)!
    const run = parseRun(s, 4, 120)
    const fx = windowFixture(fixtureFromLogs(s), run.startFrame, run.endFrame)
    const secs = (w.b - w.a) / 60
    expect(secs).toBeLessThan(18)
    const dps = run.sim.total / secs
    expect(dps).toBeGreaterThan(90000)
    expect(dps).toBeLessThan(115000)
    const sp = specFor(team), gear = gearTimed(team), chars = charTimed(team)
    const r = rotationFromGcsim({ fixture: fx, team: () => team, conds: {}, script, ...sp, timed: (q) => ({ ...sp.timed!(q), ...gear(q), ...chars(q) }) })
    expect(r.unmatched).toEqual([])
    // (her Normals matched to the kit's Masque rows, Pyro with the Bond's bonus, or to the plain Physical ones)
    const na = r.matches.filter((m) => /^Arlecchino\.(masque|normal)N\d/.test(m.label))
    expect(na.length).toBeGreaterThan(15)
    expect(na.filter((m) => /\.masqueN/.test(m.label)).length / na.length).toBeGreaterThan(0.9)
    expect(Math.abs(simulate(team, r.rotation).total / run.sim.total - 1)).toBeLessThan(0.01)
  }, 60000)
})
