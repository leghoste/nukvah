// Anastasya (7.3). Genshin Optimizer has no sheet for her yet: written from the game's talent tables and texts
// (data/characters/Anastasya.json, imported from Snap.Metadata by tools/import-snap.py) in the way of the other Stellar
// Jubilee kits (Odette, Vesna).
import data from '../../data/characters/Anastasya.json'
import type { BuffCtx, HitDef, Kit, Stellar } from '../engine/types'
import { ascOf } from '../stats'
import { at, extendGeneric, hitTalentLevel, num, ownerTotal, scalar, t, type SkillParam } from './util'
import charIndex from '../../data/characterIndex.json'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
const B = sp.burst
const boosts = { c3: 'burst', c5: 'skill' } as const
// Skill table: 0 tap, 1 hold, 2 Palestar Crown Cryo (x2 per attack), 3/4 Crown Stellar-Conduct/Swirl, 5..9 Blessed Spear
// 1-5 (Cryo; 2-Hit x2, 4-Hit and 5-Hit x3), 10..19 their Stellar-Conduct/Swirl pairs. Burst table: 0 To the New World, 1 its
// party Stellar Glimmer DMG increase, 2/3 the Crown's extra hit, 4/5 Palestar Edict: Triumph, 6/7 The Evernight Yields to
// Dawn, 8 Doom 1-Hit Cryo (x5), 9/10 Doom 1-Hit, 11/12 2-Hit, 13/14 3-Hit Stellar-Conduct/Swirl.
// In Radiance the Crown's second instance and each Spear attack's last one are Stellar Glimmer DMG instead; outside it
// they stay Cryo. The Burst's and Edicts' Stellar hits are Stellar-Conduct, Stellar Swirl in Radiance: Stellar Swirl.

/** Radiance: 1 Stellar-Conduct (in a Polestar Field), 2 Stellar Swirl (8s after one nearby), 0 none */
const radiance = (c: BuffCtx): Stellar | undefined => {
  const v = num(c.cond('a0StellarRadiance'))
  return v === 1 ? 'stellarconduct' : v === 2 ? 'stellarswirl' : undefined
}
const sc = (c: BuffCtx) => radiance(c) === 'stellarconduct'
const ss = (c: BuffCtx) => radiance(c) === 'stellarswirl'
/** Blessing: 1 Love (tap: the Crown, To the New World), 2 Honor (hold: the Blessed Spear, The Evernight Yields to Dawn) */
const honor = (c: BuffCtx) => num(c.cond('blessing')) === 2
const cons = (c: BuffCtx) => c.member(c.owner).constellation
/** C2, Honor: her Normal Attacks, Evernight and Doom at 130% for 15s after the hold Skill */
const c2Honor = (c: BuffCtx) => (cons(c) >= 2 && honor(c) && num(c.cond('c2Honor')) ? scalar(sp, 'constellation2', 2) : 1)
const stellarDmg = (v: number) => ({ stellarconduct_dmg_: v, stellarswirl_dmg_: v })
const stellarKey = (suffix: string, v: number) => ({ [`stellarconduct_${suffix}`]: v, [`stellarswirl_${suffix}`]: v })

const cryo = (id: string, en: string, ru: string, talent: 'skill' | 'burst', move: HitDef['move'], mv: number[], when?: (c: BuffCtx) => boolean,
  special?: HitDef['special']): HitDef => ({ id, label: t(en, ru), talent, element: 'cryo', move, kind: { type: 'talent', scaling: { atk: mv } }, enabled: when, special })
