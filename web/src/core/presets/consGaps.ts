// Constellations a preset's rotation does not fully cover (Max, 8 Dec 2026: «поставь метку, что созвездие не
// полностью реализуется, и предложи другой пресет»). A preset's rotation is one gcsim run at its sample's
// constellations; the calculator computes it for the team's own, so a constellation that adds hits or changes what the
// character does reaches it only in part. data/presetConsGaps.json (GEN_CONS_GAPS, core/gcsim/consGaps.gen.test.ts)
// holds, per preset and member, the constellations where the page's DPS is 2% or more off gcsim's run at that
// constellation; 3% gets a mark.
import data from '../../data/presetConsGaps.json'
import type { MemberInput } from '../engine/types'
import { PRESETS, presetFor, type Preset } from '.'

const GAPS = (data as unknown as { gaps: Record<string, Record<string, Record<string, number>>> }).gaps

export interface ConsGap {
  /** the member's slot */
  member: number
  key: string
  /** the member's constellation, and the one the preset's run had */
  cons: number
  sampleCons: number
  /** the team's DPS on the page against gcsim's at that constellation: -0.2 = 20% short */
  gap: number
  /** another preset with this character that covers this constellation, if there is one */
  alt?: Preset
}

/** a gap worth a mark: 3% (the file keeps 2% and more), the accuracy the site holds itself to against gcsim */
export const MARK_GAP = 0.03
const gapOf = (p: Preset, key: string, cons: number): number | undefined => {
  const g = GAPS[p.id]?.[key]?.[cons]
  return g !== undefined && Math.abs(g) >= MARK_GAP - 1e-9 ? g : undefined
}

/** another preset of the same carry whose rotation covers `key` at `cons` (a team built around someone else, or a
 * nuke for a looped rotation, answers another question): one gcsim ran with that constellation first, then the most
 * members in common */
export function altPreset(key: string, cons: number, current: Preset): Preset | undefined {
  const base = current.variantOf?.of ?? current.id
  const once = !!current.timeline?.fixture.once
  let best: { p: Preset; score: number } | undefined
  for (const p of PRESETS) {
    if (p.id === base || !p.members.includes(key) || p.members[0] !== current.members[0] || !!p.timeline?.fixture.once !== once) continue
    const sample = p.team().members
    // (the preset as the calculator would take it with this constellation: its variant where it has one)
    const q = presetFor(p.members, p.id, sample.map((m) => (m.key === key ? cons : m.constellation))) ?? p
    if (gapOf(q, key, cons) !== undefined) continue
    const exact = q.team().members.find((m) => m.key === key)?.constellation === cons
    const score = (exact ? 8 : 0) + p.members.filter((k) => current.members.includes(k)).length / 4
    if (!best || score > best.score) best = { p, score }
  }
  return best?.p
}

/** the team's members whose constellation the preset's rotation does not fully cover */
export function consGaps(preset: Preset, members: Pick<MemberInput, 'key' | 'constellation'>[]): ConsGap[] {
  const sample = preset.team().members
  const out: ConsGap[] = []
  members.forEach((m, i) => {
    const s = sample[i]
    if (!s || s.key !== m.key || s.constellation === m.constellation) return
    const gap = gapOf(preset, m.key, m.constellation)
    if (gap === undefined) return
    out.push({ member: i, key: m.key, cons: m.constellation, sampleCons: s.constellation, gap, alt: altPreset(m.key, m.constellation, preset) })
  })
  return out
}
