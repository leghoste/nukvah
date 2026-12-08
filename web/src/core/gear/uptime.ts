// Default uptime of weapon and set effects on a preset's rotation (Max: the average uptime is the default, as for kit
// buffs). A window opens at each trigger of the holder (Skill/Burst cast, own hit, any party hit, swapping out) and
// lasts the effect's duration from GO's sheet (data/gear.json), respecting its cooldown; the uptime is the share of the
// receivers' hits it covers (the holder's for a self buff, everyone's for a team buff). Effects whose trigger the
// rotation does not show (shields, HP thresholds, enemy auras, stacks) keep their default.
import type { HitEvent, Rotation } from '../engine/rotation'
import type { TeamCtx } from '../engine/types'
import { getCharacter, getKit } from '../engine/registry'
import type { Move } from '../engine/types'
import { goCondId, goSet, goWeapon } from './goGear'

interface Meta { id: string; trigger: string; team: boolean; dur?: number; cd?: number; extend?: number; extendMax?: number; states: string[]; name: { en: string } }
const ELEMENTS = ['anemo', 'geo', 'electro', 'hydro', 'pyro', 'cryo', 'dendro']

export function gearUptimes(team: TeamCtx, rot: Rotation, units?: { member: number; a: string; f: number }[]): Record<string, number | boolean> {
  const out: Record<string, number | boolean> = {}
  const hits = rot.events.filter((e): e is HitEvent => 'hit' in e).sort((a, b) => a.t - b.t)
  team.members.forEach((m, i) => {
    const items: [string, { conds?: Meta[]; team?: Record<string, unknown> } | undefined][] = [[m.weapon.key, goWeapon(m.weapon.key)], ...Object.entries(m.artifacts.sets).filter(([, n]) => n >= 2).map(([k]) => [k, goSet(k)] as [string, { conds?: Meta[]; team?: Record<string, unknown> } | undefined])]
    for (const [item, it] of items)
      for (const c of it?.conds ?? []) {
        // an effect while the holder is off-field (Golden Troupe's and Aubade's 4-piece, Sacrificial Jade, Rainbow
        // Serpent's Rain Bow): the share of the holder's hits dealt with someone else on the field
        if (c.trigger === 'offField' && c.states.length === 1) {
          const own = hits.filter((h) => h.member === i)
          if (!own.length) continue
          const off = own.filter((h) => (h.active ?? rot.active) !== i).length / own.length
          out[`${m.key}.${goCondId(item, c.id)}`] = off >= 0.995 ? true : off <= 0.005 ? false : Math.round(off * 100) / 100
          continue
        }
        if (!c.dur || c.states.length !== 1) continue
        // an effect tied to one element (VV's Hydro swirl, Scroll's Pyro reaction) never happens without that element
        const ele = ELEMENTS.find((e) => c.id.toLowerCase().endsWith(e) || c.states[0] === e)
        if (ele && !team.members.some((x) => getCharacter(x.key).element === ele)) { out[`${m.key}.${goCondId(item, c.id)}`] = false; continue }
        // (GO's sheets give an effect a hit of some kind starts the generic trigger 'enemy': its name says which)
        const kinds = c.trigger === 'enemy' ? hitKinds(c.name.en) : undefined
        const starts = kinds ? hits.filter((h) => h.member === i && (kinds === 'any' || kinds.includes(moveOf(team, h)!))).map((h) => h.t) : triggers(c.trigger, i, hits, units)
        if (!starts) continue
        // windows with the cooldown between their starts (a refresh inside a window extends it)
        const ws: { a: number; b: number }[] = []
        let lastStart = -Infinity
        for (const t of starts) {
          if (c.cd && t - lastStart < c.cd) continue
          lastStart = c.cd ? t : lastStart
          const last = ws.at(-1)
          if (last && t <= last.b) last.b = Math.max(last.b, t + c.dur)
          else ws.push({ a: t, b: t + c.dur })
        }
        // effects the holder's hits extend (A Thousand Blazing Suns: +2s per hit, 6s at most per window)
        if (c.extend) for (const w of ws) {
          let ext = 0
          for (const h of hits) if (h.member === i && h.t > w.a && h.t <= w.b && ext < (c.extendMax ?? Infinity)) { const d = Math.min(c.extend, (c.extendMax ?? Infinity) - ext); w.b += d; ext += d }
        }
        // (GO marks some self buffs as shown to the team, Gilded Dreams' and Engulfing Lightning's: an effect reaches the
        // others only when the item has a team part)
        const teamWide = c.team && Object.keys(it?.team ?? {}).length > 0
        const recv = hits.filter((h) => (teamWide ? true : h.member === i))
        if (!recv.length) continue
        const covered = recv.filter((h) => ws.some((w) => h.t >= w.a && h.t <= w.b)).length / recv.length
        out[`${m.key}.${goCondId(item, c.id)}`] = covered >= 0.995 ? true : covered <= 0.005 ? false : Math.round(covered * 100) / 100
      }
  })
  return out
}

/** the hits that start an effect named "After hitting an opponent with …" (undefined: the name says something else,
 * a defeat, an enemy's state or a reaction, which the rotation does not show) */
function hitKinds(name: string): Move[] | 'any' | undefined {
  if (name === 'After hitting an opponent') return 'any'
  const m = /^After hitting an opponent with an? (Normal Attack|Charged Attack|Plunging Attack|Normal\/Charged\/Plunging Attack|Elemental Skill|Elemental Burst)$/.exec(name)
  if (!m) return undefined
  const of: Record<string, Move[]> = { 'Normal Attack': ['normal'], 'Charged Attack': ['charged'], 'Plunging Attack': ['plunging'], 'Normal/Charged/Plunging Attack': ['normal', 'charged', 'plunging'], 'Elemental Skill': ['skill'], 'Elemental Burst': ['burst'] }
  return of[m[1]]
}
/** a hit's kind by its kit row */
const moveOf = (team: TeamCtx, h: HitEvent): Move | undefined => getKit(team.members[h.member].key)?.hits.find((x) => x.id === h.hit)?.move

function triggers(kind: string, i: number, hits: HitEvent[], units?: { member: number; a: string; f: number }[]): number[] | undefined {
  const casts = (re: RegExp) => (units ? units.filter((u) => u.member === i && re.test(u.a)).map((u) => u.f / 60) : undefined)
  switch (kind) {
    case 'skill': return casts(/^skill/)
    case 'burst': return casts(/^burst/)
    case 'skillOrBurst': return casts(/^(skill|burst)/)
    case 'hit': return hits.filter((h) => h.member === i).map((h) => h.t)
    case 'teamHit': return hits.map((h) => h.t)
    case 'swapOut': {
      // the holder leaves the field: the first hit with someone else active after one with the holder active
      const out: number[] = []
      let prev: number | undefined
      for (const h of hits) { const a = h.active ?? 0; if (prev === i && a !== i) out.push(h.t); prev = a }
      return out
    }
    default: return undefined
  }
}
