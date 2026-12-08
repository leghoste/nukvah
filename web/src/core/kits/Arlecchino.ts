// Port of GO libs/gi/sheets/src/Characters/Arlecchino/index.tsx.
import data from '../../data/characters/Arlecchino.json'
import type { BuffCtx, Element, HitDef, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { at, extendGeneric, num, ownerTalentLevel, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const A = sp.auto
const S = sp.skill
const B = sp.burst
const boosts = { c3: 'auto', c5: 'burst' } as const
// GO dm: normal hitArr = auto[0..5] (N4 ×2), infusion.normal_dmgInc = auto[11] (×ATK×Bond), bondLimit = auto[13] (30%)
// dm.skill: 0 spike, 1 final, 2 sigil; dm.burst: 0 DMG
const bond = (c: BuffCtx) => Math.max(0, num(c.cond('bondPercent'))) / 100
const masque = (c: BuffCtx) => bond(c) >= scalar(sp, 'auto', 13)

function normal(i: number, n: number, ele: Element): HitDef {
  return {
    id: `${ele === 'pyro' ? 'masque' : 'normal'}N${n}`,
    label: t(`${ele === 'pyro' ? 'Masque of the Red Death ' : ''}N${n}${n === 4 ? ' (each)' : ''}`, `${ele === 'pyro' ? 'Маска Красной смерти, ' : ''}обычная ${n}${n === 4 ? ' (каждый)' : ''}`),
    talent: 'auto', element: ele, move: 'normal', kind: { type: 'talent', scaling: { atk: A[i] } },
    enabled: (c) => (ele === 'pyro') === masque(c),
  }
}

export const Arlecchino: Kit = extendGeneric(data, {
  drop: ['auto1', 'auto2', 'auto3', 'auto4', 'auto5', 'auto6'],
  // GO: the Masque's Pyro infusion is self, non-overridable, and covers Charged and Plunging Attacks too
  infusion: { element: 'pyro', when: masque },
  dropTalents: ['skill', 'burst'],
  hits: [
    ...[0, 1, 2, 3, 4, 5].flatMap((i) => [normal(i, i + 1, 'pyro'), normal(i, i + 1, 'physical')]),
    { id: 'spike', label: t('Skill: spike', 'Навык: шип'), talent: 'skill', element: 'pyro', move: 'skill', kind: { type: 'talent', scaling: { atk: S[0] } } },
    { id: 'cleave', label: t('Skill: cleave', 'Навык: рассечение'), talent: 'skill', element: 'pyro', move: 'skill', kind: { type: 'talent', scaling: { atk: S[1] } } },
    { id: 'sigil', label: t('Skill: Blood-Debt Directive', 'Навык: долговая метка'), talent: 'skill', element: 'pyro', move: 'skill', kind: { type: 'talent', scaling: { atk: S[2] } } },
    { id: 'burst', label: t('Burst DMG', 'Урон взрыва'), talent: 'burst', element: 'pyro', move: 'burst', kind: { type: 'talent', scaling: { atk: B[0] } } },
    { id: 'c2', label: t('C2: Bloodfire (900% ATK)', 'C2: кровавое пламя (900% атаки)'), talent: 'skill', element: 'pyro', move: 'skill',
      kind: { type: 'talent', scaling: ({ stats }) => scalar(sp, 'constellation2', 0) * (stats.atk ?? 0) },
      enabled: (c) => c.member(c.owner).constellation >= 2 && ascOf(c.member(c.owner)) >= 1 },
  ],
  buffs: [
    {
      id: 'bond', label: t('Bond of Life: Masque of the Red Death', 'Долг жизни: Маска Красной смерти'), target: 'self',
      cond: { id: 'bondPercent', label: t('Bond of Life, % of Max HP', 'Долг жизни, % макс. HP'), kind: 'stacks', max: 200, default: 100 },
      value: (c) => {
        if (!masque(c)) return {}
        const atk = ownerTotal(c, 'atk')
        const lv = ownerTalentLevel(c, boosts, 'auto')
        let inc = at(A[11], lv) * atk * bond(c)
        if (c.member(c.owner).constellation >= 1) inc += scalar(sp, 'constellation1', 0) * atk * bond(c)
        return { normal_dmgInc: inc }
      },
    },
    { id: 'a0', label: t('Pyro DMG +40%', 'Пиро урон +40%'), target: 'self', value: () => ({ pyro_dmg_: scalar(sp, 'passive3', 0) }) },
    { id: 'c6', label: t('C6: Burst DMG from Bond', 'C6: урон взрыва от долга жизни'), target: 'self', minConst: 6,
      value: (c) => ({ burst_dmgInc: scalar(sp, 'constellation6', 4) * ownerTotal(c, 'atk') * bond(c) }) },
    { id: 'c6crit', label: t('C6: Normal/Burst CRIT after Skill', 'C6: крит обычных/взрыва после навыка'), target: 'self', minConst: 6,
      cond: { id: 'c6AfterSkill', label: t('After Skill (20s)', 'После навыка (20 с)'), kind: 'toggle', default: true },
      value: () => ({ normal_critRate_: scalar(sp, 'constellation6', 0), normal_critDMG_: scalar(sp, 'constellation6', 1), burst_critRate_: scalar(sp, 'constellation6', 0), burst_critDMG_: scalar(sp, 'constellation6', 1) }) },
  ],
})
