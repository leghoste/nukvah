/// <reference types="node" />
// CHARGES_AUDIT=1: the estimate's waits for a Skill or Burst (core/gcsim/estimate.ts: cooldowns, charges, resets) against
// gcsim's own runs of the same lists, for every character gcsim implements at every constellation. Writes the
// differences to CHARGES_OUT (JSON): a step whose gap to the one before differs by 40 frames or more.
import { describe, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import framesData from '../../data/frames.json'
import { estimate } from './estimate'
import { actionsToScript, gcsimChar, gcsimConfig, type GcsimAction } from './config'
import { getCharacter } from '../engine/registry'
import type { MemberInput, TeamCtx } from '../engine/types'

const DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../../public/gcsim')
type G = { sample?: (cfg: string, seed: string) => string; Go: new () => { importObject: WebAssembly.Imports; run: (i: WebAssembly.Instance) => void } }
const env = (globalThis as unknown as { process: { env: Record<string, string> } }).process.env
const have = fs.existsSync(path.join(DIR, 'main.wasm.gz')) && !!env.CHARGES_AUDIT
const W: Record<string, string> = { sword: 'DullBlade', claymore: 'WasterGreatsword', polearm: 'BeginnersProtector', catalyst: 'ApprenticesNotes', bow: 'HuntersBow' }
const member = (key: string, c: number): MemberInput => ({ key, level: 90, constellation: c, talents: { auto: 9, skill: 9, burst: 9 }, weapon: { key: W[getCharacter(key).weaponType], level: 90, refinement: 1 }, artifacts: { sets: {}, sands: 'atk_', goblet: `${getCharacter(key).element}_dmg_`, circlet: 'critRate_', liquid: { critRate_: 8, critDMG_: 8, atk_: 4 } } })

export const CHARGE_PROBES: Record<string, string[]> = {
  'E×4': ['skill', 'skill', 'skill', 'skill'],
  'hE×3': ['skill[hold=1]', 'skill[hold=1]', 'skill[hold=1]'],
  'Q E×3': ['burst', 'skill', 'skill', 'skill'],
  'Q hE×3': ['burst', 'skill[hold=1]', 'skill[hold=1]', 'skill[hold=1]'],
  'hE Q hE×3': ['skill[hold=1]', 'burst', 'skill[hold=1]', 'skill[hold=1]', 'skill[hold=1]'],
  'E Q E': ['skill', 'burst', 'skill'],
  'Q Q': ['burst', 'burst'],
  'E N4 E': ['skill', 'attack:4', 'attack:4', 'attack:4', 'skill'],
}
const XIANYUN: Record<string, string[]> = { 'E E E P E': ['skill', 'skill', 'skill', 'high_plunge', 'skill', 'skill'], 'E E E E': ['skill', 'skill', 'skill', 'skill'] }

describe.skipIf(!have)('charges audit', () => {
  it('all characters', async () => {
    new Function(fs.readFileSync(path.join(DIR, 'wasm_exec.js'), 'utf8'))()
    const g = globalThis as unknown as G
    const go = new g.Go()
    const { instance } = await WebAssembly.instantiate(zlib.gunzipSync(fs.readFileSync(path.join(DIR, 'main.wasm.gz'))), go.importObject)
    void go.run(instance)
    const only = env.CHARGES_CHARS?.split(',')
    const consList = (env.CHARGES_CONS ?? '0,1,2,3,4,5,6').split(',').map(Number)
    const keys = Object.keys((framesData as unknown as { chars: Record<string, unknown> }).chars).filter((k) => gcsimChar(k) && (!only || only.includes(k)))
    const out: { key: string; c: number; probe: string; step: number; a: string; est: number; gcsim: number; d: number; estWait: number }[] = []
    const errors: string[] = []
    for (const key of keys) {
      for (const c of consList) {
        const probes = { ...CHARGE_PROBES, ...(key === 'Xianyun' ? XIANYUN : {}) }
        for (const [name, list] of Object.entries(probes)) {
          const acts: GcsimAction[] = list.map((a) => ({ member: 0, a }))
          const team: TeamCtx = { members: [member(key, c)], active: 0, conds: {}, enemy: { level: 100, res: 0.1 } }
          const e = estimate(acts, [key], [c], undefined, undefined, { enemies: +(env.CHARGES_ENEMIES ?? 1) })
          const cfg = gcsimConfig(team, actionsToScript(acts, team), { duration: Math.min(150, Math.ceil(e.total / 60) + 35) }).replace('swap_delay=12', 'swap_delay=12 ignore_burst_energy=true')
          let res: { error?: string; logs: { event: string; msg: string; frame: number }[] }
          try { res = JSON.parse(g.sample!(cfg, '1')) } catch (e) { errors.push(`${key} C${c} ${name}: crash ${String(e).slice(0, 100)}`); continue }
          if (res.error) { errors.push(`${key} C${c} ${name}: ${res.error.split('\n')[0].slice(0, 160)}`); continue }
          const ex = res.logs.filter((e) => e.event === 'action' && /^executed /.test(e.msg) && !/swap/.test(e.msg)).map((e) => e.frame)
          const starts: number[] = []
          let j = 0
          for (const x of acts) { starts.push(ex[j] ?? NaN); j += +(x.a.match(/^[a-z_]+:(\d+)/)?.[1] ?? 1) }
          if (env.CHARGES_DBG) console.log(`${key} C${c} ${name}: ` + acts.map((x, i) => `${x.a} ${i ? e.steps[i].start - e.steps[i - 1].start : 0}/${i ? starts[i] - starts[i - 1] : 0}`).join(' | '))
          for (let i = 1; i < acts.length; i++) {
            const gg = starts[i] - starts[i - 1], ge = e.steps[i].start - e.steps[i - 1].start
            if (Number.isNaN(gg)) { out.push({ key, c, probe: name, step: i, a: acts[i].a, est: ge, gcsim: -1, d: NaN, estWait: e.steps[i].wait }); break }
            if (Math.abs(ge - gg) >= 40) out.push({ key, c, probe: name, step: i, a: acts[i].a, est: ge, gcsim: gg, d: ge - gg, estWait: e.steps[i].wait })
          }
        }
      }
    }
    fs.writeFileSync(env.CHARGES_OUT ?? 'charges-audit.json', JSON.stringify({ out, errors }, null, 1))
  }, 3_600_000)
})
