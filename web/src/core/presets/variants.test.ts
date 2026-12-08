// A team's rotation follows a member's constellation (Max, 8 Dec 2026: «с2 Муалани не работает» in the teams): the
// preset's variant for a higher constellation takes its place (TeamSpec.variantOf), and a constellation effect that is a
// condition of a hit reaches a sample gcsim ran at a lower one (Mualani's C1 on the first Surging Bite of a Blessing).
import { describe, expect, it } from 'vitest'
import { PRESETS, PRESET_VARIANTS, presetFor, presetRotations } from '.'
import { rotationLabel } from '../../app/consGapText'
import { simulate } from '../engine/rotation'
import type { TeamCtx } from '../engine/types'

const KEYS = ['Mualani', 'Mavuika', 'Xilonen', 'Sucrose']
const at = (t: TeamCtx, c: number): TeamCtx => ({ ...t, members: t.members.map((m, i) => (i === 0 ? { ...m, constellation: c } : m)) })

describe('preset variants by constellation', () => {
  it('Mualani at C2 and above takes the four-bite rotation, below it the preset', () => {
    for (const c of [0, 1]) expect(presetFor(KEYS, 'mualani-vaporize', [c, 0, 0, 0])?.id).toBe('mualani-vaporize')
    for (const c of [2, 3, 6]) expect(presetFor(KEYS, 'mualani-vaporize', [c, 0, 0, 0])?.id).toBe('mualani-vaporize-c2')
    // (no constellations given: the preset itself; the picker lists the variant nowhere)
    expect(presetFor(KEYS, 'mualani-vaporize')?.id).toBe('mualani-vaporize')
    expect(PRESETS.some((p) => p.variantOf)).toBe(false)
    expect(PRESET_VARIANTS.every((v) => PRESETS.some((p) => p.id === v.variantOf!.of))).toBe(true)
  })

  it('the C2 rotation has four Surging Bites, the preset three', () => {
    const surging = (id: string) => [...PRESETS, ...PRESET_VARIANTS].find((p) => p.id === id)!.rotation().events.filter((e) => 'hit' in e && e.hit === 'surging' && e.member === 0).length
    expect(surging('mualani-vaporize')).toBe(3)
    expect(surging('mualani-vaporize-c2')).toBe(4)
  })

  it('C1 reaches the C0 sample on the first Surging Bite of the Blessing only; C6 on every one', () => {
    const p = PRESETS.find((x) => x.id === 'mualani-vaporize')!
    const firsts = p.rotation().events.filter((e) => 'hit' in e && e.hit === 'surging' && e.member === 0).map((e) => e.conds?.['Mualani.c1First'])
    expect(firsts).toEqual([true, false, false])
    const dmg = (q: typeof p, c: number) => simulate(at(q.team(), c), q.rotation()).total
    // (fresh gcsim runs of each script, 8 Dec 2026: C1 +25.5% over C0 on the preset's, C6 +54.7% over C2 on the C2 one)
    expect(dmg(p, 1) / dmg(p, 0) - 1).toBeCloseTo(0.255, 2)
    const v = PRESET_VARIANTS.find((x) => x.id === 'mualani-vaporize-c2')!
    expect(v.rotation().events.filter((e) => 'hit' in e && e.hit === 'surging' && e.member === 0).map((e) => e.conds?.['Mualani.c1First'])).toEqual([true, false, false, false])
    expect(dmg(v, 6) / dmg(v, 2) - 1).toBeCloseTo(0.547, 2)
  })

  it('the player can switch back to the preset at C2+, not to the C2 rotation below C2 (Max, 8 Dec 2026)', () => {
    expect(presetFor(KEYS, 'mualani-vaporize', [2, 0, 0, 0], 'mualani-vaporize')?.id).toBe('mualani-vaporize')
    expect(presetFor(KEYS, 'mualani-vaporize', [6, 0, 0, 0], 'mualani-vaporize-c2')?.id).toBe('mualani-vaporize-c2')
    expect(presetFor(KEYS, 'mualani-vaporize', [1, 0, 0, 0], 'mualani-vaporize-c2')?.id).toBe('mualani-vaporize')
    // (a pick from another team's rotations counts for nothing)
    expect(presetFor(KEYS, 'mualani-vaporize', [2, 0, 0, 0], 'xiao-plunge')?.id).toBe('mualani-vaporize-c2')
    const rots = presetRotations(KEYS, 'mualani-vaporize', [1, 0, 0, 0])
    expect(rots.map((r) => [r.preset.id, r.ok])).toEqual([['mualani-vaporize', true], ['mualani-vaporize-c2', false]])
    expect(rots.map((_, i) => rotationLabel(rots, i, 'ru'))).toEqual(['Муалани C0–C1', 'Муалани C2+'])
    expect(rots.map((_, i) => rotationLabel(rots, i, 'en'))).toEqual(['Mualani C0–C1', 'Mualani C2+'])
    // (a team with one rotation shows no switch)
    expect(presetRotations(['Xiao', 'Faruzan', 'Xianyun', 'Furina'], 'xiao-plunge', [0, 0, 0, 0]).length).toBe(1)
  })
})
