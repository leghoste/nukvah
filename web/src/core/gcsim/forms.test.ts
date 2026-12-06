/// <reference types="node" />
// Forms of moves in the rotation editor (core/gcsim/forms.ts): the labels follow each character's state through the
// list, the form entries add what the form needs, and gcsim (run under Node) really does those forms for the default
// combos taken from KQM's quick guides, with this engine's damage on the same run close to gcsim's.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { bowForm, bowOptions, expandForm, formOptions, formsOf } from './forms'
import { actionsToScript, defaultActions, gcsimChar, gcsimConfig, type GcsimAction } from './config'
import { fixtureFromLogs } from './fixture'
import { charTimed, gearTimed } from './gearMods'
import { specFor } from './charSpecs'
import { rotationFromGcsim } from '../presets/gcsim'
import { simulate } from '../engine/rotation'
import { getCharacter } from '../engine/registry'
import type { MemberInput, TeamCtx } from '../engine/types'

const seq = (member: number, ...a: string[]): GcsimAction[] => a.map((x) => ({ member, a: x }))
const shorts = (acts: GcsimAction[], keys: string[], cons = keys.map(() => 0)) => formsOf(acts, keys, cons).map((x) => x?.short?.en)

describe('forms of moves', () => {
  it('Flins: Spearstorm on the second Skill, the short Burst after it, both gone after a swap', () => {
    const keys = ['Flins', 'Bennett']
    expect(shorts(seq(0, 'skill', 'attack', 'skill', 'burst', 'burst'), keys)).toEqual([undefined, undefined, 'E: Spearstorm', 'sQ', undefined])
    expect(shorts([...seq(0, 'skill'), ...seq(1, 'skill'), ...seq(0, 'skill', 'burst')], keys)).toEqual([undefined, undefined, undefined, undefined])
    expect(expandForm([], keys, [0, 0], 0, 'burst#short')).toEqual(['skill', 'skill', 'burst'])
    expect(expandForm(seq(0, 'skill', 'attack:2'), keys, [0, 0], 0, 'burst#short')).toEqual(['skill', 'burst'])
    expect(expandForm(seq(0, 'skill', 'skill'), keys, [0, 0], 0, 'burst#short')).toEqual(['burst'])
    // Bennett acted last: Flins comes back without Manifest Flame
    expect(expandForm([...seq(0, 'skill'), ...seq(1, 'burst')], keys, [0, 0], 0, 'skill#storm')).toEqual(['skill', 'skill'])
  })
  it('Varesa: Fiery Passion from the second Plunge, Volcano Kablam right after the Fiery Passion Plunge (C2: after any)', () => {
    const keys = ['Varesa']
    const ecp = ['skill', 'charge', 'high_plunge']
    expect(shorts(seq(0, ...ecp, ...ecp, 'burst'), keys)).toEqual([undefined, undefined, undefined, undefined, undefined, 'plunge (Fiery Passion)', 'sQ'])
    expect(shorts(seq(0, ...ecp, 'burst'), keys, [2])).toEqual([undefined, undefined, undefined, 'sQ'])
    // a Burst out of Apex Drive is the full one, in Fiery Passion its stronger kick
    expect(shorts(seq(0, 'burst', 'burst'), keys)).toEqual([undefined, 'Q (Fiery Passion)'])
    expect(expandForm([], keys, [0], 0, 'burst#short')).toEqual([...ecp, ...ecp, 'burst'])
    expect(expandForm([], keys, [2], 0, 'burst#short')).toEqual([...ecp, 'burst'])
  })
  it('Skirk, Tartaglia, Durin', () => {
    expect(shorts(seq(0, 'burst', 'skill', 'burst'), ['Skirk'])).toEqual(['Q: Ruin', undefined, 'Q: Extinction'])
    expect(shorts(seq(0, 'skill[hold=1]', 'burst'), ['Skirk'])).toEqual([undefined, 'Q: Ruin'])
    expect(shorts(seq(0, 'burst', 'skill', 'burst', 'skill'), ['Tartaglia'])).toEqual(['Q (ranged)', 'E: melee', 'Q (melee)', 'E: ranged'])
    expect(shorts(seq(0, 'skill', 'skill', 'burst'), ['Durin'])).toEqual([undefined, 'E: Purity', 'Q: Purity'])
    expect(shorts(seq(0, 'skill', 'attack', 'burst'), ['Durin'])).toEqual([undefined, 'E: Darkness', 'Q: Darkness'])
    expect(expandForm(seq(0, 'skill', 'skill', 'burst'), ['Durin'], [0], 0, 'burst#dark')).toEqual(['skill', 'attack', 'burst'])
    expect(formOptions('Bennett')).toEqual([])
    // characters added to the site's gcsim in 0.14.7
    expect(shorts(seq(0, 'charge', 'skill', 'charge', 'charge', 'charge', 'charge'), ['Nefer'])).toEqual([undefined, undefined, 'CA: Phantasm Performance', 'CA: Phantasm Performance', 'CA: Phantasm Performance', undefined])
    expect(shorts(seq(0, 'burst', 'skill', 'burst'), ['Vodyanitsa'])).toEqual([undefined, undefined, 'Q (Song of Ages Past)'])
    // characters added in 0.14.9 and 0.14.10 (their gcsim patches)
    expect(shorts(seq(0, 'skill', 'skill', 'skill', 'attack', 'charge', 'attack', 'charge', 'skill', 'skill', 'skill'), ['Vesna'])).toEqual([undefined, 'E: Windborne Lv1', 'E: Windborne Lv2', undefined, undefined, undefined, undefined, 'E: Windborne Lv3', 'E: Windborne Lv3', 'E: Windborne Lv3'])
    expect(shorts(seq(0, 'skill', 'skill', 'attack', 'charge', 'attack', 'charge', 'attack:3', 'skill'), ['Lohen'])).toEqual([undefined, undefined, undefined, undefined, undefined, undefined, undefined, 'E: Etched Into Bone and Soul'])
    expect(shorts(seq(0, 'skill', 'skill', 'skill', 'skill', 'burst', 'skill'), ['Linnea'])).toEqual([undefined, 'E: press 2', 'E: press 3', 'E: Million Ton Crush', undefined, undefined])
    expect(expandForm([], ['Linnea'], [0], 0, 'skill#crush')).toEqual(['skill', 'skill', 'skill', 'skill'])
    expect(shorts(seq(0, 'skill', 'attack', 'skill', 'attack:2', 'skill'), ['Kachina'])).toEqual(['E: Twirly alone', undefined, 'E: riding', 'N2 riding', 'E: dismount'])
  })
  it('bows: the Charged Attack by charge level, with each character’s own shots', () => {
    expect(bowForm('Fischl', 'aim')?.name?.en).toBe('Fully-Charged Aimed Shot')
    expect(bowForm('Fischl', 'aim[hold=0]')?.name?.en).toBe('Aimed Shot (quick, Physical)')
    // gcsim's bare aim is Ganyu's Frostflake Arrow, her level 1 shot is a level of its own
    expect(bowForm('Ganyu', 'aim')?.name?.ru).toBe('Стрела-снежинка')
    expect(bowForm('Ganyu', 'aim[hold=1]')?.name?.en).toBe('Aimed Shot Charge Level 1')
    expect(bowOptions('Yoimiya').map((o) => o.id)).toEqual(['aim[hold=0]', 'aim[hold=1]', 'aim[hold=2]', 'aim[hold=3]', 'aim[hold=4]'])
    expect(shorts(seq(0, 'aim', 'skill', 'aim', 'aim', 'aim', 'aim'), ['Tighnari'])).toEqual(['charge lv 1', undefined, 'Wreath Arrow', 'Wreath Arrow', 'Wreath Arrow', 'charge lv 1'])
    expect(shorts(seq(0, 'skill', 'aim', 'skill', 'aim'), ['Chasca'])).toEqual([undefined, 'Multitarget Fire', undefined, 'charged shot'])
    expect(shorts(seq(0, 'aim[hold=0]', 'aim', 'aim[hold=1]'), ['Yelan'])).toEqual(['aimed shot', 'Breakthrough Barb', 'charged shot'])
  })
})

const DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../../public/gcsim')
type G = { sample?: (cfg: string, seed: string) => string; Go: new () => { importObject: WebAssembly.Imports; run: (i: WebAssembly.Instance) => void } }
const W: Record<string, string> = { sword: 'DullBlade', claymore: 'WasterGreatsword', polearm: 'BeginnersProtector', catalyst: 'ApprenticesNotes', bow: 'HuntersBow' }
const mem = (key: string, constellation = 0): MemberInput => ({ key, level: 90, constellation, talents: { auto: 9, skill: 9, burst: 9 }, weapon: { key: W[getCharacter(key).weaponType], level: 90, refinement: 1 }, artifacts: { sets: {}, sands: 'atk_', goblet: `${getCharacter(key).element}_dmg_`, circlet: 'critRate_', liquid: { critRate_: 8, critDMG_: 8, atk_: 4 } } })
const have = fs.existsSync(path.join(DIR, 'main.wasm.gz'))
let loaded: Promise<void> | undefined
const load = () => (loaded ??= (async () => {
  new Function(fs.readFileSync(path.join(DIR, 'wasm_exec.js'), 'utf8'))()
  const g = globalThis as unknown as G
  const go = new g.Go()
  const { instance } = await WebAssembly.instantiate(zlib.gunzipSync(fs.readFileSync(path.join(DIR, 'main.wasm.gz'))), go.importObject)
  void go.run(instance)
})())

