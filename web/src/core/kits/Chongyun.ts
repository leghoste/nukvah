// Port of GO libs/gi/sheets/src/Characters/Chongyun/index.tsx (talent hits from the generic table).
import data from '../../data/characters/Chongyun.json'
import type { Kit } from '../engine/types'
import { getCharacter } from '../engine/registry'
import { ascOf } from '../stats'
import { extendGeneric, num, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
// GO: passive2 (A4) when the field ends, a spirit blade deals 100% of the Skill DMG and lowers Cryo RES by 10%; C1 three
// ice blades (50% ATK each); C6 Burst DMG +15% vs enemies with a lower HP %. The field infuses Sword, Claymore and
// Polearm users in it with Cryo, which no other infusion overrides; A1: their Normal Attack SPD +8% (gcsim
// chongyun/skill.go: the on-field character, while the field lasts).
export const Chongyun: Kit = extendGeneric(data, {
  teamInfusion: { element: 'cryo', weapons: ['sword', 'claymore', 'polearm'], when: (c) => !!num(c.cond('a1Field')) },
  hits: [
    { id: 'a4Blade', label: t('A4: spirit blade (100% of Skill DMG)', 'A4: призрачный клинок (100% урона навыка)'), talent: 'skill', element: 'cryo', move: 'skill',
      kind: { type: 'talent', scaling: { atk: S[0] } }, special: () => scalar(sp, 'passive2', 0), enabled: (c) => ascOf(c.member(c.owner)) >= 4 },
    { id: 'c1', label: t('C1: ice blade (50% ATK, each of 3)', 'C1: ледяной клинок (50% атаки, каждый из 3)'), talent: 'auto', element: 'cryo', move: 'other',
      kind: { type: 'talent', scaling: ({ stats }) => scalar(sp, 'constellation1', 0) * (stats.atk ?? 0) }, enabled: (c) => c.member(c.owner).constellation >= 1 },
  ],
  buffs: [
    { id: 'a1', label: t('A1: Normal Attack SPD +8% in the field (Sword, Claymore, Polearm)', 'A1: скорость обычной атаки +8% в поле (меч, двуручный меч, древковое)'), target: 'team', minAsc: 1,
      cond: { id: 'a1Field', label: t('In the field', 'В поле'), kind: 'toggle', default: true },
      value: (c) => (['sword', 'claymore', 'polearm'].includes(getCharacter(c.member(c.target).key).weaponType) ? { atkSPD_: scalar(sp, 'passive1', 0) } : {}) },
    { id: 'a4', label: t('A4: enemy Cryo RES −10%', 'A4: крио сопротивление врага −10%'), target: 'team', minAsc: 4,
      cond: { id: 'asc4', label: t('Hit by the spirit blade (8s)', 'Поражён призрачным клинком (8 с)'), kind: 'toggle', default: true },
      value: () => ({ cryo_enemyRes_: scalar(sp, 'passive2', 1) }) },
    { id: 'c6', label: t('C6: Burst DMG +15% vs enemies with a lower HP %', 'C6: урон взрыва +15% по врагам с меньшим % HP'), target: 'self', minConst: 6,
      cond: { id: 'c6', label: t('Enemy HP % lower than Chongyun’s', 'У врага % HP ниже'), kind: 'toggle', default: true }, value: (c) => (num(c.cond('c6')) ? { burst_dmg_: scalar(sp, 'constellation6', 0) } : {}) },
  ],
})
