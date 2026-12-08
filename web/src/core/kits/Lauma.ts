// Port of GO libs/gi/sheets/src/Characters/Lauma/index.tsx.
import data from '../../data/characters/Lauma.json'
import type { Kit } from '../engine/types'
import { at, extendGeneric, num, ownerTalentLevel, ownerTotal, scalar, t, talentLevelOf, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
const B = sp.burst
const LB = 'lunarbloom'
const boosts = { c3: 'burst', c5: 'skill' } as const
// GO dm.skill: 0 press, 1 hold 1, 2 hold 2 (Lunar-Bloom ×Verdant Dew, EM), 3 Frostgrove ATK part, 4 Frostgrove EM part, 7 RES shred
// GO dm.burst: 2 Bloom dmgInc ×EM, 3 Lunar-Bloom dmgInc ×EM

export const Lauma: Kit = extendGeneric(data, {
  dropTalents: ['skill', 'burst'],
  hits: [
    { id: 'press', label: t('Skill press', 'Навык (нажатие)'), talent: 'skill', element: 'dendro', move: 'skill', kind: { type: 'talent', scaling: { atk: S[0] } } },
    { id: 'hold1', label: t('Skill hold, hit 1', 'Навык (удержание), удар 1'), talent: 'skill', element: 'dendro', move: 'skill', kind: { type: 'talent', scaling: { atk: S[1] } } },
    {
      id: 'hold2', label: t('Skill hold, hit 2 (Lunar-Bloom, per Verdant Dew)', 'Навык (удержание), удар 2 (лунная бутонизация)'), talent: 'skill', element: 'dendro', move: 'skill',
      kind: { type: 'lunarDirect', lunar: LB, scaling: { eleMas: S[2] } },
      // (one hit × the Dew consumed, up to 3; with none there is no such hit: gcsim lauma/skill.go)
      special: (c) => Math.min(3, num(c.cond('skillVerdantDew'))),
      enabled: (c) => num(c.cond('skillVerdantDew')) > 0,
    },
    { id: 'frostgrove', label: t('Frostgrove Sanctuary', 'Святилище морозной рощи'), talent: 'skill', element: 'dendro', move: 'skill', kind: { type: 'talent', scaling: { atk: S[3], eleMas: S[4] } } },
    { id: 'c6a', label: t('C6: Lunar-Bloom hit 1', 'C6: удар лунной бутонизации 1'), talent: 'skill', element: 'dendro', move: 'skill',
      kind: { type: 'lunarDirect', lunar: LB, scaling: { eleMas: [scalar(sp, 'constellation6', 0)] } }, enabled: (c) => c.member(c.owner).constellation >= 6 },
    { id: 'c6b', label: t('C6: Lunar-Bloom hit 2', 'C6: удар лунной бутонизации 2'), talent: 'skill', element: 'dendro', move: 'skill',
      kind: { type: 'lunarDirect', lunar: LB, scaling: { eleMas: [scalar(sp, 'constellation6', 4)] } }, enabled: (c) => c.member(c.owner).constellation >= 6 },
  ],
  buffs: [
    { id: 'skillDew', label: t('Verdant Dew consumed by hold', 'Потрачено росы при удержании'), target: 'self',
      cond: { id: 'skillVerdantDew', label: t('Verdant Dew', 'Роса'), kind: 'stacks', max: 3, default: 1 }, value: () => ({}) },
    {
      id: 'skillShred', label: t('Skill: Dendro and Hydro RES down', 'Навык: снижение дендро- и гидро-сопротивления'), target: 'team',
      cond: { id: 'skillAfterHit', label: t('After the Skill hits', 'После попадания навыком'), kind: 'toggle', default: true },
      value: (c) => {
        const v = -at(S[7], ownerTalentLevel(c, boosts, 'skill'))
        return { dendro_enemyRes_: v, hydro_enemyRes_: v }
      },
    },
    {
      id: 'paleHymn', label: t('Pale Hymn: Lunar-Bloom, Bloom, Hyperbloom and Burgeon DMG from EM', 'Сизый гимн: урон лунной бутонизации, бутонизации, вегетации и цветения от МС'), target: 'team',
      cond: { id: 'burstPaleHymn', label: t('Pale Hymn stack available', 'Есть стак Сизого гимна'), kind: 'toggle', default: true },
      value: (c) => {
        const m = c.member(c.owner)
        let k = at(B[3], talentLevelOf(m, boosts, 'burst'))
        // (game text, gcsim burst.go: Bloom, Hyperbloom and Burgeon take their own share of her EM; a stack a hit)
        let bloom = at(B[2], talentLevelOf(m, boosts, 'burst'))
        if (m.constellation >= 2) { k += scalar(sp, 'constellation2', 1); bloom += scalar(sp, 'constellation2', 0) }
        const em = ownerTotal(c, 'eleMas')
        return { [`${LB}_dmgInc`]: k * em, bloom_dmgInc: bloom * em, hyperbloom_dmgInc: bloom * em, burgeon_dmgInc: bloom * em }
      },
    },
    {
      id: 'a1', label: t('A1: Bloom, Hyperbloom and Burgeon crit (Nascent Gleam) or Lunar-Bloom CRIT (Ascendant Gleam)', 'A1: крит бутонизации, вегетации и цветения (Зарождающееся сияние) или лунной бутонизации (Высшее сияние)'), target: 'team', minAsc: 1,
      cond: { id: 'a1AfterSkill', label: t('After Skill (20s)', 'После навыка (20 с)'), kind: 'toggle', default: true },
      // Nascent Gleam: the party's Bloom, Hyperbloom and Burgeon can crit, CRIT Rate 15% (adding to Nahida's C2), CRIT
      // DMG fixed at 100% (game text, gcsim lauma/asc.go a1Nascent)
      value: (c) => (c.tally.moonsign >= 2 ? { [`${LB}_critRate_`]: scalar(sp, 'passive1', 2), [`${LB}_critDMG_`]: scalar(sp, 'passive1', 3) }
        : Object.fromEntries(['bloom', 'hyperbloom', 'burgeon'].flatMap((r) => [[`${r}_critRate_`, scalar(sp, 'passive1', 0)], [`${r}_critDMG_`, scalar(sp, 'passive1', 1)]]))),
    },
    {
      id: 'a4', label: t('A4: Skill DMG from EM', 'A4: урон навыка от МС'), target: 'self', minAsc: 4,
      value: (c) => ({ skill_dmg_: Math.min(scalar(sp, 'passive2', 0) * ownerTotal(c, 'eleMas'), scalar(sp, 'passive2', 1)) }),
    },
    {
      id: 'a0Base', label: t('Moonsign: Lunar-Bloom Base DMG from EM', 'Лунное знамение: базовый бонус лунной бутонизации от МС'), target: 'team',
      value: (c) => ({ [`${LB}_baseDmg_`]: Math.min(scalar(sp, 'passive3', 0) * ownerTotal(c, 'eleMas'), scalar(sp, 'passive3', 1)) }),
    },
    { id: 'c2', label: t('C2: Lunar-Bloom DMG (Ascendant Gleam)', 'C2: урон лунной бутонизации (Высшее сияние)'), target: 'team', minConst: 2,
      value: (c) => (c.tally.moonsign >= 2 ? { [`${LB}_dmg_`]: scalar(sp, 'constellation2', 2) } : {}) },
    { id: 'c6', label: t('C6: Lunar-Bloom Elevation', 'C6: Возвышение лунной бутонизации'), target: 'team', minConst: 6,
      value: (c) => (c.tally.moonsign >= 2 ? { [`${LB}_specialDmg_`]: scalar(sp, 'constellation6', 5) } : {}) },
  ],
})
