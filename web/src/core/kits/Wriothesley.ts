// Port of GO libs/gi/sheets/src/Characters/Wriothesley/index.tsx (incl. the Revelation / Radiance: Stellar-Conduct locked passive).
import data from '../../data/characters/Wriothesley.json'
import type { BuffCtx, HitDef, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { at, extendGeneric, hitTalentLevel, num, RADIANCE_SC_TOGGLE, radianceScOn, REVELATION_TOGGLE, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const A = sp.auto
const S = sp.skill
const B = sp.burst
const boosts = { c3: 'auto', c5: 'burst' } as const
// GO dm.normal.hitArr = auto[0,1,2,4(×2),5], charged auto[6]; skill[0] Enhanced Repelling Fist multiplier on Normal Attacks;
// burst 0 skill DMG (×5), 1 Surging Blade. passive1 Rebuke: Charged Attack DMG +50% (C1: +150% more);
// passive2 ATK +6% per Prosecution Edict stack (5); C2 Burst DMG +40% per stack
const fist = (c: BuffCtx) => at(S[0], hitTalentLevel(c.member(c.owner), boosts, 'skill', c.total[c.owner]))
const edict = (c: BuffCtx) => (ascOf(c.member(c.owner)) >= 4 ? Math.min(5, Math.max(0, num(c.cond('a4EdictStacks')))) : 0)

const cons = (c: BuffCtx) => c.member(c.owner).constellation
const asc1 = (c: BuffCtx) => ascOf(c.member(c.owner)) >= 1
// GO C2 (Revelation, 5 Edict stacks): outside Radiance, enhanced Normal ×1.25 and Charged ×1.3; in Radiance the Stellar-Conduct
// parts of N3/N5/Luster rise to 90%/120%/150%
const c2Full = (c: BuffCtx) => cons(c) >= 2 && !!num(c.cond('lockRevelation')) && edict(c) >= 5
const c2Mult = (c: BuffCtx, i: number) => (c2Full(c) && !radianceScOn(c) ? 1 + scalar(sp, 'constellation2', i) : 1)
// (gcsim gives the ×1.25 / ×1.3 in Icefang Rush before the 5th Edict stack as well, against its own note of the text)
const c2Sim = (c: BuffCtx, i: number) => (cons(c) >= 2 && !!num(c.cond('lockRevelation')) && ascOf(c.member(c.owner)) >= 4 && !!num(c.cond('skillActive')) && !radianceScOn(c) && edict(c) < 5 ? 1 + scalar(sp, 'constellation2', i) : 1)
const c2Sc = (c: BuffCtx, i: number, base: number) => (c2Full(c) && radianceScOn(c) ? scalar(sp, 'constellation2', i) - base : 0)
// GO C6 in Radiance: enhanced fists, N5 Stellar-Conduct and Luster CRIT Rate +10%, CRIT DMG +80%
const c6Crit = (c: BuffCtx): Record<string, number> => (cons(c) >= 6 && radianceScOn(c) ? { critRate_: scalar(sp, 'constellation6', 3), critDMG_: scalar(sp, 'constellation6', 4) } : {})
// GO C1 in Radiance: N5 Stellar-Conduct +50% after a Luster hit; Luster +50% after an enhanced N5 hit
const c1Sc = (c: BuffCtx, cond: string, i: number): Record<string, number> => (cons(c) >= 1 && radianceScOn(c) && num(c.cond(cond)) ? { stellarconduct_dmg_: scalar(sp, 'constellation1', i) } : {})

const enhanced = (i: number, n: number, each = false): HitDef => ({
  id: `fistN${n}`, label: t(`Enhanced Repelling Fist N${n}${each ? ' (each)' : ''}`, `Усиленный кулак: обычная ${n}${each ? ' (каждый)' : ''}`),
  talent: 'auto', element: 'cryo', move: 'normal', kind: { type: 'talent', scaling: { atk: A[i] } }, special: (c) => fist(c) * c2Mult(c, 1), simSpecial: (c) => c2Sim(c, 1),
  extra: c6Crit, enabled: (c) => !!num(c.cond('skillActive')),
})
const rebukeExtra = (c: BuffCtx) => {
  const out: Record<string, number> = { charged_dmg_: scalar(sp, 'passive1', 1) + (cons(c) >= 1 ? scalar(sp, 'constellation1', 1) : 0) }
  if (cons(c) >= 6) { out.charged_critRate_ = scalar(sp, 'constellation6', 0); out.charged_critDMG_ = scalar(sp, 'constellation6', 1) }
  return out
}
const n5Sc = (c: BuffCtx) => fist(c) * (1 + scalar(sp, 'lockedPassive', 5) + c2Sc(c, 4, scalar(sp, 'lockedPassive', 5)))
const lusterSp = (c: BuffCtx) => 1 + (c2Full(c) && radianceScOn(c) ? scalar(sp, 'constellation2', 5) : 0)
const sc = (atk: number[]) => ({ type: 'stellarDirect', stellar: 'stellarconduct', resist: 'cryo', scaling: { atk } }) as const

export const Wriothesley: Kit = extendGeneric(data, {
  drop: ['auto5'],
  dropTalents: ['skill', 'burst'],
  hits: [
    enhanced(0, 1), enhanced(1, 2), enhanced(2, 3), enhanced(4, 4, true), enhanced(5, 5),
    { id: 'charged', label: t('Charged Attack', 'Заряженная атака'), talent: 'auto', element: 'cryo', move: 'charged',
      kind: { type: 'talent', scaling: { atk: A[6] } }, special: (c) => c2Mult(c, 2), simSpecial: (c) => c2Sim(c, 2) },
    { id: 'rebuke', label: t('A1: Rebuke: Vaulting Fist (Charged)', 'A1: Укор: прыжковый удар (заряженная)'), talent: 'auto', element: 'cryo', move: 'charged',
      kind: { type: 'talent', scaling: { atk: A[6] } }, enabled: (c) => asc1(c) && !radianceScOn(c), special: (c) => c2Mult(c, 2), simSpecial: (c) => c2Sim(c, 2), extra: rebukeExtra },
    { id: 'c6Icicle', label: t('C6: Rebuke icicle', 'C6: сосулька укора'), talent: 'auto', element: 'cryo', move: 'charged',
      kind: { type: 'talent', scaling: { atk: A[6] } }, enabled: (c) => cons(c) >= 6 && asc1(c) && !radianceScOn(c), special: (c) => c2Mult(c, 2), simSpecial: (c) => c2Sim(c, 2), extra: rebukeExtra },
    // Revelation, Radiance: Stellar-Conduct (GO lockedPassive): N3/N5 Repelling Fists add 60%/80% of their Cryo DMG as
    // Stellar-Conduct, Luster: Vaulting Fist deals 100% of the Charged Attack as Stellar-Conduct; Stellar-Conduct DMG +30%.
    // C6 crit applies to N5 and Luster only, as in GO (the N3 Stellar-Conduct part has none there).
    { id: 'fistN3Sc', label: t('Repelling Fist N3: Stellar-Conduct', 'Кулак N3: Звёздный проводник'), talent: 'auto', element: 'cryo', move: 'other', kind: sc(A[2]),
      special: (c) => fist(c) * (1 + scalar(sp, 'lockedPassive', 4) + c2Sc(c, 3, scalar(sp, 'lockedPassive', 4))),
      enabled: (c) => asc1(c) && radianceScOn(c) && !!num(c.cond('skillActive')) },
    { id: 'fistN5Sc', label: t('Repelling Fist N5: Stellar-Conduct', 'Кулак N5: Звёздный проводник'), talent: 'auto', element: 'cryo', move: 'other', kind: sc(A[5]),
      special: n5Sc, extra: (c) => ({ ...c6Crit(c), ...c1Sc(c, 'c1Luster', 3) }),
      enabled: (c) => asc1(c) && radianceScOn(c) && !!num(c.cond('skillActive')) },
    { id: 'luster', label: t('A1: Luster: Vaulting Fist (Stellar-Conduct)', 'A1: Сияние: Морозный кулак в прыжке (Звёздный проводник)'), talent: 'auto', element: 'cryo', move: 'other', kind: sc(A[6]),
      special: lusterSp, extra: (c) => ({ ...c6Crit(c), ...c1Sc(c, 'c15Hit', 4) }), enabled: (c) => asc1(c) && radianceScOn(c) },
    { id: 'c6IcicleN5', label: t('C6: N5 icicle (Stellar-Conduct, 20%)', 'C6: сосулька N5 (Звёздный проводник, 20%)'), talent: 'auto', element: 'cryo', move: 'other', kind: sc(A[5]),
      special: (c) => n5Sc(c) * scalar(sp, 'constellation6', 5), extra: (c) => ({ ...c6Crit(c), ...c1Sc(c, 'c1Luster', 3) }),
      enabled: (c) => cons(c) >= 6 && asc1(c) && radianceScOn(c) && !!num(c.cond('skillActive')) },
    { id: 'c6IcicleLuster', label: t('C6: Luster icicle (Stellar-Conduct, 20%)', 'C6: сосулька Сияния: Морозного кулака в прыжке (Звёздный проводник, 20%)'), talent: 'auto', element: 'cryo', move: 'other', kind: sc(A[6]),
      special: (c) => lusterSp(c) * scalar(sp, 'constellation6', 5), extra: (c) => ({ ...c6Crit(c), ...c1Sc(c, 'c15Hit', 4) }),
      enabled: (c) => cons(c) >= 6 && asc1(c) && radianceScOn(c) },
    { id: 'burst', label: t('Burst: skill DMG (each of 5)', 'Взрыв: урон навыка (каждый из 5)'), talent: 'burst', element: 'cryo', move: 'burst', kind: { type: 'talent', scaling: { atk: B[0] } } },
    { id: 'blade', label: t('Burst: Surging Blade', 'Взрыв: Клинок бурных вод'), talent: 'burst', element: 'cryo', move: 'burst', kind: { type: 'talent', scaling: { atk: B[1] } } },
  ],
  buffs: [
    REVELATION_TOGGLE,
    RADIANCE_SC_TOGGLE,
    { id: 'revSc', label: t('Witch’s Revelation: Stellar-Conduct DMG +30%', 'Пророчество ведьмы: урон Звёздного проводника +30%'), target: 'self', minAsc: 1,
      value: (c) => (radianceScOn(c) ? { stellarconduct_dmg_: scalar(sp, 'lockedPassive', 3) } : {}) },
    { id: 'c1Luster', label: t('C1 (Radiance): next N5 Stellar-Conduct +50% after Luster', 'C1 (Сияние): следующая N5 Звёздный проводник +50% после Сияния: Морозного кулака в прыжке'), target: 'self', minConst: 1,
      cond: { id: 'c1Luster', label: t('Luster hit in the last 5s', 'Сияние попало за последние 5 с'), kind: 'toggle', default: true }, value: () => ({}) },
    { id: 'c15Hit', label: t('C1 (Radiance): Luster +50% after an enhanced N5', 'C1 (Сияние): Морозный кулак в прыжке +50% после усиленной N5'), target: 'self', minConst: 1,
      cond: { id: 'c15Hit', label: t('Enhanced N5 hit in the last 5s', 'Усиленная N5 попала за последние 5 с'), kind: 'toggle', default: true }, value: () => ({}) },
    { id: 'skill', label: t('Icefang Rush: Enhanced Repelling Fist', 'Рывок ледяного клыка: усиленный кулак'), target: 'self',
      cond: { id: 'skillActive', label: t('In Icefang Rush', 'В рывке ледяного клыка'), kind: 'toggle', default: true }, value: () => ({}) },
    { id: 'a4', label: t('A4: Prosecution Edict (ATK +6% per stack)', 'A4: эдикт обвинения (атака +6% за стак)'), target: 'self',
      cond: { id: 'a4EdictStacks', label: t('Stacks', 'Стаки'), kind: 'stacks', max: 5, default: 5 },
      value: (c) => {
        const n = edict(c)
        const out: Record<string, number> = { atk_: n * scalar(sp, 'passive2', 0) }
        if (c.member(c.owner).constellation >= 2) out.burst_dmg_ = n * scalar(sp, 'constellation2', 0)
        return out
      } },
  ],
})
