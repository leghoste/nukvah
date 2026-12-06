/// <reference types="node" />
// The build finder on the rotation editor's rotations (Max, 6 Dec 2026: "оптимизатор перепроверь на новом редакторе
// ротаций"): teams whose rotation is a gcsim run of the editor's actions (forms: Flins's short Bursts, Varesa's Volcano
// Kablam, Skirk's Havoc: Extinction, Tartaglia's stances, Durin's Transmutations; bows' Charged Attack levels), turned
// into this engine's rotation as the calculator does (GcsimPanel). The finder's compiled scenario must give the
// calculator's number on them for every member, and its search must run on them.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { rotationFromGcsim } from '../presets/gcsim'
import { actionsToScript, defaultActions, gcsimConfig, type GcsimAction } from '../gcsim/config'
import { fixtureFromLogs } from '../gcsim/fixture'
import { charTimed, gearTimed } from '../gcsim/gearMods'
import { specFor } from '../gcsim/charSpecs'
import { simulate } from '../engine/rotation'
import { getCharacter } from '../engine/registry'
import type { MemberInput, TeamCtx } from '../engine/types'
import { compileScenario, currentReal } from './compile'
import { SetScenario } from './scenario'
import { pieceOf } from './pieces'
import { searchBuilds } from './search'
import { synthLibrary } from './synth'

const DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../../public/gcsim')
type G = { sample?: (cfg: string, seed: string) => string; Go: new () => { importObject: WebAssembly.Imports; run: (i: WebAssembly.Instance) => void } }
const W: Record<string, string> = { sword: 'DullBlade', claymore: 'WasterGreatsword', polearm: 'BeginnersProtector', catalyst: 'ApprenticesNotes', bow: 'HuntersBow' }
const mem = (key: string, cons = 0): MemberInput => ({ key, level: 90, constellation: cons, talents: { auto: 9, skill: 9, burst: 9 }, weapon: { key: W[getCharacter(key).weaponType], level: 90, refinement: 1 }, artifacts: { sets: { GladiatorsFinale: 2, ShimenawasReminiscence: 2 }, sands: 'atk_', goblet: `${getCharacter(key).element === 'physical' ? 'physical' : getCharacter(key).element}_dmg_`, circlet: 'critRate_', liquid: { critRate_: 8, critDMG_: 8, atk_: 4 } } })
const have = fs.existsSync(path.join(DIR, 'main.wasm.gz'))
let loaded: Promise<void> | undefined
const load = () => (loaded ??= (async () => {
  new Function(fs.readFileSync(path.join(DIR, 'wasm_exec.js'), 'utf8'))()
  const g = globalThis as unknown as G
  const go = new g.Go()
  const { instance } = await WebAssembly.instantiate(zlib.gunzipSync(fs.readFileSync(path.join(DIR, 'main.wasm.gz'))), go.importObject)
  void go.run(instance)
})())

// [members (first is the main one), constellations, actions or the editor's default for the team]
const CASES: [string[], number[], GcsimAction[] | 'default'][] = [
  [['Flins', 'Ineffa', 'Columbina', 'Aino'], [0, 0, 0, 0], 'default'],
  [['Flins', 'Ineffa', 'Columbina', 'Sucrose'], [1, 0, 0, 0], 'default'],
  [['Varesa', 'Fischl', 'Bennett', 'KaedeharaKazuha'], [0, 0, 0, 0], 'default'],
  [['Varesa', 'Fischl', 'Bennett', 'KaedeharaKazuha'], [2, 0, 0, 0], 'default'],
  [['Skirk', 'Escoffier', 'Furina', 'Citlali'], [0, 0, 0, 0], 'default'],
  [['Tartaglia', 'Xiangling', 'Bennett', 'KaedeharaKazuha'], [0, 0, 0, 0], 'default'],
  [['Durin', 'Bennett', 'Xiangling', 'Xingqiu'], [0, 0, 0, 0], 'default'],
  // bows' Charged Attack levels: Ganyu's Frostflake and level 1, Yoimiya's Kindling arrows
  [['Ganyu', 'Bennett', 'Xiangling', 'Zhongli'], [0, 0, 0, 0], [{ member: 1, a: 'skill' }, { member: 1, a: 'burst' }, { member: 2, a: 'skill' }, { member: 2, a: 'burst' }, { member: 3, a: 'skill[hold=1]' }, { member: 0, a: 'skill' }, { member: 0, a: 'burst' }, { member: 0, a: 'aim[hold=2]' }, { member: 0, a: 'aim[hold=2]' }, { member: 0, a: 'aim[hold=1]' }, { member: 0, a: 'aim[hold=2]' }]],
  [['Yoimiya', 'Bennett', 'Xingqiu', 'Zhongli'], [0, 0, 0, 0], [{ member: 1, a: 'skill' }, { member: 1, a: 'burst' }, { member: 2, a: 'skill' }, { member: 2, a: 'burst' }, { member: 3, a: 'skill[hold=1]' }, { member: 0, a: 'skill' }, { member: 0, a: 'aim[hold=3]' }, { member: 0, a: 'attack:5' }, { member: 0, a: 'aim[hold=4]' }, { member: 0, a: 'attack:5' }]],
]

describe.skipIf(!have)("the build finder on the rotation editor's rotations", () => {
  for (const [keys, cons, acts] of CASES) {
    it(`${keys.join(', ')} (C${cons[0]})`, async () => {
      await load()
      const g = globalThis as unknown as G
      const team: TeamCtx = { members: keys.map((k, i) => mem(k, cons[i])), active: 0, conds: {}, enemy: { level: 100, res: 0.1 } }
      const script = actionsToScript(acts === 'default' ? defaultActions(team) : acts, team)
      const res = JSON.parse(g.sample!(gcsimConfig(team, script, { duration: 40 }), '1'))
      expect(res.error).toBeUndefined()
      const fx = fixtureFromLogs(res)
      const sp = specFor(team), gear = gearTimed(team), chars = charTimed(team)
      const r = rotationFromGcsim({ fixture: fx, team: () => team, conds: {}, script, ...sp, timed: (q) => ({ ...sp.timed!(q), ...gear(q), ...chars(q) }) })
      expect(r.rotation.events.length).toBeGreaterThan(0)
      const want = simulate(team, r.rotation).total
      // the compiled scenario of every member gives the calculator's number for the build it wears
      for (let i = 0; i < keys.length; i++) {
        const c = compileScenario(team, r.rotation, i)
        expect(c.evaluate(currentReal(team, i)) / want).toBeCloseTo(1, 9)
      }
      // and the search runs on it (the main member, a small pool, proved)
      const sets = ['GladiatorsFinale', 'ShimenawasReminiscence', 'NoblesseOblige', 'EmblemOfSeveredFate']
      const sc = new SetScenario(team, r.rotation, 0, sets)
      const pool = synthLibrary(60, sets, 3).map((a) => pieceOf(a, sc.keys))
      const found = searchBuilds(sc, pool, { top: 3, budgetMs: 20000 })
      expect(found.builds.length).toBeGreaterThan(0)
      expect(found.status).toBe('proved')
    }, 120000)
  }
})
