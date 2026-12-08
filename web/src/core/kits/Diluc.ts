// Port of GO libs/gi/sheets/src/Characters/Diluc/index.tsx.
import data from '../../data/characters/Diluc.json'
import type { BuffCtx, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { extendGeneric, num, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
// GO: in the Burst, Pyro infusion; passive2: Pyro DMG +20% during the infusion; C1 DMG +15% vs enemies above 50% HP;
// C2 ATK +10% and ATK SPD +5% per stack (3); C6 Normal DMG and ATK SPD +30% after the Skill
const inBurst = (c: BuffCtx) => !!num(c.cond('Burst'))

export const Diluc: Kit = extendGeneric(data, {
  infusion: { element: 'pyro', when: inBurst },
  buffs: [
    { id: 'burst', label: t('Dawn: Pyro infusion (A4 Pyro DMG +20%)', 'Рассвет: пиро наделение (A4 пиро урон +20%)'), target: 'self',
      cond: { id: 'Burst', label: t('Pyro infusion active', 'Пиро наделение активно'), kind: 'toggle', default: true },
      value: (c) => (ascOf(c.member(c.owner)) >= 4 ? { pyro_dmg_: scalar(sp, 'passive2', 1) } : {}) },
    { id: 'c1', label: t('C1: DMG +15% vs enemies above 50% HP', 'C1: урон +15% по врагам с HP > 50%'), target: 'self', minConst: 1,
      cond: { id: 'DilucC1', label: t('Enemy HP above 50%', 'HP врага > 50%'), kind: 'toggle', default: true },
      value: () => ({ dmg_: scalar(sp, 'constellation1', 0) }) },
    { id: 'c2', label: t('C2: ATK +10%, ATK SPD +5% per stack', 'C2: атака +10%, скорость атаки +5% за стак'), target: 'self', minConst: 2,
      cond: { id: 'DilucC2', label: t('Stacks', 'Стаки'), kind: 'stacks', max: 3, default: 3 },
      value: (c) => ({ atk_: Math.min(3, num(c.cond('DilucC2'))) * scalar(sp, 'constellation2', 0), atkSPD_: Math.min(3, num(c.cond('DilucC2'))) * scalar(sp, 'constellation2', 1) }) },
    { id: 'c6', label: t('C6: Normal DMG and ATK SPD +30% after the Skill', 'C6: урон и скорость обычных +30% после навыка'), target: 'self', minConst: 6,
      cond: { id: 'DilucC6', label: t('After the Skill (6s)', 'После навыка (6 с)'), kind: 'toggle', default: true },
      value: () => ({ normal_dmg_: scalar(sp, 'constellation6', 1), atkSPD_: scalar(sp, 'constellation6', 2) }) },
  ],
})
