/// <reference types="node" />
// The site's gcsim export (team -> config, preset shorthand -> script) reproduces each preset's gcsim sample: the same
// build of gcsim (public/gcsim, tools/build-gcsim.sh) is run here under Node; skipped when it has not been built.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { TIMELINES } from '../presets/gcsim'
import { expandScript, gcsimConfig, GCSIM_LACKS } from './config'
import { PRESETS } from '../presets'
import { presetGear } from '../recs'
import { fixtureFromLogs, windowFixture } from './fixture'

const LOOP_S = 120
import { parseRun, passWindow } from './parse'
import { rotationFromGcsim } from '../presets/gcsim'
import { simulate } from '../engine/rotation'

const DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../../public/gcsim')
const have = fs.existsSync(path.join(DIR, 'main.wasm.gz'))
type G = { sample?: (cfg: string, seed: string) => string; Go: new () => { importObject: WebAssembly.Imports; run: (i: WebAssembly.Instance) => void } }

let loaded: Promise<void> | undefined
function load() {
  return (loaded ??= (async () => {
    // wasm_exec.js defines globalThis.Go
    new Function(fs.readFileSync(path.join(DIR, 'wasm_exec.js'), 'utf8'))()
    const g = globalThis as unknown as G
    const go = new g.Go()
    const { instance } = await WebAssembly.instantiate(zlib.gunzipSync(fs.readFileSync(path.join(DIR, 'main.wasm.gz'))), go.importObject)
    void go.run(instance)
  })())
}

describe.skipIf(!have)('gcsim export reproduces the presets', () => {
  for (const [name, tl] of Object.entries(TIMELINES)) {
    it(`${name}`, async () => {
      await load()
      const last = Math.max(...tl.fixture.hits.map((h) => h.f), ...tl.fixture.trans.map((h) => h.f))
      const want = tl.fixture.hits.reduce((a, h) => a + h.avg, 0) + tl.fixture.trans.reduce((a, h) => a + h.avg, 0)
      const cfg = gcsimConfig(tl.team(), expandScript(tl.sampleScript ?? tl.script), { duration: last / 60 + 0.5 })
      const seed = tl.fixture.note.match(/seed (\d+)/)?.[1] ?? '1'
      const out = JSON.parse((globalThis as unknown as G).sample!(cfg, seed)) as { error?: string; logs: { event: string; frame: number; logs: Record<string, number> }[] }
      expect(out.error).toBeUndefined()
      // expected damage per hit (calc events), reactions from their damage events
      let got = 0
      const calcAt = new Set<string>()
      const TR = /^(overload|electrocharged|superconduct|swirl|shatter|bloom|burgeon|hyperbloom|burning)|\(self damage\)/
      for (const e of out.logs) if (e.event === 'calc' && e.frame <= last && !TR.test((e.logs as unknown as { abil: string }).abil)) { got += e.logs.avg_crit_dmg_react || e.logs.avg_crit_dmg; calcAt.add(`${e.frame}|${(e.logs as unknown as { abil: string }).abil}`) }
      for (const e of out.logs) if (e.event === 'damage' && e.frame <= last && !/\(self damage\)/.test((e.logs as unknown as { abil: string }).abil) && !calcAt.has(`${e.frame}|${(e.logs as unknown as { abil: string }).abil}`)) got += e.logs.damage
      if (Math.abs(got / want - 1) > 0.02) {
        const by = new Map<string, number>()
        for (const e of out.logs) if ((e.event === 'calc' || e.event === 'damage') && e.frame <= last) { const k = e.event + ':' + (e.logs as unknown as { abil: string }).abil; by.set(k, (by.get(k) ?? 0) + (e.event === 'calc' ? (e.logs.avg_crit_dmg_react || e.logs.avg_crit_dmg) : e.logs.damage)) }
        const fx = new Map<string, number>()
        for (const h of tl.fixture.hits) fx.set(h.abil, (fx.get(h.abil) ?? 0) + h.avg)
        for (const h of tl.fixture.trans) fx.set('T:' + h.r, (fx.get('T:' + h.r) ?? 0) + h.avg)
        console.log('DIFF ' + name + ' ' + JSON.stringify([...by].map(([k, v]) => [k, Math.round(v)])) + ' FX ' + JSON.stringify([...fx].map(([k, v]) => [k, Math.round(v)])))
      }
      console.log(`${name}: gcsim now ${got.toFixed(0)} vs sample ${want.toFixed(0)} (${((got / want - 1) * 100).toFixed(2)}%)`)
      expect(Math.abs(got / want - 1)).toBeLessThan(0.02)
    }, 60000)
  }
})

