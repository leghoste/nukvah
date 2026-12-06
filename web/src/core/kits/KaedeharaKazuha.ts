// Port of GO libs/gi/sheets/src/Characters/KaedeharaKazuha/index.tsx: talent rows from the generic kit,
// A4 elemental DMG bonus from EM after Swirl, C2 and C6 buffs.
import data from '../../data/characters/KaedeharaKazuha.json'
import type { Buff, HitDef, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { ABSORB_COND, absorbedElement, extendGeneric, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const ABSORBABLE = ['pyro', 'hydro', 'electro', 'cryo'] as const
const RU: Record<string, string> = { pyro: 'пиро', hydro: 'гидро', electro: 'электро', cryo: 'крио' }
const EN: Record<string, string> = { pyro: 'Pyro', hydro: 'Hydro', electro: 'Electro', cryo: 'Cryo' }

const a4: Buff[] = ABSORBABLE.map((e) => ({
  id: `a4_${e}`, label: t(`A4: ${EN[e]} DMG +0.04% per EM after Swirl`, `A4: ${RU[e]} урон +0,04% за МС после рассеивания`), target: 'team' as const,
  cond: { id: `swirl_${e}`, label: t(`${EN[e]} swirled`, `Рассеяно: ${RU[e]}`), kind: 'toggle' as const, default: true },
  value: (c) => {
    if (ascOf(c.member(c.owner)) < 4 || (c.tally.element[e] ?? 0) < 1) return {}
    // (a rotation gives the bonus gcsim had on the hit, a4Amount_<element>: it keeps his EM of the moment of the Swirl)
    const told = c.cond(`a4Amount_${e}`)
    if (typeof told === 'number') return { [`${e}_dmg_`]: told }
    // GO reads premod EM (percentage-based effect)
    return { [`${e}_dmg_`]: scalar(sp, 'passive2', 0) * ownerTotal(c, 'eleMas') }
  },
}))

const A = sp.auto
// GO dmgFormulas.skill.pdmg/plow/phigh: the plunge after Chihayaburu (Midare Ranzan) deals Anemo DMG with the plunge MVs
// (auto[9..11]); passive1: it adds 200% ATK of the element absorbed by the Skill (plunging DMG). Absorbed element: the first
// Pyro/Hydro/Electro/Cryo teammate (what the Skill usually pulls in).
const midare = (id: string, en: string, ru: string, i: number): HitDef => ({
  id, label: t(`Midare Ranzan: ${en} (Anemo)`, `Мидарэ Рандзан: ${ru} (анемо)`), talent: 'auto', element: 'anemo', move: 'plunging',
  kind: { type: 'talent', scaling: { atk: A[i] } },
})
const a1: HitDef[] = ABSORBABLE.map((e) => ({
  id: `a1_${e}`, label: t(`A1: Soumon Swordsmanship (${e}, 200% ATK)`, `A1: Сомон (${RU[e]}, 200% атаки)`), talent: 'auto', element: e, move: 'plunging',
  kind: { type: 'talent', scaling: ({ stats }) => scalar(sp, 'passive1', 0) * (stats.atk ?? 0) },
  enabled: (c) => ascOf(c.member(c.owner)) >= 1 && absorbedElement(c) === e,
}))

const B = sp.burst
// Burst row 2 "Additional Elemental DMG" is dealt in the absorbed element (GO dmgFormulas.burst.absorb), not Anemo
const burstAbsorb: HitDef[] = ABSORBABLE.map((e) => ({
  id: `burstAbsorb_${e}`, label: t(`Burst: absorbed ${e} DoT`, `Взрыв: поглощённый урон (${RU[e]})`), talent: 'burst', element: e, move: 'burst',
  kind: { type: 'talent', scaling: { atk: B[2] } }, enabled: (c) => absorbedElement(c) === e,
}))

export const KaedeharaKazuha: Kit = extendGeneric(data, {
  drop: ['burst2'],
  hits: [midare('midare', 'Plunge DMG', 'урон в падении', 9), midare('midareLow', 'Low Plunge', 'низкий удар', 10), midare('midareHigh', 'High Plunge', 'высокий удар', 11), ...a1, ...burstAbsorb],
  buffs: [
    ABSORB_COND,
    ...a4,
    { id: 'c2self', label: t('C2: EM +200 in the burst field', 'C2: МС +200 в поле взрыва'), target: 'self', minConst: 2,
      cond: { id: 'c2', label: t('In the burst field', 'В поле взрыва'), kind: 'toggle', default: true },
      value: () => ({ eleMas: scalar(sp, 'constellation2', 0) }) },
    { id: 'c2active', label: t('C2: EM +200 to the active character', 'C2: МС +200 активному'), target: 'active', minConst: 2,
      cond: { id: 'c2p', label: t('Active character in the field', 'Активный в поле'), kind: 'toggle', default: true },
      value: (c) => (c.target === c.owner ? {} : { eleMas: scalar(sp, 'constellation2', 0) }) },
    { id: 'c6', label: t('C6: Normal/Charged/Plunging DMG +0.2% per EM', 'C6: урон обычных/заряженных/в падении +0,2% за МС'), target: 'self', minConst: 6,
      cond: { id: 'c6', label: t('After Skill or Burst (5s)', 'После навыка или взрыва (5 с)'), kind: 'toggle', default: true },
      value: (c) => {
        const v = scalar(sp, 'constellation6', 0) * ownerTotal(c, 'eleMas')
        return { normal_dmg_: v, charged_dmg_: v, plunging_dmg_: v }
      } },
  ],
})
