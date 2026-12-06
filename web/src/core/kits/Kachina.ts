// Port of GO libs/gi/sheets/src/Characters/Kachina/index.tsx (talent hits from the generic table).
import data from '../../data/characters/Kachina.json'
import type { Kit } from '../engine/types'
import { ascOf } from '../stats'
import { extendGeneric, num, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
// GO passive1 (A1): her Geo DMG +20% after a Nightsoul Burst; passive2 (A4): Skill DMG + 20% DEF; C4 the active character's
// DEF +8/12/16/20% for 1/2/3/4+ enemies in the Turbo Drill Field; C6 extra 200% DEF Geo hit
export const Kachina: Kit = extendGeneric(data, {
  hits: [
    { id: 'c6', label: t('C6: extra hit (200% DEF)', 'C6: доп. удар (200% защиты)'), talent: 'skill', element: 'geo', move: 'other',
      kind: { type: 'talent', scaling: ({ stats }) => scalar(sp, 'constellation6', 0) * (stats.def ?? 0) }, enabled: (c) => c.member(c.owner).constellation >= 6 },
  ],
  buffs: [
    { id: 'a1', label: t('A1: Geo DMG +20% after a Nightsoul Burst', 'A1: гео урон +20% после всплеска Ночной души'), target: 'self', minAsc: 1,
      cond: { id: 'a1NightsoulBurst', label: t('After a Nightsoul Burst (12s)', 'После всплеска (12 с)'), kind: 'toggle', default: true }, value: () => ({ geo_dmg_: scalar(sp, 'passive1', 0) }) },
    { id: 'a4', label: t('A4: Skill DMG + 20% DEF', 'A4: урон навыка + 20% защиты'), target: 'self', minAsc: 4,
      value: (c) => (ascOf(c.member(c.owner)) >= 4 ? { skill_dmgInc: scalar(sp, 'passive2', 0) * ownerTotal(c, 'def') } : {}) },
    // C4: "the active character within the field" (game text)
    { id: 'c4', label: t('C4: active character DEF +8–20% by enemies in the field', 'C4: защита активного +8–20% по числу врагов в поле'), target: 'active', minConst: 4,
      cond: { id: 'c4Opponents', label: t('Enemies nearby (4 means 4 or more)', 'Врагов рядом (4 — четыре и больше)'), kind: 'stacks', max: 4, default: 1 },
      value: (c) => { const n = Math.min(4, num(c.cond('c4Opponents'))); return n ? { def_: scalar(sp, 'constellation4', n - 1) } : {} } },
  ],
})