describe.skipIf(!have)('this engine on a fresh gcsim run', () => {
  for (const [name, tl] of Object.entries(TIMELINES)) {
    it(`${name}: hits matched and computed like the preset`, async () => {
      await load()
      const last = Math.max(...tl.fixture.hits.map((h) => h.f), ...tl.fixture.trans.map((h) => h.f))
      const cfg = gcsimConfig(tl.team(), expandScript(tl.sampleScript ?? tl.script), { duration: last / 60 + 0.5 })
      const out = JSON.parse((globalThis as unknown as G).sample!(cfg, '1'))
      const fx = fixtureFromLogs(out)
      fx.hits = fx.hits.filter((h) => h.f <= last); fx.trans = fx.trans.filter((h) => h.f <= last)
      const chars = charTimed(tl.team())
      const r = rotationFromGcsim({ ...tl, fixture: fx, timed: (q) => ({ ...tl.timed?.(q), ...chars(q) }) })
      const team = tl.team()
      const mine = simulate(team, r.rotation).total, preset = simulate(team, rotationFromGcsim(tl).rotation).total
      ;(globalThis as unknown as { process: { stdout: { write: (s: string) => void } } }).process.stdout.write(`ENGINE ${name}: ${mine.toFixed(0)} vs preset ${preset.toFixed(0)} (${((mine / preset - 1) * 100).toFixed(2)}%), unmatched ${r.unmatched.length} ${r.unmatched.join(' ; ')}
`)
      // counters (HP, Fanfare, stacks...) come from this run's own logs, as in the browser
      expect(Math.abs(mine / preset - 1)).toBeLessThan(0.04)
    }, 60000)
  }
})