// [team (first member's constellation), gcsim ability that must appear, how many times at least, one that must not]
const RUNS: [string[], number, RegExp, number, RegExp | undefined][] = [
  [['Flins', 'Ineffa', 'Columbina', 'Sucrose'], 0, /^Thunderous Symphony$/, 2, /^Cometh the Night/],
  [['Flins', 'Ineffa', 'Columbina', 'Sucrose'], 1, /^Thunderous Symphony$/, 3, /^Cometh the Night/],
  [['Varesa', 'Iansan', 'Xilonen', 'Bennett'], 0, /Kablam/i, 2, undefined],
  [['Varesa', 'Iansan', 'Xilonen', 'Bennett'], 2, /Kablam/i, 4, undefined],
  // (Havoc: Extinction deals no damage of its own: its status)
  [['Skirk', 'Escoffier', 'Furina', 'Citlali'], 0, /^skirk-burst-extinction$/, 1, /Ruin/],
  [['Tartaglia', 'Xiangling', 'Bennett', 'KaedeharaKazuha'], 0, /^Ranged Stance: Flash of Havoc$/, 1, /Light of Obliteration/],
  [['Mavuika', 'Durin', 'Bennett', 'Citlali'], 0, /^As the Light Shifts/, 1, undefined],
  [['Durin', 'Bennett', 'Xingqiu', 'KaedeharaKazuha'], 0, /Smolder|Dark/, 1, /^As the Light Shifts/],
]

