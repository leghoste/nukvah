// Port of GO libs/gi/sheets/src/Characters/Wanderer/index.tsx.
import data from '../../data/characters/Wanderer.json'
import type { BuffCtx, HitDef, Kit, Move } from '../engine/types'
import { ascOf } from '../stats'
import { at, extendGeneric, hitTalentLevel, num, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const A = sp.auto
const S = sp.skill
const B = sp.burst
const boosts = { c3: 'burst', c5: 'skill' } as const
// GO dm.normal auto 0,1,2 (N3 ×2), charged auto 4; dm.skill: 0 DMG, 1 Normal multiplier, 2 Charged multiplier (in Windfavored);
// passive1: ATK +30% (Pyro absorbed) / CRIT Rate +20% (Cryo absorbed); passive2: wind arrows 35% ATK (C1: +25%);
// C2 Burst DMG +4% per Kuugoryoku point below 100 (max 200%); C6 extra hit 40% of the Normal
const inSkill = (c: BuffCtx) => !!num(c.cond('afterSkill'))
const lv = (c: BuffCtx) => hitTalentLevel(c.member(c.owner), boosts, 'skill', c.total[c.owner])
// (C4 gives one more of the A1 effects at random, whatever the Skill touched: its condition tells which)
const has = (c: BuffCtx, e: 'pyro' | 'cryo') => c.member(c.owner).constellation >= 4 || Object.entries(c.tally.element).some(([k, n]) => k === e && n >= 1)

function windfavored(id: string, en: string, ru: string, i: number, move: Move, mult: number, factor = 1, enabled?: HitDef['enabled']): HitDef {
  return {
    id, label: t(en, ru), talent: 'auto', element: 'anemo', move, kind: { type: 'talent', scaling: { atk: A[i] } },
    special: (c) => at(S[mult], lv(c)) * factor, enabled: enabled ?? inSkill,
  }
}
const c6 = (c: BuffCtx) => inSkill(c) && c.member(c.owner).constellation >= 6

export const Wanderer: Kit = extendGeneric(data, {
  dropTalents: ['skill', 'burst'],
  hits: [
    windfavored('wfN1', 'Windfavored N1', 'Благосклонность ветра: обычная 1', 0, 'normal', 1),
    windfavored('wfN2', 'Windfavored N2', 'Благосклонность ветра: обычная 2', 1, 'normal', 1),
    windfavored('wfN3', 'Windfavored N3 (each)', 'Благосклонность ветра: обычная 3 (каждый)', 2, 'normal', 1),
    windfavored('wfCA', 'Windfavored Charged Attack', 'Благосклонность ветра: заряженная', 4, 'charged', 2),
    windfavored('c6N1', 'C6: extra hit N1 (40%)', 'C6: доп. удар, обычная 1 (40%)', 0, 'normal', 1, scalar(sp, 'constellation6', 0), c6),
    windfavored('c6N2', 'C6: extra hit N2 (40%)', 'C6: доп. удар, обычная 2 (40%)', 1, 'normal', 1, scalar(sp, 'constellation6', 0), c6),
    windfavored('c6N3', 'C6: extra hit N3 (40%, each)', 'C6: доп. удар, обычная 3 (40%, каждый)', 2, 'normal', 1, scalar(sp, 'constellation6', 0), c6),
    { id: 'skill', label: t('Skill DMG', 'Урон навыка'), talent: 'skill', element: 'anemo', move: 'skill', kind: { type: 'talent', scaling: { atk: S[0] } } },
    { id: 'burst', label: t('Burst DMG (each of 5)', 'Урон взрыва (каждый из 5)'), talent: 'burst', element: 'anemo', move: 'burst', kind: { type: 'talent', scaling: { atk: B[0] } } },
    { id: 'windArrow', label: t('A4: wind arrow (35% ATK)', 'A4: ветряная стрела (35% атаки)'), talent: 'skill', element: 'anemo', move: 'other',
      kind: { type: 'talent', scaling: ({ stats }) => (scalar(sp, 'passive2', 2)) * (stats.atk ?? 0) },
      special: (c) => (c.member(c.owner).constellation >= 1 ? (scalar(sp, 'passive2', 2) + scalar(sp, 'constellation1', 1)) / scalar(sp, 'passive2', 2) : 1),
      enabled: (c) => inSkill(c) && ascOf(c.member(c.owner)) >= 4 },
  ],
  buffs: [
    { id: 'skill', label: t('Windfavored state', 'Благосклонность ветра'), target: 'self',
      cond: { id: 'afterSkill', label: t('In Windfavored state', 'В благосклонности ветра'), kind: 'toggle', default: true }, value: () => ({}) },
    { id: 'c1', label: t('C1: ATK SPD +10% in Windfavored state', 'C1: скорость атаки +10% в благосклонности ветра'), target: 'self', minConst: 1,
      cond: { id: 'afterSkill', label: t('In Windfavored state', 'В благосклонности ветра'), kind: 'toggle', default: true },
      value: (c) => (inSkill(c) ? { atkSPD_: scalar(sp, 'constellation1', 0) } : {}) },
    { id: 'a1pyro', label: t('A1: ATK +30% (Pyro absorbed)', 'A1: атака +30% (поглощено пиро)'), target: 'self', minAsc: 1,
      cond: { id: 'skillPyroContact', label: t('Pyro absorbed', 'Поглощено пиро'), kind: 'toggle', default: true },
      value: (c) => (inSkill(c) && has(c, 'pyro') ? { atk_: scalar(sp, 'passive1', 0) } : {}) },
    { id: 'a1cryo', label: t('A1: CRIT Rate +20% (Cryo absorbed)', 'A1: шанс крита +20% (поглощено крио)'), target: 'self', minAsc: 1,
      cond: { id: 'skillCryoContact', label: t('Cryo absorbed', 'Поглощено крио'), kind: 'toggle', default: true },
      value: (c) => (inSkill(c) && has(c, 'cryo') ? { critRate_: scalar(sp, 'passive1', 2) } : {}) },
    { id: 'c2', label: t('C2: Burst DMG +4% per Kuugoryoku point below 100', 'C2: урон взрыва +4% за очко ниже 100'), target: 'self', minConst: 2,
      cond: { id: 'c2Points', label: t('Points below 100', 'Очков ниже 100'), kind: 'stacks', max: 50, default: 0 },
      value: (c) => (inSkill(c) ? { burst_dmg_: Math.min(scalar(sp, 'constellation2', 1), num(c.cond('c2Points')) * scalar(sp, 'constellation2', 0)) } : {}) },
  ],
})
