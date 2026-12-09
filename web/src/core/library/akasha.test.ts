import { describe, expect, it } from 'vitest'
import { akashaToGood, readAkasha, statKey, type AkashaExport } from './akasha'
import { applyImport, planImport, toGood } from './good'
import { buildToMember } from './build'
import { emptyLibrary } from './types'
import { defaultMember } from '../../app/state'

// A made-up Akasha export in the shape the bookmarklet saves (the field names and units Akasha's API gives:
// equipType, level +1, percentages in percent, "Crit RATE"...).
const art = (id: string, equipType: string, mainStatKey: string, substats: Record<string, number>, setName = 'Crimson Witch of Flames') =>
  ({ id, setName, equipType, level: 21, stars: 5, mainStatKey, substats })
const pieces = [
  art('f1', 'EQUIP_BRACER', 'Flat HP', { 'Crit RATE': 10.5, 'Crit DMG': 21.8, 'ATK%': 5.8, 'Elemental Mastery': 23 }),
  art('p1', 'EQUIP_NECKLACE', 'Flat ATK', { 'Crit RATE': 7, 'Crit DMG': 14, 'HP%': 9.9, 'Elemental Mastery': 40 }),
  art('s1', 'EQUIP_SHOES', 'HP%', { 'Crit RATE': 3.5, 'Crit DMG': 28, 'Flat ATK': 18, 'Energy Recharge': 5.2 }),
  art('g1', 'EQUIP_RING', 'Pyro DMG Bonus', { 'Crit RATE': 6.6, 'Crit DMG': 13.2, 'Flat HP': 508, 'Elemental Mastery': 19 }),
  art('c1', 'EQUIP_DRESS', 'Crit DMG', { 'Crit RATE': 10.1, 'HP%': 14.6, 'Flat ATK': 33, 'Elemental Mastery': 16 }),
]
const x: AkashaExport = {
  format: 'nukvah-akasha', v: 1, uid: '700000001',
  builds: [
    { type: 'current', name: 'Hu Tao', element: 'Pyro', level: 90, ascension: 6, constellation: 1, talents: { auto: 10, skill: 10, burst: 9 },
      weapon: { name: 'Staff of Homa', level: 90, ascension: 6, refinement: 1 }, updated: 2000, arts: pieces },
    // an older build of the same character, on another weapon, sharing four pieces and with another circlet
    { type: 'Abyss', name: 'Hu Tao', element: 'Pyro', level: 90, ascension: 6, constellation: 1, talents: { auto: 10, skill: 10, burst: 9 },
      weapon: { name: "Dragon's Bane", level: 90, ascension: 6, refinement: 5 }, updated: 1000,
      arts: [...pieces.slice(0, 4), art('c2', 'EQUIP_DRESS', 'Crit RATE', { 'Crit DMG': 30, 'HP%': 10, 'Flat ATK': 20, 'Elemental Mastery': 30 })] },
    { type: 'current', name: 'Aether', element: 'Geo', level: 80, ascension: 5, constellation: 6, talents: { auto: 1, skill: 6, burst: 6 }, updated: 500, arts: [] },
    { type: 'current', name: 'Some New Character', level: 90, ascension: 6, constellation: 0, talents: { auto: 1, skill: 1, burst: 1 }, updated: 400, arts: [] },
  ],
}
const known = (k: string) => k !== 'NotACharacter'

