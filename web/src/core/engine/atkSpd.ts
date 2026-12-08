// ATK SPD as gcsim (cc50429) applies it. gcsim keeps one stat for the game's ATK SPD and Normal Attack SPD
// (attributes.AtkSpd) and reads it when an action starts (internal/frames/frames.go NewAttackFunc). It shortens the
// frames until the next action can start; the hits keep their own timing, and the next action still waits for the
// action's CanQueueAfter (its hitmark for a Normal Attack), so a Normal Attack cancelled by a Skill, a Burst, a dash,
// a jump or a swap at its hitmark gains nothing. Shortened: every Normal Attack (Varesa's not: gcsim gives hers fixed
// frames), the Charged Attacks of Itto, Noelle, Wanderer and Ifa (their charge.go).
import type { Stats } from './types'

/** the most ATK SPD that counts: gcsim's cap (frames.go; docs.gcsim.app/mechanics/atk_spd "caps at 0.6"); the game
 * wiki suspects one at about +63% */
export const ATK_SPD_CAP = 0.6

/** gcsim's AtkSpdAdjust: the first 10% count in full, what lies above it at half, 60% at most; whole frames are dropped */
export function atkSpdFrames(f: number, s: number): number {
  const x = Math.min(s, ATK_SPD_CAP)
  return f - Math.trunc(Math.min(x, 0.1 + (x - 0.1) / 2) * f)
}

const CHARGE = new Set(['AratakiItto', 'Noelle', 'Wanderer', 'Ifa'])
const FIXED = new Set(['Varesa'])

/** whether ATK SPD shortens this action of the character (a gcsim action: attack, attack:3, charge...) */
export function spedUp(key: string, action: string): boolean {
  const b = action.replace(/[:[].*$/, '')
  if (b === 'attack') return !FIXED.has(key)
  if (b === 'charge') return CHARGE.has(key)
  return false
}

/** frames from an action's start to the next one's under ATK SPD s: `c` its cancel frames into that next action,
 * `queue` its CanQueueAfter (the next action never starts before it) */
export const spedFrames = (c: number, s: number, queue = 0) => Math.max(queue, atkSpdFrames(c, s))

/** the member's ATK SPD (fraction) from its stats */
export const atkSpdOf = (st: Stats | undefined) => st?.atkSPD_ ?? 0
