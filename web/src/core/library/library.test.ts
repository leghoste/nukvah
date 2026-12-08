import { describe, expect, it } from 'vitest'
import { applyImport, dropGone, planImport, readGood, toGood, upgradeOf, type Good } from './good'
import { buildToMember } from './build'
import { emptyLibrary, type LibArt } from './types'
import { parseGood } from '../../app/importGood'
import { defaultMember } from '../../app/state'

const known = (k: string) => k !== 'NotACharacter'
const art = (slotKey: string, mainStatKey: string, level: number, substats: [string, number][], location = 'HuTao') =>
  ({ setKey: 'CrimsonWitchOfFlames', slotKey, rarity: 5, level, mainStatKey, location, substats: substats.map(([key, value]) => ({ key, value })) })
const file = (lvl = 20, cr = 10.5): Good => ({
  format: 'GOOD', version: 2,
  characters: [
    { key: 'HuTao', level: 90, ascension: 6, constellation: 1, talent: { auto: 10, skill: 10, burst: 9 } },
    { key: 'Traveler', element: 'Geo', level: 80, ascension: 5, constellation: 6, talent: { auto: 1, skill: 6, burst: 6 } },
    { key: 'NotACharacter', level: 1, constellation: 0, talent: { auto: 1, skill: 1, burst: 1 } },
  ],
  weapons: [{ key: 'StaffOfHoma', level: 90, ascension: 6, refinement: 1, location: 'HuTao' }],
  artifacts: [
    art('flower', 'hp', lvl, [['critRate_', cr], ['critDMG_', 21.8], ['atk_', 5.8], ['eleMas', 23]]),
    art('plume', 'atk', 20, [['critRate_', 7.0], ['critDMG_', 14.0], ['hp_', 9.9], ['eleMas', 40]]),
    art('sands', 'hp_', 20, [['critRate_', 3.5], ['critDMG_', 28.0], ['atk', 18], ['enerRech_', 5.2]]),
    art('goblet', 'pyro_dmg_', 20, [['critRate_', 6.6], ['critDMG_', 13.2], ['hp', 508], ['eleMas', 19]]),
    art('circlet', 'critDMG_', 20, [['critRate_', 10.1], ['hp_', 14.6], ['atk', 33], ['eleMas', 16]]),
  ],
})

