import { describe, expect, it } from 'vitest'
import { compareBuilds, charBuilds } from './compareBuilds'
import { totalOf } from './optimizeTeam'
import { buildToMember } from '../core/library/build'
import { defaultMember } from './state'
import { PRESETS } from '../core/presets'
import { rollArtifact, rng } from '../core/optimizer/synth'
import { emptyLibrary, SLOTS, type Build, type LibArt, type Library } from '../core/library/types'

describe('builds compared', () => {
  it('ranks a character\'s builds by the team\'s damage with each of them on', async () => {
    const p = PRESETS.find((x) => x.id === 'navia-crystallize')!
    const t = p.team()
    const r = rng(7)
    const arts: LibArt[] = []
    for (const set of ['NoblesseOblige', 'GladiatorsFinale']) SLOTS.forEach((slot) => arts.push(rollArtifact(r, set, slot, 20, `${set}-${slot}`)))
    const build = (id: string, set: string): Build => ({ id, name: id, charId: 'c1', charKey: 'Navia', arts: Object.fromEntries(SLOTS.map((s) => [s, `${set}-${s}`])), rev: 1, updatedAt: 0 })
    const lib: Library = {
      ...emptyLibrary(), arts,
      chars: [{ id: 'c1', key: 'Navia', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 }, src: 'manual', updatedAt: 0 }],
      builds: [build('glad', 'GladiatorsFinale'), build('no', 'NoblesseOblige')],
    }
    const team = { name: 'N', members: t.members, conds: {}, enemy: t.enemy }
    const res = await compareBuilds(lib, charBuilds(lib, 'c1'), { kind: 'team', team: { id: 's1', name: 'N', team, updatedAt: 0 } }, 'en')
    if (!('rows' in res)) throw new Error(String(res.error))
    expect(res.rows.map((x) => x.build.id).sort()).toEqual(['glad', 'no'])
    expect(res.rows[0].value).toBeGreaterThanOrEqual(res.rows[1].value)
    // the same number the calculator shows for the team with that build on (per rotation)
    const on = (id: string) => ({ ...team, members: team.members.map((m, i) => (i === 0 ? buildToMember(lib.builds.find((b) => b.id === id)!, lib, defaultMember('Navia').weapon)!.member : m)) })
    const rotations = p.rotation().rotations || 1
    for (const row of res.rows) expect(row.value * rotations / totalOf(on(row.build.id), 'en').total).toBeCloseTo(1, 9)
  })
})
