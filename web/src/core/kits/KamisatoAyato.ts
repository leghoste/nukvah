// Port of GO libs/gi/sheets/src/Characters/KamisatoAyato/index.tsx.
import data from '../../data/characters/KamisatoAyato.json'
import type { BuffCtx, HitDef, Kit } from '../engine/types'
import { at, extendGeneric, hitTalentLevel, num, ownerCap, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
const B = sp.burst
const boosts = { c3: 'skill', c5: 'burst' } as const
// GO dm.skill: 0..2 Shunsuiken hits (Normal Attack DMG, Hydro), 4 Namisen bonus per stack (×Max HP, 4 stacks, 5 at C2),
// 5 Water Illusion; dm.burst: 0 Bloomwater Blade, 1 Normal DMG +20% (active char in the field). C1 Shunsuiken +40% vs
// enemies at ≤50% HP; C2 Max HP +50% at 3+ stacks
/** Namisen stack limit: 4, C2 raises it to 5 */
const namisen = ownerCap((m) => (m.constellation >= 2 ? 5 : 4))
const stacks = (c: BuffCtx) => namisen.read(c, 'skillStacks')
const shun = (n: number): HitDef => ({
  id: `shun${n}`, label: t(`Shunsuiken ${n}`, `Сюнсуйкэн ${n}`), talent: 'skill', element: 'hydro', move: 'normal',
  kind: { type: 'talent', scaling: { atk: S[n - 1] } },
  extra: (c) => {
    const out: Record<string, number> = { normal_dmgInc: stacks(c) * at(S[4], hitTalentLevel(c.member(c.owner), boosts, 'skill', c.total[c.owner])) * ownerTotal(c, 'hp') }
    if (c.member(c.owner).constellation >= 1 && num(c.cond('c1OppHp'))) out.normal_dmg_ = scalar(sp, 'constellation1', 1)
    return out
  },
})

export const KamisatoAyato: Kit = extendGeneric(data, {
  dropTalents: ['skill', 'burst'],
  hits: [
    shun(1), shun(2), shun(3),
    { id: 'illusion', label: t('Water Illusion', 'Водная иллюзия'), talent: 'skill', element: 'hydro', move: 'skill', kind: { type: 'talent', scaling: { atk: S[5] } } },
    { id: 'burst', label: t('Bloomwater Blade', 'Клинок цветущей воды'), talent: 'burst', element: 'hydro', move: 'burst', kind: { type: 'talent', scaling: { atk: B[0] } } },
    // C6: after Kyouka, the next Shunsuiken hit sets off 2 extra strikes of 450% ATK (Normal Attack DMG)
    { id: 'c6', label: t('C6: extra Shunsuiken strikes (2 × 450%)', 'C6: доп. удары Сюнсуйкэн (2 × 450%)'), talent: 'auto', element: 'hydro', move: 'normal',
      kind: { type: 'talent', scaling: { atk: Array(15).fill(2 * scalar(sp, 'constellation6', 0)) } }, enabled: (c) => c.member(c.owner).constellation >= 6 },
  ],
  buffs: [
    { id: 'namisen', label: t('Namisen stacks', 'Стаки Намисэн'), target: 'self',
      cond: { id: 'skillStacks', label: t('Stacks', 'Стаки'), kind: 'stacks', max: 5, maxFor: namisen.maxFor, defaultFor: namisen.maxFor }, value: () => ({}) },
    { id: 'burst', label: t('Burst: Normal Attack DMG +20% in the field', 'Взрыв: урон обычных +20% в поле'), target: 'active',
      cond: { id: 'burstInArea', label: t('Active character in the field', 'Активный в поле'), kind: 'toggle', default: true },
      value: (c) => ({ normal_dmg_: at(B[1], hitTalentLevel(c.member(c.owner), boosts, 'burst', c.total[c.owner])) }) },
    { id: 'c4', label: t('C4: party Normal Attack SPD +15% after the Burst', 'C4: скорость обычной атаки отряда +15% после взрыва'), target: 'team', minConst: 4,
      cond: { id: 'c4AfterBurst', label: t('After the Burst (15s)', 'После взрыва (15 с)'), kind: 'toggle', default: true }, value: () => ({ atkSPD_: scalar(sp, 'constellation4', 0) }) },
    { id: 'c1', label: t('C1: Shunsuiken +40% vs enemies at ≤50% HP', 'C1: Сюнсуйкэн +40% по врагам с HP ≤ 50%'), target: 'self', minConst: 1,
      cond: { id: 'c1OppHp', label: t('Enemy HP ≤ 50%', 'HP врага ≤ 50%'), kind: 'toggle', default: false }, value: () => ({}) },
    { id: 'c2', label: t('C2: Max HP +50% at 3+ stacks', 'C2: макс. HP +50% при 3+ стаках'), target: 'self', minConst: 2,
      value: (c) => (stacks(c) >= 3 ? { hp_: scalar(sp, 'constellation2', 1) } : {}) },
  ],
})
