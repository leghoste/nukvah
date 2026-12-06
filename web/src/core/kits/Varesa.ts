// Port of GO libs/gi/sheets/src/Characters/Varesa/index.tsx.
import data from '../../data/characters/Varesa.json'
import type { BuffCtx, HitDef, Kit, Move, Talent } from '../engine/types'
import { ascOf } from '../stats'
import { extendGeneric, num, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const A = sp.auto
const S = sp.skill
const B = sp.burst
// GO dm: auto 0..2 normal, 3 charged, 5..7 plunge (collision, low, high); 8..15 the same in Fiery Passion.
// skill 0 rush, 1 FP rush; burst 0 kick, 1 FP kick, 4 Volcano Kablam (Plunging impact DMG, burst talent).
// passive1: plunge impact +50% ATK (+180% in FP; C1 makes it always 180%); passive2: ATK +35% per stack (2);
// C4: impact +500% ATK (max 20000) outside FP, or Burst/Volcano DMG +100% in FP; C6 plunge/burst CRIT +10%/+100%
const p1 = (fp: boolean, c: BuffCtx) => scalar(sp, 'passive1', fp || c.member(c.owner).constellation >= 1 ? 1 : 0)

/** Extra stats of a plunge impact hit (low/high plunge, Volcano Kablam). */
function impactExtra(c: BuffCtx, fp: boolean, volcano = false): Record<string, number> {
  const m = c.member(c.owner)
  const atk = ownerTotal(c, 'atk')
  let inc = 0
  if (ascOf(m) >= 1 && num(c.cond('a1Rainbow')) && (!volcano || m.constellation >= 1)) inc += (volcano ? scalar(sp, 'passive1', 1) : p1(fp, c)) * atk
  if (m.constellation >= 4 && num(c.cond('c4Diligent'))) inc += Math.min(scalar(sp, 'constellation4', 0) * atk, scalar(sp, 'constellation4', 1))
  const out: Record<string, number> = { plunging_dmgInc: inc }
  if (volcano && m.constellation >= 4 && num(c.cond('c4FpApex'))) out.plunging_dmg_ = scalar(sp, 'constellation4', 2)
  return out
}

const hit = (id: string, en: string, ru: string, talent: Talent, move: Move, mv: number[], extra?: HitDef['extra']): HitDef => ({
  id, label: t(en, ru), talent, element: 'electro', move, kind: { type: 'talent', scaling: { atk: mv } }, extra,
})
const fpTag = (fp: boolean) => (fp ? ['Fiery Passion ', 'Пылающее воодушевление: '] : ['', ''])

function autoSet(fp: boolean): HitDef[] {
  const o = fp ? 8 : 0
  const [e, r] = fpTag(fp)
  const p = fp ? 'fp' : ''
  return [
    hit(`${p}N1`, `${e}N1`, `${r}обычная 1`, 'auto', 'normal', A[o]),
    hit(`${p}N2`, `${e}N2`, `${r}обычная 2`, 'auto', 'normal', A[o + 1]),
    hit(`${p}N3`, `${e}N3`, `${r}обычная 3`, 'auto', 'normal', A[o + 2]),
    hit(`${p}CA`, `${e}Charged Attack`, `${r}заряженная атака`, 'auto', 'charged', A[o + 3]),
    hit(`${p}plunge`, `${e}Plunge DMG`, `${r}урон в падении`, 'auto', 'plunging', A[o + 5]),
    hit(`${p}low`, `${e}Low Plunge`, `${r}низкий удар`, 'auto', 'plunging', A[o + 6], (c) => impactExtra(c, fp)),
    hit(`${p}high`, `${e}High Plunge`, `${r}высокий удар`, 'auto', 'plunging', A[o + 7], (c) => impactExtra(c, fp)),
  ]
}

export const Varesa: Kit = extendGeneric(data, {
  dropTalents: ['auto', 'skill', 'burst'],
  hits: [
    ...autoSet(false),
    ...autoSet(true),
    hit('rush', 'Skill: Rush', 'Навык: выпад', 'skill', 'skill', S[0]),
    hit('fpRush', 'Skill: Fiery Passion Rush', 'Навык: выпад Пылающего воодушевления', 'skill', 'skill', S[1]),
    hit('kick', 'Burst: Flying Kick', 'Взрыв: удар в полёте', 'burst', 'burst', B[0]),
    hit('fpKick', 'Burst: Fiery Passion Flying Kick', 'Взрыв: удар в полёте Пылающего воодушевления', 'burst', 'burst', B[1]),
    // counted as Plunging Attack DMG, so Burst DMG bonuses do not apply
    hit('volcano', 'Burst: Volcano Kablam', 'Взрыв: Обрушение вулкана', 'burst', 'plunging', B[4], (c) => impactExtra(c, true, true)),
  ],
  buffs: [
    { id: 'a1', label: t('A1: Rainbow Crash (plunge impact DMG)', 'A1: радужный удар (урон удара в падении)'), target: 'self',
      cond: { id: 'a1Rainbow', label: t('After the Skill / Follow-Up Strike', 'После навыка / добивающего удара'), kind: 'toggle', default: true }, value: () => ({}) },
    { id: 'a4', label: t('A4: ATK +35% per Nightsoul Burst', 'A4: атака +35% за вспышку Ночного духа'), target: 'self',
      cond: { id: 'a4NsBurst', label: t('Stacks', 'Стаки'), kind: 'stacks', max: 2, default: 2 },
      value: (c) => (ascOf(c.member(c.owner)) >= 4 ? { atk_: Math.min(2, num(c.cond('a4NsBurst'))) * scalar(sp, 'passive2', 0) } : {}) },
    { id: 'c4d', label: t('C4: plunge impact +500% ATK (not in Fiery Passion)', 'C4: удар в падении +500% атаки (вне Пылающего воодушевления)'), target: 'self', minConst: 4,
      cond: { id: 'c4Diligent', label: t('Diligent Refinement', 'Усердная закалка'), kind: 'toggle', default: false }, value: () => ({}) },
    { id: 'c4a', label: t('C4: Burst / Volcano DMG +100% (Fiery Passion)', 'C4: урон взрыва / Обрушения вулкана +100% (Пылающее воодушевление)'), target: 'self', minConst: 4,
      cond: { id: 'c4FpApex', label: t('Used in Fiery Passion', 'Применён в Пылающем воодушевлении'), kind: 'toggle', default: true },
      value: (c) => (num(c.cond('c4FpApex')) ? { burst_dmg_: scalar(sp, 'constellation4', 2) } : {}) },
    { id: 'c6', label: t('C6: Plunge/Burst CRIT +10%/+100%', 'C6: крит удара в падении/взрыва +10%/+100%'), target: 'self', minConst: 6,
      value: () => ({ plunging_critRate_: scalar(sp, 'constellation6', 0), plunging_critDMG_: scalar(sp, 'constellation6', 1), burst_critRate_: scalar(sp, 'constellation6', 0), burst_critDMG_: scalar(sp, 'constellation6', 1) }) },
  ],
})