// BiS gear (weapon passives and set effects from GO sheets): a fresh gcsim run computed by this engine, with each
// gear effect on exactly the hits gcsim had its modifier on (gearMods.ts)
import { charTimed, gearTimed } from './gearMods'
import { specFor, withSpec } from './charSpecs'
const BIS: Record<string, [string, string, string, string, string]> = {
  Mavuika: ['AThousandBlazingSuns', 'ObsidianCodex', 'atk_', 'pyro_dmg_', 'critDMG_'],
  Citlali: ['StarcallersWatch', 'ScrollOfTheHeroOfCinderCity', 'eleMas', 'eleMas', 'eleMas'],
  Xilonen: ['PeakPatrolSong', 'ScrollOfTheHeroOfCinderCity', 'def_', 'def_', 'critRate_'],
  Bennett: ['AquilaFavonia', 'NoblesseOblige', 'enerRech_', 'hp_', 'heal_'],
  Neuvillette: ['TomeOfTheEternalFlow', 'MarechausseeHunter', 'hp_', 'hydro_dmg_', 'critDMG_'],
  Furina: ['SplendorOfTranquilWaters', 'GoldenTroupe', 'hp_', 'hp_', 'critRate_'],
  KaedeharaKazuha: ['FreedomSworn', 'ViridescentVenerer', 'eleMas', 'eleMas', 'eleMas'],
  Yelan: ['AquaSimulacra', 'EmblemOfSeveredFate', 'hp_', 'hydro_dmg_', 'critRate_'],
}
describe.skipIf(!have)('gear effects per hit from a gcsim run (BiS)', () => {
  for (const name of ['mavuika', 'hydro'] as const) {
    it(`${name}: this engine within 2% of gcsim`, async () => {
      await load()
      const tl = TIMELINES[name]
      const t0 = tl.team()
      const team = { ...t0, members: t0.members.map((m) => { const b = BIS[m.key]; return { ...m, weapon: { ...m.weapon, key: b[0] }, artifacts: { ...m.artifacts, sets: { [b[1]]: 4 }, sands: b[2], goblet: b[3], circlet: b[4] } } }) }
      const last = Math.max(...tl.fixture.hits.map((h) => h.f))
      const out = JSON.parse((globalThis as unknown as G).sample!(gcsimConfig(team, expandScript(tl.script), { duration: last / 60 + 0.5 }), '1'))
      const fx = fixtureFromLogs(out)
      fx.hits = fx.hits.filter((h) => h.f <= last); fx.trans = fx.trans.filter((h) => h.f <= last)
      const gcsim = fx.hits.reduce((a, h) => a + h.avg, 0) + fx.trans.reduce((a, h) => a + h.avg, 0)
      const gear = gearTimed(team)
      const r = rotationFromGcsim({ ...tl, team: () => team, fixture: fx, timed: (q) => ({ ...tl.timed?.(q), ...gear(q) }) })
      const mine = simulate(team, r.rotation).total
      ;(globalThis as unknown as { process: { stdout: { write: (s: string) => void } } }).process.stdout.write(`BIS ${name}: ${mine.toFixed(0)} vs gcsim ${gcsim.toFixed(0)} (${((mine / gcsim - 1) * 100).toFixed(2)}%), unmatched ${r.unmatched.length} ${r.unmatched.slice(0, 3).join(' ; ')}\n`)
      expect(Math.abs(mine / gcsim - 1)).toBeLessThan(0.02)
    }, 60000)
  }
})

// any team: the per-character mapping (charSpecs.ts) instead of the preset's own, on the presets' teams
describe.skipIf(!have)('per-character status mapping on fresh runs', () => {
  for (const [name, tl] of Object.entries(TIMELINES)) {
    it(`${name}: within 2% of gcsim`, async () => {
      await load()
      const team = tl.team()
      const out = JSON.parse((globalThis as unknown as G).sample!(gcsimConfig(team, expandScript(tl.script), { duration: 40 }), '1'))
      const fx = fixtureFromLogs(out)
      const all = fx.hits.reduce((a, h) => a + h.avg, 0) + fx.trans.reduce((a, h) => a + h.avg, 0)
      const sp = specFor(team), gear = gearTimed(team), chars = charTimed(team)
      const r = rotationFromGcsim({ fixture: fx, team: () => team, conds: {}, script: '', ...sp, timed: (q) => ({ ...sp.timed!(q), ...gear(q), ...chars(q) }) })
      const sim = simulate(team, r.rotation)
      const out2 = (globalThis as unknown as { process: { stdout: { write: (s: string) => void }; env: Record<string, string> } }).process
      out2.stdout.write(`MAP ${name}: ${((sim.total / all - 1) * 100).toFixed(2)}%\n`)
      if (out2.env.DBG === name) {
        out2.stdout.write('GC ' + JSON.stringify(fx.hits.filter((h) => h.c === 0).map((h) => [h.f, h.abil.slice(0, 18), Math.round(h.avg)])) + '\n')
        out2.stdout.write('ME ' + JSON.stringify(sim.events.filter((e) => e.member === 0).map((e) => [Math.round(e.t * 60), e.label.slice(0, 18), Math.round(e.dmg)])) + '\n')
      }
      // largest gap: hyperbloom −1.2% (gcsim refreshes Nahida's A4 every 0.5 s)
      expect(Math.abs(sim.total / all - 1)).toBeLessThan(0.02)
    }, 60000)
  }
})

