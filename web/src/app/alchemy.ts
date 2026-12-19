// Alchemy: one character's single hits, shields and heals against one enemy in a chosen state (pages/Alchemy.tsx).
// Glue over the engine: the character is member 0 of a party whose other members are the modifiers the player added
// (an ally with its own build, or a weapon or set held by a ghost holder: engine MemberInput.ghost). Talent rows come
// with their formula as steps (damage.ts HitParts), reactions follow the enemy's aura.
import { buffCtx, cappedCond, computeTeamStats, condKey, condPickable, defaultOf, teamBuffs } from '../core/engine/aggregate'
import {
  combineContributions, combineRolled, evalHitParts, lunarReactionPart, stellarSwirlPart, transformativeParts,
  type AmpOrCatalyze, type HitParts, type LunarPart, type ScalingTerm, type Transformative,
} from '../core/engine/damage'
import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string'
import { getCharacter, getKit } from '../core/engine/registry'
import { rowCtx, rowLevel, rowsOf } from '../core/engine/rows'
import { crystallizeShield, healOf, shieldOf, supportBase, supportRows, type HealResult, type ShieldResult } from '../core/engine/support'
import type { Conds, Element, Enemy, Lang, MemberInput, Stats, Talent, TeamCtx, WeaponInput } from '../core/engine/types'
import { hitTalentLevel } from '../core/kits/util'
import type { CondRow } from './calc'
import { isNightsoul } from './attackTags'
import { defaultMember } from './state'

/** what is on the enemy: an element, Quicken, Frozen, or a Dendro Core next to it (another character's Bloom seed) */
export type Aura = 'none' | 'pyro' | 'hydro' | 'electro' | 'cryo' | 'dendro' | 'quicken' | 'frozen' | 'core'
export const AURAS: Aura[] = ['none', 'pyro', 'hydro', 'electro', 'cryo', 'dendro', 'quicken', 'frozen', 'core']

export interface AlchemyEnemy extends Enemy {
  aura: Aura
  /** RES shred and DEF reduction on the enemy from effects not modelled here (fractions) */
  resShred?: number
  defShred?: number
  /** the gallery entry's variant and RES state shown on the card (kind is the entry) */
  variant?: number
  state?: number
}

export type Modifier =
  | { id: string; on: boolean; kind: 'char'; member: MemberInput }
  | { id: string; on: boolean; kind: 'set'; set: string; pieces: 2 | 4 }
  | { id: string; on: boolean; kind: 'weapon'; weapon: WeaponInput }

export interface AlchemyState {
  main: MemberInput
  enemy: AlchemyEnemy
  conds: Conds
  mods: Modifier[]
  /** Moonsign level and Hexerei count of the party, set by hand (the larger of these and the allies' own counts) */
  counts: { moonsign: number; hexerei: number }
}

/** a weapon with no passive for a set's ghost holder (its own weapon's effects must not count twice) */
const PLAIN_WEAPON: WeaponInput = { key: 'DullBlade', level: 1, refinement: 1 }
/** characters a ghost holder is drawn from: a key no real member has (gear sheets tell "another party member" by the
 * character's key, and conditions are stored under it), with no part in any modelled mechanic of the party */
const HOLDERS = ['Kaeya', 'Lisa', 'Amber', 'Xiangling', 'Barbara', 'Noelle', 'Chongyun', 'Razor']

/** the party the engine sees, and which modifier each member after the first stands for */
export function partyOf(st: AlchemyState): { ctx: TeamCtx; modOf: (string | null)[] } {
  const members: MemberInput[] = [st.main]
  const modOf: (string | null)[] = [null]
  const used = new Set([st.main.key, ...st.mods.filter((m) => m.on && m.kind === 'char').map((m) => (m as { member: MemberInput }).member.key)])
  const holder = () => { const k = HOLDERS.find((h) => !used.has(h))!; used.add(k); return k }
  const ghost = (weapon: WeaponInput, sets: Record<string, number>): MemberInput =>
    ({ ...st.main, key: holder(), constellation: 0, ghost: true, weapon, artifacts: { ...st.main.artifacts, sets } })
  for (const m of st.mods) {
    if (!m.on) continue
    if (m.kind === 'char') members.push(m.member)
    else if (m.kind === 'weapon') members.push(ghost(m.weapon, {}))
    else members.push(ghost(PLAIN_WEAPON, { [m.set]: m.pieces }))
    modOf.push(m.id)
  }
  return { ctx: { members, active: 0, conds: st.conds, enemy: st.enemy, counts: st.counts }, modOf }
}

