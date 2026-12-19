// Damage of single hits. Formulas follow Genshin Optimizer:
//  - talent hits: libs/gi/sheets/src/Characters/dataUtil.tsx (dmgNode) + wr/src/formula.ts
//  - lunar hits:  libs/gi/wr/src/reaction/special.ts (specialReactionDmgNode)
import curves from '../../data/curves.json'
import { critMult, defMult, lunarEmBonus, resMult } from '../formulas'
import { add } from './statsUtil'
import { param } from './registry'
import type { Element, Enemy, HitDef, Lunar, Move, Stellar, Stats, StatsOut } from './types'

const LUNAR_DIRECT_K: Record<Lunar, number> = { lunarcharged: 3, lunarbloom: 1, lunarcrystallize: 1.6 }
export const LUNAR_REACTION_MULT: Record<Lunar, number> = { lunarcharged: 3, lunarbloom: 0, lunarcrystallize: 1.6 }
const LUNAR_RES: Record<Lunar, Element> = { lunarcharged: 'electro', lunarbloom: 'dendro', lunarcrystallize: 'geo' }

/** Transformative/lunar reaction level multiplier, index = character level (GO keymap). */
export const REACTION_LVL_MULT: number[] = curves.reactionLevel

const g = (s: Stats, k: string) => s[k] ?? 0

export function enemyRes(s: Stats, enemy: Enemy, ele: Element): number {
  // immune: an infinite RES, which resMult turns into 0 (no shred lowers it)
  if (enemy.immune?.includes(ele)) return Infinity
  return (enemy.resBy?.[ele] ?? enemy.res) + g(s, `${ele}_enemyRes_`)
}

export interface HitResult {
  /** expected (average-crit) damage */
  avg: number
  /** multiplier × stat (+ additive) before any bonuses: the "base output" trend */
  base: number
}

export type AmpOrCatalyze = 'vaporize' | 'melt' | 'aggravate' | 'spread'

/** Which reactions a hit of this element can trigger as the second element (GO formula.ts addTerm/ampMulti). */
export const REACTIONS_FOR: Record<string, AmpOrCatalyze[]> = {
  pyro: ['vaporize', 'melt'], hydro: ['vaporize'], cryo: ['melt'], electro: ['aggravate'], dendro: ['spread'],
}

/** Amplifying multiplier: 2× for Hydro→Pyro and Pyro→Cryo, 1.5× for Pyro→Hydro and Cryo→Pyro, × (1 + 25/9·EM/(EM+1400) + bonus). */
export function ampMulti(s: Stats, ele: Element, reaction: AmpOrCatalyze | undefined): number {
  if (reaction !== 'vaporize' && reaction !== 'melt') return 1
  const base = reaction === 'vaporize' ? (ele === 'hydro' ? 2 : ele === 'pyro' ? 1.5 : 0) : ele === 'pyro' ? 2 : ele === 'cryo' ? 1.5 : 0
  if (!base) return 1
  const em = g(s, 'eleMas')
  return base * (1 + (25 / 9) * em / (em + 1400) + g(s, `${reaction}_dmg_`))
}

/** Catalyze additive term: level multiplier × 1.15 (Aggravate) / 1.25 (Spread) × (1 + 5·EM/(EM+1200) + bonus). */
export function catalyzeAdd(s: Stats, ele: Element, reaction: AmpOrCatalyze | undefined, charLevel: number): number {
  // (reactEleMas: the Elemental Mastery at the hit when the hit itself snapshots, as Oz's do)
  const em = s.reactEleMas ?? g(s, 'eleMas')
  if (reaction === 'aggravate' && ele === 'electro') return REACTION_LVL_MULT[charLevel] * 1.15 * (1 + 5 * em / (em + 1200) + g(s, 'aggravate_dmg_'))
  if (reaction === 'spread' && ele === 'dendro') return REACTION_LVL_MULT[charLevel] * 1.25 * (1 + 5 * em / (em + 1200) + g(s, 'spread_dmg_'))
  return 0
}

/** One step of a hit's formula, in the order it applies: an addition or a factor. The hit's damage without a crit is
 * its scaled part run through its steps (the Alchemy page shows them one by one). */