// the presets as the site shows them (KQM guides' gear): a fresh gcsim run of the preset's script with that gear
describe.skipIf(!have)('presets with the KQM gear on fresh runs', () => {
  for (const p of PRESETS.filter((x) => x.timeline)) {
    it(`${p.id}: within 3% of gcsim`, async () => {
      await load()
      const team = p.team(), tl = p.timeline!
      // as the site's gcsim panel: one pass of the looped script, with the preset's own status mapping
      const out = JSON.parse((globalThis as unknown as G).sample!(gcsimConfig(team, expandScript(tl.script), { duration: LOOP_S, loop: true }), '1'))
      const pass = passWindow(out)!
      const fx = windowFixture(fixtureFromLogs(out), pass.a, pass.b)
      const all = fx.hits.reduce((a, h) => a + h.avg, 0) + fx.trans.reduce((a, h) => a + h.avg, 0)
      const gear = gearTimed(team), chars = charTimed(team)
      const r = rotationFromGcsim({ ...tl, team: () => team, fixture: fx, timed: (q) => ({ ...tl.timed?.(q), ...gear(q), ...chars(q) }) })
      const sim = simulate(team, r.rotation)
      const lacks = team.members.filter((m) => GCSIM_LACKS.has(m.weapon.key)).map((m) => m.weapon.key)
      ;(globalThis as unknown as { process: { stdout: { write: (s: string) => void } } }).process.stdout.write(`KQM ${p.id}: ${(all / 1e3).toFixed(1)}k gcsim, ${((sim.total / all - 1) * 100).toFixed(2)}%${lacks.length ? ` (gcsim lacks ${lacks.join(', ')})` : ''} | ${team.members.map((m) => `${m.key}:${m.weapon.key}/${Object.keys(m.artifacts.sets)[0] ?? '-'}`).join(' ')}\n`)
      const out3 = (globalThis as unknown as { process: { stdout: { write: (s: string) => void }; env: Record<string, string> } }).process
      const per = team.members.map((m, i) => { const g = fx.hits.filter((h) => h.c === i).reduce((a, h) => a + h.avg, 0) + fx.trans.filter((h) => h.c === i).reduce((a, h) => a + h.avg, 0); return `${m.key} ${(g / 1e3).toFixed(0)}k ${g ? ((sim.byMember[i] / g - 1) * 100).toFixed(1) : '-'}%` })
      out3.stdout.write(`   per member: ${per.join(', ')}${r.unmatched.length ? ` | unmatched ${r.unmatched.length}: ${r.unmatched.slice(0, 3).join(' ; ')}` : ''}\n`)
      // DBGM=<preset>:<modifier part> prints the values gcsim logged for those modifiers
      const DBGM = out3.env.DBGM
      if (DBGM && p.id.startsWith(DBGM.split(':')[0])) {
        const seen = new Map<string, string>()
        for (const h of fx.hits) for (const [k, v] of Object.entries(h.modStats ?? {})) if (k.includes(DBGM.split(':')[1])) seen.set(k + JSON.stringify(v), `${h.c} ${k} ${JSON.stringify(v)}`)
        out3.stdout.write(`   DBGM ${[...seen.values()].slice(0, 12).join(' || ')}\n`)
      }
      if (!lacks.length) expect(Math.abs(sim.total / all - 1)).toBeLessThan(0.03)
    }, 60000)
  }
})

