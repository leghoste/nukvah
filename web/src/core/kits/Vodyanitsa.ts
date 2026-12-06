// Port of GO libs/gi/sheets/src/Characters/Vodyanitsa/index.tsx (other talent hits from the generic table).
import data from '../../data/characters/Vodyanitsa.json'
import type { BuffCtx, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { at, extendGeneric, num, ownerTotal, scalar, t, talentLevelOf, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
const B = sp.burst
const boosts = { c3: 'skill', c5: 'burst' } as const
// GO: Burst DMG (Max HP) ×(1 + burst[1]) during Song of Ages Past; skill[7] enemy Hydro/Cryo RES shred on Skill hit;
// passive1 enemy Anemo RES −35%; passive2 (A4) Lead Vocal (on-field) and Chorus (off-field) teammates: Hydro/Cryo DMG
// + 140 per 1000 Max HP above 40000 (max 3500), Stellar Swirl DMG + 260 per 1000 (max 6500); C1 party ATK + 0.8% of
// her Max HP; C2 on-field Hydro/Cryo CRIT DMG +50% (Voice) or Stellar Swirl CRIT DMG +60% (Vortex); C4 Max HP +20% per
// stack (3); C6 during the Song: Stellar Swirl special DMG +25%, Hydro/Cryo DMG +60%
const a4 = (c: BuffCtx): Record<string, number> => {
  if (ascOf(c.member(c.owner)) < 4) return {}
  // (a gcsim run gives what the stack added as the hit landed: her Max HP then, C4 stacks included)
  const amt = c.cond('a4Amount')
  if (typeof amt === 'number') return num(c.cond('a4Kind')) === 2 ? { stellarswirl_dmgInc: amt } : { hydro_dmgInc: amt, cryo_dmgInc: amt }
  const over = Math.max(0, (ownerTotal(c, 'hp') - scalar(sp, 'passive2', 2)) / 1000)
  const ele = Math.min(over * scalar(sp, 'passive2', 4), scalar(sp, 'passive2', 6))
  return { hydro_dmgInc: ele, cryo_dmgInc: ele, stellarswirl_dmgInc: Math.min(over * scalar(sp, 'passive2', 3), scalar(sp, 'passive2', 5)) }
}
const song = (c: BuffCtx) => !!num(c.cond('skillSong'))
const stackHit = (c: BuffCtx): boolean | undefined => { const v = c.cond('a4Hit'); return v === undefined ? undefined : !!v }

export const Vodyanitsa: Kit = extendGeneric(data, {
  drop: ['burst0'],
  hits: [
    { id: 'burst', label: t('Burst DMG', 'Урон взрыва'), talent: 'burst', element: 'hydro', move: 'burst',
      kind: { type: 'talent', scaling: { hp: B[0] } }, special: (c) => (song(c) ? 1 + at(B[1], talentLevelOf(c.member(c.owner), boosts, 'burst')) : 1) },
  ],
  buffs: [
    { id: 'song', label: t('Song of Ages Past: Burst DMG bonus', 'Песнь былых веков: бонус урона взрыва'), target: 'self',
      cond: { id: 'skillSong', label: t('Song of Ages Past active', 'Песнь былых веков активна'), kind: 'toggle', default: true }, value: () => ({}) },
    { id: 'skillRes', label: t('Skill: enemy Hydro/Cryo RES reduction', 'Навык: снижение гидро/крио сопротивления врага'), target: 'team',
      cond: { id: 'skillHit', label: t('Enemy hit by the Skill', 'Враг поражён навыком'), kind: 'toggle', default: true },
      value: (c) => { const v = at(S[7], talentLevelOf(c.member(c.owner), boosts, 'skill')); return { hydro_enemyRes_: -v, cryo_enemyRes_: -v } } },
    { id: 'a1', label: t('A1: enemy Anemo RES −35%', 'A1: анемо сопротивление врага −35%'), target: 'team', minAsc: 1,
      cond: { id: 'a1Vortex', label: t('Vortex', 'Вихрь'), kind: 'toggle', default: true }, value: () => ({ anemo_enemyRes_: -scalar(sp, 'passive1', 0) }) },
    // (a gcsim run says per hit whether it took a stack, a4Hit; the hit's own on-field state then decides nothing more:
    // a snapshotted Burst may land after a swap)
    { id: 'a4lead', label: t('A4 Lead Vocal: on-field Hydro/Cryo/Stellar Swirl DMG from her Max HP', 'A4 солист: гидро/крио/звёздное рассеивание активного от её макс. HP'), target: 'team',
      cond: { id: 'a4LeadVocal', label: t('Lead Vocal', 'Солист'), kind: 'toggle', default: true },
      value: (c) => (stackHit(c) !== undefined ? (stackHit(c) ? a4(c) : {}) : c.team.active === c.target ? a4(c) : {}) },
    { id: 'a4chorus', label: t('A4 Chorus: off-field teammates Hydro/Cryo/Stellar Swirl DMG from her Max HP', 'A4 хор: гидро/крио/звёздное рассеивание союзников вне поля от её макс. HP'), target: 'team',
      cond: { id: 'a4Chorus', label: t('Chorus', 'Хор'), kind: 'toggle', default: true },
      value: (c) => (stackHit(c) !== undefined ? (stackHit(c) ? a4(c) : {}) : c.team.active === c.target ? {} : a4(c)) },
    { id: 'c1', label: t('C1: party ATK + 0.8% of her Max HP', 'C1: атака отряда + 0,8% её макс. HP'), target: 'team', minConst: 1,
      cond: { id: 'c1Heal', label: t('After her healing (5s)', 'После её лечения (5 с)'), kind: 'toggle', default: true },
      value: (c) => ({ atk_total: scalar(sp, 'constellation1', 0) * ownerTotal(c, 'hp') }) },
    // C6: Two Voices applies to the whole party
    { id: 'c2', label: t('C2: on-field Hydro/Cryo CRIT DMG +50% (Voice; C6: party)', 'C2: крит. урон гидро/крио активного +50% (голос; C6: отряд)'), target: 'team', minConst: 2,
      cond: { id: 'c2State', label: t('Voice state', 'Состояние голоса'), kind: 'toggle', default: true },
      value: (c) => (c.member(c.owner).constellation >= 6 || c.team.active === c.target ? { hydro_critDMG_: scalar(sp, 'constellation2', 0), cryo_critDMG_: scalar(sp, 'constellation2', 0) } : {}) },
    { id: 'c4', label: t('C4: Max HP +20% per stack', 'C4: макс. HP +20% за стак'), target: 'self', minConst: 4,
      cond: { id: 'c4State', label: t('Stacks', 'Стаки'), kind: 'stacks', max: 3, default: 0 },
      value: (c) => ({ hp_: Math.min(3, num(c.cond('c4State'))) * scalar(sp, 'constellation4', 2) }) },
    { id: 'c6', label: t('C6: party Hydro/Cryo DMG +60%, Stellar Swirl special DMG +25% (Song)', 'C6: гидро/крио урон отряда +60%, звёздное рассеивание +25% (песнь)'), target: 'team', minConst: 6,
      value: (c) => (song(c) ? { hydro_dmg_: scalar(sp, 'constellation6', 1), cryo_dmg_: scalar(sp, 'constellation6', 1), stellarswirl_specialDmg_: scalar(sp, 'constellation6', 0) } : {}) },
  ],
})