const ALL: Element[] = ['pyro', 'hydro', 'electro', 'cryo', 'anemo', 'geo', 'dendro', 'physical']
/** every member's stats with the enemy's own debuffs added (RES shred to every element, DEF reduction) */
function statsOf(st: AlchemyState, ctx: TeamCtx) {
  const ts = computeTeamStats(ctx)
  const shred = st.enemy.resShred ?? 0, def = st.enemy.defShred ?? 0
  if (shred || def)
    ts.total = ts.total.map((s) => {
      const o: Stats = { ...s }
      for (const e of ALL) o[`${e}_enemyRes_`] = (o[`${e}_enemyRes_`] ?? 0) - shred
      o.enemyDefRed_ = (o.enemyDefRed_ ?? 0) + def
      return o
    })
  return ts
}

/** Vaporize, Melt, Aggravate or Spread: what a hit of this element does on this aura */
export function ampFor(ele: string, aura: Aura): AmpOrCatalyze | undefined {
  if ((ele === 'pyro' && aura === 'hydro') || (ele === 'hydro' && aura === 'pyro')) return 'vaporize'
  if ((ele === 'pyro' && (aura === 'cryo' || aura === 'frozen')) || (ele === 'cryo' && aura === 'pyro')) return 'melt'
  if (ele === 'electro' && aura === 'quicken') return 'aggravate'
  if (ele === 'dendro' && aura === 'quicken') return 'spread'
  return undefined
}

/** characters whose kit turns a reaction into its Lunar form (game text; glossary lunar-reactions) */
const LUNAR_BY: Record<'lunarcharged' | 'lunarcrystallize', string[]> = {
  lunarcharged: ['Ineffa', 'Flins', 'Columbina'],
  lunarcrystallize: ['Zibai', 'Linnea', 'Columbina'],
}
const LUNAR_ELEMENTS: Record<'lunarcharged' | 'lunarcrystallize', string[]> = { lunarcharged: ['hydro', 'electro'], lunarcrystallize: ['hydro', 'geo'] }

/** characters whose passive (Stellar Jubilee) turns a reaction into its Stellar Glimmer form: Odette, Sandrone and the
 *  Cryo Traveler both (gcsim internal/characters/<name>/stellar.go), Anastasya both; Vesna Cryo Swirl, Mitya and Danica Superconduct only (their
 *  game texts; glossary stellar-jubilee) */
const STELLAR_BY: Record<'stellarswirl' | 'stellarconduct', string[]> = {
  stellarswirl: ['Sandrone', 'Odette', 'TravelerCryo', 'Vesna', 'Anastasya'],
  stellarconduct: ['Sandrone', 'Odette', 'TravelerCryo', 'Mitya', 'Anastasya', 'Danica'],
}

type ReactionPick =
  | { type: 'trans'; r: Transformative; swirl?: Element }
  | { type: 'lunar'; r: 'lunarcharged' | 'lunarcrystallize' }
  | { type: 'crystallize'; ele: Element }
  /** replaces Cryo Swirl (gcsim swirl.go TrySwirlCryo / TrySwirlFrozen) */
  | { type: 'stellarswirl' }
  /** replaces Superconduct and deals no damage of its own: it raises a Polestar Field (gcsim stellarconduct.go) */
  | { type: 'stellarconduct' }

