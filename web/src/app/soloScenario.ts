// The build finder's third goal, «Сам по себе» (Max, 5 Dec 2026: "General"): the best artifacts for the character as
// such, with no team. The character alone (no teammates' buffs, no resonance), against the team's enemy, plays its
// standard actions: those it has in a ready KQM team's rotation (its role there), else the default combo; gcsim runs
// that solo script and the run becomes the frozen rotation, as the rotation panel does for a team without a preset.
import type { MemberInput, TeamCtx, Enemy } from '../core/engine/types'
import type { Rotation } from '../core/engine/rotation'
import { defaultActions, expandScript, gcsimChar, gcsimConfig, actionsToScript, GCSIM_LACKS } from '../core/gcsim/config'
import { gcsimSample, loadGcsim } from '../core/gcsim/runner'
import { parseRun, passWindow } from '../core/gcsim/parse'
import { fixtureFromLogs, windowFixture } from '../core/gcsim/fixture'
import { specFor } from '../core/gcsim/charSpecs'
import { charTimed, gearTimed } from '../core/gcsim/gearMods'
import { rotationFromGcsim, type GcsimTimeline } from '../core/presets/gcsim'
import { PRESETS } from '../core/presets'

const LOOP_SECONDS = 120

/** the character's own actions in the first ready team (a KQM preset) that has it, in their order */
export function presetActions(key: string): string[] | undefined {
  const name = gcsimChar(key)
  if (!name) return undefined
  for (const p of PRESETS) {
    if (!p.script || !p.members.includes(key)) continue
    const acts: string[] = []
    for (const line of expandScript(p.script).split('\n')) {
      const sp = line.indexOf(' ')
      if (line.slice(0, sp) !== name) continue
      acts.push(...line.slice(sp + 1).replace(/;$/, '').split(',').map((x) => x.trim()).filter(Boolean))
    }
    if (acts.length) return acts
  }
  return undefined
}

/** the solo script: the preset role's actions, or the default combo (Skill, Burst, three Normal combos) */
export function soloScript(m: MemberInput): string {
  const team: TeamCtx = { members: [m], active: 0, conds: {}, enemy: { level: 100, res: 0.1 } }
  const acts = presetActions(m.key)
  return acts ? `${gcsimChar(m.key)} ${acts.join(', ')};` : actionsToScript(defaultActions(team), team)
}

export type SoloError = 'notInGcsim' | 'gearNotInGcsim' | 'failed'

/** the character alone on its standard rotation, as this engine computes it from gcsim's run */
export async function soloScenario(m: MemberInput, enemy: Enemy): Promise<{ ctx: TeamCtx; rotation: Rotation; script: string } | SoloError> {
  if (!gcsimChar(m.key)) return 'notInGcsim'
  if ([m.weapon.key, ...Object.keys(m.artifacts.sets)].some((k) => GCSIM_LACKS.has(k))) return 'gearNotInGcsim'
  const ctx: TeamCtx = { members: [m], active: 0, conds: {}, enemy: { ...enemy, count: undefined, hp: undefined } }
  const script = soloScript(m)
  try {
    await loadGcsim()
    const single = await gcsimSample(gcsimConfig(ctx, script, { duration: 40 }), 1)
    const loop = await gcsimSample(gcsimConfig(ctx, script, { duration: LOOP_SECONDS, loop: true }), 1)
    const src = passWindow(loop) ? loop : single
    const parsed = passWindow(loop) ? parseRun(loop, 1, LOOP_SECONDS) : parseRun(single, 1, 40)
    const fx = passWindow(src) ? windowFixture(fixtureFromLogs(src), parsed.startFrame, parsed.endFrame) : windowFixture(fixtureFromLogs(src), 0, parsed.endFrame, true)
    const base: GcsimTimeline = { fixture: fx, team: () => ctx, conds: {}, script, ...specFor(ctx) }
    const gear = gearTimed(ctx), chars = charTimed(ctx)
    const r = rotationFromGcsim({ ...base, timed: (q) => ({ ...base.timed?.(q), ...gear(q), ...chars(q) }) })
    if (!r.rotation.events.length) return 'failed'
    return { ctx, rotation: r.rotation, script }
  } catch {
    return 'failed'
  }
}
