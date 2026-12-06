/// <reference types="node" />
// GEN_CDS=1: measures every gcsim character's cooldowns at every constellation (each move alone in a gcsim run: the
// cooldown it sets, after its talents and constellations, and how many frames after the action starts it begins) and
// writes data/cooldowns.json for the timing estimate (core/gcsim/estimate.ts). GEN_CDS_CHARS=a,b limits the run;
// GEN_CDS_DBG=1 prints the cooldown log lines.
import { describe, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import framesData from '../../data/frames.json'
import { gcsimChar, gcsimConfig } from './config'
import { getCharacter } from '../engine/registry'
import type { MemberInput, TeamCtx } from '../engine/types'

const DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../../public/gcsim')
const OUT = path.resolve(DIR, '../../src/data/cooldowns.json')
type G = { sample?: (cfg: string, seed: string) => string; Go: new () => { importObject: WebAssembly.Imports; run: (i: WebAssembly.Instance) => void } }
const env = (globalThis as unknown as { process: { env: Record<string, string> } }).process.env
const have = fs.existsSync(path.join(DIR, 'main.wasm.gz')) && !!env.GEN_CDS
const W: Record<string, string> = { sword: 'DullBlade', claymore: 'WasterGreatsword', polearm: 'BeginnersProtector', catalyst: 'ApprenticesNotes', bow: 'HuntersBow' }
const member = (key: string, c: number): MemberInput => ({ key, level: 90, constellation: c, talents: { auto: 9, skill: 9, burst: 9 }, weapon: { key: W[getCharacter(key).weaponType], level: 90, refinement: 1 }, artifacts: { sets: {}, sands: 'atk_', goblet: `${getCharacter(key).element}_dmg_`, circlet: 'critRate_', liquid: { critRate_: 8, critDMG_: 8, atk_: 4 } } })

/** per character and move: [cooldown frames, frames after the action's start it begins, from constellation] rows,
 * one per constellation where either changes */
type Row = [number, number, number]
const MOVES: Record<string, string> = { skill: 'skill', hold: 'skill[hold=1]', burst: 'burst' }

describe.skipIf(!have)('gcsim cooldowns', () => {
  it('measure', async () => {
    new Function(fs.readFileSync(path.join(DIR, 'wasm_exec.js'), 'utf8'))()
    const g = globalThis as unknown as G
    const go = new g.Go()
    const { instance } = await WebAssembly.instantiate(zlib.gunzipSync(fs.readFileSync(path.join(DIR, 'main.wasm.gz'))), go.importObject)
    void go.run(instance)
    const only = env.GEN_CDS_CHARS?.split(',')
    const keys = Object.keys((framesData as unknown as { chars: Record<string, unknown> }).chars).filter((k) => gcsimChar(k) && (!only || only.includes(k))).sort()
    const prev: Record<string, Record<string, Row[]>> = fs.existsSync(OUT) && only ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {}
    const out: Record<string, Record<string, Row[]>> = { ...prev }
    for (const key of keys) {
      const rows: Record<string, Row[]> = {}
      for (const [mv, a] of Object.entries(MOVES)) {
        for (let c = 0; c <= 6; c++) {
          const team: TeamCtx = { members: [member(key, c)], active: 0, conds: {}, enemy: { level: 100, res: 0.1 } }
          const cfg = gcsimConfig(team, `${gcsimChar(key)} ${a};`, { duration: 40 }).replace('swap_delay=12', 'swap_delay=12 ignore_burst_energy=true')
          let res: { error?: string; logs: { event: string; msg: string; frame: number; logs: Record<string, unknown> }[] }
          try { res = JSON.parse(g.sample!(cfg, '1')) } catch { continue }
          if (res.error) continue
          const ex = res.logs.find((e) => e.event === 'action' && /^executed /.test(e.msg))
          const want = mv === 'burst' ? 'burst' : 'skill'
          const cd = res.logs.find((e) => e.event === 'cooldown' && new RegExp(`^${want} cooldown triggered`).test(e.msg))
          if (env.GEN_CDS_DBG) for (const e of res.logs.filter((x) => x.event === 'cooldown')) console.log(key, c, a, e.frame, e.msg, JSON.stringify(e.logs))
          if (!ex || !cd) continue
          const len = Number(cd.logs.modified_cd_by_cdr ?? cd.logs.original_cd)
          const row: Row = [len, cd.frame - ex.frame, c]
          const last = rows[mv]?.at(-1)
          if (!last || last[0] !== row[0] || last[1] !== row[1]) (rows[mv] ??= []).push(row)
        }
      }
      // (a hold that is the same move as the press is left out)
      if (rows.hold && JSON.stringify(rows.hold) === JSON.stringify(rows.skill)) delete rows.hold
      out[key] = rows
    }
    const sorted = Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]))
    fs.writeFileSync(OUT, JSON.stringify(sorted).replace(/\],"/g, '],\n"').replace(/\]\},"/g, ']},\n"') + '\n')
  }, 3_600_000)
})
