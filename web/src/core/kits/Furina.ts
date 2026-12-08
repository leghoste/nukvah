// Port of GO libs/gi/sheets/src/Characters/Furina/index.tsx (Ousia and salon parts; C6 Pneuma/Ousia
// normal attack bonuses included as one toggle).
import data from '../../data/characters/Furina.json'
import type { BuffCtx, HitDef, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { at, extendGeneric, num, ownerCap, ownerTalentLevel, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
const B = sp.burst
const boosts = { c3: 'burst', c5: 'skill' } as const
// GO dm.skill: 0 bubble, 2 Usher, 3 Chevalmarin, 4 Crabaletta; dm.burst: 0 DMG, 3 max Fanfare, 4 DMG per Fanfare
const memberMult = (c: BuffCtx) => 1 + 0.1 * Math.min(4, Math.max(0, num(c.cond('skillHpConsumeStacks'))))
const memberExtra = (c: BuffCtx): Record<string, number> => {
  if (ascOf(c.member(c.owner)) < 4) return {}
  return { skill_dmg_: Math.min(scalar(sp, 'passive2', 0) * ownerTotal(c, 'hp') / 1000, scalar(sp, 'passive2', 1)) }
}
const member = (i: number, id: string, en: string, ru: string): HitDef => ({
  id, label: t(en, ru), talent: 'skill', element: 'hydro', move: 'skill',
  kind: { type: 'talent', scaling: { hp: S[i] } }, extra: memberExtra, special: memberMult,
})
/** Fanfare limit: 300, C1 raises it to 400 */
const fanfare = ownerCap((m) => scalar(sp, 'burst', 3) + (m.constellation >= 1 ? scalar(sp, 'constellation1', 1) : 0))

// C6 "Center of Attention": after the Skill, six Normal, Charged or Plunging Attack hits are Hydro and gain 18% of her
// Max HP as damage, 43% in the Pneuma alignment (gcsim furina/cons.go c6BonusDMG, attack.go)
const c6On = (c: BuffCtx) => c.member(c.owner).constellation >= 6 && !!num(c.cond('c6Active'))

export const Furina: Kit = extendGeneric(data, {
  dropTalents: ['skill', 'burst'],
  infusion: { element: 'hydro', when: c6On },
  hits: [
    { id: 'bubble', label: t('Skill: Ousia Bubble', 'Навык: пузырь усии'), talent: 'skill', element: 'hydro', move: 'skill', kind: { type: 'talent', scaling: { hp: S[0] } } },
    member(2, 'usher', 'Gentilhomme Usher', 'Господин Ашер'),
    member(3, 'cheval', 'Surintendante Chevalmarin', 'Шевальмарин'),
    member(4, 'crab', 'Mademoiselle Crabaletta', 'Мадемуазель Крабалетта'),
    { id: 'burst', label: t('Burst DMG', 'Урон взрыва'), talent: 'burst', element: 'hydro', move: 'burst', kind: { type: 'talent', scaling: { hp: B[0] } } },
  ],
  buffs: [
    { id: 'hpConsumed', label: t('Party members whose HP was consumed', 'Членов отряда, у которых забрано HP'), target: 'self',
      cond: { id: 'skillHpConsumeStacks', label: t('Members', 'Членов'), kind: 'stacks', max: 4, default: 4 }, value: () => ({}) },
    {
      id: 'fanfare', label: t('Universal Revelry: DMG per Fanfare', 'Всеобщее ликование: урон за фанфары'), target: 'team',
      cond: { id: 'burstFanfare', label: t('Fanfare points', 'Очки фанфар'), kind: 'stacks', max: 400, maxFor: fanfare.maxFor, defaultFor: fanfare.maxFor },
      value: (c) => {
        const fan = fanfare.read(c, 'burstFanfare')
        return { dmg_: fan * at(B[4], ownerTalentLevel(c, boosts, 'burst')) }
      },
    },
    { id: 'c6', label: t('C6: Center of Attention', 'C6: в центре внимания'), target: 'self', minConst: 6,
      cond: { id: 'c6Active', label: t('Center of Attention (6 hits after the Skill)', 'В центре внимания (6 ударов после навыка)'), kind: 'toggle', default: true },
      conds: [{ id: 'c6Pneuma', label: t('Pneuma alignment', 'Мировоззрение пневма'), kind: 'toggle', default: false }],
      value: (c) => {
        if (!num(c.cond('c6Active'))) return {}
        const v = (0.18 + (num(c.cond('c6Pneuma')) ? 0.25 : 0)) * ownerTotal(c, 'hp')
        return { normal_dmgInc: v, charged_dmgInc: v, plunging_dmgInc: v }
      } },
    // (the Arkhe hit that a Normal Attack sets off takes the 18% alone, in either alignment: gcsim attack.go)
    { id: 'c6arkhe', label: t('C6: Arkhe hit in Center of Attention', 'C6: удар архэ в центре внимания'), target: 'self', minConst: 6,
      cond: { id: 'c6Arkhe', label: t('Arkhe hit during Center of Attention', 'Удар архэ в центре внимания'), kind: 'toggle', default: false },
      value: (c) => (num(c.cond('c6Active')) ? {} : { normal_dmgInc: 0.18 * ownerTotal(c, 'hp') }) },
    {
      id: 'c2', label: t('C2: Max HP from Fanfare over the cap', 'C2: макс. HP от фанфар сверх лимита'), target: 'self', minConst: 2,
      cond: { id: 'c2Overstack', label: t('Fanfare over the cap', 'Фанфары сверх лимита'), kind: 'stacks', max: 400, default: 400 },
      value: (c) => ({ hp_: Math.min(num(c.cond('c2Overstack')), scalar(sp, 'constellation2', 2)) * scalar(sp, 'constellation2', 1) }),
    },
  ],
})
