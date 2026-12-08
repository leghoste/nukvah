// Port of GO libs/gi/sheets/src/Characters/SangonomiyaKokomi/index.tsx.
import data from '../../data/characters/SangonomiyaKokomi.json'
import type { BuffCtx, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { at, extendGeneric, hitTalentLevel, num, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const B = sp.burst
const boosts = { c3: 'burst', c5: 'skill' } as const
// GO dm.burst: 0 DMG (×Max HP), 3/4 Normal/Charged bonus (×Max HP), 8 Bake-Kurage bonus (×Max HP); passive2: Normal/Charged
// bonus + 15% of Healing Bonus (×Max HP); passive: Healing Bonus +25%, CRIT Rate −100%; C1 extra 30% Max HP; C6 Hydro +40%
const inBurst = (c: BuffCtx) => !!num(c.cond('burst'))
const lv = (c: BuffCtx) => hitTalentLevel(c.member(c.owner), boosts, 'burst', c.total[c.owner])
const a4 = (c: BuffCtx) => (ascOf(c.member(c.owner)) >= 4 ? scalar(sp, 'passive2', 0) * ownerTotal(c, 'heal_') : 0)

export const SangonomiyaKokomi: Kit = extendGeneric(data, {
  hits: [
    { id: 'c1', label: t('C1: Ceremonial Garment last hit (30% Max HP)', 'C1: последний удар (30% макс. HP)'), talent: 'auto', element: 'hydro', move: 'other',
      kind: { type: 'talent', scaling: ({ stats }) => scalar(sp, 'constellation1', 0) * (stats.hp ?? 0) }, enabled: (c) => inBurst(c) && c.member(c.owner).constellation >= 1 },
  ],
  buffs: [
    { id: 'passive', label: t('Flawless Strategy: Healing +25%, CRIT Rate −100%', 'Безупречная стратегия: лечение +25%, шанс крита −100%'), target: 'self',
      value: () => ({ heal_: 0.25, critRate_: -1 }) },
    { id: 'burst', label: t("Nereid's Ascension: DMG bonus from Max HP", 'Восхождение нереиды: бонус урона от макс. HP'), target: 'self',
      cond: { id: 'burst', label: t('In the Burst', 'Во взрыве'), kind: 'toggle', default: true },
      value: (c) => {
        const hp = ownerTotal(c, 'hp')
        return { normal_dmgInc: (at(B[3], lv(c)) + a4(c)) * hp, charged_dmgInc: (at(B[4], lv(c)) + a4(c)) * hp, skill_dmgInc: at(B[8], lv(c)) * hp }
      } },
    { id: 'c4', label: t('C4: Normal Attack SPD +10% in the Burst', 'C4: скорость обычной атаки +10% во взрыве'), target: 'self', minConst: 4,
      cond: { id: 'burst', label: t('In the Burst', 'Во взрыве'), kind: 'toggle', default: true }, value: () => ({ atkSPD_: scalar(sp, 'constellation4', 0) }) },
    { id: 'c6', label: t('C6: Hydro DMG +40%', 'C6: гидро урон +40%'), target: 'self', minConst: 6,
      cond: { id: 'c6', label: t('After healing an ally above 80% HP', 'После лечения союзника с HP > 80%'), kind: 'toggle', default: false },
      value: () => ({ hydro_dmg_: scalar(sp, 'constellation6', 1) }) },
  ],
})
