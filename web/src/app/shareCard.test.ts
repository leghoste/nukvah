// The team card's pure parts (app/shareCard.ts): the rotation's cells, the members' colours, the chart's steps, the
// talent levels shown, and the QR code's size (a short link has to stay small enough for the mark in its middle).
import { describe, expect, it } from 'vitest'
import { actionCell, memberColors, niceStep, qrOf, rotationSegments, shownTalents, type Cell, type Combo } from './shareCard'
import { defaultMember } from './state'
import { actLabel } from './RotationEditor'

describe('team card', () => {
  it('labels actions as the rotation panel does, with the talent or the weapon for the picture', () => {
    expect(actionCell('skill', 'ru')).toEqual({ kind: 'skill', label: 'E' })
    expect(actionCell('skill[hold=1]', 'ru')).toEqual({ kind: 'skill', label: 'E удерж.' })
    expect(actionCell('burst', 'en')).toEqual({ kind: 'burst', label: 'Q' })
    expect(actionCell('attack', 'en')).toEqual({ kind: 'auto', label: 'N1' })
    expect(actionCell('attack:3', 'en')).toEqual({ kind: 'auto', label: 'N3' })
    expect(actionCell('charge', 'ru')).toEqual({ kind: 'auto', label: 'заряж.' })
    expect(actionCell('aim[hold=2]', 'en')).toEqual({ kind: 'auto', label: 'aim 2' })
    expect(actionCell('dash', 'ru')).toEqual({ kind: 'move', label: 'рывок' })
    // (a label from the move's form wins: Flins's short Burst)
    expect(actionCell('burst', 'en', 'sQ')).toEqual({ kind: 'burst', label: 'sQ' })
  })

  it('groups the rotation by member, the same action in a row as one cell', () => {
    const segs = rotationSegments([
      { member: 1, a: 'skill' }, { member: 1, a: 'burst' }, { member: 0, a: 'skill' }, { member: 0, a: 'charge' }, { member: 0, a: 'charge' },
      { member: 0, a: 'dash' }, { member: 0, a: 'charge' }, { member: 1, a: 'skill' },
    ], 'en')
    expect(segs.map((s) => s.member)).toEqual([1, 0, 1])
    expect(segs[1].cells.map((c) => ('combo' in c ? 'combo' : `${c.label}×${c.n}`))).toEqual(['E×1', 'CA×2', 'dash×1', 'CA×1'])
    // (gcsim's charge:3 is three Charged Attacks; attack:3 is one string to N3)
    const bike = rotationSegments([{ member: 0, a: 'charge:3' }, { member: 0, a: 'charge[final=1]' }, { member: 0, a: 'attack:3' }], 'en')[0].cells
    expect(bike.map((c) => ('combo' in c ? 'combo' : `${c.label}×${c.n}`))).toEqual(['CA×4', 'N3×1'])
  })

  it('draws a combo repeated in a row once, ×n', () => {
    const hu = (n: number) => Array.from({ length: n }, () => [{ member: 0, a: 'attack' }, { member: 0, a: 'charge' }]).flat()
    const [seg] = rotationSegments([{ member: 0, a: 'skill' }, ...hu(7), { member: 0, a: 'burst' }], 'en')
    const show = (c: Cell | Combo) => ('combo' in c ? `(${c.combo.map((x) => x.label).join(' ')})×${c.n}` : c.label)
    expect(seg.cells.map(show)).toEqual(['E', '(N1 CA)×7', 'Q'])
    // (a combo seen once stays as it is)
    expect(rotationSegments(hu(1), 'en')[0].cells.map(show)).toEqual(['N1', 'CA'])
  })

  it('names gcsim repeats as the editor does: charge:3 is the Charged Attack three times', () => {
    expect(actLabel('charge:3', 'ru')).toBe('заряж. ×3')
    expect(actLabel('charge:3', 'en')).toBe('CA ×3')
    expect(actLabel('attack:3', 'en')).toBe('N3')
  })

  it('gives a second member of the same element a colour of their own', () => {
    const c = memberColors(['pyro', 'hydro', 'pyro', 'pyro'])
    expect(new Set(c).size).toBe(4)
    expect(c[0]).toBe('#ff8a5c')
    for (const x of c) expect(x).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('steps the chart by 1, 2 or 5 times a power of ten', () => {
    expect(niceStep(2_170_000)).toBe(1_000_000)
    expect(niceStep(974_100)).toBe(500_000)
    expect(niceStep(120)).toBe(50)
    expect(niceStep(0)).toBe(1)
  })

  it('shows talent levels with the third and fifth constellations', () => {
    const m = { ...defaultMember('Xiangling'), constellation: 6 }
    const t = shownTalents(m)
    expect(t.auto).toEqual([m.talents.auto, false])
    expect(t.skill[1] && t.burst[1]).toBe(true)
    expect(t.skill[0] + t.burst[0]).toBe(m.talents.skill + m.talents.burst + 6)
    expect(shownTalents({ ...m, constellation: 2 }).skill).toEqual([m.talents.skill, false])
  })

  it('keeps the short link in a QR code of version 4 or 5 (no alignment pattern under the mark)', () => {
    expect(qrOf('https://leghoste.github.io/nukvah/#p/QnchS4w6').length).toBe(33)
    expect(qrOf('https://leghoste.github.io/nukvah/#p/QnchS4w6aB3k').length).toBeLessThanOrEqual(37)
  })
})
