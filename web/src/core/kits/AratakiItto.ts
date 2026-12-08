// Port of GO libs/gi/sheets/src/Characters/AratakiItto/index.tsx.
import data from '../../data/characters/AratakiItto.json'
import type { BuffCtx, HitDef, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { at, extendGeneric, hitTalentLevel, num, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const A = sp.auto
const B = sp.burst
const boosts = { c3: 'skill', c5: 'burst' } as const
// GO dm.charged: auto 4 Saichimonji Slash, 5 Kesagiri combo, 6 Kesagiri final; dm.burst[1]: ATK + DEF × burst[1], Geo infusion;
// passive2: Kesagiri +35% DEF; C4 party ATK/DEF +20% after the Burst; C6 Charged CRIT DMG +70%
const inBurst = (c: BuffCtx) => !!num(c.cond('burst'))
const a4 = (c: BuffCtx) => (ascOf(c.member(c.owner)) >= 4 ? { charged_dmgInc: scalar(sp, 'passive2', 0) * ownerTotal(c, 'def') } : {})
const charged = (id: string, en: string, ru: string, i: number, kesagiri: boolean): HitDef[] => [false, true].map((geo) => ({
  id: geo ? `${id}_geo` : id, label: t(geo ? `${en} (geo)` : en, geo ? `${ru} (гео)` : ru), talent: 'auto', element: geo ? 'geo' : 'physical', move: 'charged',
  kind: { type: 'talent', scaling: { atk: A[i] } }, extra: kesagiri ? a4 : undefined, enabled: (c: BuffCtx) => inBurst(c) === geo,
}))

export const AratakiItto: Kit = extendGeneric(data, {
  drop: ['auto4', 'auto5', 'auto7'],
  infusion: { element: 'geo', when: inBurst },
  hits: [
    ...charged('saichimonji', 'Saichimonji Slash', 'Удар Сайтимондзи', 4, false),
    ...charged('kesaCombo', 'Arataki Kesagiri combo slash', 'Аратаки Кэсагири: серия', 5, true),
    ...charged('kesaFinal', 'Arataki Kesagiri final slash', 'Аратаки Кэсагири: финал', 6, true),
  ],
  buffs: [
    { id: 'burst', label: t('Royal Descent: ATK from DEF, Geo infusion, ATK SPD +10%', 'Явление: атака от защиты, гео наделение, скорость атаки +10%'), target: 'self',
      cond: { id: 'burst', label: t('In the Burst', 'Во взрыве'), kind: 'toggle', default: true },
      value: (c) => ({ atk: at(B[1], hitTalentLevel(c.member(c.owner), boosts, 'burst', c.total[c.owner])) * ownerTotal(c, 'def'), atkSPD_: at(B[0], hitTalentLevel(c.member(c.owner), boosts, 'burst', c.total[c.owner])) }) },
    { id: 'c4', label: t('C4: party ATK/DEF +20% after the Burst', 'C4: атака/защита отряда +20% после взрыва'), target: 'team', minConst: 4,
      cond: { id: 'constellation4', label: t('After the Burst ends (10s)', 'После окончания взрыва (10 с)'), kind: 'toggle', default: false },
      value: () => ({ atk_: scalar(sp, 'constellation4', 1), def_: scalar(sp, 'constellation4', 0) }) },
    { id: 'c6', label: t('C6: Charged CRIT DMG +70%', 'C6: крит. урон заряженных +70%'), target: 'self', minConst: 6,
      value: () => ({ charged_critDMG_: scalar(sp, 'constellation6', 0) }) },
  ],
})