// GEN_KQM=1: the presets' samples with the KQM gear (fixtures/kqm-<name>.json), from a fresh gcsim run of the script
describe.skipIf(!have || !(globalThis as unknown as { process: { env: Record<string, string> } }).process.env.GEN_KQM)('write the KQM-gear samples', () => {
  for (const [name, tl] of Object.entries(TIMELINES)) {
    it(name, async () => {
      await load()
      const team = { ...tl.team(), members: tl.team().members.map(presetGear(name)) }
      // one pass of the looped script in steady state (up to where the rotation restarts, Max's choice of 1 Dec 2026)
      const out = JSON.parse((globalThis as unknown as G).sample!(gcsimConfig(team, expandScript(tl.script), { duration: LOOP_S, loop: true }), '1'))
      const pass = passWindow(out)!
      const fx = windowFixture(fixtureFromLogs(out, `gcsim cc504297, seed 1, KQM guides' gear (withRecGear), script of the ${name} preset looped, its second pass (frames ${pass.a}-${pass.b} moved to 0)`), pass.a, pass.b)
      const slim = { ...fx, hits: fx.hits.map((h) => ({ ...h, mods: h.mods?.filter((k) => !k.startsWith('pre:') && !k.startsWith('res:') || true) })) }
      fs.writeFileSync(path.join(DIR, '../../src/core/presets/fixtures', `kqm-${name}.json`), JSON.stringify(slim))
    }, 60000)
  }
})

// GEN_REF=mavuika,hutao: the presets' reference samples with the test gear (fixtures/gcsim-<name>.json), from a fresh
// single pass of the script (for a preset whose script changed)
describe.skipIf(!have || !(globalThis as unknown as { process: { env: Record<string, string> } }).process.env.GEN_REF)('write the reference samples', () => {
  for (const name of ((globalThis as unknown as { process: { env: Record<string, string> } }).process.env.GEN_REF ?? '').split(',').filter(Boolean)) {
    it(name, async () => {
      await load()
      const tl = TIMELINES[name as keyof typeof TIMELINES], team = tl.team()
      const out = JSON.parse((globalThis as unknown as G).sample!(gcsimConfig(team, expandScript(tl.script), { duration: 40 }), '1'))
      expect(out.error).toBeUndefined()
      const fx = fixtureFromLogs(out, `gcsim cc504297, seed 1, the test gear of the ${name} preset, one pass of its script: ${tl.script}`)
      fs.writeFileSync(path.join(DIR, '../../src/core/presets/fixtures', `gcsim-${name}.json`), JSON.stringify(fx))
    }, 60000)
  }
})

// several enemies: gcsim's run hits each; this engine counts every logged hit
describe.skipIf(!have)('several enemies on a fresh run', () => {
  for (const id of ['neuvillette-hydro', 'raiden-national']) {
    it(`${id}: 3 enemies, this engine within 3% of gcsim and above one enemy`, async () => {
      await load()
      const p = PRESETS.find((x) => x.id === id)!, tl = p.timeline!
      const run = (count: number) => {
        const team = { ...p.team(), enemy: { ...p.team().enemy, count } }
        const out = JSON.parse((globalThis as unknown as G).sample!(gcsimConfig(team, expandScript(tl.script), { duration: 40 }), '1'))
        const fx = fixtureFromLogs(out)
        const all = fx.hits.reduce((a, h) => a + h.avg, 0) + fx.trans.reduce((a, h) => a + h.avg, 0)
        const sp = specFor(team), gear = gearTimed(team), chars = charTimed(team)
        const r = rotationFromGcsim({ fixture: fx, team: () => team, conds: {}, script: '', ...sp, timed: (q) => ({ ...sp.timed!(q), ...gear(q), ...chars(q) }) })
        return { all, mine: simulate(team, r.rotation).total }
      }
      const one = run(1), three = run(3)
      ;(globalThis as unknown as { process: { stdout: { write: (s: string) => void } } }).process.stdout.write(`MULTI ${id}: 1 enemy ${(one.all / 1e3).toFixed(0)}k, 3 enemies ${(three.all / 1e3).toFixed(0)}k gcsim / ${(three.mine / 1e3).toFixed(0)}k here (${((three.mine / three.all - 1) * 100).toFixed(2)}%)\n`)
      expect(three.all).toBeGreaterThan(one.all * 1.2)
      expect(Math.abs(three.mine / three.all - 1)).toBeLessThan(0.03)
    }, 60000)
  }
})

