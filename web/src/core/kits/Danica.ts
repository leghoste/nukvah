// Danica (7.3). Genshin Optimizer has no sheet for her yet: written from the game's talent tables and texts
// (data/characters/Danica.json, imported from Snap.Metadata by tools/import-snap.py) in the way of Mitya's kit.
import data from '../../data/characters/Danica.json'
import type { BuffCtx, HitDef, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { at, extendGeneric, hitTalentLevel, num, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
const B = sp.burst
const boosts = { c3: 'burst', c5: 'skill' } as const
// Skill table: 0 Skill, 1 Will to Protect (Stellar-Conduct), 2 Will to Purge (Stellar-Conduct), 3 Storm Anchor coordinated
// attack, 4/5 Royal Aegis shield (% ATK + flat), 6..9 Storm Anchor Normal Attack 1-4 (3-Hit x2). Burst table: 0/1 1st
// attack Electro/Stellar-Conduct, 2 2nd-4th attacks, 3/4 5th attack Electro/Stellar-Conduct, 5 Royal Guard party ATK ratio,
// 6 its cap, 7 Will to Purge DMG increase (Cleaner). The Burst's Stellar-Conduct parts need Radiance: Stellar-Conduct.
const cons = (c: BuffCtx) => c.member(c.owner).constellation
/** Attendant Form: 1 Maid: Royal Guard (Will to Protect), 2 Maid: Cleaner (Will to Purge), 0 none */
const form = (c: BuffCtx) => num(c.cond('form'))
const radiant = (c: BuffCtx) => !!num(c.cond('a0StellarRadianceSc')) && (c.tally.element.cryo ?? 0) >= 1 && (c.tally.element.electro ?? 0) >= 1
const burstLv = (c: BuffCtx) => hitTalentLevel(c.member(c.owner), boosts, 'burst', c.total[c.owner])
/** the Burst's enhancement while in a form (20s after it), C1: Cleaner x2.2, Royal Guard x2 */
const enhanced = (c: BuffCtx) => !!num(c.cond('burstForm'))
const c1 = (f: number) => (c: BuffCtx) => 1 + (cons(c) >= 1 ? scalar(sp, 'constellation1', f) : 0)

const sc = (id: string, en: string, ru: string, talent: 'skill' | 'burst', mv: number[], when?: (c: BuffCtx) => boolean, extra?: HitDef['extra'],
  special?: HitDef['special']): HitDef => ({
  id, label: t(en, ru), talent, element: 'electro', move: 'other', kind: { type: 'stellarDirect', stellar: 'stellarconduct', resist: 'electro', scaling: { atk: mv } },
  enabled: when, extra, special,
})
const electro = (id: string, en: string, ru: string, talent: 'skill' | 'burst', move: HitDef['move'], mv: number[], when?: (c: BuffCtx) => boolean): HitDef => ({
  id, label: t(en, ru), talent, element: 'electro', move, kind: { type: 'talent', scaling: { atk: mv } }, enabled: when,
})
/** Will to Purge: the Burst's DMG increase (Cleaner, C1 x2.2), C2's two Raise a Chorus stacks (+500% of her ATK), C6's
 *  CRIT Rate/DMG per 500 ATK */
const purgeExtra: HitDef['extra'] = (c) => {
  const atk = ownerTotal(c, 'atk')
  const out: Record<string, number> = {}
  if (enhanced(c) && form(c) === 2) out.stellarconduct_dmg_ = at(B[7], burstLv(c)) * c1(2)(c)
  // (her own Will to Purge takes two stacks for 500% of her ATK in place of the party's 80%, given by the c2 buff)
  if (cons(c) >= 2 && num(c.cond('c2Chorus'))) out.stellarconduct_dmgInc = (scalar(sp, 'constellation2', 5) - scalar(sp, 'constellation2', 3)) * atk
  if (cons(c) >= 6) {
    out.critRate_ = Math.min(scalar(sp, 'constellation6', 5), scalar(sp, 'constellation6', 3) * atk / 500)
    out.critDMG_ = Math.min(scalar(sp, 'constellation6', 6), scalar(sp, 'constellation6', 4) * atk / 500)
  }
  return out
}
const NA: [string, string][] = [['1-Hit', 'удар 1'], ['2-Hit', 'удар 2'], ['3-Hit (each of 2)', 'удар 3 (каждый из 2)'], ['4-Hit', 'удар 4']]

export const Danica: Kit = extendGeneric(data, {
  unverified: true,
  dropTalents: ['skill', 'burst'],
  hits: [
    electro('skill', 'Skill DMG', 'Урон навыка', 'skill', 'skill', S[0]),
    sc('protect', 'Will to Protect: Stellar-Conduct', 'Стремление защищать: Звёздный проводник', 'skill', S[1]),
    sc('purge', 'Will to Purge: Stellar-Conduct', 'Стремление искоренять: Звёздный проводник', 'skill', S[2], undefined, purgeExtra),
    // C2: after Will to Protect on entering combat, Cleansing Edict's Will to Purge at 150%
    sc('purgeEdict', 'C2: Will to Purge from Cleansing Edict (150%)', 'C2: Стремление искоренять из Очищающего указа (150%)', 'skill', S[2],
      (c) => cons(c) >= 2, purgeExtra, () => scalar(sp, 'constellation2', 1)),
    electro('anchor', 'Storm Anchor: coordinated attack', 'Громовой якорь: совместная атака', 'skill', 'skill', S[3]),
    ...NA.map(([en, ru], i) => electro(`anchorNa${i + 1}`, `Storm Anchor Normal Attack ${en}`, `Обычная атака якорем, ${ru}`, 'skill', 'normal', S[6 + i])),
    electro('burst1', 'Burst: 1st attack', 'Взрыв: атака 1', 'burst', 'burst', B[0]),
    sc('burst1Sc', 'Burst: 1st attack, Stellar-Conduct (Radiance)', 'Взрыв: атака 1, Звёздный проводник (Сияние)', 'burst', B[1], radiant),
    electro('burst2', 'Burst: 2nd-4th attacks (each)', 'Взрыв: атаки 2-4 (каждая)', 'burst', 'burst', B[2]),
    electro('burst5', 'Burst: 5th attack', 'Взрыв: атака 5', 'burst', 'burst', B[3]),
    sc('burst5Sc', 'Burst: 5th attack, Stellar-Conduct (Radiance)', 'Взрыв: атака 5, Звёздный проводник (Сияние)', 'burst', B[4], radiant),
  ],
  buffs: [
    { id: 'form', label: t('Attendant Form: 1 Maid: Royal Guard, 2 Maid: Cleaner', 'Форма служанки: 1 Королевская стража, 2 Чистильщица'), target: 'self',
      cond: { id: 'form', label: t('Form', 'Форма'), kind: 'stacks', max: 2, default: 2, options: [t('Royal Guard', 'Королевская стража'), t('Cleaner', 'Чистильщица')] },
      value: () => ({}) },
    { id: 'radiance', label: t('Radiance: Stellar-Conduct (in a Polestar Field)', 'Сияние: Звёздный проводник (в Пределе путеводной звезды)'), target: 'self',
      cond: { id: 'a0StellarRadianceSc', label: t('In a Polestar Field', 'В Пределе путеводной звезды'), kind: 'toggle', default: true }, value: () => ({}) },
    // A0: party Stellar-Conduct base DMG +0.7% per 100 ATK, max 14%
    { id: 'a0', label: t('A0: party Stellar-Conduct base DMG +0.7% per 100 ATK (max 14%)', 'A0: базовый урон Звёздного проводника отряда +0,7% за 100 атаки (макс. 14%)'), target: 'team',
      value: (c) => ({ stellarconduct_baseDmg_: Math.min(scalar(sp, 'passive3', 1), scalar(sp, 'passive3', 0) * ownerTotal(c, 'atk') / 100) }) },
    // A1: near the Storm Anchor Electro RES -15%; in Radiance: Stellar-Conduct, Electro -15% more and Cryo -30%
    { id: 'a1', label: t('A1: Storm Anchor: Electro RES −15% (Radiance: −30%, Cryo −30%)', 'A1: Громовой якорь: электро сопр. −15% (Сияние: −30%, крио −30%)'), target: 'team', minAsc: 1,
      cond: { id: 'a1Anchor', label: t('Enemy near the Storm Anchor', 'Враг рядом с Громовым якорем'), kind: 'toggle', default: true },
      value: (c) => (ascOf(c.member(c.owner)) < 1 ? {} : radiant(c)
        ? { electro_enemyRes_: -(scalar(sp, 'passive1', 0) + scalar(sp, 'passive1', 1)), cryo_enemyRes_: -scalar(sp, 'passive1', 2) }
        : { electro_enemyRes_: -scalar(sp, 'passive1', 0) }) },
    // A4: Cleaner: ATK SPD +20% per Will to Purge (3 stacks); Royal Guard: ATK +20%
    { id: 'a4', label: t('A4: Cleaner: ATK SPD +20% per stack; Royal Guard: ATK +20%', 'A4: Чистильщица: скор. атаки +20% за стак; Королевская стража: атака +20%'), target: 'self', minAsc: 4,
      cond: { id: 'a4Stacks', label: t('Will to Purge stacks (Cleaner)', 'Стаки Стремления искоренять (Чистильщица)'), kind: 'stacks', max: 3, default: 1 },
      value: (c) => (ascOf(c.member(c.owner)) < 4 ? {} : form(c) === 1 ? { atk_: scalar(sp, 'passive2', 3) }
        : form(c) === 2 ? { atkSPD_: scalar(sp, 'passive2', 0) * Math.min(3, num(c.cond('a4Stacks'))) } : {}) },
    // Burst, Royal Guard: party ATK + her ATK x ratio (cap), C1 x2; Cleaner's part is on Will to Purge
    { id: 'burstGuard', label: t('Burst, Royal Guard: party ATK from her ATK', 'Взрыв, Королевская стража: атака отряда от её атаки'), target: 'team',
      cond: { id: 'burstForm', label: t('Within 20s of the Burst, in a form', 'В течение 20 с после взрыва, в форме'), kind: 'toggle', default: true },
      value: (c) => (form(c) === 1 ? { atk: Math.min(at(B[6], burstLv(c)), at(B[5], burstLv(c)) * ownerTotal(c, 'atk')) * c1(3)(c) } : {}) },
    // C2: Raise a Chorus: a party member's Stellar-Conduct hit +80% of her ATK (one stack per hit, 10 per Storm Anchor)
    { id: 'c2', label: t('C2: Raise a Chorus: Stellar-Conduct hit +80% of her ATK', 'C2: Хор: удар Звёздного проводника +80% её атаки'), target: 'team', minConst: 2,
      cond: { id: 'c2Chorus', label: t('Raise a Chorus stack on the hit', 'Стак «Хора» на удар'), kind: 'toggle', default: true },
      value: (c) => ({ stellarconduct_dmgInc: scalar(sp, 'constellation2', 3) * ownerTotal(c, 'atk') }) },
    // C6: party Stellar-Conduct elevated 15% while the Storm Anchor is out (the A1 toggle says it is); Royal Guard: the active member's Stellar-Conduct
    // DMG +10% per 1000 ATK (max 40%); Cleaner's part is on Will to Purge
    { id: 'c6', label: t('C6: party Stellar-Conduct elevated 15%; Royal Guard: active +10% per 1000 ATK', 'C6: Звёздный проводник отряда возвышен на 15%; Королевская стража: активному +10% за 1000 атаки'), target: 'team', minConst: 6,
      value: (c) => ({ ...(num(c.cond('a1Anchor')) ? { stellarconduct_specialDmg_: scalar(sp, 'constellation6', 0) } : {}),
        ...(form(c) === 1 && c.team.active === c.target ? { stellarconduct_dmg_: Math.min(scalar(sp, 'constellation6', 2), scalar(sp, 'constellation6', 1) * ownerTotal(c, 'atk') / 1000) } : {}) }) },
  ],
})
