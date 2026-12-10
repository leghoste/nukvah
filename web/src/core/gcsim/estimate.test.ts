/// <reference types="node" />
// The timing estimate shown before a run (core/gcsim/estimate.ts) against gcsim's own runs of the same scripts: every
// preset's rotation and the default combos with move forms, each action's start frame and the whole length.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { dashAfter, dreamStay, estimate, fillFor, measuredFrom, paramOf, variableOf, walkSaving, withoutParam, withParam } from './estimate'
import { actionsToScript, defaultActions, gcsimConfig, type GcsimAction } from './config'
import { PRESETS } from '../presets'
import { parseScript } from '../presets/edit'
import { getCharacter } from '../engine/registry'
import type { MemberInput, TeamCtx } from '../engine/types'

const out = (s: string) => (globalThis as unknown as { process: { stdout: { write: (s: string) => void } } }).process.stdout.write(s + String.fromCharCode(10))

describe('Mizuki: a stay in Dreamdrifter (gcsim wait)', () => {
  const team = (keys: string[]): TeamCtx => ({ members: keys.map((key) => ({ key, level: 90, constellation: 0, talents: { auto: 9, skill: 9, burst: 9 }, weapon: { key: 'ApprenticesNotes', level: 90, refinement: 1 }, artifacts: { sets: {}, sands: 'atk_', goblet: 'anemo_dmg_', circlet: 'critRate_' } }) as MemberInput), active: 0, conds: {}, enemy: { level: 100, res: 0.1 } })
  it('starts at the earliest cancel (E 30 frames, Q 91 in gcsim) and lasts its f; the script has wait(f)', () => {
    const keys = ['YumemizukiMizuki', 'Odette']
    const e = estimate([{ member: 0, a: 'skill' }, { member: 0, a: 'burst' }, { member: 0, a: 'wait[f=300]' }], keys, [0, 0])
    expect(e.steps[1].start).toBe(34)
    expect(e.steps[2].start).toBe(125)
    expect(e.steps[2].dur).toBe(300)
    expect(estimate([{ member: 0, a: 'skill' }, { member: 0, a: 'wait[f=60]' }], keys, [0, 0]).steps[1].start).toBe(30)
    expect(actionsToScript([{ member: 1, a: 'skill' }, { member: 0, a: 'skill' }, { member: 0, a: 'wait[f=300]' }, { member: 1, a: 'skill' }], team(keys))).toBe('odette skill;\nmizuki skill;\nwait(300);\nodette skill;'.replace('mizuki', 'yumemizukimizuki'))
  })
  it('the default: E Q, then the stay to the state’s end (10 s when a member applies a Swirlable element, else 5 s)', () => {
    const acts = defaultActions(team(['YumemizukiMizuki', 'Odette', 'Faruzan', 'Escoffier']))
    expect(acts.slice(-3).map((x) => x.a)).toEqual(['skill', 'burst', 'wait'])
    // (no length: to the state's end, 630 frames after the Skill; gcsim's script waits while it lasts)
    const e = estimate(acts, ['YumemizukiMizuki', 'Odette', 'Faruzan', 'Escoffier'], [0, 0, 0, 0])
    expect(e.steps.at(-1)!.start + e.steps.at(-1)!.dur - e.steps.at(-3)!.start).toBe(630)
    expect(actionsToScript(acts.slice(-1), team(['YumemizukiMizuki']))).toBe('while .yumemizukimizuki.status.dreamdrifter-state > 0 { wait(.yumemizukimizuki.status.dreamdrifter-state); }')
    expect(dreamStay([{ member: 0, a: 'skill' }, { member: 0, a: 'burst' }], ['YumemizukiMizuki', 'Faruzan'], [0, 0])).toBe(187)
    // (a swap ends it: nothing to stay for)
    expect(dreamStay([{ member: 0, a: 'skill' }, { member: 1, a: 'skill' }, { member: 0, a: 'burst' }], ['YumemizukiMizuki', 'Odette'], [0, 0])).toBe(0)
  })
  it('a run of the list: the stay is gcsim’s executed wait', () => {
    const acts = [{ member: 0, a: 'skill' }, { member: 0, a: 'wait[f=300]' }, { member: 1, a: 'skill' }]
    expect(measuredFrom([{ f: 0, c: 0, a: 'skill' }, { f: 30, c: 0, a: 'wait' }, { f: 320, c: 0, a: 'wait' }, { f: 330, c: 1, a: 'swap' }, { f: 342, c: 1, a: 'skill' }], acts, 400)).toEqual([30, 300, 46])
  })
})

