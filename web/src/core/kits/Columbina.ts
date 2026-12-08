// Port of GO libs/gi/sheets/src/Characters/Columbina/index.tsx (C0–C6 team-relevant parts).
import data from '../../data/characters/Columbina.json'
import type { BuffCtx, CondDef, Kit, TeamCtx } from '../engine/types'
import { getCharacter } from '../engine/registry'
import { allLunar, at, autoRows, num, ownerTalentLevel, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
const B = sp.burst
// GO dm.skill: 0 skill DMG, 1 Gravity Ripple, 2 GI Lunar-Charged, 3 GI Lunar-Bloom, 4 GI Lunar-Crystallize
// GO dm.burst: 0 skill DMG, 1 lunar_dmg_ in domain
const boosts = { c3: 'skill', c5: 'burst' } as const
const has = (team: TeamCtx, e: string) => team.members.some((m) => getCharacter(m.key).element === e)
/** the Lunar reaction with the most Gravity when the Interference comes: 1 Lunar-Charged, 2 Lunar-Bloom, 3 Lunar-Crystallize */
const GRAVITY: CondDef = {
  id: 'gravityType', label: t('Most Gravity from', 'Больше всего Гравитации от'), kind: 'stacks', max: 3,
  options: [t('Lunar-Charged', 'Лунный заряд'), t('Lunar-Bloom', 'Лунная бутонизация'), t('Lunar-Crystallize', 'Лунный кристалл')],
  defaultFor: (team) => (has(team, 'electro') ? 1 : has(team, 'dendro') ? 2 : has(team, 'geo') ? 3 : 1),
}
const gravity = (c: BuffCtx) => Math.round(num(c.cond('gravityType')))
const c4 = (i: number) => (c: BuffCtx): Record<string, number> => (c.member(c.owner).constellation >= 4 && num(c.cond('c4Ready')) ? { [`${['lunarcharged', 'lunarbloom', 'lunarcrystallize'][i]}_directDmgInc`]: scalar(sp, 'constellation4', 1 + i) * ownerTotal(c, 'hp') } : {})

export const Columbina: Kit = {
  key: 'Columbina',
  isMoonsign: true,
  ...boosts,
  hits: [
    ...autoRows(data),
    { id: 'skill', label: t('Skill DMG', 'Урон навыка'), talent: 'skill', element: 'hydro', move: 'skill', kind: { type: 'talent', scaling: { hp: S[0] } } },
    { id: 'ripple', label: t('Gravity Ripple', 'Гравитационная рябь'), talent: 'skill', element: 'hydro', move: 'skill', kind: { type: 'talent', scaling: { hp: S[1] } } },
    { id: 'giCharged', label: t('Gravity Interference: Lunar-Charged', 'Гравитационная помеха: лунный заряд'), talent: 'skill', element: 'hydro', move: 'skill', kind: { type: 'lunarDirect', lunar: 'lunarcharged', scaling: { hp: S[2] } }, extra: c4(0) },
    { id: 'giBloom', label: t('Gravity Interference: Lunar-Bloom (each)', 'Гравитационная помеха: лунная бутонизация (каждый)'), talent: 'skill', element: 'hydro', move: 'skill', kind: { type: 'lunarDirect', lunar: 'lunarbloom', scaling: { hp: S[3] } }, extra: c4(1) },
    { id: 'giCrystallize', label: t('Gravity Interference: Lunar-Crystallize', 'Гравитационная помеха: лунный кристалл'), talent: 'skill', element: 'hydro', move: 'skill', kind: { type: 'lunarDirect', lunar: 'lunarcrystallize', scaling: { hp: S[4] } }, extra: c4(2) },
    { id: 'burst', label: t('Burst DMG', 'Урон взрыва'), talent: 'burst', element: 'hydro', move: 'burst', kind: { type: 'talent', scaling: { hp: B[0] } } },
  ],
  buffs: [
    {
      id: 'a0Base', label: t('Moonsign: Base DMG Bonus from HP', 'Лунное знамение: базовый бонус от HP'), target: 'team',
      value: (c) => allLunar('_baseDmg_', Math.min(scalar(sp, 'passive3', 0) * ownerTotal(c, 'hp') / 1000, scalar(sp, 'passive3', 1))),
    },
    {
      id: 'domain', label: t('Lunar Domain: Lunar Reaction DMG', 'Лунный домен: урон лунных реакций'), target: 'team',
      cond: { id: 'burstDomain', label: t('Inside Lunar Domain', 'В лунном домене'), kind: 'toggle', default: true },
      value: (c) => allLunar('_dmg_', at(B[1], ownerTalentLevel(c, boosts, 'burst'))),
    },
    {
      id: 'a1', label: t('A1: CRIT Rate stacks', 'A1: стаки шанса крита'), target: 'self', minAsc: 1,
      cond: { id: 'a1Stacks', label: t('Stacks', 'Стаки'), kind: 'stacks', max: 3, default: 3 },
      value: (c) => ({ critRate_: Math.min(num(c.cond('a1Stacks') ?? 3), 3) * scalar(sp, 'passive1', 0) }),
    },
    // Constellations: Elevation on all lunar reactions, one per constellation
    ...[1, 2, 3, 4, 5, 6].map((n) => ({
      id: `c${n}Elevation`, label: t(`C${n}: Lunar Elevation`, `C${n}: Возвышение лунных реакций`), target: 'team' as const, minConst: n,
      value: () => allLunar('_specialDmg_', scalar(sp, `constellation${n}`, n === 1 ? 6 : n === 2 ? 6 : n === 4 ? 5 : n === 6 ? 1 : 0)),
    })),
    {
      id: 'c2hp', label: t('C2: Max HP', 'C2: макс. HP'), target: 'self', minConst: 2,
      cond: { id: 'c2Brilliance', label: t('Lunar Brilliance', 'Лунное сияние'), kind: 'toggle', default: true },
      value: () => ({ hp_: scalar(sp, 'constellation2', 1) }),
    },
    {
      // C2 at Ascendant Gleam: by the Lunar reaction with the most Gravity at the Interference, the active character
      // gets ATK (Lunar-Charged, 1% of her Max HP), EM (Lunar-Bloom, 0.35%) or DEF (Lunar-Crystallize, 1%)
      id: 'c2type', label: t('C2: active character ATK / EM / DEF from her Max HP', 'C2: атака / МС / защита активного от её макс. HP'), target: 'active', minConst: 2,
      cond: { id: 'c2Brilliance', label: t('Lunar Brilliance', 'Лунное сияние'), kind: 'toggle', default: true },
      conds: [GRAVITY],
      value: (c) => {
        if (c.tally.moonsign < 2) return {}
        const hp = ownerTotal(c, 'hp'), k = gravity(c)
        return k === 1 ? { atk: scalar(sp, 'constellation2', 3) * hp } : k === 2 ? { eleMas: scalar(sp, 'constellation2', 4) * hp } : k === 3 ? { def: scalar(sp, 'constellation2', 5) * hp } : {}
      },
    },
    {
      // C4: once every 15s the Interference's first hit deals 12.5% / 2.5% / 12.5% of her Max HP more
      id: 'c4', label: t('C4: Gravity Interference DMG from Max HP', 'C4: урон Гравитационной помехи от макс. HP'), target: 'self', minConst: 4,
      cond: { id: 'c4Ready', label: t('Once every 15s', 'Раз в 15 с'), kind: 'toggle', default: true }, value: () => ({}),
    },
    {
      // C6: for 8s after a Lunar reaction in the Lunar Domain, CRIT DMG +80% for the elements of that reaction (Hydro
      // with any of them, counted once)
      id: 'c6', label: t('C6: CRIT DMG of the reaction\'s elements', 'C6: крит. урон элементов реакции'), target: 'team', minConst: 6,
      cond: { id: 'c6Lunar', label: t('After a Lunar reaction in the Domain (8s)', 'После лунной реакции в домене (8 с)'), kind: 'toggle', default: true },
      conds: [
        { id: 'c6Charged', label: t('Lunar-Charged', 'Лунный заряд'), kind: 'toggle', defaultFor: (team) => has(team, 'electro') },
        { id: 'c6Bloom', label: t('Lunar-Bloom', 'Лунная бутонизация'), kind: 'toggle', defaultFor: (team) => has(team, 'dendro') },
        { id: 'c6Crystallize', label: t('Lunar-Crystallize', 'Лунный кристалл'), kind: 'toggle', defaultFor: (team) => has(team, 'geo') },
      ],
      value: (c) => {
        const v = 0.8, lc = !!c.cond('c6Charged'), lb = !!c.cond('c6Bloom'), lcr = !!c.cond('c6Crystallize')
        return { ...(lc || lb || lcr ? { hydro_critDMG_: v } : {}), ...(lc ? { electro_critDMG_: v } : {}), ...(lb ? { dendro_critDMG_: v } : {}), ...(lcr ? { geo_critDMG_: v } : {}) }
      },
    },
  ],
}
