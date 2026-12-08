// Port of GO libs/gi/sheets/src/Characters/Bennett/index.tsx: talent rows from the generic kit, Burst ATK buff.
import data from '../../data/characters/Bennett.json'
import type { Kit } from '../engine/types'
import { at, extendGeneric, num, scalar, t, talentLevelOf, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const B = sp.burst
const boosts = { c3: 'skill', c5: 'burst' } as const
// GO dm.burst: 0 dmg, 1 regen %, 2 regen flat, 3 ATK bonus ratio (of Bennett's base ATK). C6: Sword, Claymore and
// Polearm users in the field also get a Pyro infusion (gcsim bennett/burst.go, Normal, Charged and Plunging Attacks)

export const Bennett: Kit = extendGeneric(data, {
  teamInfusion: { element: 'pyro', weapons: ['sword', 'claymore', 'polearm'], when: (c) => c.member(c.owner).constellation >= 6 && !!num(c.cond('activeInArea')) },
  buffs: [
    {
      id: 'burstAtk', label: t('Fantastic Voyage: ATK from base ATK', 'Фантастическое путешествие: атака от базовой атаки'), target: 'active',
      cond: { id: 'activeInArea', label: t('Active character in the field', 'Активный персонаж в поле'), kind: 'toggle', default: true },
      value: (c) => {
        const m = c.member(c.owner)
        const ratio = at(B[3], talentLevelOf(m, boosts, 'burst')) + (m.constellation >= 1 ? scalar(sp, 'constellation1', 0) : 0)
        return { atk: ratio * c.base[c.owner].atk }
      },
    },
    {
      id: 'c6', label: t('C6: Pyro DMG +15% in the field', 'C6: пиро урон +15% в поле'), target: 'active', minConst: 6,
      cond: { id: 'activeInArea', label: t('Active character in the field', 'Активный персонаж в поле'), kind: 'toggle', default: true },
      value: () => ({ pyro_dmg_: scalar(sp, 'constellation6', 0) }),
    },
  ],
})