const stellar = (id: string, en: string, ru: string, talent: 'skill' | 'burst', v: Stellar, mv: number[], when: (c: BuffCtx) => boolean,
  special?: HitDef['special']): HitDef => ({
  id, label: t(en, ru), talent, element: 'cryo', move: 'other', kind: { type: 'stellarDirect', stellar: v, resist: 'cryo', scaling: { atk: mv } },
  enabled: when, special,
})
/** a Spear attack or an Edict hit's Stellar pair: Stellar-Conduct outside Radiance: Stellar Swirl, Stellar Swirl in it */
const pair = (id: string, en: string, ru: string, talent: 'skill' | 'burst', scMv: number[], ssMv: number[], when: (c: BuffCtx) => boolean,
  special?: HitDef['special']): HitDef[] => [
  stellar(`${id}Sc`, `${en}: Stellar-Conduct`, `${ru}: Звёздный проводник`, talent, 'stellarconduct', scMv, (c) => when(c) && !ss(c), special),
  stellar(`${id}Ss`, `${en}: Stellar Swirl`, `${ru}: Звёздное рассеивание`, talent, 'stellarswirl', ssMv, (c) => when(c) && ss(c), special),
]
/** a Radiance-only pair (the Crown's second instance, a Spear attack's last one) */
const radiant = (id: string, en: string, ru: string, scMv: number[], ssMv: number[], when: (c: BuffCtx) => boolean, special?: HitDef['special']): HitDef[] => [
  stellar(`${id}Sc`, `${en}: Stellar-Conduct`, `${ru}: Звёздный проводник`, 'skill', 'stellarconduct', scMv, (c) => when(c) && sc(c), special),
  stellar(`${id}Ss`, `${en}: Stellar Swirl`, `${ru}: Звёздное рассеивание`, 'skill', 'stellarswirl', ssMv, (c) => when(c) && ss(c), special),
]
const love = (c: BuffCtx) => !honor(c)
const SPEAR: [string, string][] = [['1-Hit', 'удар 1'], ['2-Hit (each of 2)', 'удар 2 (каждый из 2)'], ['3-Hit', 'удар 3'],
  ['4-Hit (each of 3)', 'удар 4 (каждый из 3)'], ['5-Hit (each of 3)', 'удар 5 (каждый из 3)']]

/** each character's element (Accolades at C1 give Cryo members ATK, the others EM) */
const ELEMENTS: Record<string, string> = Object.fromEntries((charIndex as { key: string; element: string }[]).map((x) => [x.key, x.element]))
/** A1 Accolades: what one member's Accolades give it (CRIT DMG; C1 Cryo ATK / others EM; C4 x1.3) */
function accolade(c: BuffCtx, target: number): Record<string, number> {
  const k = cons(c) >= 4 ? scalar(sp, 'constellation4', 0) : 1
  const out: Record<string, number> = { critDMG_: scalar(sp, 'passive1', 0) * k }
  if (cons(c) >= 1) {
    if (ELEMENTS[c.member(target).key] === 'cryo') out.atk_ = scalar(sp, 'constellation1', 0) * k
    else out.eleMas = scalar(sp, 'constellation1', 1) * k
  }
  return out
}
const scale = (o: Record<string, number>, f: number) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v * f]))
/** who is Sealed: 1 herself (To the New World, after leaving the field), 2 the other three (The Evernight Yields to Dawn) */
const sealed = (c: BuffCtx) => num(c.cond('sealState'))