export type StepKey =
  /** talent hits: additive DMG, Aggravate/Spread, (1 + DMG%), enemy DEF, enemy RES, Vaporize/Melt */
  | 'flat' | 'catalyze' | 'dmgBonus' | 'def' | 'res' | 'amp'
  /** lunar and stellar hits: the lunar factor (3 / 1.6 / 1), (1 + EM bonus + its DMG%), (1 + Base DMG%), its additive
   * DMG, Elevation, a stellar multiplier; transformative reactions: the reaction's factor */
  | 'lunarK' | 'reactBonus' | 'baseBonus' | 'flatDirect' | 'elevation' | 'stellarMult' | 'reactMult'
export interface Step { k: StepKey; op: '+' | '*'; v: number }
export interface HitParts {
  /** what the scaled part is: talent multipliers × stats, or the character level's reaction base */
  family: 'talent' | 'lunar' | 'stellar' | 'transformative'
  /** the scaled part before any step (Σ multiplier × stat, × special multipliers; the level base for reactions) */
  scaled: number
  steps: Step[]
  /** crit rate (0..1) and crit DMG of this hit (a hit that cannot crit: 0 and 0) */
  cr: number
  cd: number
  /** damage without a crit, with one, and expected */
  plain: number
  crit: number
  avg: number
}

function partsOf(family: HitParts['family'], scaled: number, steps: Step[], crRaw: number, cd: number): HitParts {
  let v = scaled
  for (const st of steps) v = st.op === '+' ? v + st.v : v * st.v
  const cr = Math.min(1, Math.max(0, crRaw))
  return { family, scaled, steps, cr, cd, plain: v, crit: v * (1 + cd), avg: v * critMult(crRaw, cd) }
}

/** A talent hit's formula: (MV·stat + additive + catalyze) · (1 + DMG%) · DEF · RES · amplifying, then crit. */
export function talentParts(
  s: Stats, ele: Element, move: Move, mvStat: number, enemy: Enemy, charLevel: number, reaction?: AmpOrCatalyze,
): HitParts {
  // normalEle_dmg_: Normal Attack DMG bonus for non-Physical normals only (GO key, e.g. Candace's Burst)
  const dmgBonus = g(s, 'dmg_') + g(s, `${ele}_dmg_`) + g(s, `${move}_dmg_`) + (move === 'normal' && ele !== 'physical' ? g(s, 'normalEle_dmg_') : 0)
  const cr = g(s, 'critRate_') + g(s, `${ele}_critRate_`) + g(s, `${move}_critRate_`)
  const cd = g(s, 'critDMG_') + g(s, `${ele}_critDMG_`) + g(s, `${move}_critDMG_`)
  const def = defMult(charLevel, {
    level: enemy.level, res: 0, defReduction: Math.min(g(s, 'enemyDefRed_'), 0.9), defIgnore: g(s, 'enemyDefIgn_'),
  })
  return partsOf('talent', mvStat, [
    { k: 'flat', op: '+', v: g(s, `${ele}_dmgInc`) + g(s, `${move}_dmgInc`) + g(s, 'all_dmgInc') },
    { k: 'catalyze', op: '+', v: catalyzeAdd(s, ele, reaction, charLevel) },
    { k: 'dmgBonus', op: '*', v: 1 + dmgBonus },
    { k: 'def', op: '*', v: def },
    { k: 'res', op: '*', v: resMult(enemyRes(s, enemy, ele)) },
    { k: 'amp', op: '*', v: ampMulti(s, ele, reaction) },
  ], cr, cd)
}

export function talentHit(
  s: Stats, ele: Element, move: Move, mvStat: number, enemy: Enemy, charLevel: number, reaction?: AmpOrCatalyze,
): HitResult {
  const p = talentParts(s, ele, move, mvStat, enemy, charLevel, reaction)
  return { avg: p.avg, base: mvStat + p.steps[0].v + p.steps[1].v }
}

function lunarCrit(s: Stats, lunar: Lunar) {
  const res = LUNAR_RES[lunar]
  return {
    cr: g(s, 'critRate_') + g(s, `${lunar}_critRate_`) + g(s, `${res}_critRate_`),
    cd: g(s, 'critDMG_') + g(s, `${lunar}_critDMG_`) + g(s, `${res}_critDMG_`),
  }
}