/** the reactions a hit of this element triggers on this aura (their own damage or shield, apart from the hit) */
export function reactionsFor(ele: string, aura: Aura, weaponType: string, lunar: (r: 'lunarcharged' | 'lunarcrystallize') => boolean,
  stellar: (r: 'stellarswirl' | 'stellarconduct') => boolean = () => false): ReactionPick[] {
  const out: ReactionPick[] = []
  const pair = (a: string, b: string) => (ele === a && aura === b) || (ele === b && aura === a)
  if (pair('pyro', 'electro')) out.push({ type: 'trans', r: 'overloaded' })
  if (pair('cryo', 'electro') || (ele === 'electro' && aura === 'frozen')) out.push(stellar('stellarconduct') ? { type: 'stellarconduct' } : { type: 'trans', r: 'superconduct' })
  if (pair('hydro', 'electro')) out.push(lunar('lunarcharged') ? { type: 'lunar', r: 'lunarcharged' } : { type: 'trans', r: 'electrocharged' })
  if (ele === 'anemo' && ['pyro', 'hydro', 'electro', 'cryo', 'frozen'].includes(aura)) {
    const e = (aura === 'frozen' ? 'cryo' : aura) as Element
    out.push(e === 'cryo' && stellar('stellarswirl') ? { type: 'stellarswirl' } : { type: 'trans', r: 'swirl', swirl: e })
  }
  if (pair('pyro', 'dendro')) out.push({ type: 'trans', r: 'burning' })
  if (pair('hydro', 'dendro')) out.push({ type: 'trans', r: 'bloom' })
  if (ele === 'electro' && aura === 'core') out.push({ type: 'trans', r: 'hyperbloom' })
  if (ele === 'pyro' && aura === 'core') out.push({ type: 'trans', r: 'burgeon' })
  if (aura === 'frozen' && (ele === 'geo' || (ele === 'physical' && weaponType === 'claymore'))) out.push({ type: 'trans', r: 'shattered' })
  if (ele === 'geo' && ['pyro', 'hydro', 'electro', 'cryo', 'frozen'].includes(aura)) {
    const e = (aura === 'frozen' ? 'cryo' : aura) as Element
    out.push(e === 'hydro' && lunar('lunarcrystallize') ? { type: 'lunar', r: 'lunarcrystallize' } : { type: 'crystallize', ele: e })
  }
  return out
}

export interface DamageRow {
  kind: 'hit' | 'reaction'
  id: string
  label: string
  element: string
  /** Vaporize/Melt/Aggravate/Spread applied to this hit */
  amp?: AmpOrCatalyze
  /** a hit's DMG type (the game's "considered ... DMG" where it is not its talent's own), Lunar or Stellar kind */
  move?: string
  lunar?: string
  stellar?: string
  /** the Arkhe of Fontaine's attacks the game names as Pneuma- or Ousia-aligned (Spiritbreath Thorn, Surging Blade) */
  arkhe?: ('pneuma' | 'ousia')[]
  /** the game labels it Nightsoul-aligned (app/attackTags.ts) */
  nightsoul?: boolean
  /** the elements its pictograms show: the hit's own; a reaction's (or a Lunar hit's) two, the one it deals last */
  elements: string[]
  /** the row stands for no absorbable teammate: a Pyro, Hydro, Electro or Cryo one would change it (Elemental Absorption) */
  absorb?: boolean
  /** damage without a crit, with one, expected; cr 0 = cannot crit */
  plain: number
  crit: number
  avg: number
  cr: number
  /** the formula: a hit's or a transformative reaction's steps, or a lunar reaction's contributions */
  parts?: HitParts
  terms?: ScalingTerm[]
  mult?: number
  contributions?: { member: number; key: string; part: LunarPart }[]
}
export interface ShieldRow { kind: 'shield'; id: string; label: string; element: string; terms: ScalingTerm[]; flat: number; mult?: number; shield: ShieldResult; emBonus?: number }
export interface HealRow { kind: 'heal'; id: string; label: string; terms: ScalingTerm[]; flat: number; heal: HealResult }
/** a reaction with no damage of its own (Stellar-Conduct): what it does instead */
export interface NoteRow { kind: 'note'; id: string; label: string; elements: string[]; note: string }
export type AlchemyRow = DamageRow | ShieldRow | HealRow | NoteRow

export interface AlchemyResult {
  ctx: TeamCtx
  modOf: (string | null)[]
  stats: Stats[]
  /** what each member's buffs give the character (owner index -> stats) */
  given: Record<number, Record<string, number>>
  tabs: Record<Talent, AlchemyRow[]>
  /** per tab, how many rows an absorbable teammate would add (they are hidden now) */
  absorbHidden: Record<Talent, number>
}

export const TALENTS: Talent[] = ['auto', 'skill', 'burst']

/** a state as a link's payload (#/alchemy?<payload>, lz-string as the calculator's links): library build ids stay
 * behind (they mean nothing on another device; the numbers are in the member itself) */
