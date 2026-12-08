/// <reference types="node" />
// GEN_TEAMS=all (or id1,id2): writes the samples of the presets in teams.ts (fixtures/team-<id>.json): a gcsim run of
// the team's script looped with every Burst on time (as the KQM-gear samples of the other presets), its second pass.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { expandScript, gcsimConfig } from '../gcsim/config'
import { fixtureFromLogs, windowFixture } from '../gcsim/fixture'
import { onceEnd, passWindow } from '../gcsim/parse'
import { TEAM_SPECS, teamOf } from './teams'

const DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../../public/gcsim')
const have = fs.existsSync(path.join(DIR, 'main.wasm.gz'))
type G = { sample?: (cfg: string, seed: string) => string; Go: new () => { importObject: WebAssembly.Imports; run: (i: WebAssembly.Instance) => void } }
const env = (globalThis as unknown as { process: { env: Record<string, string> } }).process.env

async function load() {
  const g = globalThis as unknown as G
  if (g.sample) return
  new Function(fs.readFileSync(path.join(DIR, 'wasm_exec.js'), 'utf8'))()
  const go = new g.Go()
  const { instance } = await WebAssembly.instantiate(zlib.gunzipSync(fs.readFileSync(path.join(DIR, 'main.wasm.gz'))), go.importObject)
  void go.run(instance)
}

/** GEN_DRY=1: write nothing, print the pass's length, damage by character and ability, actions and gcsim's warnings
 * (and every log line of the pass matching GEN_GREP); GEN_SCRIPT tries another script */
function dry(out: { logs: { frame: number; event: string; msg: string; char_index: number; logs: Record<string, unknown> }[] }, w: { a: number; b: number }) {
  const ls = out.logs.filter((e) => e.frame >= w.a && e.frame < w.b)
  const by = new Map<string, { n: number; d: number }>()
  let tot = 0
  for (const e of ls) if (e.event === 'damage') {
    const k = `${e.char_index} ${String(e.logs.abil)}${e.logs.amp ? ' [' + String(e.logs.amp) + ']' : ''}`
    const d = Number(e.logs.damage) || 0
    const r = by.get(k) ?? { n: 0, d: 0 }; r.n++; r.d += d; by.set(k, r); tot += d
  }
  console.log(`DRY pass ${w.a}-${w.b} (${((w.b - w.a) / 60).toFixed(2)}s) total ${Math.round(tot)} dps ${Math.round(tot / ((w.b - w.a) / 60))}`)
  for (const [k, r] of [...by].sort((p, q) => q[1].d - p[1].d)) console.log(`DRY  ${k} x${r.n} ${Math.round(r.d)} (${(r.d / tot * 100).toFixed(1)}%)`)
  console.log('DRY actions ' + ls.filter((e) => e.event === 'action' && /^executed /.test(e.msg)).map((e) => `${e.frame - w.a}:${e.char_index}:${e.msg.slice(9)}`).join(' '))
  for (const e of ls) if (e.event === 'warning' || /blocked|lockout triggered|cooldown triggered|cannot|error/i.test(e.msg)) console.log(`DRY warn ${e.frame - w.a} ${e.char_index} ${e.msg}`)
  const g = env.GEN_GREP ? new RegExp(env.GEN_GREP) : undefined
  if (g) for (const e of ls) if (g.test(e.msg) || g.test(String(e.logs.abil ?? ''))) console.log(`DRY log ${e.frame - w.a} ${e.char_index} ${e.event} ${e.msg} ${JSON.stringify(e.logs).slice(0, +(env.GEN_LEN ?? 300))}`)
}

const want = (env.GEN_TEAMS ?? '').split(',').filter(Boolean)
describe.skipIf(!have || !want.length)('write the samples of the presets in teams.ts', () => {
  for (const s of TEAM_SPECS.filter((x) => want.includes('all') || want.includes(x.id))) {
    it(s.id, async () => {
      await load()
      // (a nuke: the script once from the fight's start, with full Energy, up to its last hit)
      const out = JSON.parse((globalThis as unknown as G).sample!(gcsimConfig(teamOf(s), expandScript(env.GEN_SCRIPT ?? s.script), s.once ? { duration: 30 } : { duration: 150, loop: true }), '1'))
      expect(out.error).toBeUndefined()
      const pass = s.once ? { a: 0, b: onceEnd(out) + 1 } : passWindow(out)
      expect(pass).toBeDefined()
      if (env.GEN_DRY) { dry(out, pass!); return }
      const raw = fixtureFromLogs(out, s.once
        ? `gcsim cc504297 + nukvah patches, seed 1, the ${s.id} preset's gear and script once from the start (frames 0-${pass!.b - 1})`
        : `gcsim cc504297 + nukvah patches, seed 1, the ${s.id} preset's gear and script looped, its second pass (frames ${pass!.a}-${pass!.b} moved to 0)`)
      const cut = windowFixture(raw, pass!.a, pass!.b)
      const fx = s.once ? { ...cut, len: undefined, once: true as const } : cut
      fs.writeFileSync(path.join(DIR, '../../src/core/presets/fixtures', `team-${s.id}.json`), JSON.stringify(fx))
    }, 120000)
  }
})