/** Direct lunar damage from a talent: k · MV · stat, no DEF, no ordinary DMG%. */
export function lunarDirectParts(s: Stats, lunar: Lunar, mvStat: number, enemy: Enemy, special = 1): HitParts {
  const { cr, cd } = lunarCrit(s, lunar)
  return partsOf('lunar', mvStat * special, [
    { k: 'lunarK', op: '*', v: LUNAR_DIRECT_K[lunar] },
    { k: 'reactBonus', op: '*', v: 1 + lunarEmBonus(g(s, 'eleMas')) + g(s, `${lunar}_dmg_`) },
    { k: 'baseBonus', op: '*', v: 1 + g(s, `${lunar}_baseDmg_`) },
    { k: 'flatDirect', op: '+', v: g(s, `${lunar}_dmgInc`) + g(s, `${lunar}_directDmgInc`) },
    { k: 'elevation', op: '*', v: 1 + g(s, `${lunar}_specialDmg_`) },
    { k: 'res', op: '*', v: resMult(enemyRes(s, enemy, LUNAR_RES[lunar])) },
  ], cr, cd)
}
export function lunarDirectHit(s: Stats, lunar: Lunar, mvStat: number, enemy: Enemy, special = 1): HitResult {
  const p = lunarDirectParts(s, lunar, mvStat, enemy, special)
  return { avg: p.avg, base: mvStat + p.steps[3].v }
}

/** One contributor's lunar reaction hit, before contribution weights (gcsim CalcSpecialReactionDmg, GO special.ts). */
export function lunarReactionHit(s: Stats, lunar: Lunar, charLevel: number, enemy: Enemy): number {
  const lvl = REACTION_LVL_MULT[charLevel]
  if (lvl === undefined) throw new Error(`No reaction level multiplier for Lv${charLevel}`)
  const scaled =
    LUNAR_REACTION_MULT[lunar] * lvl *
    (1 + lunarEmBonus(g(s, 'eleMas')) + g(s, `${lunar}_dmg_`)) *
    (1 + g(s, `${lunar}_baseDmg_`))
  const inc = g(s, `${lunar}_dmgInc`) + g(s, `${lunar}_reactionDmgInc`)
  const { cr, cd } = lunarCrit(s, lunar)
  return (scaled + inc) * critMult(cr, cd) * (1 + g(s, `${lunar}_specialDmg_`)) * resMult(enemyRes(s, enemy, LUNAR_RES[lunar]))
}

/**
 * Several party members contribute to one lunar reaction hit. Each contribution is computed with that
 * member's own stats and crit, sorted high to low and weighted 0.6 / 0.3 / 0.05 / 0.05
 * (gcsim pkg/reactable/lunarcrystallize.go, lunarcharged.go). Relative weights 1 : 1/2 : 1/12 match
 * the KQM text; the 0.6 on the top contributor is why an effective 1.6 × 0.6 = 0.96 shows up in guides.
 */
export function combineContributions(hits: number[]): number {
  const w = [0.6, 0.3, 0.05, 0.05]
  return [...hits].sort((a, b) => b - a).reduce((acc, h, i) => acc + h * (w[i] ?? 0), 0)
}

/** One contributor's lunar reaction hit as it rolls: its damage without a crit, and its crit. */
export interface LunarPart { plain: number; cr: number; cd: number }
export function lunarReactionPart(s: Stats, lunar: Lunar, charLevel: number, enemy: Enemy): LunarPart {
  const { cr, cd } = lunarCrit(s, lunar)
  return { plain: lunarReactionHit(s, lunar, charLevel, enemy) / critMult(cr, cd), cr: Math.min(1, Math.max(0, cr)), cd }
}

/** One contributor's part of a Stellar Swirl reaction hit or of its vortex's Detonation (gcsim pkg/reactable/stellarswirl.go,
 * stellarswirl_gadget.go; CalcSpecialReactionDmg with multiplier 1): `mult` · level base · (1 + 6·EM/(EM+2000) +
 * stellarswirl_dmg_) · (1 + stellarswirl_baseDmg_) + dmgInc, elevated, no DEF, RES of the hit's element (Anemo for the
 * reaction at 0.75, Cryo for the Detonation at 2, or 3 from three stacks). Contributions are ranked and weighted as a
 * Lunar reaction's. */
