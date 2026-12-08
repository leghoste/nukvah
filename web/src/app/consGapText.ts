// Words for a constellation the preset's rotation covers only in part (core/presets/consGaps.ts), and for the rotations
// a preset has for its members' constellations
import type { Lang } from '../core/engine/types'
import { getCharacter } from '../core/engine/registry'
import type { ConsGap } from '../core/presets/consGaps'
import type { presetRotations } from '../core/presets'

export function consGapText(g: ConsGap, lang: Lang): string {
  const name = getCharacter(g.key).name[lang]
  const p = Math.round(Math.abs(g.gap) * 100)
  if (g.gap < 0) return lang === 'ru'
    ? `${name}: C${g.cons} в этой ротации учтено не полностью, урон на ${p}% ниже, чем в gcsim`
    : `${name}: C${g.cons} is only partly covered by this rotation, ${p}% less damage than gcsim`
  return lang === 'ru'
    ? `${name}: ротация рассчитана на C${g.sampleCons}, на C${g.cons} урон на ${p}% выше, чем в gcsim`
    : `${name}: the rotation is built for C${g.sampleCons}; at C${g.cons} it deals ${p}% more than gcsim`
}

/** the label before the other preset's name: one gcsim ran with this very constellation, or just another */
export function consGapAltLabel(g: ConsGap, lang: Lang): string {
  const exact = g.alt?.team().members.find((m) => m.key === g.key)?.constellation === g.cons
  return exact ? (lang === 'ru' ? `Пресет с C${g.cons}:` : `Preset with C${g.cons}:`) : (lang === 'ru' ? 'Другой пресет:' : 'Another preset:')
}

type Rot = ReturnType<typeof presetRotations>[number]
/** a rotation's button among a preset's own (core/presets presetRotations): the member's constellations it is for,
 * "Муалани C0–C1" for the base, "Муалани C2+" for the variant */
export function rotationLabel(rots: Rot[], i: number, lang: Lang): string {
  const r = rots[i]
  const key = r.key ?? rots[1]?.key
  if (!key) return ''
  const from = r.key ? r.cons : 0
  const next = rots.slice(i + 1).find((x) => x.key === key)
  const range = next ? (next.cons - 1 === from ? `C${from}` : `C${from}–C${next.cons - 1}`) : from === 6 ? 'C6' : `C${from}+`
  return `${getCharacter(key).name[lang]} ${range}`
}
