// Port of GO libs/gi/sheets/src/Characters/Qiqi/index.tsx: Revelation (Burst Stellar-Conduct hit, party reaction bonus), C2, C6
// (other talent hits from the generic table). Cross-checked with the in-game text on nanoka.cc.
import data from '../../data/characters/Qiqi.json'
import type { Kit } from '../engine/types'
import { extendGeneric, num, ownerTotal, radianceAnyOn, RADIANCE_SC_TOGGLE, RADIANCE_SS_TOGGLE, radianceScOn, radianceSsOn, REVELATION_TOGGLE, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
// GO dm.burst[6]: Radiance: Stellar-Conduct extra Burst hit (Stellar-Conduct DMG, Cryo RES). lockedPassive[1]: with the Herald of
// Frost out, party Superconduct and Stellar-Conduct DMG +50% (Radiance: Stellar-Conduct); Cryo Swirl / Stellar Swirl +50% in
// Radiance: Stellar Swirl (8s after a party member's Stellar Swirl; game text, gcsim qiqi/stellar.go). C2: Normal/Charged DMG
// +15% vs Cryo-affected enemies; Radiance: Stellar Glimmer (either state, gcsim cons.go): ATK +50%. C6 (Witch's Revelation):
// after the Burst, 4 Glimpse of Mystery stacks: the active character's (not Qiqi) Stellar-Conduct/Stellar Swirl DMG + 600% of
// Qiqi's ATK. The Herald of Frost's coordinated attacks (a Skill row) come with Witch's Revelation only.
export const Qiqi: Kit = extendGeneric(data, {
  drop: ['burst4'],
  patch: { skill6: { enabled: (c) => !!num(c.cond('lockRevelation')) } },
  hits: [
    { id: 'burstSc', label: t('Burst: Stellar-Conduct hit', 'Взрыв: удар Звёздного проводника'), talent: 'burst', element: 'cryo', move: 'other',
      kind: { type: 'stellarDirect', stellar: 'stellarconduct', resist: 'cryo', scaling: { atk: sp.burst[6] } }, enabled: radianceScOn },
  ],
  buffs: [
    REVELATION_TOGGLE,
    RADIANCE_SC_TOGGLE,
    RADIANCE_SS_TOGGLE,
    { id: 'lk', label: t("Witch's Revelation: party Superconduct/Stellar-Conduct DMG +50%, or in Radiance: Stellar Swirl Cryo Swirl/Stellar Swirl DMG +50% (Herald out)", 'Пророчество ведьмы: урон Сверхпроводника/Звёздного проводника отряда +50%, а в Сиянии (Звёздное рассеивание) урон Крио рассеивания/Звёздного рассеивания +50% (вестник на поле)'), target: 'team',
      cond: { id: 'QiqiLk', label: t('Herald of Frost on the field', 'Вестник стужи на поле'), kind: 'toggle', default: true },
      value: (c) => {
        if (!num(c.cond('QiqiLk'))) return {}
        const v = scalar(sp, 'lockedPassive', 1)
        return radianceScOn(c) ? { superconduct_dmg_: v, stellarconduct_dmg_: v } : radianceSsOn(c) ? { swirl_cryo_dmg_: v, stellarswirl_dmg_: v } : {}
      } },
    { id: 'c2', label: t('C2: Normal/Charged DMG +15% vs Cryo-affected', 'C2: урон обычных/заряженных +15% по врагам под крио'), target: 'self', minConst: 2,
      cond: { id: 'QiqiC2', label: t('Enemy affected by Cryo', 'Враг под крио'), kind: 'toggle', default: true },
      value: () => ({ normal_dmg_: 0.15, charged_dmg_: 0.15 }) },
    { id: 'c2Atk', label: t('C2 (Radiance: Stellar Glimmer): ATK +50%', 'C2 (Сияние: Звёздный блеск): атака +50%'), target: 'self', minConst: 2,
      value: (c) => (radianceAnyOn(c) ? { atk_: scalar(sp, 'constellation2', 0) } : {}) },
    { id: 'c6', label: t("C6: active character's Stellar-Conduct DMG + 600% of Qiqi's ATK", 'C6: урон Звёздного проводника активного + 600% атаки Ци Ци'), target: 'active', minConst: 6,
      cond: { id: 'QiqiC6', label: t('Glimpse of Mystery stacks left', 'Есть стаки Проблеска тайны'), kind: 'toggle', default: true },
      value: (c) => {
        if (!num(c.cond('lockRevelation')) || c.target === c.owner) return {}
        const v = scalar(sp, 'constellation6', 1) * ownerTotal(c, 'atk')
        return { stellarconduct_dmgInc: v, stellarswirl_dmgInc: v }
      } },
  ],
})
