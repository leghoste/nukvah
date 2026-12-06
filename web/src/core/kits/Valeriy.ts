// Port of GO libs/gi/sheets/src/Characters/Valeriy/index.tsx (other talent hits from the generic table).
import data from '../../data/characters/Valeriy.json'
import type { BuffCtx, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { at, extendGeneric, num, ownerCap, scalar, t, talentLevelOf, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const A = sp.auto
const B = sp.burst
const boosts = { c3: 'auto', c5: 'skill' } as const
// GO dm.charged: 1 Direct-Fire Mortar (Electro, Charged Attack DMG), 6/7 Offensive Directive: the on-field character's
// Electro DMG (Radiance: Stellar-Conduct DMG) + this × Valeriy's ATK (premod); passive2 (A4) per Momentum point:
// + 0.3% ATK Electro DMG (Radiance: 0.9% ATK Stellar-Conduct), up to 100 Momentum (C4: 130); C2 party EM +100 after the
// Skill; C6: Mortar and Thunderburst Shell DMG +100%; enemies hit take Electro DMG with CRIT Rate +10%, and Stellar-Conduct
// DMG with CRIT DMG +40% (game text; GO key stellarconduct_electro_critDMG_)
const radiance = (c: BuffCtx) => !!num(c.cond('a0StellarRadianceSc')) && (c.tally.element.cryo ?? 0) >= 1 && (c.tally.element.electro ?? 0) >= 1
const vAtk = (c: BuffCtx) => c.premod[c.owner].atk ?? 0
/** Impact Momentum limit: 100, C4 raises it by 30 */
const momentumCap = ownerCap((m) => (m.constellation >= 4 ? 130 : 100))
const momentum = (c: BuffCtx) => momentumCap.read(c, 'a4Momentum')
const directive = (c: BuffCtx) => !!num(c.cond('chargedOffensive'))

export const Valeriy: Kit = extendGeneric(data, {
  drop: ['auto4', 'burst1'],
  hits: [
    { id: 'mortar', label: t('Direct-Fire Mortar: Point-Blank Bombardment', 'Миномёт: залп в упор'), talent: 'auto', element: 'electro', move: 'charged',
      kind: { type: 'talent', scaling: { atk: A[4] } }, extra: (c) => (c.member(c.owner).constellation >= 6 ? { charged_dmg_: scalar(sp, 'constellation6', 0) } : {}) },
    { id: 'shell', label: t('Burst: Thunderburst Shell', 'Взрыв: громовой снаряд'), talent: 'burst', element: 'electro', move: 'burst',
      kind: { type: 'talent', scaling: { atk: B[1] } }, extra: (c) => (c.member(c.owner).constellation >= 6 ? { burst_dmg_: scalar(sp, 'constellation6', 0) } : {}) },
  ],
  buffs: [
    { id: 'directive', label: t('Offensive Directive: on-field character Electro DMG + % of Valeriy’s ATK', 'Наступательная директива: электро урон активного + % атаки Валерия'), target: 'active',
      cond: { id: 'chargedOffensive', label: t('Offensive Directive active', 'Директива активна'), kind: 'toggle', default: true },
      value: (c) => {
        const lv = talentLevelOf(c.member(c.owner), boosts, 'auto')
        return radiance(c) ? { stellarconduct_dmgInc: at(A[7], lv) * vAtk(c) } : { electro_dmgInc: at(A[6], lv) * vAtk(c) }
      } },
    { id: 'a0', label: t('Radiance: Stellar-Conduct (in a Polestar Field)', 'Сияние: Звёздный проводник (в Пределе путеводной звезды)'), target: 'self',
      cond: { id: 'a0StellarRadianceSc', label: t('In a Polestar Field', 'В Пределе путеводной звезды'), kind: 'toggle', default: true }, value: () => ({}) },
    { id: 'a4', label: t('A4: Momentum: on-field character Electro (Radiance: Stellar-Conduct) DMG + % of ATK', 'A4: напор: электро (Сияние: Звёздный проводник) урон активного + % атаки'), target: 'active', minAsc: 4,
      cond: { id: 'a4Momentum', label: t('Momentum', 'Напор'), kind: 'stacks', max: 130, maxFor: momentumCap.maxFor, defaultFor: momentumCap.maxFor },
      value: (c) => {
        if (ascOf(c.member(c.owner)) < 4 || !directive(c)) return {}
        return radiance(c) ? { stellarconduct_dmgInc: scalar(sp, 'passive2', 1) * vAtk(c) * momentum(c) } : { electro_dmgInc: scalar(sp, 'passive2', 0) * vAtk(c) * momentum(c) }
      } },
    { id: 'c2', label: t('C2: party EM +100 after the Skill', 'C2: МС отряда +100 после навыка'), target: 'team', minConst: 2,
      cond: { id: 'c2Skill', label: t('After the Skill', 'После навыка'), kind: 'toggle', default: true }, value: () => ({ eleMas: scalar(sp, 'constellation2', 1) }) },
    { id: 'c6', label: t('C6: Electro CRIT Rate +10% and Stellar-Conduct CRIT DMG +40% against hit enemies', 'C6: шанс крита электро +10% и крит. урон Звёздного проводника +40% по поражённым врагам'), target: 'team', minConst: 6,
      cond: { id: 'c6Hit', label: t('Enemy hit by Mortar/Shell (7s)', 'Враг поражён миномётом/снарядом (7 с)'), kind: 'toggle', default: true },
      value: () => ({ electro_critRate_: scalar(sp, 'constellation6', 2), stellarconduct_critDMG_: scalar(sp, 'constellation6', 3) }) },
  ],
})
