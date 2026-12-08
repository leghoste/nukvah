// Port of GO libs/gi/sheets/src/Characters/Rosaria/index.tsx.
import data from '../../data/characters/Rosaria.json'
import type { Kit } from '../engine/types'
import { extendGeneric, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
// GO: passive1 CRIT Rate +12% when attacking from behind; passive2: party (not Rosaria) CRIT Rate + 15% of hers (max 15%)
// after the Burst; C1 Normal DMG +10% after a crit; C6 Physical RES −20%
export const Rosaria: Kit = extendGeneric(data, {
  buffs: [
    { id: 'a1', label: t('A1: CRIT Rate +12% (Skill from behind)', 'A1: шанс крита +12% (навык со спины)'), target: 'self', minAsc: 1,
      cond: { id: 'RosariaA1', label: t('Skill hit from behind', 'Навык со спины'), kind: 'toggle', default: true },
      value: () => ({ critRate_: scalar(sp, 'passive1', 0) }) },
    { id: 'a4', label: t('A4: party CRIT Rate + 15% of her CRIT Rate', 'A4: шанс крита отряду + 15% от шанса Розарии'), target: 'others', minAsc: 4,
      cond: { id: 'RosariaA4', label: t('After the Burst (10s)', 'После взрыва (10 с)'), kind: 'toggle', default: true },
      // fixed when the Burst is cast (gcsim: a4() at cast): a rotation gives that amount as Rosaria.a4Amount, without one it is the live value
      value: (c) => {
        const snap = c.cond('a4Amount')
        return { critRate_: typeof snap === 'number' && snap > 0 ? snap : Math.min(scalar(sp, 'passive2', 2), scalar(sp, 'passive2', 0) * (c.premod[c.owner].critRate_ ?? 0)) }
      } },
    { id: 'c1', label: t('C1: Normal DMG and ATK SPD +10% after a crit', 'C1: урон обычных и скорость атаки +10% после крита'), target: 'self', minConst: 1,
      cond: { id: 'RosariaC1', label: t('After a CRIT hit (4s)', 'После крита (4 с)'), kind: 'toggle', default: true },
      value: () => ({ normal_dmg_: scalar(sp, 'constellation1', 1), atkSPD_: scalar(sp, 'constellation1', 0) }) },
    { id: 'c6', label: t('C6: Physical RES −20%', 'C6: физ. сопротивление −20%'), target: 'team', minConst: 6,
      cond: { id: 'RosariaC6', label: t('Enemy hit by the Burst', 'Враг поражён взрывом'), kind: 'toggle', default: true },
      value: () => ({ physical_enemyRes_: -scalar(sp, 'constellation6', 0) }) },
  ],
})
