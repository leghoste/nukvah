// Characters gcsim has no implementation of: a team with one is never run in gcsim (another character in their place
// would deal its own kit's damage and give its own buffs), and their borrowed frames never answer for gcsim's keys.
import { describe, expect, it } from 'vitest'
import { charFromGcsim, gcsimChar, gcsimLevel, gcsimWeapon, unsupported } from './config'
import { defaultMember } from '../../app/state'
import type { TeamCtx } from '../engine/types'

const team = (...keys: string[]): TeamCtx => ({ members: keys.map((k) => defaultMember(k)), active: 0, conds: {}, enemy: { level: 100, res: 0.1 } })

describe('characters gcsim lacks', () => {
  it('Mitya, Valeriy, Vesna, Lohen, Anastasya and Danica are in gcsim (our patch), Odette and Sucrose are', () => {
    expect(unsupported(team('Mitya', 'Odette', 'Valeriy', 'Sucrose'))).toEqual([])
    expect(unsupported(team('Lohen', 'Odette', 'Vesna', 'Sucrose'))).toEqual([])
    expect(unsupported(team('Anastasya', 'Danica', 'Odette', 'YaeMiko'))).toEqual([])
    expect(unsupported(team('Odette', 'Sucrose', 'Keqing', 'YaeMiko'))).toEqual([])
  })
  it('a gcsim key names the character gcsim runs, not one that borrows its frames', () => {
    // ("shenhe" is Shenhe: Lohen once borrowed her frames; Mitya, Valeriy and Lohen have their own keys in our build)
    expect(gcsimChar('Lohen')).toBe('lohen')
    expect(charFromGcsim('shenhe')).toBe('Shenhe')
    expect(gcsimChar('Mitya')).toBe('mitya')
    expect(gcsimChar('Valeriy')).toBe('valeriy')
    expect(gcsimChar('Anastasya')).toBe('anastasya')
    expect(charFromGcsim('danica')).toBe('Danica')
    expect(charFromGcsim('mitya')).toBe('Mitya')
    expect(charFromGcsim('yaemiko')).toBe('YaeMiko')
    expect(charFromGcsim('keqing')).toBe('Keqing')
  })
})

describe('levels and weapons in the config', () => {
  it('a level past 90 is out of 100, as the game shows it (gcsim refused "95/90")', () => {
    expect(gcsimLevel({ level: 95 })).toBe('95/100')
    expect(gcsimLevel({ level: 100 })).toBe('100/100')
    expect(gcsimLevel({ level: 90 })).toBe('90/90')
    expect(gcsimLevel({ level: 80, ascended: false })).toBe('80/80')
    expect(gcsimLevel({ level: 80 })).toBe('80/90')
  })
  it('Hymn of the Maelstrom is in our gcsim build (no 1-star stand-in)', () => {
    expect(gcsimWeapon('HymnOfTheMaelstrom')).toBe('hymnofthemaelstrom')
  })
})
