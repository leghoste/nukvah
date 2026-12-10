// The rotation when the team changes (Max, 9 Dec 2026: replacing a character wiped the whole rotation and rebuilt a short
// default one). The other members' actions stay as they were; only the slot that changed is touched.
import { supportCombo, type GcsimAction } from '../core/gcsim/config'
import { CAPS, gcsimAllows } from './RotationEditor'

const MOVE = new Set(['dash', 'jump', 'walk', 'wait'])
const kindOf = (a: string) => a.replace(/[:[].*$/, '')

/** one action of the character who left, as the newcomer's action of the same kind; undefined: the newcomer has none
 * (plunges and holds belong to the old kit: Kazuha's plunge after his Skill) */
function swapAct(a: string, to: string): string | undefined {
  const m = /^([a-z_]+)(?:\[[^\]]*\])?(:\d+)?$/.exec(a)
  if (!m) return undefined
  const [, k, n = ''] = m
  // (a stay on the field is the old kit's: Mizuki in Dreamdrifter)
  if (k === 'wait') return undefined
  if (k === 'skill' || k === 'burst' || k === 'attack' || MOVE.has(k)) return k + n
  if (k === 'charge' || k === 'aim') {
    const other = k === 'charge' ? 'aim' : 'charge'
    const as = gcsimAllows(to, k) ? k : gcsimAllows(to, other) ? other : undefined
    return as && as + n
  }
  return undefined
}

/** member `slot` replaced by character `to`: each of the old character's turns becomes the newcomer's, action by action
 * of the same kind (Skill, Burst, attacks, Charged Attack, movement); a turn left with movement only goes */
export function replaceMember(acts: GcsimAction[], slot: number, to: string): GcsimAction[] {
  const out: GcsimAction[] = []
  let turn: GcsimAction[] = []
  const flush = () => { if (turn.some((x) => !MOVE.has(kindOf(x.a)))) out.push(...turn); turn = [] }
  for (const x of acts) {
    if (x.member !== slot) { flush(); out.push(x); continue }
    const a = swapAct(x.a, to)
    if (!a) continue
    // (a Charged Attack that gcsim starts only from a Normal Attack: the editor puts an N1 before it too)
    if (a.startsWith('charge') && CAPS[to]?.charge === 2 && !turn.at(-1)?.a.startsWith('attack')) turn.push({ member: slot, a: 'attack' })
    turn.push({ member: slot, a })
  }
  flush()
  return out
}

/** member `slot` left the team: their actions go, the later members move up one place */
export const removeMember = (acts: GcsimAction[], slot: number): GcsimAction[] =>
  acts.filter((x) => x.member !== slot).map((x) => (x.member > slot ? { ...x, member: x.member - 1 } : x))

/** character `key` joined as member `slot`: their usual support turn opens the rotation, as in a default one */
export const addMember = (acts: GcsimAction[], slot: number, key: string): GcsimAction[] =>
  [...supportCombo(key).map((a) => ({ member: slot, a })), ...acts]
