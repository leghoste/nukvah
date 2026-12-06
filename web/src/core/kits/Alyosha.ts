// Port of GO libs/gi/sheets/src/Characters/Alyosha/index.tsx (talent hits from the generic table).
import data from '../../data/characters/Alyosha.json'
import type { BuffCtx, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { at, extendGeneric, num, ownerCap, ownerTotal, scalar, t, talentLevelOf, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
const boosts = { c3: 'skill', c5: 'burst' } as const
// GO dm.skill[4]: Hunter's Precision ATK bonus for the on-field character per stack (1; C6: 2); passive3 (A0, Radiance:
// Stellar-Conduct): on-field character's Stellar-Conduct DMG +20% per stack; passive2 (A4): Skill and Burst DMG +0.35% per
// 1% Energy Recharge (up to 200%); C6: on-field character EM +100 at 2 stacks
/** Hunter's Precision stacks: 1, C6 lets it stack to 2 */
const precision = ownerCap((m) => (m.constellation >= 6 ? 2 : 1))
const stacks = (c: BuffCtx) => precision.read(c, 'skillPrecision')
const radiance = (c: BuffCtx) => !!num(c.cond('a0StellarRadianceSc')) && (c.tally.element.cryo ?? 0) >= 1 && (c.tally.element.electro ?? 0) >= 1

export const Alyosha: Kit = extendGeneric(data, {
  buffs: [
    { id: 'precision', label: t("Hunter's Precision: on-field character ATK", 'Точность охотника: атака активного'), target: 'active',
      cond: { id: 'skillPrecision', label: t("Hunter's Precision stacks", 'Стаки точности охотника'), kind: 'stacks', max: 2, maxFor: precision.maxFor, defaultFor: precision.maxFor },
      value: (c) => ({ atk_: stacks(c) * at(S[4], talentLevelOf(c.member(c.owner), boosts, 'skill')) }) },
    { id: 'a0', label: t('Radiance: Stellar-Conduct: on-field character Stellar-Conduct DMG +20% per Precision stack', 'Сияние: Звёздный проводник: урон Звёздного проводника активного +20% за стак'), target: 'active',
      cond: { id: 'a0StellarRadianceSc', label: t('In a Polestar Field', 'В Пределе путеводной звезды'), kind: 'toggle', default: true },
      value: (c) => (radiance(c) ? { stellarconduct_dmg_: stacks(c) * scalar(sp, 'passive3', 0) } : {}) },
    { id: 'a4', label: t('A4: Skill/Burst DMG +0.35% per 1% Energy Recharge (max 200%)', 'A4: урон навыка/взрыва +0,35% за 1% восст. энергии (до 200%)'), target: 'self', minAsc: 4,
      value: (c) => {
        if (ascOf(c.member(c.owner)) < 4) return {}
        const v = scalar(sp, 'passive2', 0) * Math.min(ownerTotal(c, 'enerRech_') * 100, scalar(sp, 'passive2', 1))
        return { skill_dmg_: v, burst_dmg_: v }
      } },
    { id: 'c6', label: t('C6: on-field character EM +100 at 2 Precision stacks', 'C6: МС активного +100 при 2 стаках точности'), target: 'active', minConst: 6,
      value: (c) => (stacks(c) >= 2 ? { eleMas: scalar(sp, 'constellation6', 0) } : {}) },
  ],
})
