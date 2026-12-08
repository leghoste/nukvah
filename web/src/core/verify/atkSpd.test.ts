/// <reference types="node" />
// ATK SPD against gcsim (cc50429, the site's build). gcsim's formula (internal/frames/frames.go AtkSpdAdjust), then
// presets whose Normal Attacks get another ATK SPD than the sample's (other gear, an edited list): the action starts
// this engine gives them against a fresh gcsim run of the same script with that gear, one pass of the loop as the
// samples are made (gcsimRun.test.ts GEN_KQM).
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { atkSpdFrames, spedFrames, spedUp } from '../engine/atkSpd'
import { computeTeamStats } from '../engine/aggregate'
import { gearUptimes } from '../gear/uptime'
import { PRESETS } from '../presets'
import { presetUnits } from '../presets/edit'
import { loadFixture, type GcsimTimeline } from '../presets/gcsim'
import { expandScript, gcsimConfig } from '../gcsim/config'
import { fixtureFromLogs, windowFixture } from '../gcsim/fixture'
import { passWindow } from '../gcsim/parse'
import { rotationOf, speedOf, toCtx } from '../../app/calc'
import type { TeamState } from '../../app/state'
import type { MemberInput, TeamCtx } from '../engine/types'

const out = (s: string) => (globalThis as unknown as { process: { stdout: { write: (s: string) => void } } }).process.stdout.write(s + String.fromCharCode(10))

describe('ATK SPD as gcsim applies it', () => {
  it('the first 10% in full, the rest at half, 60% at most, whole frames dropped', () => {
    // f - int(min(s, 0.1 + (s - 0.1) / 2) * f)
    expect(atkSpdFrames(34, 0)).toBe(34)
    expect(atkSpdFrames(34, 0.1)).toBe(31)
    expect(atkSpdFrames(34, 0.12)).toBe(31) // 34 - int(0.11 * 34)
    expect(atkSpdFrames(105, 0.12)).toBe(94)
    expect(atkSpdFrames(100, 0.6)).toBe(65)
    expect(atkSpdFrames(100, 0.9)).toBe(65)
    expect(atkSpdFrames(100, 0.05)).toBe(95)
    // (a hitmark cancel gains nothing: the next action still waits for the hitmark)
    expect(spedFrames(30, 0.3, 30)).toBe(30)
    expect(spedFrames(56, 0.3, 42)).toBe(45)
  })
  it('Normal Attacks of everyone but Varesa, Charged Attacks of Itto, Noelle, Wanderer and Ifa', () => {
    expect(spedUp('Eula', 'attack:3')).toBe(true)
    expect(spedUp('Varesa', 'attack')).toBe(false)
    expect(spedUp('Eula', 'charge')).toBe(false)
    expect(spedUp('Noelle', 'charge')).toBe(true)
    expect(spedUp('Eula', 'skill')).toBe(false)
  })
  it('the stat: gear (Song of Broken Pines, Skyward Spine) and kits (Chongyun A1, Mika, Razor)', () => {
    const p = PRESETS.find((x) => x.id === 'eula-physical')!
    const t = p.team()
    const spd = (team: TeamCtx, i: number) => computeTeamStats({ ...team, active: i }).total[i].atkSPD_ ?? 0
    const pines = (on: boolean): TeamCtx => ({ ...t, conds: { ...t.conds, [`Eula.SongOfBrokenPines.RebelsBannerHymn`]: on ? 'on' : false } })
    expect(spd(pines(true), 0)).toBeCloseTo(0.12, 6)
    expect(spd(pines(false), 0)).toBe(0)
    // (a weapon without ATK SPD unless given: the preset's Song of Broken Pines would lend its 12% to the whole party)
    const m = (key: string, extra: Partial<MemberInput> = {}): MemberInput => ({ ...t.members[0], key, constellation: 0, talents: { auto: 9, skill: 9, burst: 9 }, weapon: { key: 'WolfsGravestone', level: 90, refinement: 1 }, ...extra })
    const team = (members: MemberInput[]): TeamCtx => ({ ...t, members, conds: {} })
    // Skyward Spine: 12% always
    expect(spd(team([m('Xiao', { weapon: { key: 'SkywardSpine', level: 90, refinement: 1 } })]), 0)).toBeCloseTo(0.12, 6)
    // Chongyun's field: his sword, claymore and polearm teammates only
    expect(spd(team([m('Eula'), m('Chongyun')]), 0)).toBeCloseTo(0.08, 6)
    expect(spd(team([m('Ganyu'), m('Chongyun')]), 0)).toBe(0)
    // Mika's Soulwind at Skill level 9: 21%; Razor's Burst at level 9: 39%
    expect(spd(team([m('Eula'), m('Mika')]), 0)).toBeCloseTo(0.21, 6)
    expect(spd(team([m('Razor')]), 0)).toBeCloseTo(0.39, 6)
  })
})