export function encodeAlchemy(st: AlchemyState): string {
  const plain = ({ buildId: _b, buildRev: _r, ...m }: MemberInput) => m
  const out = { ...st, v: 1, main: plain(st.main), mods: st.mods.map((m) => (m.kind === 'char' ? { ...m, member: plain(m.member) } : m)) }
  return compressToEncodedURIComponent(JSON.stringify(out))
}

/** a link's payload back into a state; a character or item this version lacks is dropped (null: not a state) */
export function decodeAlchemy(payload: string): AlchemyState | null {
  try {
    const raw = decompressFromEncodedURIComponent(payload)
    if (!raw) return null
    const o = JSON.parse(raw) as AlchemyState & { v?: number }
    if (o.v !== 1 || !o.main) return null
    getCharacter(o.main.key)
    const mods = (o.mods ?? []).filter((m) => { try { if (m.kind === 'char') getCharacter(m.member.key); return true } catch { return false } })
    return { main: o.main, enemy: o.enemy ?? { level: 100, res: 0.1, aura: 'none' }, conds: o.conds ?? {}, mods, counts: o.counts ?? { moonsign: 0, hexerei: 0 } }
  } catch {
    return null
  }
}

/** where the page keeps its state (localStorage) */
export const ALCHEMY_STORE = 'alchemy'
export const saveAlchemy = (st: AlchemyState) => localStorage.setItem(ALCHEMY_STORE, JSON.stringify({ ...st, v: 1 }))

/** a team member opened in Alchemy from the calculator: the others come along as ally modifiers, with the team's
 * enemy and its condition choices */
export function fromTeam(members: MemberInput[], i: number, enemy: Enemy, conds: Conds): AlchemyState {
  return {
    main: members[i],
    enemy: { ...enemy, aura: 'none' },
    conds,
    mods: members.flatMap((m, j) => (j === i ? [] : [{ id: `t${j}`, on: true, kind: 'char' as const, member: m }])),
    counts: { moonsign: 0, hexerei: 0 },
  }
}

const AMP_LABEL: Record<AmpOrCatalyze, Record<Lang, string>> = {
  vaporize: { en: 'Vaporize', ru: 'Пар' }, melt: { en: 'Melt', ru: 'Таяние' },
  aggravate: { en: 'Aggravate', ru: 'Обострение' }, spread: { en: 'Spread', ru: 'Разрастание' },
}
export const ampLabel = (a: AmpOrCatalyze, lang: Lang) => AMP_LABEL[a][lang]
const TRANS_LABEL: Record<Transformative, Record<Lang, string>> = {
  overloaded: { en: 'Overloaded', ru: 'Перегрузка' }, shattered: { en: 'Shattered', ru: 'Разбит' },
  electrocharged: { en: 'Electro-Charged', ru: 'Заряжен' }, superconduct: { en: 'Superconduct', ru: 'Сверхпроводник' },
  swirl: { en: 'Swirl', ru: 'Рассеивание' }, burning: { en: 'Burning, one tick', ru: 'Горение, один тик' },
  bloom: { en: 'Bloom, Dendro Core burst', ru: 'Бутонизация, взрыв ядра' }, burgeon: { en: 'Burgeon', ru: 'Цветение' },
  hyperbloom: { en: 'Hyperbloom', ru: 'Вегетация' },
}
const STELLAR_LABEL = {
  stellarswirl: { en: 'Stellar Swirl', ru: 'Звёздное рассеивание' },
  stellardetonation: { en: 'Stellar Swirl Detonation', ru: 'Детонация звёздного рассеивания' },
  stellarconduct: { en: 'Stellar-Conduct', ru: 'Звёздный проводник' },
}
const LUNAR_LABEL = {
  lunarcharged: { en: 'Lunar-Charged', ru: 'Лунный заряд' },
  lunarcrystallize: { en: 'Lunar-Crystallize: Moondrift Harmony', ru: 'Лунный кристалл: Гармония луноплавов' },
}
export const ELE_WORD: Record<string, Record<Lang, string>> = {
  pyro: { en: 'Pyro', ru: 'пиро' }, hydro: { en: 'Hydro', ru: 'гидро' }, electro: { en: 'Electro', ru: 'электро' },
  cryo: { en: 'Cryo', ru: 'крио' }, anemo: { en: 'Anemo', ru: 'анемо' }, geo: { en: 'Geo', ru: 'гео' },
  dendro: { en: 'Dendro', ru: 'дендро' }, physical: { en: 'Physical', ru: 'физ.' },
}
/** the element a Lunar hit deals (the RES it meets) */
const LUNAR_DEALS: Record<string, string> = { lunarcharged: 'electro', lunarbloom: 'dendro', lunarcrystallize: 'geo' }
/** a reaction's two elements for its pictograms, the one its damage is last (Shattered deals Physical) */
const REACTION_PAIR: Record<string, string[]> = {
  overloaded: ['electro', 'pyro'], superconduct: ['electro', 'cryo'], electrocharged: ['hydro', 'electro'], burning: ['dendro', 'pyro'],
  bloom: ['hydro', 'dendro'], hyperbloom: ['electro', 'dendro'], burgeon: ['pyro', 'dendro'], shattered: ['cryo', 'physical'],
  lunarcharged: ['hydro', 'electro'], lunarcrystallize: ['hydro', 'geo'],
}
const REACTION_ELEMENT: Record<string, string> = {
  overloaded: 'pyro', shattered: 'physical', electrocharged: 'electro', superconduct: 'cryo', burning: 'pyro',
  bloom: 'dendro', burgeon: 'dendro', hyperbloom: 'dendro', lunarcharged: 'electro', lunarcrystallize: 'geo',
}