// GEN_CONS=1: team damage of each preset with one member at C0..C6 (others as in the preset), for the Atlas'
// constellation breakpoints (tools/kqm-recs/cons-sim.json)
describe.skipIf(!have || !(globalThis as unknown as { process: { env: Record<string, string> } }).process.env.GEN_CONS)('write constellation gains', () => {
  it('all presets', async () => {
    await load()
    const out: Record<string, { preset: string; total: number[] }[]> = {}
    for (const p of PRESETS.filter((x) => x.timeline)) {
      const tl = p.timeline!
      const base = p.team()
      base.members.forEach((m, i) => {
        const total: number[] = []
        for (let c = 0; c <= 6; c++) {
          const team = { ...base, members: base.members.map((x, j) => (j === i ? { ...x, constellation: c } : { ...x })) }
          const s = JSON.parse((globalThis as unknown as G).sample!(gcsimConfig(team, expandScript(tl.script), { duration: 40 }), '1'))
          total.push(s.error ? NaN : parseRun(s, team.members.length, 40).sim.total)
        }
        ;(out[m.key] ??= []).push({ preset: p.id, total })
      })
    }
    fs.writeFileSync(path.join(DIR, '../../../tools/kqm-recs/cons-sim.json'), JSON.stringify(out, null, 0))
  }, 600000)
})

// Skirk C2 (ATK +70% after Havoc: Extinction) and C1 (Far to Fall blades), Escoffier C1, on the preset's team:
// Max's report of 1 Dec 2026 (gcsim Skirk 1.80M, this engine 1.41M on the same run before the fix)
describe.skipIf(!have)('constellations on a fresh run', () => {
  it('skirk-freeze with Skirk C2, Escoffier C1: within 2% of gcsim, Skirk within 2%', async () => {
    await load()
    const p = PRESETS.find((x) => x.id === 'skirk-freeze')!, tl = p.timeline!
    const t0 = p.team()
    const team = { ...t0, members: t0.members.map((m) => ({ ...m, constellation: ({ Skirk: 2, Escoffier: 1 } as Record<string, number>)[m.key] ?? m.constellation })) }
    const s = JSON.parse((globalThis as unknown as G).sample!(gcsimConfig(team, expandScript(tl.script), { duration: LOOP_S, loop: true }), '1'))
    const run = parseRun(s, team.members.length, LOOP_S)
    const fx = windowFixture(fixtureFromLogs(s), run.startFrame, run.endFrame)
    const gear = gearTimed(team), chars = charTimed(team)
    const base = { ...tl, team: () => team, fixture: fx }
    const r = rotationFromGcsim({ ...base, timed: (q) => ({ ...base.timed?.(q), ...gear(q), ...chars(q) }) })
    const sim = simulate(team, r.rotation)
    expect(r.unmatched.filter((u) => u.startsWith('Skirk'))).toEqual([])
    // one pass in steady state: 2.93M gcsim, 2.93M here (Skirk exact)
    expect(Math.abs(sim.byMember[0] / run.sim.byMember[0] - 1)).toBeLessThan(0.01)
    expect(Math.abs(sim.total / run.sim.total - 1)).toBeLessThan(0.01)
  }, 60000)
  // Citlali C1 Stellar Blades: only the hits gcsim spent a blade on (10 per Skill, on-field character only)
  it('mavuika-natlan with Mavuika C2, Citlali C2: Mavuika within 1% of gcsim', async () => {
    await load()
    const p = PRESETS.find((x) => x.id === 'mavuika-natlan')!, tl = p.timeline!
    const t0 = p.team()
    const team = { ...t0, members: t0.members.map((m) => ({ ...m, constellation: ({ Mavuika: 2, Citlali: 2 } as Record<string, number>)[m.key] ?? m.constellation })) }
    const s = JSON.parse((globalThis as unknown as G).sample!(gcsimConfig(team, expandScript(tl.script), { duration: LOOP_S, loop: true }), '1'))
    const run = parseRun(s, team.members.length, LOOP_S)
    const fx = windowFixture(fixtureFromLogs(s), run.startFrame, run.endFrame)
    const gear = gearTimed(team), chars = charTimed(team)
    const base = { ...tl, team: () => team, fixture: fx }
    const r = rotationFromGcsim({ ...base, timed: (q) => ({ ...base.timed?.(q), ...gear(q), ...chars(q) }) })
    const sim = simulate(team, r.rotation)
    expect(Math.abs(sim.byMember[0] / run.sim.byMember[0] - 1)).toBeLessThan(0.01)
    expect(Math.abs(sim.total / run.sim.total - 1)).toBeLessThan(0.01)
  }, 60000)
})

