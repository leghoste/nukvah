/// <reference types="node" />
// The Vesna preset (Prydwen's premium team and rotation) against gcsim; GEN_VESNA=1 writes its sample
// (fixtures/gcsim-vesna.json: the looped script's second pass, as the KQM-gear samples of the other presets).
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { expandScript, gcsimConfig } from '../gcsim/config'
import { fixtureFromLogs, windowFixture } from '../gcsim/fixture'
import { passWindow } from '../gcsim/parse'
import { teamVesnaPremium, VESNA_SCRIPT } from '../verify/gcsimTeams'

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

describe.skipIf(!have || !env.GEN_VESNA)('write the Vesna preset sample', () => {
  it('vesna', async () => {
    await load()
    const out = JSON.parse((globalThis as unknown as G).sample!(gcsimConfig(teamVesnaPremium(), expandScript(VESNA_SCRIPT), { duration: 120, loop: true }), '1'))
    expect(out.error).toBeUndefined()
    const pass = passWindow(out)!
    const fx = windowFixture(fixtureFromLogs(out, `gcsim cc504297 + nukvah patches, seed 1, Prydwen's gear, the Vesna preset's script looped, its second pass (frames ${pass.a}-${pass.b} moved to 0)`), pass.a, pass.b)
    fs.writeFileSync(path.join(DIR, '../../src/core/presets/fixtures/gcsim-vesna.json'), JSON.stringify(fx))
  }, 60000)
})