describe('Allogenes library', () => {
  it('a first import adds everything and an "As in the game" build per character', () => {
    const plan = planImport(emptyLibrary(), readGood(JSON.stringify(file())), known)
    expect(plan.skipped).toEqual(['NotACharacter'])
    expect(plan.arts.every((a) => a.kind === 'new')).toBe(true)
    const lib = applyImport(emptyLibrary(), plan)
    expect(lib.chars).toHaveLength(2)
    expect(lib.arts).toHaveLength(5)
    const b = lib.builds.find((x) => x.charKey === 'HuTao')!
    expect(b.ingame).toBe(true)
    expect(Object.keys(b.arts)).toHaveLength(5)
    expect(lib.builds.find((x) => x.charKey === 'TravelerGeo')).toBeDefined()
  })
  it('a build gives the same slot as the old direct import', () => {
    const lib = applyImport(emptyLibrary(), planImport(emptyLibrary(), file(), known))
    const b = lib.builds.find((x) => x.charKey === 'HuTao')!
    const s = buildToMember(b, lib, defaultMember('HuTao').weapon)!
    const old = parseGood(JSON.stringify(file())).chars.find((c) => c.member.key === 'HuTao')!.member
    expect(s.missing).toEqual([])
    expect(s.member.weapon.key).toBe('StaffOfHoma')
    expect(s.member.artifacts.sets).toEqual(old.artifacts.sets)
    for (const [k, v] of Object.entries(old.artifacts.real!)) expect(s.member.artifacts.real![k], k).toBeCloseTo(v!, 6)
  })
  it('a re-import: unchanged items are the same, a levelled artifact is an upgrade of its old self (same id)', () => {
    const lib = applyImport(emptyLibrary(), planImport(emptyLibrary(), file(16, 7.0), known))
    const flowerId = lib.arts.find((a) => a.slotKey === 'flower')!.id
    const plan = planImport(lib, file(20, 10.5), known)
    expect(plan.arts.filter((a) => a.kind === 'same')).toHaveLength(4)
    const up = plan.arts.find((a) => a.kind === 'upgrade')!
    expect(up.old!.id).toBe(flowerId)
    const next = applyImport(lib, plan)
    expect(next.arts).toHaveLength(5)
    expect(next.arts.find((a) => a.id === flowerId)!.level).toBe(20)
    // the build still points at the flower, now levelled
    expect(next.builds.find((b) => b.charKey === 'HuTao')!.arts.flower).toBe(flowerId)
  })
  it('an upgrade must fit the rolls: +3.5% CRIT Rate in one roll, not +10%', () => {
    const old: LibArt = { id: 'a', setKey: 'CrimsonWitchOfFlames', slotKey: 'flower', rarity: 5, level: 16, mainStatKey: 'hp', substats: [{ key: 'critRate_', value: 7 }], src: 'good', updatedAt: 0 }
    expect(upgradeOf(old, art('flower', 'hp', 20, [['critRate_', 10.5]]))).toBe(true)
    expect(upgradeOf(old, art('flower', 'hp', 20, [['critRate_', 17]]))).toBe(false)
    expect(upgradeOf(old, art('flower', 'hp', 16, [['critRate_', 10.5]]))).toBe(false)
  })
  it('items missing from a file are marked gone, never deleted, until the player removes them', () => {
    const lib = applyImport(emptyLibrary(), planImport(emptyLibrary(), file(), known))
    const less = file(); less.artifacts = less.artifacts!.slice(1)
    const next = applyImport(lib, planImport(lib, less, known))
    expect(next.arts).toHaveLength(5)
    expect(next.arts.filter((a) => a.gone)).toHaveLength(1)
    const dropped = dropGone(next)
    expect(dropped.arts).toHaveLength(4)
    expect(dropped.builds.find((b) => b.charKey === 'HuTao')!.arts.flower).toBeUndefined()
  })
  it('Inventory Kamera in two files: stand-in starters are skipped, then a weapons-only file equips the real ones and touches nothing else', () => {
    // file 1: characters and artifacts, weapons only as the 1-star level 1 stand-ins a scan without weapons writes
    const first = file()
    first.characters!.push({ key: 'Xiangling', level: 80, constellation: 6, talent: { auto: 6, skill: 8, burst: 10 } }, { key: 'Bennett', level: 80, constellation: 6, talent: { auto: 1, skill: 8, burst: 10 } })
    first.weapons = [{ key: 'BeginnersProtector', level: 1, ascension: 0, refinement: 1, location: 'HuTao' }, { key: 'BeginnersProtector', level: 1, ascension: 0, refinement: 1, location: 'Xiangling' },
      { key: 'DullBlade', level: 1, ascension: 0, refinement: 1, location: 'Bennett' }, { key: 'DullBlade', level: 1, ascension: 0, refinement: 1, location: 'Traveler' }]
    const p1 = planImport(emptyLibrary(), first, known)
    expect(p1.stubWeapons).toBe(4)
    expect(p1.weapons).toHaveLength(0)
    const lib = applyImport(emptyLibrary(), p1)
    expect(lib.weapons).toHaveLength(0)
    expect(lib.builds.find((b) => b.charKey === 'HuTao')!.weaponId).toBeUndefined()
    expect(Object.keys(lib.builds.find((b) => b.charKey === 'HuTao')!.arts)).toHaveLength(5)
    // file 2: weapons only
    const second: Good = { format: 'GOOD', version: 2, weapons: [{ key: 'StaffOfHoma', level: 90, ascension: 6, refinement: 1, location: 'HuTao' }, { key: 'TheCatch', level: 90, ascension: 6, refinement: 5, location: 'Xiangling' }, { key: 'Deathmatch', level: 1, refinement: 1, location: '' }] }
    const p2 = planImport(lib, second, known)
    expect(p2.gone).toEqual([])
    expect(p2.stubWeapons).toBeUndefined()
    const next = applyImport(lib, p2)
    expect(next.chars.filter((c) => c.gone)).toHaveLength(0)
    expect(next.arts.filter((a) => a.gone)).toHaveLength(0)
    expect(next.weapons).toHaveLength(3)
    const hutao = next.builds.find((b) => b.charKey === 'HuTao')!
    expect(next.weapons.find((w) => w.id === hutao.weaponId)!.key).toBe('StaffOfHoma')
    expect(Object.keys(hutao.arts)).toHaveLength(5)
    expect(next.weapons.find((w) => w.id === next.builds.find((b) => b.charKey === 'Xiangling')!.weaponId)!.key).toBe('TheCatch')
    // and a later full file without weapons keeps them on
    const again = file(); delete again.weapons
    const p3 = planImport(next, again, known)
    expect(p3.gone.filter((x) => x.kind === 'weapons')).toEqual([])
    expect(applyImport(next, p3).builds.find((b) => b.charKey === 'HuTao')!.weaponId).toBe(hutao.weaponId)
  })
  it('a starter on one character is a real weapon, not a stand-in', () => {
    const f = file(); f.weapons = [{ key: 'DullBlade', level: 1, refinement: 1, location: 'HuTao' }]
    expect(planImport(emptyLibrary(), f, known).stubWeapons).toBeUndefined()
  })
  it('export and import again: nothing new, nothing changed', () => {
    const lib = applyImport(emptyLibrary(), planImport(emptyLibrary(), file(), known))
    const g = toGood(lib)
    const plan = planImport(lib, readGood(JSON.stringify(g)), known)
    expect([...plan.chars, ...plan.weapons, ...plan.arts].every((x) => x.kind === 'same')).toBe(true)
    expect(plan.ingame.every((x) => !x.changed)).toBe(true)
    expect(plan.gone).toEqual([])
  })
  it('saved teams ride in the export under nukvah.teams, and only when there are any', () => {
    const lib = applyImport(emptyLibrary(), planImport(emptyLibrary(), file(), known))
    expect(toGood(lib).nukvah).not.toHaveProperty('teams')
    const team = { id: 't1', name: 'Vape', team: { name: 'Vape', members: [defaultMember('HuTao')], conds: {}, enemy: { level: 100, res: 0.1 } }, updatedAt: 1 }
    const g = readGood(JSON.stringify(toGood(lib, [team])))
    expect(g.nukvah!.teams).toEqual([team])
    // the library part reads exactly as without the teams
    const plan = planImport(lib, g, known)
    expect([...plan.chars, ...plan.weapons, ...plan.arts].every((x) => x.kind === 'same')).toBe(true)
    // a library with no characters still exports its teams as a valid GOOD file
    expect(readGood(JSON.stringify(toGood(emptyLibrary(), [team]))).characters).toEqual([])
  })
  it('builds travel in an export: a fresh import elsewhere restores them on the same pieces', () => {
    const lib = applyImport(emptyLibrary(), planImport(emptyLibrary(), file(), known))
    const hutao = lib.chars.find((c) => c.key === 'HuTao')!
    const ingame = lib.builds.find((b) => b.charKey === 'HuTao')!
    const mine = { ...ingame, id: 'own', name: 'Abyss', ingame: undefined, arts: { flower: ingame.arts.flower, circlet: ingame.arts.circlet }, rev: 1 }
    const exported = JSON.stringify(toGood({ ...lib, builds: [...lib.builds, mine] }))
    const fresh = applyImport(emptyLibrary(), planImport(emptyLibrary(), readGood(exported), known))
    const back = fresh.builds.find((b) => b.name === 'Abyss')!
    expect(back.charId).toBe(fresh.chars.find((c) => c.key === 'HuTao')!.id)
    expect(Object.keys(back.arts).sort()).toEqual(['circlet', 'flower'])
    expect(fresh.arts.find((a) => a.id === back.arts.flower)!.slotKey).toBe('flower')
    expect(hutao).toBeDefined()
    // importing the same file again does not double the build
    expect(planImport(fresh, readGood(exported), known).builds.every((b) => !b.accept)).toBe(true)
  })
  it('a slot changed in the calculator saves into its build, or as a new one', async () => {
    const { slotChanges, saveSlot } = await import('./sync')
    const lib = applyImport(emptyLibrary(), planImport(emptyLibrary(), file(), known))
    const b = lib.builds.find((x) => x.charKey === 'HuTao')!
    const m = buildToMember(b, lib, defaultMember('HuTao').weapon)!.member
    expect(slotChanges(m, b, lib)).toEqual([])
    const changed = { ...m, talents: { ...m.talents, burst: 10 }, weapon: { key: 'DragonsBane', level: 90, refinement: 5 } }
    expect(slotChanges(changed, b, lib).sort()).toEqual(['talents', 'weapon'])
    const r = saveSlot(lib, b, changed, null)
    expect(r.build.rev).toBe(b.rev + 1)
    expect(slotChanges(changed, r.build, r.lib)).toEqual([])
    expect(r.lib.weapons.some((w) => w.key === 'DragonsBane' && w.src === 'manual')).toBe(true)
    const n = saveSlot(r.lib, r.build, changed, { name: 'copy' })
    expect(n.lib.builds).toHaveLength(lib.builds.length + 1)
  })
  // (the page module and all it imports load first: on a busy CI runner that alone took over the default 5 s, 8 Dec)
  it('substat values are checked against the game rolls', async () => {
    const { plausibleSub } = await import('../../pages/LibEditor')
    expect(plausibleSub(5, 'critRate_', 3.9)).toBe(true)
    expect(plausibleSub(5, 'critRate_', 10.5)).toBe(true)
    expect(plausibleSub(5, 'critRate_', 1.0)).toBe(false)
    expect(plausibleSub(5, 'critRate_', 30)).toBe(false)
  }, 30000)
})