export function stellarSwirlPart(s: Stats, charLevel: number, enemy: Enemy, mult: number, resist: Element): LunarPart {
  const lvl = REACTION_LVL_MULT[charLevel]
  if (lvl === undefined) throw new Error(`No reaction level multiplier for Lv${charLevel}`)
  const v = 'stellarswirl'
  // (Anastasya's A4: the reaction's own multiplier, not the Detonation's, +10%: stellarswirl_reactMult_)
  const m = resist === 'anemo' ? mult * (1 + g(s, `${v}_reactMult_`)) : mult
  const scaled = m * lvl * (1 + lunarEmBonus(g(s, 'eleMas')) + g(s, `${v}_dmg_`)) * (1 + g(s, `${v}_baseDmg_`))
  const inc = g(s, `${v}_dmgInc`) + g(s, `${v}_reactionDmgInc`)
  const cr = g(s, 'critRate_') + g(s, `${v}_critRate_`) + g(s, `${resist}_critRate_`)
  const cd = g(s, 'critDMG_') + g(s, `${v}_critDMG_`) + g(s, `${resist}_critDMG_`)
  return { plain: (scaled + inc) * (1 + g(s, `${v}_specialDmg_`)) * resMult(enemyRes(s, enemy, resist)), cr: Math.min(1, Math.max(0, cr)), cd }
}

/** Expected damage of a lunar reaction: every contributor rolls its own crit and the contributions are ranked by the
 * damage they rolled (gcsim doSingleLCrAttack / lunarcharged.go), so the mean is taken over the crit outcomes. */
export function combineRolled(parts: LunarPart[]): number {
  let sum = 0
  for (let mask = 0; mask < 1 << parts.length; mask++) {
    let p = 1
    const hits = parts.map((x, i) => { const crit = (mask >> i) & 1; p *= crit ? x.cr : 1 - x.cr; return x.plain * (crit ? 1 + x.cd : 1) })
    if (p > 0) sum += p * combineContributions(hits)
  }
  return sum
}

/** A row's scaling as its terms (multiplier × stat), for the formula shown on the Alchemy page; a row whose scaling is
 * a function of the stats (a kit's own formula) has none. */
export interface ScalingTerm { stat: string; mv: number; value: number }

/** One HitDef for a member whose total stats are `s`, as its formula: the scaling terms (when the row lists them), the
 * special multiplier on its scaled part (constellations, Xingqiu C4: 1 when none) and every later step. */
export function evalHitParts(
  hit: HitDef, s0: Stats, extra: StatsOut | undefined, talentLevel: number, enemy: Enemy, charLevel: number, special = 1,
  reaction?: AmpOrCatalyze,
): { terms?: ScalingTerm[]; mvStat: number; mult: number; parts: HitParts } {
  const s = extra ? add({ ...s0 }, extra) : s0
  const k = hit.kind
  const terms = typeof k.scaling === 'function' ? undefined
    : Object.entries(k.scaling).map(([stat, arr]) => ({ stat, mv: param(arr!, talentLevel), value: g(s, stat) }))
  const mvStat = typeof k.scaling === 'function' ? k.scaling({ stats: s, talentLevel }) : terms!.reduce((acc, t) => acc + t.mv * t.value, 0)
  if (k.type === 'talent') {
    // <move>_dmg_mult: multiplier on the scaled part from buffs (GO specialMultiplier, e.g. Xingqiu C4)
    const mult = special * (1 + g(s, `${hit.move}_dmg_mult`))
    return { terms, mvStat, mult, parts: talentParts(s, hit.element, hit.move, mvStat * mult, enemy, charLevel, reaction) }
  }
  if (k.type === 'stellarDirect') return { terms, mvStat, mult: special, parts: stellarDirectParts(s, k.stellar, k.resist, mvStat, enemy, special) }
  return { terms, mvStat, mult: special, parts: lunarDirectParts(s, k.lunar, mvStat, enemy, special) }
}

/** Damage of one HitDef for a member whose total stats are `s`. */
export function evalHit(
  hit: HitDef, s0: Stats, extra: StatsOut | undefined, talentLevel: number, enemy: Enemy, charLevel: number, special = 1,
  reaction?: AmpOrCatalyze,
): HitResult {
  const { mvStat, parts: p } = evalHitParts(hit, s0, extra, talentLevel, enemy, charLevel, special, reaction)
  // (the base output trend: the scaled part plus additive DMG; a talent hit's with its special multipliers, a lunar or
  // stellar hit's without)
  const added = p.steps.filter((st) => st.op === '+').reduce((a, st) => a + st.v, 0)
  return { avg: p.avg, base: (p.family === 'talent' ? p.scaled : mvStat) + added }
}

/**
 * Direct Stellar Glimmer damage (GO wr/reaction/stellar.ts + special.ts): MV · stat · (1 + <v>_mult_) ·
 * (1 + 6·EM/(EM+2000) + <v>_dmg_) · (1 + <v>_baseDmg_) + dmgInc, crit, (1 + <v>_specialDmg_), no DEF, RES of the hit element.
 */
