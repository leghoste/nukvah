// Dahlia (GO libs/gi/sheets/src/Characters/Dahlia/index.tsx): his passives and constellations give ATK SPD and shield
// strength only, so the talent hits from the generic table are his whole damage kit. ATK SPD (gcsim dahlia/asc.go):
// A4 the on-field character under Favonian Favor, 0.5% per 1,000 of Dahlia's Max HP up to 20%; C6 10% more.
import data from '../../data/characters/Dahlia.json'
import type { Kit } from '../engine/types'
import { ascOf } from '../stats'
import { extendGeneric, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const favor = { id: 'favonianFavor', label: t('On-field character under Favonian Favor', 'Активный под Милостью Фавония'), kind: 'toggle' as const, default: true }

export const Dahlia: Kit = extendGeneric(data, {
  buffs: [
    { id: 'a4', label: t('A4: on-field ATK SPD from Max HP (up to 20%)', 'A4: скорость атаки активного от макс. HP (до 20%)'), target: 'active', minAsc: 4, cond: favor,
      value: (c) => (ascOf(c.member(c.owner)) >= 4 ? { atkSPD_: Math.min(scalar(sp, 'passive2', 1), scalar(sp, 'passive2', 0) * ownerTotal(c, 'hp')) } : {}) },
    { id: 'c6', label: t('C6: on-field ATK SPD +10%', 'C6: скорость атаки активного +10%'), target: 'active', minConst: 6, cond: favor,
      value: () => ({ atkSPD_: scalar(sp, 'constellation6', 0) }) },
  ],
})
