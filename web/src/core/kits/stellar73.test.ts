// Anastasya and Danica (7.3, kits from the game tables, core/kits/Anastasya.ts and Danica.ts): every row computes, the
// rows follow the talent tables, Radiance and the Blessing pick the rows the game text gives.
import { describe, expect, it } from 'vitest'
import { alchemy, type AlchemyState } from '../../app/alchemy'
import { defaultMember } from '../../app/state'
import anastasya from '../../data/characters/Anastasya.json'
import danica from '../../data/characters/Danica.json'

const state = (key: string, other: string, conds: Record<string, number | boolean> = {}): AlchemyState => ({
  main: defaultMember(key), enemy: { level: 100, res: 0.1, aura: 'none' }, conds,
  mods: [{ id: 't1', on: true, kind: 'char', member: defaultMember(other) }], counts: { moonsign: 0, hexerei: 0 },
})
const rows = (st: AlchemyState) => {
  const r = alchemy(st, 'en')
  return [...r.tabs.auto, ...r.tabs.skill, ...r.tabs.burst].flatMap((x) => (x.kind === 'hit' ? [x] : []))
}

describe('7.3 kits', () => {
  it('Anastasya: rows finite, tap/hold as the table, Love shows the Crown, Honor the Spear', () => {
    const love = rows(state('Anastasya', 'Danica'))
    for (const r of love) expect(Number.isFinite(r.avg) && r.avg > 0, r.id).toBe(true)
    const by = (id: string, rs = love) => rs.find((r) => r.id === id)!
    const lv = defaultMember('Anastasya').talents.skill
    const S = anastasya.skillParam.skill as number[][]
    expect(by('tap').plain / by('hold').plain).toBeCloseTo(S[0][lv - 1] / S[1][lv - 1], 6)
    expect(by('crown')).toBeTruthy()
    expect(by('crownSc')).toBeTruthy()
    expect(love.find((r) => r.id === 'spear1')).toBeUndefined()
    const honor = rows(state('Anastasya', 'Danica', { 'Anastasya.blessing': 2 }))
    expect(honor.find((r) => r.id === 'spear1')).toBeTruthy()
    expect(honor.find((r) => r.id === 'crown')).toBeUndefined()
  })

  it('Danica: rows finite, Will to Purge above Will to Protect, Burst Stellar parts in Radiance only', () => {
    const rs = rows(state('Danica', 'Anastasya'))
    for (const r of rs) expect(Number.isFinite(r.avg) && r.avg > 0, r.id).toBe(true)
    const S = danica.skillParam.skill as number[][]
    expect(S[2][9]).toBeGreaterThan(S[1][9])
    expect(rs.find((r) => r.id === 'burst1Sc')).toBeTruthy()
    const out = rows(state('Danica', 'Anastasya', { 'Danica.a0StellarRadianceSc': false }))
    expect(out.find((r) => r.id === 'burst1Sc')).toBeUndefined()
  })
})
