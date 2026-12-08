// Port of GO libs/gi/sheets/src/Characters/Razor/index.tsx (incl. the Hexerei "Secret Rite" locked passive).
import data from '../../data/characters/Razor.json'
import type { BuffCtx, HitDef, Kit } from '../engine/types'
import { at, extendGeneric, HEXEREI_TOGGLE, hexereiOn, hitTalentLevel, num, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const A = sp.auto
const B = sp.burst
const boosts = { c3: 'burst', c5: 'skill' } as const
// GO dm.burst: 0 Burst DMG, 1 Lightning Fang companion DMG = that Normal hit's MV × this (Electro, Burst DMG).
// lockedPassive (Witch's Homework done): 0 companion DMG + 70% ATK; 1 extra 150% ATK Electro hit (needs 2+ Hexerei);
// C1 DMG +10%, C2 CRIT Rate +10% vs HP < 30%, C4 enemy DEF −15% (pressed Skill), C6 100% ATK Electro bolt (Homework: CRIT +10% / +50%)
const homework = (c: BuffCtx) => !!num(c.cond('lockHomework'))
const cons = (c: BuffCtx) => c.member(c.owner).constellation
const companion = (n: number): HitDef => ({
  id: `fang${n + 1}`, label: t(`Lightning Fang: companion hit ${n + 1}`, `Клык молнии: удар спутника ${n + 1}`), talent: 'burst', element: 'electro', move: 'burst',
  kind: { type: 'talent', scaling: { atk: B[1] } },
  special: (c) => at(A[n], hitTalentLevel(c.member(c.owner), boosts, 'auto', c.total[c.owner])),
  extra: (c) => (homework(c) ? { burst_dmgInc: scalar(sp, 'lockedPassive', 0) * ownerTotal(c, 'atk') } : {}),
})
const c6Crit = (c: BuffCtx): Record<string, number> => (homework(c) && num(c.cond('lockC6Sigil')) ? { critRate_: scalar(sp, 'constellation6', 0), critDMG_: scalar(sp, 'constellation6', 1) } : {})

export const Razor: Kit = extendGeneric(data, {
  drop: ['burst1'],
  hits: [
    companion(0), companion(1), companion(2), companion(3),
    { id: 'hexHit', label: t('Hexerei: extra Electro hit (150% ATK)', 'Ведьмовство: доп. электро удар (150% атаки)'), talent: 'burst', element: 'electro', move: 'other',
      kind: { type: 'talent', scaling: ({ stats }) => scalar(sp, 'lockedPassive', 1) * (stats.atk ?? 0) }, enabled: hexereiOn },
    { id: 'c6', label: t('C6: Lupus Fulminis bolt (100% ATK)', 'C6: молния Lupus Fulminis (100% атаки)'), talent: 'auto', element: 'electro', move: 'other',
      kind: { type: 'talent', scaling: ({ stats }) => stats.atk ?? 0 }, enabled: (c) => cons(c) >= 6 },
  ],
  buffs: [
    HEXEREI_TOGGLE,
    { id: 'burstSpd', label: t('Lightning Fang: Normal Attack SPD bonus', 'Клык молнии: бонус скорости обычной атаки'), target: 'self',
      cond: { id: 'inBurst', label: t('In the Burst', 'Во взрыве'), kind: 'toggle', default: true },
      value: (c) => ({ atkSPD_: at(B[2], hitTalentLevel(c.member(c.owner), boosts, 'burst', c.total[c.owner])) }) },
    { id: 'c1', label: t('C1: DMG +10% after picking up an Elemental Orb/Particle', 'C1: урон +10% после подбора частицы'), target: 'self', minConst: 1,
      cond: { id: 'C1', label: t('Particle picked up (8s)', 'Частица подобрана (8 с)'), kind: 'toggle', default: true }, value: () => ({ dmg_: 0.1 }) },
    { id: 'c2', label: t('C2: CRIT Rate +10% vs enemies below 30% HP', 'C2: шанс крита +10% по врагам ниже 30% HP'), target: 'self', minConst: 2,
      cond: { id: 'C2', label: t('Enemy HP below 30%', 'HP врага ниже 30%'), kind: 'toggle', default: false }, value: () => ({ critRate_: 0.1 }) },
    { id: 'c4', label: t('C4: enemy DEF −15% (pressed Skill)', 'C4: защита врага −15% (короткий навык)'), target: 'team', minConst: 4,
      cond: { id: 'C4', label: t('Enemy hit by a pressed Claw and Thunder (7s)', 'Враг поражён коротким навыком (7 с)'), kind: 'toggle', default: true }, value: () => ({ enemyDefRed_: 0.15 }) },
    { id: 'c6Crit', label: t('C6 (Homework): CRIT Rate +10%, CRIT DMG +50% with the Sigil', 'C6 (задание): шанс крита +10%, крит. урон +50% с печатью'), target: 'self', minConst: 6,
      cond: { id: 'lockC6Sigil', label: t('C6 Sigil active (15s)', 'Печать C6 активна (15 с)'), kind: 'toggle', default: true }, value: c6Crit },
  ],
})
