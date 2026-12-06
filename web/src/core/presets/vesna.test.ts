// The Vesna preset (Prydwen's premium team and rotation, its own gcsim sample): this engine on the sample against gcsim
import { describe, expect, it } from 'vitest'
import { PRESETS } from '.'
import { simulate } from '../engine/rotation'

describe('Vesna preset', () => {
  it('19s rotation; the team within 2% of gcsim, Vesna within 1%', () => {
    const p = PRESETS.find((x) => x.id === 'vesna-stellar-swirl')!
    const fx = p.timeline!.fixture
    const per = [0, 0, 0, 0]
    for (const h of [...fx.hits, ...fx.trans]) per[h.c] += h.avg
    const want = per.reduce((a, b) => a + b, 0)
    const sim = simulate(p.team(), p.rotation())
    process.stdout.write(`VESNA preset: gcsim ${Math.round(want)} here ${Math.round(sim.total)} (${((sim.total / want - 1) * 100).toFixed(2)}%), by member ${sim.byMember.map((v, i) => `${((v / per[i] - 1) * 100).toFixed(1)}%`).join(' ')}\n`)
    const last = Math.max(...fx.hits.map((h) => h.f), ...fx.trans.map((h) => h.f)) / 60
    expect(last).toBeGreaterThan(17)
    expect(last).toBeLessThan(21)
    expect(Math.abs(sim.total / want - 1)).toBeLessThan(0.02)
    expect(Math.abs(sim.byMember[0] / per[0] - 1)).toBeLessThan(0.01)
  })
})
