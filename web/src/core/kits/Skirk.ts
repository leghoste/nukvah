// Port of GO libs/gi/sheets/src/Characters/Skirk/index.tsx (C0–C2 damage parts; C1 and C2 checked against gcsim
// internal/characters/skirk/cons.go at b107b5d).
import data from '../../data/characters/Skirk.json'
import type { BuffCtx, HitDef, Kit, Move } from '../engine/types'
import { ascOf } from '../stats'
import { at, extendGeneric, num, ownerCap, ownerTalentLevel, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
const B = sp.burst
const boosts = { c3: 'burst', c5: 'skill' } as const
// GO dm.skill.hitArr = skill[0,1,3(×2),5(×2),6], charged skill[7] (×3); dm.burst: 0 slash, 1 final slash,
// 2 bonus per Serpent's Subtlety point over 50 (×ATK), 3..6 Seven-Phase Normal DMG bonus for 0..3 rifts absorbed
const deathStacks = (c: BuffCtx) => (ascOf(c.member(c.owner)) >= 4 ? Math.min(3, Math.max(0, num(c.cond('a4DeathStacks')))) : 0)
const normalMult = (c: BuffCtx) => { const n = deathStacks(c); return n ? 1 + scalar(sp, 'passive2', n) : 1 }
const burstMult = (c: BuffCtx) => { const n = deathStacks(c); return n ? 1 + scalar(sp, 'passive2', 3 + n) : 1 }
/** A0: party Skill level +1 when the party is only Cryo and Hydro with at least one of each (game text, gcsim). */
const onlyCryoHydro = (c: BuffCtx) => {
  const e = c.tally.element
  return (e.cryo ?? 0) >= 1 && (e.hydro ?? 0) >= 1 && (e.cryo ?? 0) + (e.hydro ?? 0) === Object.values(e).reduce((a, b) => a + b, 0)
}

function phase(i: number, id: string, en: string, ru: string, move: Move, withA4: boolean): HitDef {
  return {
    id, label: t(en, ru), talent: 'skill', element: 'cryo', move,
    kind: { type: 'talent', scaling: { atk: S[i] } },
    // A4 Death's Crossing multiplies Seven-Phase Normal attacks
    special: (c) => (withA4 ? normalMult(c) : 1),
    // Havoc: Extinction's Normal Attack bonus lasts while Extinction does (gcsim skirk-burst-extinction-dmg)
    extra: (c) => (move === 'normal' && num(c.cond('burstExtinctionDmg')) ? { normal_dmg_: at(B[3 + Math.min(3, num(c.cond('burstVoidAbsorb')))], ownerTalentLevel(c, boosts, 'burst')) } : {}),
  }
}

/** Serpent's Subtlety the Burst counts over 50: up to 12, C2 raises it to 22 */
const serpentOver = ownerCap((m) => (m.constellation >= 2 ? 22 : 12))
function burstHit(i: number, id: string, en: string, ru: string): HitDef {
  return {
    id, label: t(en, ru), talent: 'burst', element: 'cryo', move: 'burst',
    kind: { type: 'talent', scaling: { atk: B[i] } },
    special: burstMult,
    extra: (c) => ({ burst_dmgInc: serpentOver.read(c, 'burstSerpentOver')
      * at(B[2], ownerTalentLevel(c, boosts, 'burst')) * burstMult(c) * ownerTotal(c, 'atk') }),
  }
}

export const Skirk: Kit = extendGeneric(data, {
  dropTalents: ['skill', 'burst'],
  hits: [
    phase(0, 'phaseN1', 'Seven-Phase Flash N1', 'Семифазная вспышка: обычная 1', 'normal', true),
    phase(1, 'phaseN2', 'Seven-Phase Flash N2', 'Семифазная вспышка: обычная 2', 'normal', true),
    phase(3, 'phaseN3', 'Seven-Phase Flash N3 (each)', 'Семифазная вспышка: обычная 3 (каждый)', 'normal', true),
    phase(5, 'phaseN4', 'Seven-Phase Flash N4 (each)', 'Семифазная вспышка: обычная 4 (каждый)', 'normal', true),
    phase(6, 'phaseN5', 'Seven-Phase Flash N5', 'Семифазная вспышка: обычная 5', 'normal', true),
    phase(7, 'phaseCA', 'Seven-Phase Flash Charged (each)', 'Семифазная вспышка: заряженная (каждый)', 'charged', false),
    burstHit(0, 'burstSlash', 'Burst: slash (each)', 'Взрыв: удар (каждый)'),
    burstHit(1, 'burstFinal', 'Burst: final slash', 'Взрыв: финальный удар'),
    // C1 Far to Fall: a crystal blade per Void Rift absorbed, 500% ATK Cryo, counted as Charged Attack DMG
    { id: 'c1', label: t('C1: Far to Fall', 'C1: Нескончаемое падение'), talent: 'auto', element: 'cryo', move: 'charged',
      kind: { type: 'talent', scaling: ({ stats }) => scalar(sp, 'constellation1', 0) * (stats.atk ?? 0) },
      enabled: (c) => c.member(c.owner).constellation >= 1 },
    // C6 Havoc: Sever, a stack per Void Rift absorbed: all stacks go with Havoc: Ruin (750% ATK each, Burst DMG), one
    // with the 3rd or 5th Seven-Phase Normal Attack (3 hits of 180% ATK, Normal Attack DMG); both take her A4
    { id: 'c6burst', label: t('C6: Havoc: Sever with the Burst (per stack)', 'C6: Хаос: Отсечение при взрыве (за уровень)'), talent: 'burst', element: 'cryo', move: 'burst',
      kind: { type: 'talent', scaling: ({ stats }) => scalar(sp, 'constellation6', 1) * (stats.atk ?? 0) }, special: burstMult,
      enabled: (c) => c.member(c.owner).constellation >= 6 },
    { id: 'c6normal', label: t('C6: Havoc: Sever with Normal Attacks (each of 3)', 'C6: Хаос: Отсечение при обычных атаках (каждый из 3)'), talent: 'auto', element: 'cryo', move: 'normal',
      kind: { type: 'talent', scaling: ({ stats }) => scalar(sp, 'constellation6', 2) * (stats.atk ?? 0) }, special: normalMult,
      extra: (c) => (num(c.cond('burstExtinctionDmg')) ? { normal_dmg_: at(B[3 + Math.min(3, num(c.cond('burstVoidAbsorb')))], ownerTalentLevel(c, boosts, 'burst')) } : {}),
      enabled: (c) => c.member(c.owner).constellation >= 6 },
  ],
  buffs: [
    // GO applies this to Skirk only; the game text and gcsim (TalentLvlSkill, keys.SkirkPassive) give it to the party
    { id: 'a0', label: t('Skill level +1 for a Hydro/Cryo-only party', 'Уровень навыка +1 для отряда только из гидро/крио'), target: 'team',
      value: (c) => (onlyCryoHydro(c) ? { skillBoost: 1 } : {}) },
    { id: 'serpent', label: t('Havoc: Serpent\'s Subtlety over 50', 'Опустошение: Змеиное коварство сверх 50'), target: 'self',
      cond: { id: 'burstSerpentOver', label: t('Points over 50', 'Очков сверх 50'), kind: 'stacks', max: 22, maxFor: serpentOver.maxFor, defaultFor: serpentOver.maxFor }, value: () => ({}) },
    { id: 'extinction', label: t('Havoc: Extinction active', 'Хаос: Опустошение активен'), target: 'self',
      cond: { id: 'burstExtinctionDmg', label: t('Extinction active', 'Опустошение активно'), kind: 'toggle', default: true }, value: () => ({}) },
    { id: 'void', label: t('Void Rifts absorbed', 'Поглощено разломов пустоты'), target: 'self',
      cond: { id: 'burstVoidAbsorb', label: t('Rifts', 'Разломы'), kind: 'stacks', max: 3, default: 3 }, value: () => ({}) },
    { id: 'death', label: t('A4: Death\'s Crossing stacks', 'A4: уровни Переправы смерти'), target: 'self',
      cond: { id: 'a4DeathStacks', label: t('Stacks', 'Уровни'), kind: 'stacks', max: 3, default: 3 }, value: () => ({}) },
    // C2 Into the Abyss: ATK +70% for 12.5s after Havoc: Extinction, while in Seven-Phase Flash (gcsim skirk-c2)
    { id: 'c2', label: t('C2: ATK +70% after Havoc: Extinction', 'C2: сила атаки +70% после Хаоса: Опустошение'), target: 'self', minConst: 2,
      cond: { id: 'c2AfterExtinction', label: t('After Havoc: Extinction', 'После Хаоса: Опустошение'), kind: 'toggle', default: true },
      value: () => ({ atk_: scalar(sp, 'constellation2', 2) }) },
    // C4: each Death's Crossing stack of her A4 also gives ATK +10/20/40%
    { id: 'c4', label: t('C4: ATK per Death\'s Crossing stack', 'C4: сила атаки за уровни «Пересечения смерти»'), target: 'self', minConst: 4,
      value: (c) => ({ atk_: [0, 0.1, 0.2, 0.4][deathStacks(c)] }) },
  ],
})
