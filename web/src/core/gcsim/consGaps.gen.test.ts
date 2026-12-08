/// <reference types="node" />
// GEN_CONS_GAPS=1 [CONS_SHARD=i/n] [CONS_ONLY=id,..]: where a preset's rotation misses a member's constellation (Max,
// 8 Dec 2026: «поставь метку, что созвездие не полностью реализуется, и предложи другой пресет»). A preset's rotation
// is one gcsim run at its sample's constellations; the page computes it for the team's own, so an effect that adds hits
// or changes the rotation does not reach it. For each member at each other constellation: gcsim's run of the same
// script at that constellation against this engine on the preset's sample (DPS, the page's headline). Writes
// .cache/cons-gaps-<i>.json per shard; GEN_CONS_GAPS=merge puts them into src/data/presetConsGaps.json (gaps of 2% and
// more; the presets checked replace their old entries, others stay). A new preset: GEN_CONS_GAPS=1 CONS_ONLY=<id>, then
// merge (consGaps.test.ts fails until every preset is checked). Needs public/gcsim (tools/build-gcsim.sh); a full run
// takes about 10 minutes on 3 shards.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { expandScript, gcsimConfig } from './config'
import { fixtureFromLogs, windowFixture } from './fixture'
import { PRESETS, PRESET_VARIANTS, type Preset } from '../presets'
import { onceEnd, passWindow } from './parse'
import { simulate } from '../engine/rotation'

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
const DIR = path.resolve(HERE, '../../../public/gcsim')
const CACHE = path.resolve(HERE, '../../../../.cache')
const OUT = path.resolve(HERE, '../../data/presetConsGaps.json')
type G = { sample?: (cfg: string, seed: string) => string; Go: new () => { importObject: WebAssembly.Imports; run: (i: WebAssembly.Instance) => void } }
const proc = (globalThis as unknown as { process: { env: Record<string, string>; stdout: { write: (s: string) => void } } }).process
const env = proc.env
const have = fs.existsSync(path.join(DIR, 'main.wasm.gz'))
/** a gap the page marks: the team's DPS this far from gcsim's run at that constellation */
const MIN_GAP = 0.02

type Gaps = Record<string, Record<string, Record<string, number>>>

describe.skipIf(!have || env.GEN_CONS_GAPS !== '1')('constellation gaps of every preset', () => {
  it('write', async () => {
    new Function(fs.readFileSync(path.join(DIR, 'wasm_exec.js'), 'utf8'))()
    const go = new (globalThis as unknown as G).Go()
    const { instance } = await WebAssembly.instantiate(zlib.gunzipSync(fs.readFileSync(path.join(DIR, 'main.wasm.gz'))), go.importObject)
    void go.run(instance)
    const [si, sn] = (env.CONS_SHARD ?? '0/1').split('/').map(Number)
    const only = env.CONS_ONLY?.split(',')
    const all: Preset[] = [...PRESETS, ...PRESET_VARIANTS].filter((p) => p.timeline && (!only || only.includes(p.id)))
    const out: Gaps = {}
    for (const p of all.filter((_, i) => i % sn === si)) {
      const t0 = p.team()
      for (let i = 0; i < t0.members.length; i++) {
        const key = t0.members[i].key
        // (a variant stands only from its own constellation up; the base at all, the player can switch back to it)
        const from = p.variantOf?.key === key ? p.variantOf.cons : 0
        for (let c = from; c <= 6; c++) {
          if (c === t0.members[i].constellation) continue
          const team = { ...t0, members: t0.members.map((m, j) => (j === i ? { ...m, constellation: c } : { ...m })) }
          // (a nuke: its script once from the fight's start, its damage over that window, as teamsGen.test.ts samples it)
          const once = !!p.timeline!.fixture.once
          const res = JSON.parse((globalThis as unknown as G).sample!(gcsimConfig(team, expandScript(p.timeline!.script), once ? { duration: 30 } : { duration: 120, loop: true }), '1'))
          expect(res.error).toBeUndefined()
          const pass = once ? { a: 0, b: onceEnd(res) + 1 } : passWindow(res)!
          const fx = windowFixture(fixtureFromLogs(res), pass.a, pass.b)
          const g = fx.hits.reduce((a, h) => a + h.avg, 0) + fx.trans.reduce((a, h) => a + h.avg, 0)
          const rot = p.rotation()
          const mine = simulate(team, rot).total
          const gap = once ? mine / g - 1 : mine / rot.duration / (g / ((pass.b - pass.a) / 60)) - 1
          proc.stdout.write(`GAP ${p.id} ${key} C${c} (sample C${t0.members[i].constellation}): ${(gap * 100).toFixed(1)}%\n`)
          if (Math.abs(gap) >= MIN_GAP) ((out[p.id] ??= {})[key] ??= {})[c] = Math.round(gap * 1000) / 1000
        }
      }
    }
    fs.mkdirSync(CACHE, { recursive: true })
    fs.writeFileSync(path.join(CACHE, `cons-gaps-${si}.json`), JSON.stringify({ checked: all.filter((_, i) => i % sn === si).map((p) => p.id), gaps: out }))
  }, 7200000)
})

describe.skipIf(env.GEN_CONS_GAPS !== 'merge')('constellation gaps: merge the shards', () => {
  it('merge', () => {
    const old = fs.existsSync(OUT) ? (JSON.parse(fs.readFileSync(OUT, 'utf8')) as { checked: string[]; gaps: Gaps }) : { checked: [], gaps: {} }
    const checked = new Set(old.checked), gaps: Gaps = { ...old.gaps }
    for (const f of fs.readdirSync(CACHE).filter((x) => /^cons-gaps-\d+\.json$/.test(x))) {
      const part = JSON.parse(fs.readFileSync(path.join(CACHE, f), 'utf8')) as { checked: string[]; gaps: Gaps }
      for (const id of part.checked) { checked.add(id); delete gaps[id] }
      Object.assign(gaps, part.gaps)
    }
    const ids = new Set([...PRESETS, ...PRESET_VARIANTS].map((p) => p.id))
    const sorted = Object.fromEntries(Object.keys(gaps).filter((k) => ids.has(k)).sort().map((k) => [k, gaps[k]]))
    fs.writeFileSync(OUT, JSON.stringify({
      note: 'written by GEN_CONS_GAPS (core/gcsim/consGaps.gen.test.ts): preset -> member -> constellation -> the team DPS the page shows against gcsim at that constellation, -0.2 = 20% short; gaps of 2% and more',
      checked: [...checked].filter((k) => ids.has(k)).sort(), gaps: sorted,
    }, null, 1) + '\n')
  })
})
