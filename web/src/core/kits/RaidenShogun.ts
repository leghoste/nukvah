// Port of GO libs/gi/sheets/src/Characters/RaidenShogun/index.tsx.
import data from '../../data/characters/RaidenShogun.json'
import { burstEnergyCost } from '../engine/registry'
import type { BuffCtx, HitDef, Kit, Move } from '../engine/types'
import { ascOf } from '../stats'
import { at, extendGeneric, num, ownerTalentLevel, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
const B = sp.burst
const boosts = { c3: 'burst', c5: 'skill' } as const
// GO dm.skill: 0 skill, 1 Eye coordinated attack, 3 Burst DMG bonus per Energy
// GO dm.burst: 0 Musou Shinsetsu, 1 resolve bonus (initial), 2 resolve bonus (infused), 4..9 Musou Isshin N1..N5,
// 10/11 charged, 13..15 plunge
const resolves = (c: BuffCtx) => Math.min(60, Math.max(0, num(c.cond('burstResolve'))))
const burstLv = (c: BuffCtx) => ownerTalentLevel(c, boosts, 'burst')

/** Musou attacks: (talent MV + resolve bonus × stacks) × ATK, Electro, counted as Burst DMG. */
function musou(i: number, id: string, en: string, ru: string, initial = false): HitDef {
  return {
    id, label: t(en, ru), talent: 'burst', element: 'electro', move: 'burst' as Move,
    kind: { type: 'talent', scaling: { atk: B[i] } },
    special: (c) => {
      const lv = burstLv(c)
      const mv = at(B[i], lv)
      const bonus = at(B[initial ? 1 : 2], lv) * resolves(c)
      return (mv + bonus) / mv
    },
    // C2: ignore 60% DEF while in the Burst
    extra: (c) => (c.member(c.owner).constellation >= 2 && num(c.cond('InBurst')) ? { enemyDefIgn_: scalar(sp, 'constellation2', 0) } : {}),
  }
}

export const RaidenShogun: Kit = extendGeneric(data, {
  dropTalents: ['skill', 'burst'],
  hits: [
    { id: 'skill', label: t('Skill DMG', 'Урон навыка'), talent: 'skill', element: 'electro', move: 'skill', kind: { type: 'talent', scaling: { atk: S[0] } },
      // (C2 also on the Skill cast inside the Burst, which only a rotation knows of: c2SkillInBurst)
      extra: (c) => (c.member(c.owner).constellation >= 2 && c.cond('c2SkillInBurst') === true ? { enemyDefIgn_: scalar(sp, 'constellation2', 0) } : {}) },
    { id: 'eye', label: t('Eye of Stormy Judgment: coordinated attack', 'Око грозового суда: совместная атака'), talent: 'skill', element: 'electro', move: 'skill', kind: { type: 'talent', scaling: { atk: S[1] } },
      // C2 covers everything she deals while in the Burst, the Eye's attacks too (KQM TCL: "any and all damage done by Raiden herself during her Burst"; gcsim)
      extra: (c) => (c.member(c.owner).constellation >= 2 && num(c.cond('InBurst')) ? { enemyDefIgn_: scalar(sp, 'constellation2', 0) } : {}) },
    musou(0, 'shinsetsu', 'Burst: Musou Shinsetsu', 'Взрыв: Мусо Синсэцу', true),
    musou(4, 'isshinN1', 'Musou Isshin N1', 'Мусо Иссин: обычная 1'),
    musou(5, 'isshinN2', 'Musou Isshin N2', 'Мусо Иссин: обычная 2'),
    musou(6, 'isshinN3', 'Musou Isshin N3', 'Мусо Иссин: обычная 3'),
    musou(7, 'isshinN4a', 'Musou Isshin N4 (1)', 'Мусо Иссин: обычная 4 (1)'),
    musou(8, 'isshinN4b', 'Musou Isshin N4 (2)', 'Мусо Иссин: обычная 4 (2)'),
    musou(9, 'isshinN5', 'Musou Isshin N5', 'Мусо Иссин: обычная 5'),
    musou(10, 'isshinCA1', 'Musou Isshin Charged (1)', 'Мусо Иссин: заряженная (1)'),
    musou(11, 'isshinCA2', 'Musou Isshin Charged (2)', 'Мусо Иссин: заряженная (2)'),
  ],
  buffs: [
    { id: 'resolve', label: t('Chakra Desiderata: Resolve stacks', 'Чакра Дезидерата: стаки решимости'), target: 'self',
      cond: { id: 'burstResolve', label: t('Resolve stacks', 'Стаки решимости'), kind: 'stacks', max: 60, default: 60 }, value: () => ({}) },
    {
      id: 'eyeSelf', label: t('Eye: Burst DMG from own Energy cost', 'Око: урон взрыва от своей стоимости энергии'), target: 'self',
      cond: { id: 'skillEye', label: t('Eye of Stormy Judgment active', 'Око грозового суда активно'), kind: 'toggle', default: true },
      value: (c) => ({ burst_dmg_: scalar(sp, 'burst', 19) * at(S[3], ownerTalentLevel(c, boosts, 'skill')) }),
    },
    {
      id: 'eyeTeam', label: t('Eye: party Burst DMG by Energy cost', 'Око: урон взрыва отряду по стоимости энергии'), target: 'others',
      // each teammate's own Burst Energy cost
      cond: { id: 'skillEyeTeam', label: t('Eye of Stormy Judgment on teammates', 'Око грозового суда на союзниках'), kind: 'toggle', default: true },
      value: (c) => ({ burst_dmg_: burstEnergyCost(c.member(c.target).key) * at(S[3], ownerTalentLevel(c, boosts, 'skill')) }),
    },
    {
      // A4: Electro DMG +0.4% per 1% ER above 100%
      id: 'a4', label: t('A4: Electro DMG from Energy Recharge', 'A4: электро урон от восстановления энергии'), target: 'self',
      value: (c) => (ascOf(c.member(c.owner)) < 4 ? {}
        : { electro_dmg_: Math.max(0, ownerTotal(c, 'enerRech_') - scalar(sp, 'passive2', 0)) * scalar(sp, 'passive2', 2) * 100 }),
    },
    { id: 'c2', label: t('C2: ignore 60% DEF in Burst', 'C2: игнор 60% защиты во взрыве'), target: 'self', minConst: 2,
      cond: { id: 'InBurst', label: t('In Musou Isshin state', 'В состоянии Мусо Иссин'), kind: 'toggle', default: true }, value: () => ({}) },
    { id: 'c4', label: t('C4: party ATK +30% after Burst', 'C4: атака отряда +30% после взрыва'), target: 'others', minConst: 4,
      cond: { id: 'c4', label: t('After Musou Isshin ends (10s)', 'После Мусо Иссин (10 с)'), kind: 'toggle', default: true },
      value: () => ({ atk_: scalar(sp, 'constellation4', 0) }) },
  ],
})