describe('Akasha import', () => {
  it('reads Akasha stat names', () => {
    expect(statKey('Crit RATE')).toBe('critRate_')
    expect(statKey('ATK%')).toBe('atk_')
    expect(statKey('Flat ATK')).toBe('atk')
    expect(statKey('Pyro DMG Bonus')).toBe('pyro_dmg_')
    expect(statKey('Energy Recharge')).toBe('enerRech_')
  })
  it('an export becomes a GOOD file: each character, weapon and piece once, unknown names listed', () => {
    const { good, unknown } = akashaToGood(readAkasha(JSON.stringify(x)))
    expect(unknown).toEqual(['Some New Character'])
    expect(good.characters!.map((c) => c.key)).toEqual(['HuTao', 'Traveler'])
    expect(good.weapons).toHaveLength(2)
    expect(good.artifacts).toHaveLength(6)
    expect(good.artifacts![0]).toMatchObject({ setKey: 'CrimsonWitchOfFlames', slotKey: 'flower', level: 20, mainStatKey: 'hp' })
    expect(good.nukvah!.builds).toHaveLength(1)
  })
  it('through the wizard: the newest build is "As in the game", the older one a named build on shared pieces', () => {
    const { good } = akashaToGood(x)
    const lib = applyImport(emptyLibrary(), planImport(emptyLibrary(), good, known))
    const ingame = lib.builds.find((b) => b.ingame && b.charKey === 'HuTao')!
    const abyss = lib.builds.find((b) => b.name === 'Abyss')!
    expect(Object.keys(ingame.arts)).toHaveLength(5)
    expect(abyss.arts.flower).toBe(ingame.arts.flower)
    expect(abyss.arts.circlet).not.toBe(ingame.arts.circlet)
    expect(lib.weapons.find((w) => w.id === abyss.weaponId)!.key).toBe('DragonsBane')
    expect(lib.builds.find((b) => b.charKey === 'TravelerGeo')).toBeDefined()
    const m = buildToMember(ingame, lib, defaultMember('HuTao').weapon)!.member
    expect(m.artifacts.real!.critRate_).toBeCloseTo((10.5 + 7 + 3.5 + 6.6 + 10.1) / 100, 6)
    expect(m.artifacts.sets).toEqual({ CrimsonWitchOfFlames: 4 })
    // the same export again: nothing new
    const again = planImport(lib, akashaToGood(x).good, known)
    expect([...again.chars, ...again.weapons, ...again.arts].every((i) => i.kind === 'same')).toBe(true)
  })
  // a tester, 9 Dec 2026: Akasha's snapshots are of different days, so two characters' newest builds can list the same
  // piece; the import kept it on one and the others came in without it. Two characters on the same 4-star weapon lost
  // it the same way.
  it('a piece in two characters\' newest builds: both "As in the game" builds wear it, through an export too', () => {
    const shared: AkashaExport = { ...x, builds: [
      x.builds[0],
      { type: 'current', name: 'Xiangling', element: 'Pyro', level: 90, ascension: 6, constellation: 6, talents: { auto: 6, skill: 9, burst: 10 },
        weapon: { name: 'The Catch', level: 90, ascension: 6, refinement: 5 }, updated: 1500,
        arts: [pieces[0], art('p9', 'EQUIP_NECKLACE', 'Flat ATK', { 'Crit RATE': 7, 'Crit DMG': 14, 'Energy Recharge': 11, 'Elemental Mastery': 40 }), pieces[2]] },
      { type: 'current', name: 'Thoma', element: 'Pyro', level: 90, ascension: 6, constellation: 6, talents: { auto: 1, skill: 9, burst: 9 },
        weapon: { name: 'The Catch', level: 90, ascension: 6, refinement: 5 }, updated: 1200, arts: [pieces[2]] },
    ] }
    const lib = applyImport(emptyLibrary(), planImport(emptyLibrary(), akashaToGood(shared).good, known))
    const wears = (lib: ReturnType<typeof emptyLibrary>, k: string) => lib.builds.find((b) => b.ingame && b.charKey === k)!
    const hu = wears(lib, 'HuTao'), xl = wears(lib, 'Xiangling'), th = wears(lib, 'Thoma')
    expect(Object.keys(hu.arts)).toHaveLength(5)
    expect(Object.keys(xl.arts).sort()).toEqual(['flower', 'plume', 'sands'])
    expect(xl.arts.flower).toBe(hu.arts.flower)
    expect(th.arts.sands).toBe(hu.arts.sands)
    expect(lib.arts).toHaveLength(6)
    // each character on its own The Catch
    expect(lib.weapons.find((w) => w.id === xl.weaponId)?.key).toBe('TheCatch')
    expect(lib.weapons.find((w) => w.id === th.weaponId)?.key).toBe('TheCatch')
    expect(xl.weaponId).not.toBe(th.weaponId)
    // this site's export (and the transfer between devices) keeps them shared
    const back = applyImport(emptyLibrary(), planImport(emptyLibrary(), toGood(lib), known))
    expect(Object.keys(wears(back, 'Xiangling').arts).sort()).toEqual(['flower', 'plume', 'sands'])
    expect(wears(back, 'Thoma').arts.sands).toBe(wears(back, 'HuTao').arts.sands)
    expect(back.arts).toHaveLength(6)
    // the same export again: nothing new, no "As in the game" build changed
    const again = planImport(lib, akashaToGood(shared).good, known)
    expect([...again.chars, ...again.weapons, ...again.arts].every((i) => i.kind === 'same')).toBe(true)
    expect(again.ingame.filter((c) => c.changed)).toEqual([])
  })
})
