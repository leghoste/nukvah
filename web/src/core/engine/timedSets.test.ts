// Set effects timed by the rotation's own events (rotation.ts timedSets): Night of the Sky's Unveiling's Intent after
// a Lunar reaction while the holder is on the field, Aubade of Morningstar and Moon's first 3s on the field.
import { describe, expect, it } from 'vitest'
import { timedSets, type Rotation } from './rotation'
import type { MemberInput, TeamCtx } from './types'

const T = { auto: 10, skill: 10, burst: 10 }
const mem = (key: string, sets: Record<string, number> = {}): MemberInput => ({ key, level: 90, constellation: 0, talents: T, weapon: { key: 'Deathmatch', level: 90, refinement: 1 }, artifacts: { sets, sands: 'atk_', goblet: 'atk_', circlet: 'critRate_', liquid: {} } })
const team = (a: Record<string, number>, b: Record<string, number> = {}): TeamCtx => ({ members: [mem('Flins', a), mem('Ineffa', b)], active: 0, conds: {}, enemy: { level: 100, res: 0.1 } })
const hit = (t: number, member: number, active: number) => ({ t, member, hit: 'burst', active })
const lc = (t: number, active: number) => ({ t, reaction: 'lunarcharged' as const, contributors: [0, 1], count: 1, owner: 1, active })
const conds = (r: Rotation, i: number) => r.events[i].conds ?? {}

describe('timedSets', () => {
  it('Intent: 4s after a Lunar reaction while the holder is on the field, none without one', () => {
    const rot: Rotation = { duration: 20, rotations: 1, active: 0, events: [hit(0.5, 0, 0), lc(1, 1), hit(1.5, 0, 0), lc(2, 0), hit(3, 0, 0), hit(6.5, 0, 0)] }
    const r = timedSets(team({ NightOfTheSkysUnveiling: 4 }), rot)
    expect(r.events.map((_, i) => conds(r, i)['Flins.nsuIntent'])).toEqual([false, false, false, true, true, false])
    expect(conds(r, 4)['Flins.gleamingMoon_intent']).toBe(true)
    // Flins alone, his Burst's Lunar-Charged DMG only: no reaction, no Intent
    const solo = timedSets(team({ NightOfTheSkysUnveiling: 4 }), { duration: 10, rotations: 1, active: 0, events: [hit(1, 0, 0), hit(2, 0, 0)] })
    expect(solo.events.every((e) => e.conds?.['Flins.nsuIntent'] === false)).toBe(true)
  })
  it("the player's own setting and an event's stay", () => {
    const rot: Rotation = { duration: 10, rotations: 1, active: 0, events: [hit(1, 0, 0), { ...hit(2, 0, 0), conds: { 'Flins.nsuIntent': true } }] }
    const t = team({ NightOfTheSkysUnveiling: 4 })
    expect(conds(timedSets(t, rot), 1)['Flins.nsuIntent']).toBe(true)
    expect(timedSets({ ...t, conds: { 'Flins.nsuIntent': true } }, rot).events[0].conds?.['Flins.nsuIntent']).toBeUndefined()
  })
  it('Aubade: the first 3s on the field after a swap, never for a character that stays on the field', () => {
    const rot: Rotation = { duration: 12, rotations: 1, active: 1, events: [hit(0.2, 1, 1), hit(1, 1, 1), hit(1.5, 0, 0), hit(3.4, 0, 0), hit(5, 0, 0), hit(9, 1, 1)] }
    const r = timedSets(team({ AubadeOfMorningstarAndMoon: 4 }), rot)
    expect(r.events.map((_, i) => conds(r, i)['Flins.aubadeGrace'])).toEqual([undefined, undefined, true, true, undefined, undefined])
    const alone = timedSets(team({ AubadeOfMorningstarAndMoon: 4 }), { duration: 10, rotations: 1, active: 0, events: [hit(0.5, 0, 0), hit(1, 0, 0)] })
    expect(alone.events.some((e) => e.conds?.['Flins.aubadeGrace'])).toBe(false)
  })
})