// Reactions: what the rotation holds (amplified and catalyzed hits, transformative and Lunar reactions) against a
// count taken straight from gcsim's damage log of the same pass, per character and kind. A reaction lost or doubled
// between the log and the rotation fails here (Max, 1 Dec 2026: "no second Mavuika").
import { reactionCounts } from '../engine/rotation'
describe.skipIf(!have)('reaction counts of every preset equal gcsim’s log', () => {
  const NAME: Record<string, string> = { overload: 'overloaded', shatter: 'shattered' }
  for (const p of PRESETS.filter((x) => x.timeline)) {
    it(p.id, async () => {
      await load()
      const team = p.team(), tl = p.timeline!
      const out = JSON.parse((globalThis as unknown as G).sample!(gcsimConfig(team, expandScript(tl.script), { duration: LOOP_S, loop: true }), '1'))
      const pass = passWindow(out)!
      const raw: Record<number, Record<string, number>> = {}
      const add = (c: number, k: string) => { (raw[c] ??= {})[k] = (raw[c][k] ?? 0) + 1 }
      for (const e of out.logs as { event: string; frame: number; char_index: number; logs: Record<string, unknown> }[]) {
        if (e.event !== 'damage' || e.char_index < 0 || e.frame < pass.a || e.frame >= pass.b) continue
        const abil = String(e.logs.abil).toLowerCase()
        if (abil.includes('(self damage)') || !(e.logs.damage as number)) continue
        const amp = String(e.logs.amp || e.logs.cata || '')
        if (amp) add(e.char_index, amp)
        const m = abil.match(/^(overload|electrocharged|superconduct|swirl|shatter|bloom|burgeon|hyperbloom|burning|lunarcharged|lunarbloom|lunarcrystallize)(ed)?(-\w+)?( \(aoe\))?$/)
        if (m) add(e.char_index, NAME[m[1]] ?? m[1])
        if (abil === 'stellar swirl') add(e.char_index, 'stellarswirl')
        if (abil === 'stellar swirl detonation') add(e.char_index, 'stellardetonation')
      }
      const fx = windowFixture(fixtureFromLogs(out), pass.a, pass.b)
      const gear = gearTimed(team), chars = charTimed(team)
      const r = rotationFromGcsim({ ...tl, team: () => team, fixture: fx, timed: (q) => ({ ...tl.timed?.(q), ...gear(q), ...chars(q) }) })
      const mine = reactionCounts({ ...r.rotation, marks: [] })
      const fmt = (x: Record<number, Record<string, number>>) => team.members.map((m, i) => `${m.key} ${Object.entries(x[i] ?? {}).sort().map(([k, n]) => `${k}×${n}`).join(' ') || '-'}`).join(' | ')
      const marks = reactionCounts({ ...r.rotation, events: [] })
      ;(globalThis as unknown as { process: { stdout: { write: (s: string) => void } } }).process.stdout.write(`REACT ${p.id}: ${fmt(mine)}${Object.keys(marks).length ? ` || no-damage: ${fmt(marks)}` : ''} || auras ${r.rotation.auras?.length ?? 0}\n`)
      expect(fmt(mine)).toBe(fmt(raw))
      expect(r.rotation.auras?.length).toBeGreaterThan(0)
    }, 60000)
  }
})