describe('effects started by a kind of hit take their uptime from the rotation’s hits of that kind', () => {
  // (GO's sheets give "After hitting an opponent with a Charged Attack" the generic trigger: it used to keep its default,
  // on, so Wanderer's card read 20% ATK SPD with Desert Pavilion Chronicle in a rotation without Charged Attacks)
  it('Desert Pavilion Chronicle on Wanderer: off without Charged Attacks; Tenacity of the Millelith by Skill hits', () => {
    const p = PRESETS.find((x) => x.id === 'wanderer-faruzan')!
    const up = gearUptimes(p.team(), p.rotation(), p.units?.())
    expect(up['Wanderer.DesertPavilionChronicle.set4']).toBe(false)
    const z = PRESETS.find((x) => x.id === 'hutao-vape')!
    const t = gearUptimes(z.team(), z.rotation(), z.units?.())['Zhongli.TenacityOfTheMillelith.skill'] as number
    expect(t).toBeGreaterThan(0.5)
    expect(t).toBeLessThan(1)
    const i = p.team().members.findIndex((m) => m.key === 'Wanderer')
    const t0 = p.team()
    expect(computeTeamStats({ ...t0, active: i, conds: { ...t0.conds, ...up } }).total[i].atkSPD_).toBeCloseTo(0.1, 6)
  })
})

describe('ATK SPD: presets with their own gear keep gcsim’s timing', () => {
  // (the calculator's defaults: each buff's average over the sample, the gear's uptimes; the hits' own conditions win)
  for (const p of PRESETS.filter((x) => x.units)) it(p.id, () => {
    const t0 = p.team()
    const t: TeamState = { name: '', members: t0.members, conds: {}, enemy: t0.enemy }
    const r = rotationOf(t, toCtx(t), 'en')
    expect(r?.edited).toBeUndefined()
  })
})

const DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../../public/gcsim')
type G = { sample?: (cfg: string, seed: string) => string; Go: new () => { importObject: WebAssembly.Imports; run: (i: WebAssembly.Instance) => void } }
const have = fs.existsSync(path.join(DIR, 'main.wasm.gz'))
let loaded: Promise<void> | undefined
const load = () => (loaded ??= (async () => {
  new Function(fs.readFileSync(path.join(DIR, 'wasm_exec.js'), 'utf8'))()
  const g = globalThis as unknown as G
  const go = new g.Go()
  const { instance } = await WebAssembly.instantiate(zlib.gunzipSync(fs.readFileSync(path.join(DIR, 'main.wasm.gz'))), go.importObject)
  void go.run(instance)
})())

/** gcsim's run of the preset's script with this team: the action starts of one pass of the loop (as the samples)
 * and the pass's length */
function gcsimRun(tl: GcsimTimeline, team: TeamCtx): { starts: number[]; len: number } {
  const res = JSON.parse((globalThis as unknown as G).sample!(gcsimConfig(team, expandScript(tl.script), { duration: 120, loop: true }), '1'))
  const pass = passWindow(res)!
  const fx = windowFixture(fixtureFromLogs(res), pass.a, pass.b)
  return { starts: presetUnits({ ...tl, fixture: loadFixture(fx), team: () => team }).map((u) => u.f), len: pass.b - pass.a }
}

