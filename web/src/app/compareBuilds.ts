// One character on each of its builds (Max, 6 Dec 2026: «Сравнить» in Allogenes → Builds, and the builds by percent in
// the character's card): the same scenario for every build, each build with its own weapon and pieces. The scenario is
// the character alone on its standard rotation (the build finder's «Сам по себе», app/soloScenario.ts: one gcsim run),
// or a saved team the character is in (the calculator's number for the team with this build on).
import type { Lang, MemberInput, TeamCtx } from '../core/engine/types'
import { simulate } from '../core/engine/rotation'
import { gearUptimes } from '../core/gear/uptime'
import { buildToMember } from '../core/library/build'
import type { Build, Library } from '../core/library/types'
import { rotationOf, toCtx } from './calc'
import { soloScenario, type SoloError } from './soloScenario'
import { DEFAULT_ENEMY, defaultMember } from './state'
import type { SavedTeam } from './savedTeams'

export type CompareScene = { kind: 'solo' } | { kind: 'team'; team: SavedTeam }

export interface CompareRow {
  build: Build
  /** damage per rotation: the character's own (alone) or the team's */
  value: number
}

export type CompareResult = { rows: CompareRow[] } | { error: SoloError | 'noRotation' | 'noBuilds' }

/** the character's builds (a library character, by its id) */
export const charBuilds = (lib: Library, charId: string): Build[] => lib.builds.filter((b) => b.charId === charId)

const memberOf = (b: Build, lib: Library): MemberInput | undefined => buildToMember(b, lib, defaultMember(b.charKey).weapon)?.member

/** the builds' damage in the scene, best first */
export async function compareBuilds(lib: Library, builds: Build[], scene: CompareScene, lang: Lang): Promise<CompareResult> {
  const members = builds.map((b) => ({ b, m: memberOf(b, lib) })).filter((x): x is { b: Build; m: MemberInput } => !!x.m)
  if (!members.length) return { error: 'noBuilds' }
  const rows: CompareRow[] = []
  if (scene.kind === 'solo') {
    // the standard rotation from one build (the one worn in the game first: its gear is what gcsim plays), the same
    // frozen rotation for all, each build's set and weapon effects at their uptime on it
    const order = [...members].sort((x, y) => Number(!!y.b.ingame) - Number(!!x.b.ingame))
    let solo: Awaited<ReturnType<typeof soloScenario>> = 'failed'
    for (const { m } of order) {
      solo = await soloScenario(m, DEFAULT_ENEMY)
      if (typeof solo !== 'string' || solo === 'notInGcsim') break
    }
    if (typeof solo === 'string') return { error: solo }
    const rot = solo.rotation
    for (const { b, m } of members) {
      const ctx0: TeamCtx = { members: [m], active: 0, conds: {}, enemy: solo.ctx.enemy }
      const ctx: TeamCtx = { ...ctx0, conds: gearUptimes(ctx0, rot) }
      rows.push({ build: b, value: simulate(ctx, rot, lang).total / (rot.rotations || 1) })
    }
  } else {
    const t = scene.team.team
    const at = t.members.findIndex((x) => x.key === members[0].b.charKey)
    if (at < 0) return { error: 'noBuilds' }
    for (const { b, m } of members) {
      const team = { ...t, members: t.members.map((x, i) => (i === at ? m : x)) }
      const ctx = toCtx(team)
      const r = rotationOf(team, ctx, lang)
      if (!r) return { error: 'noRotation' }
      rows.push({ build: b, value: simulate(ctx, r.rotation, lang).total / (r.rotation.rotations || 1) })
    }
  }
  return { rows: rows.sort((a, b) => b.value - a.value) }
}