describe('bringing back what an import hid', () => {
  it('clears the marks and keeps everything else', async () => {
    const { bringBack } = await import('./good')
    const lib = { chars: [{ id: 'c', key: 'HuTao', level: 90, ascension: 6, constellation: 0, talent: { auto: 1, skill: 1, burst: 1 }, src: 'good' as const, updatedAt: 1, gone: 5 }], weapons: [], arts: [], builds: [] }
    const back = bringBack(lib)
    expect(back.chars[0].gone).toBeUndefined()
    expect(back.chars[0].key).toBe('HuTao')
  })
})

describe('tags on weapons and builds', () => {
  it('travel through the export file and come back on a fresh device', () => {
    const lib = emptyLibrary()
    lib.chars.push({ id: 'c', key: 'HuTao', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 }, src: 'good', updatedAt: 1 })
    lib.weapons.push({ id: 'w', key: 'StaffOfHoma', level: 90, ascension: 6, refinement: 1, tags: ['t1'], src: 'good', updatedAt: 1 },
      { id: 'w2', key: 'DragonsBane', level: 90, ascension: 6, refinement: 5, src: 'good', updatedAt: 1 })
    lib.builds.push({ id: 'b', name: 'Vape', charId: 'c', charKey: 'HuTao', weaponId: 'w', arts: {}, tags: ['t2'], rev: 1, updatedAt: 1 })
    const back = applyImport(emptyLibrary(), planImport(emptyLibrary(), readGood(JSON.stringify(toGood(lib))), () => true))
    expect(back.weapons.find((w) => w.key === 'StaffOfHoma')!.tags).toEqual(['t1'])
    expect(back.weapons.find((w) => w.key === 'DragonsBane')!.tags).toBeUndefined()
    expect(back.builds.find((b) => b.name === 'Vape')!.tags).toEqual(['t2'])
  })
})