export function stellarDirectParts(s: Stats, v: Stellar, resist: Element, mvStat: number, enemy: Enemy, special = 1): HitParts {
  const cr = g(s, 'critRate_') + g(s, `${v}_critRate_`) + g(s, `${resist}_critRate_`)
  const cd = g(s, 'critDMG_') + g(s, `${v}_critDMG_`) + g(s, `${resist}_critDMG_`)
  return partsOf('stellar', mvStat * special, [
    { k: 'stellarMult', op: '*', v: 1 + g(s, `${v}_mult_`) },
    { k: 'reactBonus', op: '*', v: 1 + lunarEmBonus(g(s, 'eleMas')) + g(s, `${v}_dmg_`) },
    { k: 'baseBonus', op: '*', v: 1 + g(s, `${v}_baseDmg_`) },
    { k: 'flatDirect', op: '+', v: g(s, `${v}_dmgInc`) + g(s, `${v}_directDmgInc`) },
    { k: 'elevation', op: '*', v: 1 + g(s, `${v}_specialDmg_`) },
    { k: 'res', op: '*', v: resMult(enemyRes(s, enemy, resist)) },
  ], cr, cd)
}
export function stellarDirectHit(s: Stats, v: Stellar, resist: Element, mvStat: number, enemy: Enemy, special = 1): HitResult {
  const p = stellarDirectParts(s, v, resist, mvStat, enemy, special)
  return { avg: p.avg, base: mvStat + p.steps[3].v }
}

/** Transformative reactions (GO keymap StatConstants + wr/src/reaction/trans.ts). */
export const TRANSFORMATIVE = {
  overloaded: { multi: 2.75, resist: 'pyro', canCrit: false },
  shattered: { multi: 3, resist: 'physical', canCrit: false },
  electrocharged: { multi: 2, resist: 'electro', canCrit: false },
  superconduct: { multi: 1.5, resist: 'cryo', canCrit: false },
  // swirl crits only with a buff (Mizuki C6: 30% / 100%)
  swirl: { multi: 0.6, resist: 'pyro', canCrit: true },
  burning: { multi: 0.25, resist: 'pyro', canCrit: true },
  bloom: { multi: 2, resist: 'dendro', canCrit: true },
  burgeon: { multi: 3, resist: 'dendro', canCrit: true },
  hyperbloom: { multi: 3, resist: 'dendro', canCrit: true },
} as const
export type Transformative = keyof typeof TRANSFORMATIVE

/**
 * One transformative reaction hit triggered by a character with stats `s`:
 * (multi × level multiplier × (1 + 16·EM/(EM+2000) + bonus) + dmgInc) × crit (bloom family, burning) × RES.
 * Swirl takes the RES of the swirled element. Enemy DEF does not apply.
 */
export function transformativeParts(s: Stats, r: Transformative, charLevel: number, enemy: Enemy, swirlEle?: Element): HitParts {
  const def = TRANSFORMATIVE[r]
  const em = g(s, 'eleMas')
  // (a bonus to one element's Swirl only, as Qiqi's and Diona's Cryo Swirl under Witch's Revelation: swirl_<element>_dmg_)
  const own = r === 'swirl' && swirlEle ? g(s, `swirl_${swirlEle}_dmg_`) : 0
  const resEle = (r === 'swirl' && swirlEle ? swirlEle : def.resist) as Element
  return partsOf('transformative', REACTION_LVL_MULT[charLevel], [
    { k: 'reactMult', op: '*', v: def.multi },
    { k: 'reactBonus', op: '*', v: 1 + 16 * em / (em + 2000) + g(s, `${r}_dmg_`) + own },
    { k: 'flatDirect', op: '+', v: g(s, `${r}_dmgInc`) },
    { k: 'res', op: '*', v: resMult(enemyRes(s, enemy, resEle)) },
    // (every effect that lets these crit fixes CRIT DMG at 100%: Nahida's C2 and Lauma's A1 together still give 100%)
  ], def.canCrit ? g(s, `${r}_critRate_`) : 0, def.canCrit ? Math.min(1, g(s, `${r}_critDMG_`)) : 0)
}
export function transformativeHit(s: Stats, r: Transformative, charLevel: number, enemy: Enemy, swirlEle?: Element): number {
  return transformativeParts(s, r, charLevel, enemy, swirlEle).avg
}
