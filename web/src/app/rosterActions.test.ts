import { describe, expect, it } from 'vitest'
import { addMember, removeMember, replaceMember } from './rosterActions'

// Neuvillette / Columbina / Kazuha / Ineffa, as in Max's screenshot (9 Dec 2026)
const acts = [
  { member: 3, a: 'skill' }, { member: 1, a: 'burst' }, { member: 1, a: 'skill' },
  { member: 2, a: 'skill[hold=1]' }, { member: 2, a: 'high_plunge' }, { member: 2, a: 'burst' },
  { member: 0, a: 'charge' }, { member: 2, a: 'skill' }, { member: 2, a: 'high_plunge' }, { member: 0, a: 'charge:2' },
]

describe('the rotation when the team changes', () => {
  it('keeps the others and gives the newcomer the old turns, action by kind', () => {
    const out = replaceMember(acts, 2, 'Xilonen')
    expect(out.filter((x) => x.member !== 2)).toEqual(acts.filter((x) => x.member !== 2))
    expect(out.filter((x) => x.member === 2).map((x) => x.a)).toEqual(['skill', 'burst', 'skill'])
    expect(out.findIndex((x) => x.member === 2)).toBe(3)
  })
  it('drops a turn that would be movement only', () => {
    expect(replaceMember([{ member: 0, a: 'skill' }, { member: 1, a: 'high_plunge' }, { member: 1, a: 'dash' }], 1, 'Bennett')).toEqual([{ member: 0, a: 'skill' }])
  })
  it('removes a member and moves the later ones up', () => {
    const out = removeMember(acts, 2)
    expect(out.some((x) => x.a.includes('plunge'))).toBe(false)
    expect(out.map((x) => x.member)).toEqual([2, 1, 1, 0, 0])
  })
  it('opens the rotation with a new member’s support turn', () => {
    expect(addMember([{ member: 0, a: 'skill' }], 1, 'Bennett').slice(0, 2)).toEqual([{ member: 1, a: 'skill' }, { member: 1, a: 'burst' }])
  })
})
