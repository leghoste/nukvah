/// <reference types="node" />
// Anastasya and Danica (our gcsim patch 0013): this engine on gcsim runs of teams around them, per member
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { rotationFromGcsim } from '../presets/gcsim'
import { gcsimConfig } from './config'
import { fixtureFromLogs } from './fixture'
import { charTimed, gearTimed } from './gearMods'
import { specFor } from './charSpecs'
import { simulate } from '../engine/rotation'
import { getCharacter } from '../engine/registry'
import type { MemberInput, TeamCtx } from '../engine/types'
const DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../../public/gcsim')
type G = { sample?: (cfg: string, seed: string) => string; Go: new () => { importObject: WebAssembly.Imports; run: (i: WebAssembly.Instance) => void } }
const W: Record<string, string> = { sword: 'DullBlade', claymore: 'WasterGreatsword', polearm: 'BeginnersProtector', catalyst: 'ApprenticesNotes', bow: 'HuntersBow' }
const mem = (key: string, constellation = 0): MemberInput => ({ key, level: 90, constellation, talents: { auto: 9, skill: 9, burst: 9 }, weapon: { key: W[getCharacter(key).weaponType], level: 90, refinement: 1 }, artifacts: { sets: {}, sands: 'atk_', goblet: `${getCharacter(key).element}_dmg_`, circlet: 'critRate_', liquid: { critRate_: 8, critDMG_: 8, atk_: 4 } } })
const CASES: [string, string[], string, number?][] = [
  ['Honor', ['Anastasya', 'YaeMiko', 'Odette', 'Danica'], 'anastasya skill[hold=1], burst; yaemiko skill, skill, skill; odette skill; danica skill, burst; anastasya attack:5, attack:5, attack:5, skill, skill, skill;'],
  ['Love', ['Anastasya', 'YaeMiko', 'Odette', 'Danica'], 'anastasya skill, burst; yaemiko skill, skill, skill, burst; odette skill, burst; danica skill, burst, attack:4, attack:4, skill, attack:4, attack:4, skill; anastasya skill;'],
  ['Danica DPS', ['Danica', 'Anastasya', 'YaeMiko', 'Odette'], 'anastasya skill; yaemiko skill, skill, skill; odette skill; danica skill, burst, attack:4, attack:4, skill, attack:4, attack:4, skill, attack:4, attack:4, skill;'],
  ['C6', ['Anastasya', 'YaeMiko', 'Odette', 'Danica'], 'anastasya skill[hold=1], burst; yaemiko skill, skill, skill; odette skill; danica skill, burst; anastasya attack:5, attack:5, skill, skill, skill;', 6],
]
const have = fs.existsSync(path.join(DIR, 'main.wasm.gz'))
let loaded: Promise<void> | undefined
const load = () => (loaded ??= (async () => {
  new Function(fs.readFileSync(path.join(DIR, 'wasm_exec.js'), 'utf8'))()
  const g = globalThis as unknown as G
  const go = new g.Go()
  const { instance } = await WebAssembly.instantiate(zlib.gunzipSync(fs.readFileSync(path.join(DIR, 'main.wasm.gz'))), go.importObject)
  void go.run(instance)
})())

describe.skipIf(!have)('Anastasya and Danica teams: this engine on gcsim runs', () => {
  for (const [name, keys, script, cons] of CASES) {
    it(`${name}: every member within 3% of gcsim`, async () => {
      await load()
      const g = globalThis as unknown as G
      const team: TeamCtx = { members: keys.map((k) => mem(k, ['Anastasya', 'Danica'].includes(k) ? cons ?? 0 : 0)), active: 0, conds: {}, enemy: { level: 100, res: 0.1 } }
      const res = JSON.parse(g.sample!(gcsimConfig(team, script, { duration: 40 }), '1'))
      expect(res.error).toBeUndefined()
      const fx = fixtureFromLogs(res)
      const sp = specFor(team), gear = gearTimed(team), chars = charTimed(team)
      const r = rotationFromGcsim({ fixture: fx, team: () => team, conds: {}, script: '', ...sp, timed: (q) => ({ ...sp.timed!(q), ...gear(q), ...chars(q) }) })
      const sim = simulate(team, r.rotation)
      const ours = keys.map((_, i) => sim.byMember[i] ?? 0)
      const theirs = keys.map((_, i) => fx.hits.filter((h) => h.c === i).reduce((a, h) => a + h.avg, 0) + fx.trans.filter((h) => h.c === i).reduce((a, h) => a + h.avg, 0))
      const gaps = keys.map((k, i) => `${k} ${theirs[i] ? ((ours[i] / theirs[i] - 1) * 100).toFixed(1) : '-'}%`)
      // DBG73=<case name> [DBG73_MEMBER=<slot>]: each hit with gcsim's damage, this engine's and the matched row
      const env = (globalThis as unknown as { process: { env: Record<string, string>; stdout: { write: (s: string) => void } } }).process
      if (env.env.DBG73 === name) {
        for (const m of [...r.matches].sort((a, b) => a.event.t - b.event.t)) {
          const who = 'member' in m.event ? m.event.member : m.event.owner
          if (env.env.DBG73_MEMBER !== undefined && String(who) !== env.env.DBG73_MEMBER) continue
          const mine = simulate(team, { ...r.rotation, events: [m.event] }).total
          const d = (mine / m.gcsim - 1) * 100
          env.stdout.write(`${(m.event.t * 60).toFixed(0).padStart(5)} ${m.label.padEnd(50)} gcsim ${m.gcsim.toFixed(0).padStart(8)} here ${mine.toFixed(0).padStart(8)} ${Math.abs(d) > 0.5 ? d.toFixed(1) + '%  <<<' : ''}\n`)
        }
        for (const f of (env.env.DBG73_AT ?? '').split(',').filter(Boolean).map(Number))
          for (const h of fx.hits.filter((x) => x.f === f))
            env.stdout.write(`AT ${f} c=${h.c} ${h.abil} ${Object.entries(h.modStats ?? {}).map(([k, v]) => `${k}:${Object.entries(v).filter(([x]) => x !== 'expiry_frame').map(([x, y]) => `${x}=${y}`).join('/')}`).join(' ')}\n`)
        env.stdout.write(`unmatched: ${r.unmatched.join(' ; ')}\n`)
      }
      console.log(name, gaps.join(', '), 'total', ((sim.total / theirs.reduce((a, b) => a + b, 0) - 1) * 100).toFixed(1))
      for (let i = 0; i < keys.length; i++) if (theirs[i] > 0.02 * theirs.reduce((a, b) => a + b, 0)) expect(Math.abs(ours[i] / theirs[i] - 1)).toBeLessThan(0.03)
    }, 60000)
  }
})