describe.skipIf(!have)('default combos with the forms run in gcsim', () => {
  for (const [keys, c0, want, n, not] of RUNS) {
    it(`${keys[0]} C${c0} (${keys.slice(1).join(', ')})`, async () => {
      await load()
      const g = globalThis as unknown as G
      const team: TeamCtx = { members: keys.map((k, i) => mem(k, i ? 0 : c0)), active: 0, conds: {}, enemy: { level: 100, res: 0.1 } }
      const acts = defaultActions(team)
      const res = JSON.parse(g.sample!(gcsimConfig(team, actionsToScript(acts, team), { duration: 40 }).replace('swap_delay=12', 'swap_delay=12 ignore_burst_energy=true'), '1'))
      expect(res.error).toBeUndefined()
      const failed = (res.logs as { msg: string }[]).filter((e) => /failed|not implemented/.test(e.msg)).map((e) => e.msg)
      expect(failed).toEqual([])
      const fx = fixtureFromLogs(res)
      const abils = fx.hits.map((h) => h.abil)
      expect([...abils, ...new Set(fx.status.map((x) => x.k))].filter((a) => want.test(a)).length, abils.join(' | ')).toBeGreaterThanOrEqual(n)
      if (not) expect(abils.filter((a) => not.test(a))).toEqual([])
      const all = fx.hits.reduce((a, h) => a + h.avg, 0) + fx.trans.reduce((a, h) => a + h.avg, 0)
      const sp = specFor(team), gear = gearTimed(team), chars = charTimed(team)
      const r = rotationFromGcsim({ fixture: fx, team: () => team, conds: {}, script: '', ...sp, timed: (q) => ({ ...sp.timed!(q), ...gear(q), ...chars(q) }) })
      const mine = simulate(team, r.rotation).total
      ;(globalThis as unknown as { process: { stdout: { write: (s: string) => void } } }).process.stdout.write(`FORMS ${keys[0]} C${c0}: gcsim ${all.toFixed(0)} here ${mine.toFixed(0)} (${((mine / all - 1) * 100).toFixed(2)}%), unmatched ${r.unmatched.length}: ${[...new Set(r.unmatched)].join(', ')}\n`)
      expect(r.unmatched).toEqual([])
      expect(Math.abs(mine / all - 1)).toBeLessThan(0.04)
    }, 60000)
  }
})

// every Charged Attack level the editor offers a bow, alone in gcsim: each hit has its row in the kit, same damage
describe.skipIf(!have)('bows: every charge level the editor offers runs in gcsim and matches this engine', () => {
  for (const key of ['Fischl', 'Ganyu', 'Lyney', 'Tighnari', 'Sethos', 'Yoimiya', 'Yelan', 'Amber']) {
    it(key, async () => {
      await load()
      const g = globalThis as unknown as G
      const team: TeamCtx = { members: [mem(key)], active: 0, conds: {}, enemy: { level: 100, res: 0.1 } }
      const script = `${gcsimChar(key)} ${bowOptions(key).map((o) => o.id).join(', ')};`
      const res = JSON.parse(g.sample!(gcsimConfig(team, script, { duration: 30 }).replace('swap_delay=12', 'swap_delay=12 ignore_burst_energy=true'), '1'))
      expect(res.error).toBeUndefined()
      expect((res.logs as { msg: string }[]).filter((e) => /failed|not implemented|invalid/.test(e.msg)).map((e) => e.msg)).toEqual([])
      const fx = fixtureFromLogs(res)
      const all = fx.hits.reduce((a, h) => a + h.avg, 0) + fx.trans.reduce((a, h) => a + h.avg, 0)
      const sp = specFor(team), gear = gearTimed(team), chars = charTimed(team)
      const r = rotationFromGcsim({ fixture: fx, team: () => team, conds: {}, script: '', ...sp, timed: (q) => ({ ...sp.timed!(q), ...gear(q), ...chars(q) }) })
      const mine = simulate(team, r.rotation).total
      ;(globalThis as unknown as { process: { stdout: { write: (s: string) => void } } }).process.stdout.write(`BOW ${key}: ${[...new Set(fx.hits.map((h) => h.abil))].join(' | ')}; gcsim ${all.toFixed(0)} here ${mine.toFixed(0)} (${((mine / all - 1) * 100).toFixed(2)}%), unmatched ${[...new Set(r.unmatched)].join(', ')}\n`)
      expect(r.unmatched).toEqual([])
      expect(Math.abs(mine / all - 1)).toBeLessThan(0.01)
    }, 60000)
  }
})
