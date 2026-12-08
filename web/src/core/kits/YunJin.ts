// Port of GO libs/gi/sheets/src/Characters/YunJin/index.tsx.
import data from '../../data/characters/YunJin.json'
import type { Kit } from '../engine/types'
import { ascOf } from '../stats'
import { at, extendGeneric, hitTalentLevel, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const B = sp.burst
const boosts = { c3: 'burst', c5: 'skill' } as const
// GO dm.burst[1]: party Normal Attack DMG + Yun Jin's DEF (before % bonuses... GO uses premod.def) × (burst[1] + A4);
// passive2: +2.5/5/7.5/11.5% DEF by the number of elements in the party; C2 Normal DMG +15%
export const YunJin: Kit = extendGeneric(data, {
  buffs: [
    { id: 'burst', label: t('Flying Cloud Flag Formation: Normal Attack DMG from DEF', 'Облачный строй: урон обычных от защиты'), target: 'team',
      cond: { id: 'skill', label: t('Burst stacks active', 'Стаки взрыва активны'), kind: 'toggle', default: true },
      value: (c) => {
        const kinds = Object.values(c.tally.element).filter((n) => n >= 1).length
        const a4 = ascOf(c.member(c.owner)) >= 4 && kinds ? scalar(sp, 'passive2', Math.min(4, kinds) - 1) : 0
        const out: Record<string, number> = { normal_dmgInc: (c.premod[c.owner].def ?? 0) * (at(B[1], hitTalentLevel(c.member(c.owner), boosts, 'burst', c.total[c.owner])) + a4) }
        if (c.member(c.owner).constellation >= 2) out.normal_dmg_ = scalar(sp, 'constellation2', 0)
        return out
      } },
    { id: 'c6', label: t('C6: party Normal Attack SPD +12% in the Formation', 'C6: скорость обычной атаки отряда +12% в Облачном строе'), target: 'team', minConst: 6,
      cond: { id: 'skill', label: t('Burst stacks active', 'Стаки взрыва активны'), kind: 'toggle', default: true }, value: () => ({ atkSPD_: scalar(sp, 'constellation6', 0) }) },
    // C4: DEF +20% for 12s after she triggers Crystallize
    { id: 'c4', label: t('C4: DEF +20% after Crystallize', 'C4: защита +20% после Кристалла'), target: 'self', minConst: 4,
      cond: { id: 'c4AfterCrystallize', label: t('After Crystallize (12s)', 'После Кристалла (12 с)'), kind: 'toggle', default: true },
      value: () => ({ def_: scalar(sp, 'constellation4', 0) }) },
  ],
})
