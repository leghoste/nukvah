// Port of GO libs/gi/sheets/src/Characters/Prune/index.tsx (incl. the Hexerei "Secret Rite" locked passive; C0 parts).
import data from '../../data/characters/Prune.json'
import type { BuffCtx, HitDef, Kit } from '../engine/types'
import { HEXEREI } from '../engine/aggregate'
import { getCharacter } from '../engine/registry'
import { ascOf } from '../stats'
import { ABSORB_COND, absorbedElement, extendGeneric, hexereiOn, HEXEREI_TOGGLE, moveDmg, num, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
// GO: passive1 extra hit 150% ATK (Anemo, no move bonus); passive2 Rally: other members' Normal/Charged/Plunging/Skill/Burst
// DMG +0.025% per ATK above 2000 (max 50%); Hexerei: Prune ATK +60% after a Rally reaction, Hexerei Anemo members ATK +30%
// after a Swirl
const ABS = ['pyro', 'hydro', 'electro', 'cryo'] as const
const rally = (c: BuffCtx) => ascOf(c.member(c.owner)) >= 4 && !!num(c.cond('a4Rally'))

export const Prune: Kit = extendGeneric(data, {
  // A1: the Burst's extra Hammer takes the element of the Swirl that summoned it and counts as Burst DMG;
  // C4: a converted Hammer (the Skill's recast or A1's) ricochets for 80% ATK of the same element and kind
  hits: ABS.flatMap((e): HitDef[] => [
    { id: `a1_${e}`, label: t(`A1: extra Hammer (150% ATK, ${e})`, `A1: доп. молот (150% атаки, ${e})`), talent: 'burst', element: e, move: 'burst',
      kind: { type: 'talent', scaling: ({ stats }) => scalar(sp, 'passive1', 0) * (stats.atk ?? 0) }, enabled: (c) => ascOf(c.member(c.owner)) >= 1 && absorbedElement(c) === e },
    { id: `c4skill_${e}`, label: t(`C4: Skill Hammer ricochet (80% ATK, ${e})`, `C4: рикошет молота навыка (80% атаки, ${e})`), talent: 'skill', element: e, move: 'skill',
      kind: { type: 'talent', scaling: ({ stats }) => scalar(sp, 'constellation4', 0) * (stats.atk ?? 0) }, enabled: (c) => c.member(c.owner).constellation >= 4 && absorbedElement(c) === e },
    { id: `c4burst_${e}`, label: t(`C4: A1 Hammer ricochet (80% ATK, ${e})`, `C4: рикошет молота A1 (80% атаки, ${e})`), talent: 'burst', element: e, move: 'burst',
      kind: { type: 'talent', scaling: ({ stats }) => scalar(sp, 'constellation4', 0) * (stats.atk ?? 0) }, enabled: (c) => c.member(c.owner).constellation >= 4 && ascOf(c.member(c.owner)) >= 1 && absorbedElement(c) === e },
  ]),
  buffs: [
    ABSORB_COND,
    { id: 'a4', label: t('A4 Rally: party DMG from ATK above 2000 (max 50%)', 'A4: урон отряда от атаки выше 2000 (макс. 50%)'), target: 'others',
      cond: { id: 'a4Rally', label: t('Rally active', 'Сбор активен'), kind: 'toggle', default: true },
      // (a rotation gives the bonus gcsim had on the hit, a4Amount: it keeps Prune's ATK of the moment the Rally started)
      value: (c) => {
        if (!rally(c)) return {}
        const told = num(c.cond('a4Amount'))
        return moveDmg(told > 0 ? told : Math.max(0, Math.min(scalar(sp, 'passive2', 2), scalar(sp, 'passive2', 0) * ((c.premod[c.owner].atk ?? 0) - scalar(sp, 'passive2', 3)))))
      } },
    // C2 Hunt the Witch: ATK +10% in the Burst's Hunter-Seeker mode, +5% per hit of the Bell or the converted Hammer, up to 40%
    { id: 'c2', label: t('C2 Hunt the Witch: ATK +10% and +5% per hit (max 40%)', 'C2: атака +10% и +5% за попадание (макс. 40%)'), target: 'self', minConst: 2,
      cond: { id: 'c2Hits', label: t('Hits in Hunter-Seeker mode', 'Попаданий в режиме охоты'), kind: 'stacks', max: 6, default: 6 },
      value: (c) => (c.cond('c2Active') === false ? {} : { atk_: Math.min(scalar(sp, 'constellation2', 2), scalar(sp, 'constellation2', 0) + num(c.cond('c2Hits')) * scalar(sp, 'constellation2', 1)) }) },
    // C6: after a member under Tolling Rally triggers a reaction, Prune and the active member under Rally gain 350 ATK for 5s
    { id: 'c6', label: t('C6: ATK +350 after a reaction under Rally', 'C6: атака +350 после реакции под сбором'), target: 'team', minConst: 6,
      cond: { id: 'c6Reaction', label: t('After a reaction under Rally (5s)', 'После реакции под сбором (5 с)'), kind: 'toggle', default: true },
      value: (c) => (num(c.cond('c6Reaction')) && rally(c) && (c.target === c.owner || c.target === c.team.active) ? { atk: scalar(sp, 'constellation6', 1) } : {}) },
    HEXEREI_TOGGLE,
    { id: 'hexSelf', label: t('Hexerei: ATK +60% after a Rally reaction', 'Ведьмовство: атака +60% после реакции сбора'), target: 'self',
      cond: { id: 'lockRallyReaction', label: t('After a Rally reaction (5s)', 'После реакции сбора (5 с)'), kind: 'toggle', default: true },
      value: (c) => (hexereiOn(c) && rally(c) ? { atk_: scalar(sp, 'lockedPassive', 0) } : {}) },
    { id: 'hexTeam', label: t('Hexerei: Hexerei Anemo members ATK +30% after a Swirl', 'Ведьмовство: атака Ведьмовских Анемо персонажей +30% после рассеивания'), target: 'others',
      value: (c) => (hexereiOn(c) && rally(c) && num(c.cond('lockRallyReaction')) && HEXEREI.has(c.team.members[c.target].key)
        && getCharacter(c.team.members[c.target].key)?.element === 'anemo' ? { atk_: scalar(sp, 'lockedPassive', 2) } : {}) },
  ],
})
