// The team picker's cards (app/TeamPicker.tsx, Max 8 Dec 2026) show every preset's rotation, its damage, what the team
// plays and where the rotation comes from. A preset added without one of these would show a blank card line.
import { describe, expect, it } from 'vitest'
import { PRESETS, presetFor } from '../core/presets'
import { KIND_LABEL, SOURCE_LABEL } from '../core/presets/kinds'
import { presetName, presetStats, rotationSteps, rotationText } from './presetInfo'

describe('team picker cards', () => {
  it('every preset has a name without the gcsim mark, a rotation line, kinds and a source', () => {
    for (const p of PRESETS) {
      for (const lang of ['en', 'ru'] as const) {
        expect(presetName(p, lang), p.id).not.toMatch(/gcsim\)$/)
        expect(rotationText(p, lang).trim(), `${p.id} ${lang}`).not.toBe('')
      }
      expect(p.kinds.length, p.id).toBeGreaterThan(0)
      for (const k of p.kinds) expect(KIND_LABEL[k], `${p.id}: ${k}`).toBeDefined()
      expect(SOURCE_LABEL[p.source.kind], p.id).toBeDefined()
    }
  })

  it('names the member of at least one rotation step', () => {
    for (const p of PRESETS) for (const lang of ['en', 'ru'] as const) {
      const steps = rotationSteps(p, lang)
      expect(steps.some((s) => s.member && p.members.includes(s.member)), `${p.id} ${lang}: ${rotationText(p, lang)}`).toBe(true)
    }
  })

  it('takes the damage of a preset with a gcsim sample from the sample', () => {
    for (const p of PRESETS.filter((x) => x.timeline?.fixture)) {
      const s = presetStats(p)
      expect(s, p.id).not.toBeNull()
      expect(s!.total, p.id).toBeGreaterThan(0)
      expect(s!.seconds, p.id).toBeGreaterThan(0)
      expect(s!.dps, p.id).toBeCloseTo(s!.total / s!.seconds, 0)
    }
  })
})

describe('preset variants (TeamState.preset)', () => {
  it('opens the preset a link names, and falls back to the first with those members', () => {
    // (two presets with the same members, as Mavuika's variants, each open as themselves)
    for (const p of PRESETS) expect(presetFor(p.members, p.id)?.id).toBe(p.id)
    const [a, b] = PRESETS.filter((x, i, all) => all.findIndex((y) => y.members.join() === x.members.join()) === i)
    // an id whose members are not the team's is passed over
    expect(presetFor(a.members, b.id)?.id).toBe(a.id)
    expect(presetFor(a.members, 'no-such-preset')?.id).toBe(a.id)
    expect(presetFor(a.members)?.id).toBe(a.id)
    expect(presetFor(['NoSuchCharacter'])).toBeUndefined()
  })
})
