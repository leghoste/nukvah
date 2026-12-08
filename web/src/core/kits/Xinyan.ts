// Port of GO libs/gi/sheets/src/Characters/Xinyan/index.tsx (talent hits from the generic table).
import data from '../../data/characters/Xinyan.json'
import type { Kit } from '../engine/types'
import { extendGeneric, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
// GO passive2 (A4): the shielded on-field character's Physical DMG +15%; C4 enemy Physical RES −15% after a Skill hit;
// C6 Charged Attack ATK + 50% of DEF
// Riff Revolution's initial hit is Physical (game text, GO dmgFormulas.burst.dmg), its DoT Pyro
export const Xinyan: Kit = extendGeneric(data, {
  drop: ['burst0'],
  hits: [
    { id: 'burst', label: t('Burst DMG (Physical)', 'Урон взрыва (физический)'), talent: 'burst', element: 'physical', move: 'burst',
      kind: { type: 'talent', scaling: { atk: sp.burst[0] } },
      // C2: its CRIT Rate +100%
      extra: (c) => (c.member(c.owner).constellation >= 2 ? { burst_critRate_: scalar(sp, 'constellation2', 0) } : {}) },
  ],
  buffs: [
    { id: 'c1', label: t('C1: Normal and Charged ATK SPD +12% after a crit', 'C1: скорость обычных и заряженных атак +12% после крита'), target: 'self', minConst: 1,
      cond: { id: 'c1AfterCrit', label: t('After a CRIT hit (5s)', 'После крита (5 с)'), kind: 'toggle', default: true }, value: () => ({ atkSPD_: scalar(sp, 'constellation1', 0) }) },
    { id: 'a4', label: t('A4: shielded on-field character Physical DMG +15%', 'A4: физ. урон активного под щитом +15%'), target: 'active', minAsc: 4,
      cond: { id: 'p2Shield', label: t('Protected by her shield', 'Под её щитом'), kind: 'toggle', default: true }, value: () => ({ physical_dmg_: scalar(sp, 'passive2', 0) }) },
    { id: 'c4', label: t('C4: enemy Physical RES −15% after a Skill hit', 'C4: физ. сопротивление врага −15% после удара навыка'), target: 'team', minConst: 4,
      cond: { id: 'c4SkillHit', label: t('Hit by the Skill (12s)', 'Поражён навыком (12 с)'), kind: 'toggle', default: true }, value: () => ({ physical_enemyRes_: scalar(sp, 'constellation4', 0) }) },
    // GO models it as a toggle the player sets while doing Charged Attacks
    { id: 'c6', label: t('C6: ATK + 50% DEF while doing Charged Attacks', 'C6: атака + 50% защиты во время заряженных атак'), target: 'self', minConst: 6,
      cond: { id: 'c6Charged', label: t('Doing Charged Attacks', 'Заряженные атаки'), kind: 'toggle', default: false },
      value: (c) => ({ atk: scalar(sp, 'constellation6', 1) * ownerTotal(c, 'def') }) },
  ],
})