export function alchemy(st: AlchemyState, lang: Lang): AlchemyResult {
  const { ctx, modOf } = partyOf(st)
  const ts = statsOf(st, ctx)
  const m = st.main
  const c = getCharacter(m.key)
  const kit = getKit(m.key)
  const s = ts.total[0]
  const bc = buffCtx(ctx, ts, 0)
  const aura = st.enemy.aura
  const real = ctx.members.map((x, i) => ({ x, i })).filter(({ x }) => !x.ghost)
  const lunar = (r: 'lunarcharged' | 'lunarcrystallize') => real.some(({ x }) => LUNAR_BY[r].includes(x.key))
  const stellar = (r: 'stellarswirl' | 'stellarconduct') => real.some(({ x }) => STELLAR_BY[r].includes(x.key))
  const tabs: Record<Talent, AlchemyRow[]> = { auto: [], skill: [], burst: [] }

  // Elemental Absorption: with no Pyro, Hydro, Electro or Cryo teammate, the rows such a teammate would change (Varka's
  // Physical-or-Anemo parts, Ifa's and Chasca's Anemo fallbacks) and the rows it would add (Kazuha's absorbed hits)
  const ABSORBABLE = ['pyro', 'hydro', 'electro', 'cryo']
  const absorbIds = new Set<string>()
  const absorbHidden: Record<Talent, number> = { auto: 0, skill: 0, burst: 0 }
  if (!real.some(({ x }) => ABSORBABLE.includes(getCharacter(x.key).element))) {
    const shown = (cx: TeamCtx) => {
      const tsx = computeTeamStats(cx)
      const bx = buffCtx(cx, tsx, 0)
      return new Map(rowsOf(cx, 0).filter((r) => !r.hit.enabled || r.hit.enabled(rowCtx(cx, tsx, 0, r, bx))).map((r) => [r.hit.id, r.hit]))
    }
    const now = shown(ctx)
    const added = new Set<string>()
    for (const k of ['Xiangling', 'Xingqiu', 'Fischl', 'Chongyun']) {
      if (ctx.members.some((x) => x.key === k)) continue
      const other = shown({ ...ctx, members: [...ctx.members, defaultMember(k)] })
      for (const [id, h] of now) if (other.get(id)?.element !== h.element) absorbIds.add(id)
      for (const [id] of other) if (!now.has(id)) added.add(id)
    }
    for (const id of added) { const h = rowsOf(ctx, 0).find((r) => r.hit.id === id)?.hit; if (h) absorbHidden[h.talent]++ }
  }

  for (const talent of TALENTS) {
    const rows = tabs[talent]
    const elements = new Set<string>()
    for (const row of rowsOf(ctx, 0)) {
      const h = row.hit
      if (h.talent !== talent) continue
      const hc = rowCtx(ctx, ts, 0, row, bc)
      if (h.enabled && !h.enabled(hc)) continue
      const lv = rowLevel(ctx, ts, row)
      // (Nicole's Coordinated Attacks apply no aura and trigger no reactions; lunar and stellar hits take no amplifier)
      const reacts = h.kind.type === 'talent' && !h.lend
      const amp = reacts ? ampFor(h.element, aura) : undefined
      const { terms, mult, parts } = evalHitParts(h, s, h.extra?.(hc), lv, ctx.enemy, m.level, h.special?.(hc) ?? 1, amp)
      rows.push({
        kind: 'hit', id: h.id, label: h.label[lang] + (amp ? ` · ${AMP_LABEL[amp][lang]}` : ''), element: h.element, amp, move: h.move,
        // a Lunar hit is its reaction's damage (Lunar-Charged is Electro, Lunar-Bloom Dendro, Lunar-Crystallize Geo: the RES
        // it meets, damage.ts LUNAR_RES): Hydro and that element
        elements: h.kind.type === 'lunarDirect' ? ['hydro', LUNAR_DEALS[h.kind.lunar]] : [h.element], absorb: absorbIds.has(h.id) || undefined,
        lunar: h.kind.type === 'lunarDirect' ? h.kind.lunar : undefined, stellar: h.kind.type === 'stellarDirect' ? h.kind.stellar : undefined,
        nightsoul: row.lender === 0 && isNightsoul(m.key, h.id),
        arkhe: [...(/spiritbreath thorn/i.test(h.label.en) ? ['pneuma' as const] : []), ...(/surging blade/i.test(h.label.en) ? ['ousia' as const] : [])],
        plain: parts.plain, crit: parts.crit, avg: parts.avg, cr: parts.cd ? parts.cr : 0, parts, terms, mult,
      })
      if (reacts) elements.add(h.element)
    }
    // shields and healing of this talent (its table rows)
    for (const r of supportRows(c)) {
      if (r.talent !== talent) continue
      const lv = kit ? hitTalentLevel(m, kit, talent, s) : m.talents[talent]
      const b = supportBase(r, s, lv)
      if (r.kind === 'shield') rows.push({ kind: 'shield', id: r.id, label: r.label[lang], element: r.element, terms: b.terms, flat: b.flat, mult: b.mult, shield: shieldOf(b.base, s, r.element) })
      else rows.push({ kind: 'heal', id: r.id, label: r.label[lang], terms: b.terms, flat: b.flat, heal: healOf(b.base, s) })
    }
    // the reactions this talent's elements trigger on the enemy's aura, once per tab
    const seen = new Set<string>()
    for (const ele of elements)
      for (const p of reactionsFor(ele, aura, c.weaponType, lunar, stellar)) {
        const key = p.type === 'trans' ? p.r + (p.swirl ?? '') : p.type === 'lunar' ? p.r : p.type === 'crystallize' ? `crystallize${p.ele}` : p.type
        if (seen.has(key)) continue
        seen.add(key)
        if (p.type === 'trans') {
          const parts = transformativeParts(s, p.r, m.level, ctx.enemy, p.swirl)
          rows.push({
            kind: 'reaction', id: key, element: p.swirl ?? REACTION_ELEMENT[p.r], elements: p.r === 'swirl' ? ['anemo', p.swirl ?? 'anemo'] : REACTION_PAIR[p.r],
            label: TRANS_LABEL[p.r][lang] + (p.swirl ? ` (${ELE_WORD[p.swirl][lang]})` : ''),
            plain: parts.plain, crit: parts.crit, avg: parts.avg, cr: parts.cd ? parts.cr : 0, parts,
          })
        } else if (p.type === 'lunar') {
          // every party member who applies one of the reaction's elements contributes with its own stats and crit
          const contributions = real.filter(({ x }) => LUNAR_ELEMENTS[p.r].includes(getCharacter(x.key).element))
            .map(({ x, i }) => ({ member: i, key: x.key, part: lunarReactionPart(ts.total[i], p.r, x.level, ctx.enemy) }))
          const plain = combineContributions(contributions.map((q) => q.part.plain))
          const crit = combineContributions(contributions.map((q) => q.part.plain * (1 + q.part.cd)))
          rows.push({
            kind: 'reaction', id: key, element: REACTION_ELEMENT[p.r], elements: REACTION_PAIR[p.r], label: LUNAR_LABEL[p.r][lang],
            plain, crit, avg: combineRolled(contributions.map((q) => q.part)), cr: Math.max(0, ...contributions.map((q) => q.part.cr)), contributions,
          })
        } else if (p.type === 'stellarswirl') {
          // the reaction hit (Anemo, 0.75) and the vortex's Detonation (Cryo, 2 at level 1, 3 at level 2 after three Stellar
          // Swirls): the trigger and the Cryo members (the aura's appliers) contribute with their own stats and crit, ranked
          // and weighted as a Lunar reaction's (gcsim stellarswirl.go, stellarswirl_gadget.go sswStackMult)
          const who = real.filter(({ x, i }) => i === 0 || getCharacter(x.key).element === 'cryo')
          const lv = (n: number) => (lang === 'ru' ? ` (ур. ${n})` : ` (Lv. ${n})`)
          const hits = [
            { id: 'stellarswirl', mult: 0.75, ele: 'anemo' as Element, elements: ['cryo', 'anemo'], label: STELLAR_LABEL.stellarswirl[lang] },
            { id: 'stellardetonation1', mult: 2, ele: 'cryo' as Element, elements: ['anemo', 'cryo'], label: STELLAR_LABEL.stellardetonation[lang] + lv(1) },
            { id: 'stellardetonation2', mult: 3, ele: 'cryo' as Element, elements: ['anemo', 'cryo'], label: STELLAR_LABEL.stellardetonation[lang] + lv(2) },
          ]
          for (const q of hits) {
            const contributions = who.map(({ x, i }) => ({ member: i, key: x.key, part: stellarSwirlPart(ts.total[i], x.level, ctx.enemy, q.mult, q.ele) }))
            rows.push({
              kind: 'reaction', id: q.id, element: q.ele, elements: q.elements, label: q.label, mult: q.mult,
              plain: combineContributions(contributions.map((x) => x.part.plain)), crit: combineContributions(contributions.map((x) => x.part.plain * (1 + x.part.cd))),
              avg: combineRolled(contributions.map((x) => x.part)), cr: Math.max(0, ...contributions.map((x) => x.part.cr)), contributions,
            })
          }
        } else if (p.type === 'stellarconduct') {
          rows.push({
            kind: 'note', id: key, elements: ['cryo', 'electro'], label: STELLAR_LABEL.stellarconduct[lang],
            note: lang === 'ru' ? 'урона реакции нет, создаёт Предел путеводной звезды' : 'no reaction DMG, creates a Polestar Field',
          })
        } else {
          const sh = crystallizeShield(s, m.level)
          rows.push({
            kind: 'shield', id: key, element: p.ele, terms: [], flat: sh.base, emBonus: sh.emBonus, shield: sh,
            label: lang === 'ru' ? `Щит Кристалла (${ELE_WORD[p.ele].ru})` : `Crystallize shield (${ELE_WORD[p.ele].en})`,
          })
        }
      }
  }
  const given: AlchemyResult['given'] = {}
  for (const a of ts.applied[0] ?? []) {
    const g = (given[a.owner] ??= {})
    for (const [k, v] of Object.entries(a.stats)) if (typeof v === 'number' && v) g[k] = (g[k] ?? 0) + v
  }
  return { ctx, modOf, stats: ts.total, given, tabs, absorbHidden }
}

/** every condition of the party's buffs, as the calculator lists them (app/calc.ts condRows), with this party's
 * defaults; team conditions (resonance, Moonsign) have owner -1 */
export function condRowsOf(ctx: TeamCtx, lang: Lang): CondRow[] {
  const seen = new Set<string>()
  const out: CondRow[] = []
  for (const { owner, buff } of teamBuffs(ctx))
    for (const c of [buff.cond, ...(buff.conds ?? [])]) {
      if (!c) continue
      const key = condKey(ctx, owner, c.id)
      if (seen.has(key)) continue
      seen.add(key)
      const def = cappedCond(c, ctx, owner)
      if (!condPickable(def)) continue
      out.push({ key, owner: key.startsWith('team.') ? -1 : owner, def, label: c === buff.cond ? `${buff.label[lang]}: ${c.label[lang]}` : c.label[lang], byRotation: false, dflt: defaultOf(c, ctx, owner) })
    }
  return out
}
