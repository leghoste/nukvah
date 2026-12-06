// Port of GO libs/gi/sheets/src/Characters/Mitya/index.tsx (other talent hits from the generic table).
import data from '../../data/characters/Mitya.json'
import type { BuffCtx, HitDef, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { extendGeneric, num, ownerCap, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const A = sp.auto
const S = sp.skill
// GO dm.charged: auto[9] Gradient Detonation Stellar-Conduct DMG (EM, Stellar Glimmer direct); dm.skill: 2 Steady State
// Core (ATK), 3 Gradient Beacon consumption and 4 Core detonation (EM, Stellar-Conduct; detonation × cores consumed);
// passive3 (A0): party Stellar-Conduct base DMG +0.028% per Mitya EM (max 14%); passive1: party EM +30 per Gradient
// Beacon; passive2: Mitya CRIT Rate +5% per stack (4); C1 on-field CRIT DMG +40%; C2 enemy Cryo/Electro RES −20% in the
// Core field; C4 300% EM Stellar-Conduct hit; C6 party Stellar-Conduct special DMG +20%, Steady State hits ×1.15
const cons = (c: BuffCtx) => c.member(c.owner).constellation
/** Gradient Beacons: 4, C1 raises them to 5 */
const beacons = ownerCap((m) => (m.constellation >= 1 ? 5 : 4))
const steadyMult = (c: BuffCtx) => (cons(c) >= 6 ? 1 + scalar(sp, 'constellation6', 2) : 1)
const sc = (id: string, en: string, ru: string, arr: number[], talent: 'auto' | 'skill', special?: HitDef['special'], enabled?: HitDef['enabled']): HitDef => ({
  id, label: t(en, ru), talent, element: 'electro', move: 'other', special, enabled,
  kind: { type: 'stellarDirect', stellar: 'stellarconduct', resist: 'electro', scaling: { eleMas: arr } },
})

export const Mitya: Kit = extendGeneric(data, {
  drop: ['auto7', 'auto8', 'skill2', 'skill3', 'skill4'],
  hits: [
    { id: 'detonation', label: t('Gradient Detonation DMG (Charged)', 'Градиентная детонация (заряженная)'), talent: 'auto', element: 'electro', move: 'charged',
      kind: { type: 'talent', scaling: { atk: A[8] } } },
    sc('detStellar', 'Gradient Detonation: Stellar-Conduct', 'Градиентная детонация: Звёздный проводник', A[9], 'auto'),
    { id: 'steady', label: t('Steady State Core DMG', 'Урон ядра устойчивого состояния'), talent: 'skill', element: 'electro', move: 'skill',
      kind: { type: 'talent', scaling: { atk: S[2] } }, special: steadyMult },
    sc('consume', 'Steady State Core: Gradient Beacon consumption (Stellar-Conduct)', 'Ядро: поглощение градиентного маяка (Звёздный проводник)', S[3], 'skill', steadyMult),
    sc('detonate', 'Steady State Core: detonation (Stellar-Conduct, all Beacons consumed)', 'Ядро: детонация (Звёздный проводник, все поглощённые маяки)', S[4], 'skill',
      (c) => steadyMult(c) * beacons.read(c, 'skillDetonation'), (c) => beacons.read(c, 'skillDetonation') > 0),
    { id: 'c4', label: t('C4: Stellar-Conduct hit (300% EM)', 'C4: удар Звёздного проводника (300% МС)'), talent: 'skill', element: 'electro', move: 'other',
      kind: { type: 'stellarDirect', stellar: 'stellarconduct', resist: 'electro', scaling: ({ stats }) => scalar(sp, 'constellation4', 0) * (stats.eleMas ?? 0) },
      enabled: (c) => cons(c) >= 4 },
  ],
  buffs: [
    // A0: while in a Polestar Field Mitya is in Radiance: Stellar-Conduct (gear such as Starsealed Edict asks for it)
    { id: 'radiance', label: t('Radiance: Stellar-Conduct (in a Polestar Field)', 'Сияние: Звёздный проводник (в Пределе путеводной звезды)'), target: 'self',
      cond: { id: 'a0StellarRadianceSc', label: t('In a Polestar Field', 'В Пределе путеводной звезды'), kind: 'toggle', default: true }, value: () => ({}) },
    { id: 'detonation', label: t('Core detonation: Gradient Beacons consumed', 'Детонация ядра: поглощено градиентных маяков'), target: 'self',
      cond: { id: 'skillDetonation', label: t('Beacons', 'Маяков'), kind: 'stacks', max: 5, maxFor: beacons.maxFor, default: 1 }, value: () => ({}) },
    { id: 'a0', label: t('A0: party Stellar-Conduct base DMG +0.028% per EM (max 14%)', 'A0: базовый урон Звёздного проводника отряда +0,028% за МС (до 14%)'), target: 'team',
      value: (c) => ({ stellarconduct_baseDmg_: Math.min(scalar(sp, 'passive3', 0) * ownerTotal(c, 'eleMas'), scalar(sp, 'passive3', 1)) }) },
    { id: 'a1', label: t('A1: party EM +30 per Gradient Beacon', 'A1: МС отряда +30 за градиентный маяк'), target: 'team', minAsc: 1,
      cond: { id: 'a1Beacons', label: t('Gradient Beacons', 'Градиентных маяков'), kind: 'stacks', max: 5, maxFor: beacons.maxFor, default: 3 },
      value: (c) => ({ eleMas: beacons.read(c, 'a1Beacons') * scalar(sp, 'passive1', 0) }) },
    { id: 'a4', label: t('A4: CRIT Rate +5% per stack', 'A4: шанс крита +5% за стак'), target: 'self', minAsc: 4,
      cond: { id: 'a4Stacks', label: t('Stacks', 'Стаки'), kind: 'stacks', max: 4, default: 4 },
      value: (c) => (ascOf(c.member(c.owner)) >= 4 ? { critRate_: Math.min(4, num(c.cond('a4Stacks'))) * scalar(sp, 'passive2', 0) } : {}) },
    { id: 'c1', label: t('C1: on-field character CRIT DMG +40%', 'C1: крит. урон активного +40%'), target: 'active', minConst: 1,
      cond: { id: 'c1Core', label: t('Core active', 'Ядро активно'), kind: 'toggle', default: true }, value: () => ({ critDMG_: scalar(sp, 'constellation1', 0) }) },
    { id: 'c2', label: t('C2: enemy Cryo/Electro RES −20% in the Core field', 'C2: сопр. врага крио/электро −20% в поле ядра'), target: 'team', minConst: 2,
      cond: { id: 'c2CoreField', label: t('Enemy in the Core field', 'Враг в поле ядра'), kind: 'toggle', default: true },
      value: () => ({ cryo_enemyRes_: -scalar(sp, 'constellation2', 0), electro_enemyRes_: -scalar(sp, 'constellation2', 0) }) },
    { id: 'c2Type', label: t('C2: Steady State party EM +123 / Overloaded on-field EM +234', 'C2: устойчивое — МС отряда +123 / перегруженное — МС активного +234'), target: 'team', minConst: 2,
      cond: { id: 'c2CoreType', label: t('Core: 1 Steady, 2 Overloaded', 'Ядро: 1 устойчивое, 2 перегруженное'), kind: 'stacks', max: 2, default: 1 },
      value: (c) => {
        const k = num(c.cond('c2CoreType'))
        if (k === 1) return { eleMas: scalar(sp, 'constellation2', 1) }
        return k === 2 && c.team.active === c.target ? { eleMas: scalar(sp, 'constellation2', 2) } : {}
      } },
    { id: 'c6', label: t('C6: party Stellar-Conduct DMG +20% (special)', 'C6: урон Звёздного проводника отряда +20% (особый)'), target: 'team', minConst: 6,
      value: () => ({ stellarconduct_specialDmg_: scalar(sp, 'constellation6', 1) }) },
  ],
})