// Each case: the sample's ATK SPD against the player's gear. gcsim may wait at another point of the loop than the
// engine does, so the starts are compared from action `from` on, and the pass's length apart. `tol`: frames the engine
// may differ by, and why.
const CASES: { name: string; preset: string; change: (m: MemberInput) => MemberInput; from: number; tol: number }[] = [
  // Tulaytullah's Remembrance's 10% (gcsim gives it in the Normal Attack state only, so not to the string's first
  // attack after the Skill as the game does: 3 frames there); Lost Prayer has none. The loop waits for energy before
  // the Burst: the pass keeps its length
  { name: 'Wanderer: Lost Prayer instead of Tulaytullah’s Remembrance', preset: 'wanderer-faruzan', change: (m) => (m.key === 'Wanderer' ? { ...m, weapon: { ...m.weapon, key: 'LostPrayerToTheSacredWinds', refinement: 1 } } : m), from: 0, tol: 3 },
  // no ATK SPD in the sample: Skyward Spine's 12% on Hu Tao's N1 before each Charged Attack, 2 frames each; the loop
  // waits for Xingqiu's Skill
  { name: 'Hu Tao: Skyward Spine', preset: 'hutao-vape', change: (m) => (m.key === 'HuTao' ? { ...m, weapon: { ...m.weapon, key: 'SkywardSpine', refinement: 1 } } : m), from: 0, tol: 0 },
  // Yoimiya's long strings with Compound Bow R5: gcsim builds its stacks up hit by hit from the first string, the
  // engine has its stack count (4 by default) all along, as for its ATK: the first string 9 frames shorter. The sample
  // never waits; gcsim's faster loop then waits for Yelan's energy (31 frames before her Burst) and keeps its length,
  // the engine's only for the cooldowns (18 s), 11 frames shorter
  { name: 'Yoimiya: Compound Bow R5', preset: 'yoimiya-yunjin', change: (m) => (m.key === 'Yoimiya' ? { ...m, weapon: { ...m.weapon, key: 'CompoundBow', refinement: 5 } } : m), from: 5, tol: 11 },
  // Song of Broken Pines' Banner-Hymn: the last string had it in the sample, 17 frames longer without. gcsim's Burst
  // waited for energy (92 frames) and takes it there, as the engine; gcsim's next Burst comes 13 frames sooner still
  // (energy, which the engine does not follow)
  { name: 'Eula: Wolf’s Gravestone instead of Song of Broken Pines', preset: 'eula-physical', change: (m) => (m.key === 'Eula' ? { ...m, weapon: { ...m.weapon, key: 'WolfsGravestone', refinement: 1 } } : m), from: 6, tol: 13 },
]

describe.skipIf(!have)('ATK SPD: a preset with other gear against gcsim', () => {
  for (const c of CASES) {
    it(c.name, async () => {
      await load()
      const p = PRESETS.find((x) => x.id === c.preset)!
      const tl = p.timeline!
      const t0 = p.team()
      const team: TeamCtx = { ...t0, members: t0.members.map(c.change) }
      const want = gcsimRun(tl, team)
      const units = p.units!()
      const before = units.map((u) => u.f)
      const r = p.retime!(speedOf(p, team))
      const mine = r?.starts ?? before
      const len = r ? Math.round(r.rotation.duration * 60) : tl.fixture.len!
      const rel = (xs: number[]) => xs.slice(c.from).map((x) => x - xs[c.from])
      const drift = (xs: number[]) => Math.max(...rel(xs).map((x, i) => Math.abs(x - rel(want.starts)[i])))
      if ((globalThis as unknown as { process: { env: Record<string, string> } }).process.env.SPD_DBG) units.forEach((u, i) => out(`  ${i} ${t0.members[u.member].key} ${u.a} steps=${u.steps?.length ?? 0}: sample ${before[i]} gcsim ${want.starts[i]} mine ${mine[i]} (gap s ${i ? before[i] - before[i - 1] : 0} g ${i ? want.starts[i] - want.starts[i - 1] : 0} m ${i ? mine[i] - mine[i - 1] : 0})`))
      out(`ATKSPD ${c.name}: pass gcsim ${want.len} f, sample ${tl.fixture.len} f, retimed ${len} f; drift from action ${c.from}: sample ${drift(before)} f, retimed ${drift(mine)} f`)
      expect(units.length).toBe(want.starts.length)
      expect(drift(mine)).toBeLessThanOrEqual(c.tol)
      expect(Math.abs(len - want.len)).toBeLessThanOrEqual(c.tol)
    }, 120000)
  }
})
