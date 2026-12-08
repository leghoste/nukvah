// What the team picker (app/TeamPicker.tsx) shows of a preset: its name without the "(gcsim timeline)" mark, the
// rotation written out (its description's first sentence), each step with the character who does it, and the damage
// of one rotation from the preset's own gcsim sample (the KQM guides' gear), with its length.
import type { Lang } from '../core/engine/types'
import { getCharacter } from '../core/engine/registry'
import { simulate } from '../core/engine/rotation'
import type { Preset } from '../core/presets'
import { sampleSeconds } from '../core/presets/gcsim'
import charIndex from '../data/characterIndex.json'

const INDEX = new Map((charIndex as { key: string; name: Record<Lang, string> }[]).map((c) => [c.key, c.name]))

/** preset names end in "(gcsim timeline)" where the rotation comes from a gcsim run; menus and cards leave it out */
export const GCSIM_SUFFIX = /\s*\((gcsim timeline|таймлайн gcsim)\)$/
export const presetName = (p: Preset, lang: Lang) => p.name[lang].replace(GCSIM_SUFFIX, '')

/** the rotation as the description writes it: its first sentence, up to a colon that starts a remark */
export function rotationText(p: Preset, lang: Lang): string {
  const d = p.description[lang]
  const first = d.match(/^(.+?[^.\s])\.(?:\s+(?=[A-ZА-ЯЁ«(])|$)/)?.[1] ?? d
  return first.split(/:\s/)[0]
}

/** the rotation's steps (split at the arrows), each with the member who acts in it where its first word names one */
export function rotationSteps(p: Preset, lang: Lang): { member?: string; text: string }[] {
  // (a name that lists the members, "Клоринда / Фишль / Нахида / Куки Синобу", names them as the steps do)
  const titled = presetName(p, lang).split(' / ')
  const own = titled.length === p.members.length ? titled : []
  const names = p.members.map((k, i) => {
    // (the site's names and the kit's, which can differ: Эскоффье / Эскофье)
    const ns = [getCharacter(k).name, INDEX.get(k)].filter((n): n is Record<Lang, string> => !!n)
    const all = [...ns.flatMap((n) => [n.en, n.ru]), ...(own[i] ? [own[i]] : [])]
    // a step names a character by the name's first or last word (Kazuha, Kuki, Traveler) or in full
    const words = new Set(all.flatMap((n) => [n, ...n.split(' ')]).filter((w) => w.length > 1 && !/^\(/.test(w) && !/^[CС]\d$/.test(w)))
    return { k, words: [...words].sort((a, b) => b.length - a.length) }
  })
  return rotationText(p, lang).split(/\s*→\s*/).map((s) => {
    // (the name may end in a comma or colon: "Кэ Цин, то же комбо")
    for (const { k, words } of names) for (const w of words) if (s.startsWith(w) && /^([\s,:]|$)/.test(s.slice(w.length))) return { member: k, text: s.slice(w.length).replace(/^[,:]/, '').trim() }
    // a name spelt one letter off (a description's Колумбина for the site's Коломбина, a case ending: Иллуги)
    const first = s.split(' ')[0]
    if (first.length >= 5) for (const { k, words } of names) if (words.some((w) => w.length >= 5 && oneOff(w, first))) return { member: k, text: s.slice(first.length).trim() }
    return { text: s }
  })
}

/** two words one edit apart (a letter changed, added or dropped) */
function oneOff(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  const ra = a.slice(i + (a.length >= b.length ? 1 : 0)), rb = b.slice(i + (b.length >= a.length ? 1 : 0))
  return ra === rb
}

export interface PresetStats {
  /** damage of one rotation, its length in seconds, and the DPS */
  total: number
  seconds: number
  dps: number
  /** a nuke (Fixture.once): its damage is for its window from the fight's start, shown without DPS */
  once?: boolean
}
const stats = new Map<string, PresetStats | null>()

/** from the preset's own gcsim sample (no engine run): what gcsim dealt over the sample, per rotation it holds.
 * null for a preset without a sample (computed by statsLater) */
export function presetStats(p: Preset): PresetStats | null {
  if (stats.has(p.id)) return stats.get(p.id)!
  const fx = p.timeline?.fixture
  // (none kept for a preset without a sample: statsLater runs the engine for it)
  if (!fx) return null
  let out: PresetStats | null = null
  {
    const all = fx.hits.reduce((a, h) => a + h.avg, 0) + fx.trans.reduce((a, h) => a + h.avg, 0)
    // (the sample's length as the rotation takes it: core/presets/gcsim.ts rotationFromGcsim)
    const seconds = sampleSeconds(fx)
    const n = p.timeline?.rotations ?? 1
    if (seconds > 0 && all > 0) out = { total: all / n, seconds: seconds / n, dps: all / seconds, ...(fx.once ? { once: true } : {}) }
  }
  stats.set(p.id, out)
  return out
}

/** a preset without a gcsim sample (this engine's own rotation, Zibai's): its numbers from a run of the engine, off
 * the main thread's first paint */
export function statsLater(p: Preset, done: (s: PresetStats | null) => void): () => void {
  if (stats.has(p.id)) { done(stats.get(p.id)!); return () => {} }
  const id = setTimeout(() => {
    let out: PresetStats | null = null
    try {
      const rot = p.rotation(), sim = simulate(p.team(), rot)
      const n = rot.rotations ?? 1
      if (rot.duration > 0) out = { total: sim.total / n, seconds: rot.duration / n, dps: sim.total / rot.duration, ...(rot.once ? { once: true } : {}) }
    } catch { out = null }
    stats.set(p.id, out)
    done(out)
  }, 60)
  return () => clearTimeout(id)
}
