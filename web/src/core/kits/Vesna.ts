// Port of GO libs/gi/sheets/src/Characters/Vesna/index.tsx.
import data from '../../data/characters/Vesna.json'
import type { BuffCtx, HitDef, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { extendGeneric, num, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
const B = sp.burst
// GO dm.skill: 0 Skill, 1/2 Windborne Sword Lv1/2, 3/4 Lv2 Spirit Blade (normal/Stellar Swirl), 5/6 Lv3 Spirit Blade ×4,
// 7/8 Lv3 final hit, 9 Wind Pinion; dm.burst: 0/1 Spirit Blade (normal/Stellar Swirl). Spirit Blades are normal hits without
// Radiance and Stellar Swirl with Radiance: Stellar Swirl. passive1: Spirit Blades ×(1 + 10% per stack, 6); passive2 (in
// Radiance): ATK +6% per Anemo/Cryo member, EM +25 per other member (C4 ×3); passive3 (A0): party Stellar Swirl base DMG
// +0.7% per 100 ATK (max 14%); C1 Stellar Swirl DMG +20% while Armed; C2 ATK +40% at 6 stacks; C6 Stellar Swirl elevated 20%
const ss = (c: BuffCtx) => !!num(c.cond('a0StellarRadiance'))
const spirit = (c: BuffCtx) => 1 + (ascOf(c.member(c.owner)) >= 1 ? scalar(sp, 'passive1', 2) * Math.min(6, num(c.cond('a1Stacks'))) : 0)
const blade = (id: string, en: string, ru: string, talent: 'skill' | 'burst', normal: number[], stellar: number[]): HitDef[] => [
  { id, label: t(en, ru), talent, element: 'anemo', move: talent, kind: { type: 'talent', scaling: { atk: normal } }, special: spirit, enabled: (c) => !ss(c) },
  { id: `${id}Ss`, label: t(`${en}: Stellar Swirl`, `${ru}: Звёздное рассеивание`), talent, element: 'anemo', move: 'other',
    kind: { type: 'stellarDirect', stellar: 'stellarswirl', resist: 'anemo', scaling: { atk: stellar } }, special: spirit, enabled: ss },
]

export const Vesna: Kit = extendGeneric(data, {
  // gcsim web has no Vesna. Cross-checked 2026-11-29 against nanoka.cc (live 7.2 data): all talent multipliers at Lv10, base
  // stats at Lv90 (13262 HP / 354 ATK / 730 DEF / 19.2% CR), A1/A4/A0 and C1/C2/C4/C6 values and wording match GO; the Stellar
  // Swirl formula itself is the one verified against gcsim with Odette/Sandrone.
  dropTalents: ['skill', 'burst'],
  infusion: { element: 'anemo', when: (c) => !!num(c.cond('skillArmed')) },
  hits: [
    { id: 'skill', label: t('Skill DMG', 'Урон навыка'), talent: 'skill', element: 'anemo', move: 'skill', kind: { type: 'talent', scaling: { atk: S[0] } } },
    { id: 'sword1', label: t('Windborne Sword Lv. 1', 'Меч ветра, ур. 1'), talent: 'skill', element: 'anemo', move: 'skill', kind: { type: 'talent', scaling: { atk: S[1] } } },
    { id: 'sword2', label: t('Windborne Sword Lv. 2', 'Меч ветра, ур. 2'), talent: 'skill', element: 'anemo', move: 'skill', kind: { type: 'talent', scaling: { atk: S[2] } } },
    ...blade('lv2Spirit', 'Lv. 2 Spirit Blade', 'Клинок духа ур. 2', 'skill', S[3], S[4]),
    ...blade('lv3Spirit', 'Lv. 3 Spirit Blade (each of 4)', 'Клинок духа ур. 3 (каждый из 4)', 'skill', S[5], S[6]),
    ...blade('lv3Final', 'Lv. 3 Spirit Blade final hit', 'Клинок духа ур. 3, финал', 'skill', S[7], S[8]),
    { id: 'pinion', label: t('Wind Pinion', 'Ветряное перо'), talent: 'skill', element: 'anemo', move: 'skill', kind: { type: 'talent', scaling: { atk: S[9] } } },
    ...blade('burstSpirit', 'Burst: Spirit Blade', 'Взрыв: клинок духа', 'burst', B[0], B[1]),
  ],
  buffs: [
    { id: 'radiance', label: t('Radiance: Stellar Swirl', 'Сияние: Звёздное рассеивание'), target: 'self',
      cond: { id: 'a0StellarRadiance', label: t('After a Stellar Swirl (8s)', 'После Звёздного рассеивания (8 с)'), kind: 'toggle', default: true }, value: () => ({}) },
    { id: 'armed', label: t('Armed for Action: Anemo infusion', 'Боевая готовность: анемо наделение'), target: 'self',
      cond: { id: 'skillArmed', label: t('Armed for Action', 'Боевая готовность'), kind: 'toggle', default: true },
      value: (c) => (c.member(c.owner).constellation >= 1 ? { stellarswirl_dmg_: scalar(sp, 'constellation1', 1) } : {}) },
    { id: 'a0', label: t('A0: party Stellar Swirl base DMG +0.7% per 100 ATK (max 14%)', 'A0: базовый урон Звёздного рассеивания отряда +0.7% за 100 атаки (макс. 14%)'), target: 'team',
      value: (c) => ({ stellarswirl_baseDmg_: Math.min(scalar(sp, 'passive3', 1), scalar(sp, 'passive3', 0) * ownerTotal(c, 'atk') / 100) }) },
    { id: 'a1', label: t('A1: Spirit Blade stacks', 'A1: стаки клинков духа'), target: 'self',
      cond: { id: 'a1Stacks', label: t('Stacks', 'Стаки'), kind: 'stacks', max: 6, default: 6 },
      value: (c) => (c.member(c.owner).constellation >= 2 && num(c.cond('a1Stacks')) >= 6 ? { atk_: scalar(sp, 'constellation2', 0) } : {}) },
    { id: 'a4', label: t('A4 (Radiance): ATK per Anemo/Cryo member, EM per other member', 'A4 (Сияние): атака за анемо/крио, МС за остальных'), target: 'self', minAsc: 4,
      value: (c) => {
        if (!ss(c)) return {}
        const e = c.tally.element
        const ac = (e.anemo ?? 0) + (e.cryo ?? 0)
        const other = Object.values(e).reduce((a, b) => a + b, 0) - ac
        const k = 1 + (c.member(c.owner).constellation >= 4 ? scalar(sp, 'constellation4', 0) : 0)
        return { atk_: scalar(sp, 'passive2', 0) * ac * k, eleMas: scalar(sp, 'passive2', 1) * other * k }
      } },
    { id: 'c6', label: t('C6: Stellar Swirl DMG elevated 20%', 'C6: Звёздное рассеивание повышено на 20%'), target: 'self', minConst: 6,
      value: () => ({ stellarswirl_specialDmg_: scalar(sp, 'constellation6', 3) }) },
  ],
})