describe('estimate: cooldowns, swaps, cancels', () => {
  const keys = ['Flins', 'Sucrose']
  it('a second Spearstorm waits for its 6 s; the short Burst has no cooldown', () => {
    const acts: GcsimAction[] = ['skill', 'skill', 'burst', 'skill', 'burst'].map((a) => ({ member: 0, a }))
    const e = estimate(acts, keys, [0, 0])
    expect(e.steps[1].wait).toBe(0)
    // Spearstorm at steps[1].start, the next one 360 frames later
    expect(e.steps[3].start - e.steps[1].start).toBe(360)
    expect(e.steps[3].waitFor).toBe('storm')
    expect(e.steps[4].wait).toBe(0)
    // C1: 4 s
    const e1 = estimate(acts, keys, [1, 0])
    expect(e1.steps[3].start - e1.steps[1].start).toBe(240)
  })
  it('a swap costs 12 frames, a second one within a second waits for the swap cooldown', () => {
    const e = estimate([{ member: 0, a: 'skill' }, { member: 1, a: 'dash' }, { member: 0, a: 'dash' }], keys, [0, 0])
    expect(e.steps[1].swap).toBe(12)
    expect(e.steps[2].swap).toBeGreaterThan(12)
  })
  it('a dash cuts the Normal Attack before it; a string going on is not cut', () => {
    const e = estimate([{ member: 0, a: 'attack:4' }, { member: 0, a: 'dash' }, { member: 0, a: 'attack:2' }], keys, [0, 0])
    expect(e.steps[0].cut).toBeGreaterThan(30)
    expect(e.steps[1].cut).toBe(0)
    // Sucrose with two charges (C1): two Skills in a row without waiting
    const s = estimate([{ member: 1, a: 'skill' }, { member: 1, a: 'skill' }, { member: 1, a: 'skill' }], keys, [0, 1])
    expect(s.steps[1].wait).toBe(0)
    expect(s.steps[2].wait).toBeGreaterThan(0)
  })
  it('actions of variable length: marked, their gcsim parameter sets the length, a run’s length replaces it', () => {
    expect(variableOf('Neuvillette', 'charge')?.param?.key).toBe('ticks')
    expect(variableOf('Neuvillette', 'charge[short=1]')).toBeUndefined()
    expect(variableOf('Nahida', 'skill')).toBeUndefined()
    expect(variableOf('Nahida', 'skill[hold=1]')?.param?.key).toBe('hold')
    expect(withParam('charge', 'ticks', 4)).toBe('charge[ticks=4]')
    expect(withParam('skill[hold=1]', 'hold', 120)).toBe('skill[hold=120]')
    expect(withParam('charge[ticks=4]:2', 'ticks', 3)).toBe('charge[ticks=3]:2')
    expect(withoutParam('charge[ticks=4]', 'ticks')).toBe('charge')
    expect(paramOf('aim[hold=1,bullets=3]', 'bullets')).toBe(3)
    const keys1 = ['Neuvillette']
    // (after his Skill: three Sourcewater Droplets, no Legal Evaluation; three ticks of the beam)
    const e = estimate([{ member: 0, a: 'skill' }, { member: 0, a: 'charge[ticks=3]' }, { member: 0, a: 'dash' }], keys1, [0])
    expect(e.steps[1].variable).toBeDefined()
    expect(e.steps[1].drops).toBe(3)
    expect(e.steps[1].dur).toBe(56)
    // Burst and Skill make nine Droplets: three Judgments take three each (206 frames apart), the next ones none (415),
    // as in gcsim's run of the same script (210, 206, 206, 415, 415)
    const chain = estimate(['burst', 'skill', 'charge', 'charge', 'charge', 'charge', 'charge', 'charge'].map((a) => ({ member: 0, a })), keys1, [0])
    expect(chain.steps.slice(2).map((x) => x.drops)).toEqual([3, 3, 3, 0, 0, 0])
    expect(chain.steps.slice(2, 7).map((x) => x.dur)).toEqual([206, 206, 206, 415, 415])
    // the Hydro Traveler's held Skill feeds him too
    const hmc = estimate([{ member: 1, a: 'skill[hold=1]' }, { member: 0, a: 'charge' }, { member: 0, a: 'dash' }], ['Neuvillette', 'TravelerHydro'], [0, 0])
    expect(hmc.steps[1].drops).toBe(3)
    const r = estimate([{ member: 0, a: 'charge' }, { member: 0, a: 'dash' }], keys1, [0], undefined, [150, undefined])
    expect(r.steps[0].dur).toBe(150)
    expect(r.steps[0].fromRun).toBe(true)
    // a run's executed actions back onto the list (an attack:2 is two of them, swaps skipped)
    expect(measuredFrom([{ f: 0, c: 0, a: 'attack' }, { f: 20, c: 0, a: 'attack' }, { f: 50, c: 0, a: 'charge' }, { f: 260, c: 0, a: 'swap' }, { f: 272, c: 1, a: 'skill' }],
      [{ member: 0, a: 'attack:2' }, { member: 0, a: 'charge' }, { member: 1, a: 'skill' }])).toEqual([50, 210, undefined])
  })
  it('charges, resets and free uses as gcsim has them (chargesAudit.test.ts checks every character against gcsim)', () => {
    const run = (key: string, c: number, list: string[], opts = {}) => estimate(list.map((a) => ({ member: 0, a })), [key], [c], undefined, undefined, opts)
    // Chevreuse C4: after the Burst two held shots take no cooldown, so three in a row with the Skill ready
    const hold = ['burst', 'skill[hold=1]', 'skill[hold=1]', 'skill[hold=1]']
    expect(run('Chevreuse', 4, hold).steps.map((s) => s.wait)).toEqual([0, 0, 0, 0])
    expect(run('Chevreuse', 4, hold).steps.slice(1, 3).every((s) => s.free)).toBe(true)
    expect(run('Chevreuse', 3, hold).steps[2].wait).toBeGreaterThan(600)
    // (used before the Burst, the Skill is on cooldown: the free shots wait for it, and the window is gone by then)
    expect(run('Chevreuse', 6, ['skill[hold=1]', 'burst', 'skill[hold=1]']).steps[2].wait).toBeGreaterThan(600)
    // Xianyun: three leaps on one cooldown, the Plunge is Driftcloud Wave; a fourth Skill waits, 3 s less when the
    // leaps end without a Wave (gcsim: 511 frames)
    expect(run('Xianyun', 0, ['skill', 'skill', 'skill', 'high_plunge']).waits).toBe(0)
    const four = run('Xianyun', 0, ['skill', 'skill', 'skill', 'skill'])
    expect(four.steps[3].start - four.steps[2].start).toBeGreaterThan(480)
    expect(four.steps[3].start - four.steps[2].start).toBeLessThan(540)
    // C6: after the Burst the Skill takes no cooldown
    expect(run('Xianyun', 6, ['burst', 'skill', 'high_plunge', 'skill', 'high_plunge', 'skill']).waits).toBe(0)
    // Wanderer: the Skill again lands him (no wait); his cooldown then runs from the landing
    expect(run('Wanderer', 0, ['skill', 'attack:3', 'skill']).waits).toBe(0)
    const w = run('Wanderer', 0, ['skill', 'attack:3', 'skill', 'skill'])
    expect(w.steps[3].wait).toBeGreaterThan(300)
    // ...and cannot leave the field in flight: the swap waits for the 10 s
    const sw = estimate([{ member: 0, a: 'skill' }, { member: 1, a: 'skill' }], ['Wanderer', 'Bennett'], [0, 0])
    expect(sw.steps[1].waitFor).toBe('field')
    expect(sw.steps[1].wait).toBeGreaterThan(500)
    // Bennett: the Skill's CD (4 s with A1, gcsim's measured one) halved inside his Burst, from 14 frames in (gcsim: 134)
    const ben = run('Bennett', 0, ['burst', 'skill', 'skill'])
    expect(ben.steps[2].start - ben.steps[1].start).toBe(134)
    // Yae: each Sesshou Sakura the Burst destroys gives a charge back
    expect(run('YaeMiko', 0, ['skill', 'skill', 'skill', 'burst', 'skill', 'skill', 'skill']).waits).toBe(0)
  })
  it('a Sacrificial weapon’s chance to end a Skill’s cooldown is shown on the wait and in the average', () => {
    const list = ['skill', 'skill'].map((a) => ({ member: 0, a }))
    const e = estimate(list, ['Xingqiu'], [0], undefined, undefined, { gear: [{ weapon: 'SacrificialSword', refinement: 1 }] })
    expect(e.steps[1].cutBy?.[0]).toMatchObject({ kind: 'sacrificial', p: 0.4, icd: 1800 })
    expect(e.waitsAvg).toBeCloseTo(e.waits * 0.6, 0)
    const r5 = estimate(list, ['Xingqiu'], [0], undefined, undefined, { gear: [{ weapon: 'SacrificialSword', refinement: 5 }] })
    expect(r5.steps[1].cutBy?.[0]).toMatchObject({ p: 0.8, icd: 960 })
    // (Sacrificial Jade has no such effect)
    expect(estimate(list, ['Xingqiu'], [0], undefined, undefined, { gear: [{ weapon: 'SacrificialJade' }] }).steps[1].cutBy).toBeUndefined()
  })
  it('a dash put after a hit splits the string there', () => {
    const list: GcsimAction[] = [{ member: 0, a: 'skill' }, { member: 0, a: 'attack:4' }, { member: 1, a: 'skill' }]
    expect(dashAfter(list, 1, 1).map((x) => x.a)).toEqual(['skill', 'attack:2', 'dash', 'attack:2', 'skill'])
    expect(dashAfter(list, 1, 3).map((x) => x.a)).toEqual(['skill', 'attack:4', 'dash', 'skill'])
    expect(dashAfter(list, 1, 0).map((x) => x.a)).toEqual(['skill', 'attack', 'dash', 'attack:3', 'skill'])
  })
  it('a wait is filled with the longest Normal Attack string that does not make the rotation longer', () => {
    const acts: GcsimAction[] = ['skill', 'skill', 'burst', 'skill'].map((a) => ({ member: 0, a }))
    const fill = fillFor(acts, keys, [0, 0], 3)!
    // (Flins's wait for Spearstorm: a whole N5 string, then part of another; never past his five hits)
    expect(fill.a[0]).toBe('attack:5')
    expect(fill.a.every((a) => /^attack(:[1-5])?$/.test(a))).toBe(true)
    const e0 = estimate(acts, keys, [0, 0]), e1 = estimate([...acts.slice(0, 3), ...fill.a.map((a) => ({ member: 0, a })), acts[3]], keys, [0, 0])
    expect(e1.total).toBeLessThanOrEqual(e0.total + 6)
    expect(e1.steps[3 + fill.a.length].wait).toBeLessThan(e0.steps[3].wait)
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
const W: Record<string, string> = { sword: 'DullBlade', claymore: 'WasterGreatsword', polearm: 'BeginnersProtector', catalyst: 'ApprenticesNotes', bow: 'HuntersBow' }
const mem = (key: string): MemberInput => ({ key, level: 90, constellation: 0, talents: { auto: 9, skill: 9, burst: 9 }, weapon: { key: W[getCharacter(key).weaponType], level: 90, refinement: 1 }, artifacts: { sets: {}, sands: 'atk_', goblet: `${getCharacter(key).element}_dmg_`, circlet: 'critRate_', liquid: { critRate_: 8, critDMG_: 8, atk_: 4 } } })

const CASES: { name: string; team: () => TeamCtx; acts: (t: TeamCtx) => GcsimAction[] }[] = [
  ...PRESETS.filter((p) => p.script && p.id !== 'zibai-lunar').map((p) => ({ name: p.id, team: p.team, acts: (t: TeamCtx) => parseScript(p.script!, t.members.map((m) => m.key)) })),
  ...[['Flins', 'Ineffa', 'Columbina', 'Sucrose'], ['Varesa', 'Iansan', 'Xilonen', 'Bennett'], ['Tartaglia', 'Xiangling', 'Bennett', 'KaedeharaKazuha'], ['Durin', 'Bennett', 'Xingqiu', 'KaedeharaKazuha']]
    .map((keys) => ({ name: keys.join('/'), team: (): TeamCtx => ({ members: keys.map(mem), active: 0, conds: {}, enemy: { level: 100, res: 0.1 } }), acts: defaultActions })),
]

/** Presets of 8 Dec 2026 whose actions the estimate does not time well yet (the presets themselves take gcsim's timing,
 * so their damage is not affected; only the editor's estimate before a run is): its drift then, as a ceiling that must
 * not grow. Ayato's Shunsuiken strings, Raiden's Musou Isshin with Yae's and Sara's
 * casts, Keqing's Stiletto recasts, Sandrone's and Nefer's Charged Attacks, Mualani's surfing walk; Mitya and Valeriy,
 * whose frames in frames.json are still the stand-ins' (Yae Miko, Keqing: tools/gcsim-frames APPROX) while our gcsim
 * build has their own (Gradient Detonation 181 f against a 96 f Charged Attack, the Mortar 46 f against an N1). */
const ESTIMATE_GAPS: Record<string, number> = {
  'ayato-mono-hydro': 0.31, 'raiden-yae-sara': 0.31, 'keqing-aggravate': 0.25,
  'sandrone-stellar-conduct': 0.28, 'nefer-lunar-bloom': 0.21, 'mitya-stellar-conduct': 0.17,
}

describe.skipIf(!have)('estimate against gcsim runs', () => {
  const rows: string[] = []
  for (const c of CASES) {
    it(c.name, async () => {
      await load()
      const g = globalThis as unknown as G
      const team = c.team(), keys = team.members.map((m) => m.key), cons = team.members.map((m) => m.constellation)
      const acts = c.acts(team)
      const res = JSON.parse(g.sample!(gcsimConfig(team, actionsToScript(acts, team), { duration: 90 }).replace('swap_delay=12', 'swap_delay=12 ignore_burst_energy=true'), '1'))
      expect(res.error).toBeUndefined()
      // gcsim's executed actions, an `attack:4` being four of them; swaps are its own
      const ex = (res.logs as { event: string; msg: string; frame: number }[]).filter((e) => e.event === 'action' && /^executed /.test(e.msg) && !/swap/.test(e.msg)).map((e) => e.frame)
      const e = estimate(acts, keys, cons)
      const starts: number[] = []
      let j = 0
      for (const x of acts) { starts.push(ex[j] ?? NaN); j += +(x.a.match(/^[a-z_]+:(\d+)/)?.[1] ?? 1) }
      const errs = e.steps.map((s, i) => s.start - starts[i]).filter((d) => !Number.isNaN(d))
      const lastG = starts.at(-1)!, lastE = e.steps.at(-1)!.start
      const rel = (lastE - lastG) / lastG
      rows.push(`${c.name}: last start est ${(lastE / 60).toFixed(2)}s gcsim ${(lastG / 60).toFixed(2)}s (${(rel * 100).toFixed(1)}%), max step drift ${Math.max(...errs.map(Math.abs))}f`)
      out(rows.at(-1)!)
      if ((globalThis as unknown as { process: { env: Record<string, string> } }).process.env.EST_DBG === c.name) e.steps.forEach((s, i) => out(`  ${i} ${keys[acts[i].member]} ${acts[i].a}: est ${s.start} (dur ${s.dur} sw ${s.swap} wait ${s.wait}) gcsim ${starts[i]} d=${s.start - starts[i]}`))
      // (an estimate: Mavuika's Flamestrider spins and Neuvillette's Judgment last as long as gcsim lets them, Ganyu's
      // and Tartaglia's aiming have hold times of their own)
      expect(Math.abs(rel)).toBeLessThan(ESTIMATE_GAPS[c.name] ?? 0.15)
    }, 60000)
  }
})

// walk cancel: where gcsim's cancel table has a Walk entry, a walk before the next action makes it start sooner by
// what the estimate says; elsewhere a walk saves nothing and is not offered
describe.skipIf(!have)('walk cancels against gcsim runs', () => {
  const PAIRS: [string, string, string][] = [
    ['Chevreuse', 'skill', 'attack'], ['Noelle', 'skill', 'attack'], ['Mika', 'skill', 'attack'], ['Sethos', 'skill', 'attack'],
    ['Iansan', 'skill', 'attack'], ['Neuvillette', 'charge', 'attack'], ['Prune', 'skill', 'attack'], ['Zibai', 'skill', 'attack'],
    // (no Walk entry: no saving)
    ['Bennett', 'skill', 'attack'], ['Xiangling', 'skill', 'attack'],
  ]
  for (const [key, a, b] of PAIRS) {
    it(`${key}: ${a}, walk, ${b}`, async () => {
      await load()
      const g = globalThis as unknown as G
      const team: TeamCtx = { members: [mem(key)], active: 0, conds: {}, enemy: { level: 100, res: 0.1 } }
      const startOfLast = (acts: GcsimAction[]) => {
        const res = JSON.parse(g.sample!(gcsimConfig(team, actionsToScript(acts, team), { duration: 20 }).replace('swap_delay=12', 'swap_delay=12 ignore_burst_energy=true'), '1'))
        const ex = (res.logs as { event: string; msg: string; frame: number }[]).filter((e) => e.event === 'action' && /^executed /.test(e.msg))
        return ex.at(-1)!.frame
      }
      const plain: GcsimAction[] = [{ member: 0, a }, { member: 0, a: b }]
      const walked: GcsimAction[] = [{ member: 0, a }, { member: 0, a: 'walk' }, { member: 0, a: b }]
      const gcsimSave = startOfLast(plain) - startOfLast(walked)
      const mine = walkSaving(plain, [key], [0], 0)
      out(`WALK ${key} ${a}->${b}: gcsim saves ${gcsimSave} f, estimate ${mine} f`)
      expect(Math.abs(mine - Math.max(0, gcsimSave))).toBeLessThanOrEqual(2)
    }, 60000)
  }
})