export const Anastasya: Kit = extendGeneric(data, {
  unverified: true,
  dropTalents: ['skill', 'burst'],
  hits: [
    cryo('tap', 'Tap Skill DMG', 'Урон быстрого нажатия', 'skill', 'skill', S[0]),
    cryo('hold', 'Hold Skill DMG', 'Урон долгого нажатия', 'skill', 'skill', S[1]),
    cryo('crown', 'Palestar Crown: Cryo DMG (each of 2)', 'Венец Бледной звезды: Крио урон (каждый из 2)', 'skill', 'skill', S[2], love),
    ...radiant('crown', 'Palestar Crown, second instance', 'Венец Бледной звезды, второй удар', S[3], S[4], love),
    ...SPEAR.flatMap(([en, ru], i) => [
      cryo(`spear${i + 1}`, `Blessed Spear ${en}`, `Священное копьё, ${ru}`, 'skill', 'normal', S[5 + i], honor, c2Honor),
      ...radiant(`spear${i + 1}`, `Blessed Spear ${en.replace(/ \(.*/, '')}, last instance`, `Священное копьё, ${ru.replace(/ \(.*/, '')}, последний удар`,
        S[10 + 2 * i], S[11 + 2 * i], honor, c2Honor),
    ]),
    cryo('newWorld', 'To the New World DMG', 'Урон «За новый мир»', 'burst', 'burst', B[0], love),
    ...pair('crownExtra', 'Palestar Crown, extra instance (To the New World)', 'Венец Бледной звезды, доп. удар («За новый мир»)', 'burst', B[2], B[3], love),
    ...pair('triumph', 'Palestar Edict: Triumph', 'Указ Бледной звезды: Триумф', 'burst', B[4], B[5], love),
    ...pair('evernight', 'The Evernight Yields to Dawn', 'Вечная ночь уступает рассвету', 'burst', B[6], B[7], honor, c2Honor),
    cryo('doom1', 'Palestar Edict: Doom 1-Hit Cryo (each of 5)', 'Указ Бледной звезды: Рок, удар 1, Крио (каждый из 5)', 'burst', 'skill', B[8], honor, c2Honor),
    ...pair('doom1', 'Doom 1-Hit', 'Рок, удар 1', 'burst', B[9], B[10], honor, c2Honor),
    ...pair('doom2', 'Doom 2-Hit', 'Рок, удар 2', 'burst', B[11], B[12], honor, c2Honor),
    ...pair('doom3', 'Doom 3-Hit', 'Рок, удар 3', 'burst', B[13], B[14], honor, c2Honor),
    // C6: Love: the next switch-in triggers a Triumph at 200%; Honor: the next tap triggers Doom's third attack at 250%
    ...pair('c6Triumph', 'C6: Triumph on switch-in (200%)', 'C6: Триумф при смене (200%)', 'burst', B[4], B[5], (c) => cons(c) >= 6 && love(c),
      () => scalar(sp, 'constellation6', 0)),
    ...pair('c6Doom', 'C6: Doom 3-Hit on tap (250%)', 'C6: Рок, удар 3, при нажатии (250%)', 'burst', B[13], B[14], (c) => cons(c) >= 6 && honor(c),
      (c) => scalar(sp, 'constellation6', 2) * c2Honor(c)),
  ],
  buffs: [
    { id: 'blessing', label: t('Blessing: 1 Love (tap Skill), 2 Honor (hold Skill)', 'Благословение: 1 Любовь (быстрое нажатие), 2 Честь (долгое)'), target: 'self',
      cond: { id: 'blessing', label: t('Blessing', 'Благословение'), kind: 'stacks', max: 2, default: 1,
        options: [t('Love', 'Любовь'), t('Honor', 'Честь')] }, value: () => ({}) },
    { id: 'radiance', label: t('Radiance: 1 = Stellar-Conduct, 2 = Stellar Swirl', 'Сияние: 1 = Звёздный проводник, 2 = Звёздное рассеивание'), target: 'self',
      cond: { id: 'a0StellarRadiance', label: t('Radiance state', 'Состояние Сияния'), kind: 'stacks', max: 2, default: 1 }, value: () => ({}) },
    // A0: party Stellar-Conduct and Stellar Swirl base DMG +0.7% per 100 ATK, max 14%
    { id: 'a0', label: t('A0: party Stellar base DMG +0.7% per 100 ATK (max 14%)', 'A0: базовый звёздный урон отряда +0,7% за 100 атаки (макс. 14%)'), target: 'team',
      value: (c) => stellarKey('baseDmg_', Math.min(scalar(sp, 'passive3', 1), scalar(sp, 'passive3', 0) * ownerTotal(c, 'atk') / 100)) },
    // A1 Accolades (20s after her Skill). A Sealed member's Accolades go, split equally, to the members not Sealed:
    // Evernight Seals the other three (she holds all four), To the New World Seals her when she leaves the field (the
    // others share hers; C1: at 300%). The split is read as "each gets its part of the Sealed member's bonus".
    { id: 'a1', label: t('A1: Accolades (party CRIT DMG +12%)', 'A1: Почести (крит. урон отряда +12%)'), target: 'team', minAsc: 1,
      cond: { id: 'a1Accolades', label: t('Within 20s of her Skill', 'В течение 20 с после её навыка'), kind: 'toggle', default: true },
      value: (c) => {
        const self = c.target === c.owner
        if (honor(c) && sealed(c) === 2) return self ? scale(accolade(c, c.owner), 4) : {}
        if (!honor(c) && sealed(c) === 1) return self ? {} : scale(accolade(c, c.target), 1 + (cons(c) >= 1 ? scalar(sp, 'constellation1', 2) : 1) / 3)
        return accolade(c, c.target)
      } },
    { id: 'seal', label: t('Sealed: 1 = herself (To the New World, off-field), 2 = the others (Evernight)', 'Печать: 1 = на себе («За новый мир», вне поля), 2 = на остальных («Вечная ночь»)'), target: 'self',
      cond: { id: 'sealState', label: t('Seal', 'Печать'), kind: 'stacks', max: 2, default: 0 }, value: () => ({}) },
    // A4: Stellar Swirl's base reaction multiplier +10% (party), vortices start at Level 2 (a rotation's Detonation count)
    { id: 'a4', label: t("A4: Stellar Swirl's reaction multiplier +10%", 'A4: множитель реакции Звёздного рассеивания +10%'), target: 'team', minAsc: 4,
      value: (c) => (ascOf(c.member(c.owner)) >= 4 ? { stellarswirl_reactMult_: scalar(sp, 'passive2', 0) } : {}) },
    // To the New World (Love): party Stellar Glimmer DMG + (burst table 1) for 20s
    { id: 'newWorld', label: t('To the New World: party Stellar Glimmer DMG', '«За новый мир»: урон Звёздного блеска отряда'), target: 'team',
      cond: { id: 'burstNewWorld', label: t('To the New World active (20s)', '«За новый мир» активно (20 с)'), kind: 'toggle', default: true },
      value: (c) => (love(c) ? stellarDmg(at(B[1], hitTalentLevel(c.member(c.owner), boosts, 'burst', c.total[c.owner]))) : {}) },
    // C2: Love: party Stellar Glimmer CRIT DMG +50% (30s); Honor: x1.3 on her Spear, Evernight and Doom (15s, special);
    // party Stellar Glimmer elevated 5% always
    { id: 'c2', label: t('C2: Love: party Stellar Glimmer CRIT DMG +50%; Honor: Spear/Evernight/Doom x1.3', 'C2: Любовь: крит. урон Звёздного блеска отряда +50%; Честь: копьё/ночь/Рок x1,3'), target: 'team', minConst: 2,
      cond: { id: 'c2Honor', label: t('Within 30s (Love) / 15s (Honor) of her Skill', 'В течение 30 с (Любовь) / 15 с (Честь) после навыка'), kind: 'toggle', default: true },
      value: (c) => (love(c) ? stellarKey('critDMG_', scalar(sp, 'constellation2', 0)) : {}) },
    { id: 'c2elev', label: t('C2: party Stellar Glimmer DMG elevated 5%', 'C2: урон Звёздного блеска отряда возвышен на 5%'), target: 'team', minConst: 2,
      value: () => stellarKey('specialDmg_', scalar(sp, 'constellation2', 4)) },
    // C6: Love: party Stellar Glimmer elevated 10%; Honor: her own elevated 20% (30s after her Skill)
    { id: 'c6', label: t('C6: Love: party Stellar Glimmer elevated 10%; Honor: her own 20%', 'C6: Любовь: Звёздный блеск отряда возвышен на 10%; Честь: её собственный на 20%'), target: 'team', minConst: 6,
      cond: { id: 'c6Edict', label: t('Within 30s of her Skill', 'В течение 30 с после навыка'), kind: 'toggle', default: true },
      value: (c) => (love(c) ? stellarKey('specialDmg_', scalar(sp, 'constellation6', 1)) : c.target === c.owner ? stellarKey('specialDmg_', scalar(sp, 'constellation6', 3)) : {}) },
  ],
})
