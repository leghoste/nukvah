// Port of GO libs/gi/sheets/src/Characters/Eula/index.tsx.
import data from '../../data/characters/Eula.json'
import type { BuffCtx, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { at, extendGeneric, hitTalentLevel, num, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
const B = sp.burst
const boosts = { c3: 'burst', c5: 'skill' } as const
// GO dm.burst: 0 Skill DMG (Cryo), 1 Lightfall Sword base, 2 per Energy stack (Physical, Burst DMG); passive1: shattered sword
// = 50% of the base; dm.skill: 8 DEF +30% per Grimheart stack (2), 10/11 Physical/Cryo RES −25% (by skill level) when consumed;
// C1 Physical DMG +30%; C4 Lightfall Sword DMG +25% vs enemies below 50% HP
const burstLv = (c: BuffCtx) => hitTalentLevel(c.member(c.owner), boosts, 'burst', c.total[c.owner])
const c4 = (c: BuffCtx) => (c.member(c.owner).constellation >= 4 && num(c.cond('LightfallSwordC4')) ? { burst_dmg_: scalar(sp, 'constellation4', 0) } : {})

export const Eula: Kit = extendGeneric(data, {
  dropTalents: ['burst'],
  hits: [
    { id: 'burst', label: t('Burst DMG', 'Урон взрыва'), talent: 'burst', element: 'cryo', move: 'burst', kind: { type: 'talent', scaling: { atk: B[0] } } },
    { id: 'lightfall', label: t('Lightfall Sword', 'Световой меч'), talent: 'burst', element: 'physical', move: 'burst', kind: { type: 'talent', scaling: { atk: B[1] } },
      special: (c) => { const lv = burstLv(c); const base = at(B[1], lv); return (base + at(B[2], lv) * Math.min(30, num(c.cond('LightfallSword')))) / base },
      extra: c4 },
    { id: 'shattered', label: t('A1: shattered Lightfall Sword (50%)', 'A1: разбитый световой меч (50%)'), talent: 'burst', element: 'physical', move: 'burst',
      kind: { type: 'talent', scaling: { atk: B[1] } }, special: () => scalar(sp, 'passive1', 0), extra: c4,
      enabled: (c) => ascOf(c.member(c.owner)) >= 1 },
  ],
  buffs: [
    { id: 'stacks', label: t('Lightfall Sword Energy stacks', 'Стаки энергии светового меча'), target: 'self',
      cond: { id: 'LightfallSword', label: t('Stacks', 'Стаки'), kind: 'stacks', max: 30, default: 15 }, value: () => ({}) },
    { id: 'grimheart', label: t('Grimheart: DEF +30% per stack', 'Мрачное сердце: защита +30% за стак'), target: 'self',
      cond: { id: 'Grimheart', label: t('Stacks', 'Стаки'), kind: 'stacks', max: 2, default: 2 },
      value: (c) => ({ def_: Math.min(2, num(c.cond('Grimheart'))) * scalar(sp, 'skill', 8) }) },
    { id: 'shred', label: t('Grimheart consumed: Physical/Cryo RES −25%', 'Мрачное сердце поглощено: физ./крио сопротивление −25%'), target: 'team',
      cond: { id: 'grimheartConsumed', label: t('Icewhirl Brand hit (7s)', 'Ледяное клеймо попало (7 с)'), kind: 'toggle', default: true },
      value: (c) => { const lv = hitTalentLevel(c.member(c.owner), boosts, 'skill', c.total[c.owner]); return { physical_enemyRes_: at(S[10], lv), cryo_enemyRes_: at(S[11], lv) } } },
    { id: 'c1', label: t('C1: Physical DMG +30%', 'C1: физ. урон +30%'), target: 'self', minConst: 1,
      cond: { id: 'TidalIllusion', label: t('Grimheart consumed', 'Мрачное сердце поглощено'), kind: 'toggle', default: true },
      value: () => ({ physical_dmg_: scalar(sp, 'constellation1', 0) }) },
    { id: 'c4', label: t('C4: Lightfall Sword +25% vs enemies below 50% HP', 'C4: световой меч +25% по врагам с HP < 50%'), target: 'self', minConst: 4,
      cond: { id: 'LightfallSwordC4', label: t('Enemy HP below 50%', 'HP врага < 50%'), kind: 'toggle', default: false }, value: () => ({}) },
  ],
})