// CONS_CHECK=1 [CONS_SHARD=i/n] [CONS_OUT=file]: every preset with one member at C0..C6 (the others as in the preset):
// gcsim's pass against this engine on the same run, for the team and for that member
describe.skipIf(!have || !(globalThis as unknown as { process: { env: Record<string, string> } }).process.env.CONS_CHECK)('constellations of every preset member against gcsim', () => {
  const env = (globalThis as unknown as { process: { env: Record<string, string>; stdout: { write: (s: string) => void } } }).process
  const [si, sn] = (env.env.CONS_SHARD ?? '0/1').split('/').map(Number)
  const list = PRESETS.filter((x) => x.timeline).filter((_, i) => i % sn === si)
  const rows: unknown[] = []
  for (const p of list) {
    it(p.id, async () => {
      await load()
      const tl = p.timeline!, t0 = p.team()
      for (let i = 0; i < t0.members.length; i++) for (let c = 0; c <= 6; c++) {
        if (c === t0.members[i].constellation && i > 0) continue
        if (env.env.CONS_ONLY && !env.env.CONS_ONLY.split(',').includes(String(c))) continue
        const hand = env.env.CONS_SPEC === '2' ? withSpec(tl, { ...t0, members: t0.members.map((m, j) => (j === i ? { ...m, constellation: c } : { ...m })) }) : tl
        const team = { ...t0, members: t0.members.map((m, j) => (j === i ? { ...m, constellation: c } : { ...m })) }
        const row: Record<string, unknown> = { preset: p.id, member: team.members[i].key, c }
        try {
          const out = JSON.parse((globalThis as unknown as G).sample!(gcsimConfig(team, expandScript(tl.script), { duration: LOOP_S, loop: true }), '1'))
          if (out.error) throw new Error(String(out.error))
          const pass = passWindow(out)!
          const fx = windowFixture(fixtureFromLogs(out), pass.a, pass.b)
          const of = (k: number) => fx.hits.filter((h) => h.c === k).reduce((a, h) => a + h.avg, 0) + fx.trans.filter((h) => h.c === k).reduce((a, h) => a + h.avg, 0)
          const all = team.members.reduce((a, _, k) => a + of(k), 0)
          const gear = gearTimed(team), chars = charTimed(team)
          const sp = specFor(team)
          const r = env.env.CONS_SPEC === '1'
            ? rotationFromGcsim({ fixture: fx, team: () => team, conds: {}, script: '', ...sp, timed: (q) => ({ ...sp.timed!(q), ...gear(q), ...chars(q) }) })
            : rotationFromGcsim({ ...hand, team: () => team, fixture: fx, timed: (q) => ({ ...hand.timed?.(q), ...gear(q), ...chars(q) }) })
          const sim = simulate(team, r.rotation)
          Object.assign(row, { len: pass.b - pass.a, g: all, e: sim.total, gm: of(i), em: sim.byMember[i], gBy: team.members.map((_, k) => of(k)), eBy: sim.byMember, unmatched: r.unmatched.slice(0, 6) })
          env.stdout.write(`CONS ${p.id} ${team.members[i].key} C${c}: ${(all / 1e3).toFixed(0)}k team ${((sim.total / all - 1) * 100).toFixed(2)}%, own ${of(i) ? ((sim.byMember[i] / of(i) - 1) * 100).toFixed(2) : '-'}%${r.unmatched.length ? ` unmatched ${r.unmatched.length}` : ''}\n`)
        } catch (e) { row.error = String(e).slice(0, 200); env.stdout.write(`CONS ${p.id} ${team.members[i].key} C${c}: ERROR ${row.error}\n`) }
        rows.push(row)
        if (env.env.CONS_OUT) fs.writeFileSync(env.env.CONS_OUT, JSON.stringify(rows))
      }
    }, 1800000)
  }
})
