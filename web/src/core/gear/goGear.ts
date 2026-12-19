// Weapon passives and artifact set effects from Genshin Optimizer's sheets (MIT), evaluated from their formula trees
// (data/gear.json, built by tools/go-gear). A tree reads the holder's refinement, set pieces, conditions, team tally
// and stats; team buffs read the receiver through `target.*`; non-stacking buffs count one holder's copy only.
import gearData from '../../data/gear.json'
import { burstEnergyCost, getCharacter, getKit } from '../engine/registry'
import type { Buff, BuffCtx, CondDef, StatsOut, TeamCtx, Text } from '../engine/types'
import { radianceOf } from '../kits/util'

interface N { op: string; o?: N[]; p?: string[]; v?: number | string; l?: number[]; t?: Record<string, N>; small?: 1 }
interface GoCond { id: string; states: string[]; labels: (Text | null)[] | null; name: Text; team: boolean; trigger: string; dur?: number; cd?: number; extend?: number; extendMax?: number }
interface Proc { name: string; base: N; move: string; ele: string | null }
interface Item { self?: Record<string, N>; team?: Record<string, N>; ns?: Record<string, N>; conds?: GoCond[]; procs?: Proc[] }
const GEAR = gearData as unknown as { weapons: Record<string, Item>; sets: Record<string, Item> }

// Scroll of the Hero of Cinder City: the 12% of a reaction lasts 15s and the further 28% from Nightsoul's Blessing 20s
// (game text), so the 28% can stand alone for 5s. The sheet ties it to the 12% condition; here each has its own.
{
  const isCond = (n: N | undefined, kind: string) => n?.op === 'read' && n.p?.[0] === 'conditional' && !!n.p[2]?.startsWith(kind)
  const untie = (n: N): N => {
    if (n.op === 'match' && n.o) {
      const [a, , c] = n.o
      if (isCond(a, 'react_') && c?.op === 'match' && isCond(c.o?.[0], 'nightsoul_')) return c
      if (isCond(a, 'nightsoul_') && c?.op === 'match' && isCond(c.o?.[0], 'react_')) return { ...n, o: [n.o[0], n.o[1], { op: 'const', v: 1 }, n.o[3]] }
    }
    return n.o ? { ...n, o: n.o.map(untie) } : n
  }
  const ns = GEAR.sets.ScrollOfTheHeroOfCinderCity?.ns
  if (ns) for (const k of Object.keys(ns)) if (k.startsWith('scroll4ns')) ns[k] = untie(ns[k])
}

// Tulaytullah's Remembrance: the seconds after the Skill count 4.8% each toward a 48% limit (R5: 9.6% toward 96%), so
// ten of them reach it; GO's sheet offers twelve, and the last two change nothing.
{
  const time = GEAR.weapons.TulaytullahsRemembrance?.conds?.find((c) => c.id === 'timePassive')
  if (time && time.states.length > 10) time.states = time.states.slice(0, 10)
}

// A stat that the sheet gives only to hits of one kind of move, by reading the hit ("hit.move" is "burst": Athame
// Artis's CRIT DMG of Elemental Bursts). Stats here are per member, not per hit, and this engine keeps such bonuses as
// move-specific stats, so the formula becomes that stat (burst_critDMG_); read as it was, the hit is unknown and the
// bonus was never given.
for (const items of [GEAR.weapons, GEAR.sets]) for (const it of Object.values(items)) for (const sec of [it.self, it.team]) {
  if (!sec) continue
  for (const [stat, n] of Object.entries(sec)) {
    const [r, mv, inner, other] = n.o ?? []
    if (n.op === 'match' && r?.op === 'read' && r.p?.[0] === 'hit' && r.p[1] === 'move' && mv?.op === 'const' && inner && other?.op === 'const' && !other.v) {
      delete sec[stat]
      sec[`${mv.v}_${stat}`] = inner
    }
  }
}

export const goWeapon = (key: string): Item | undefined => GEAR.weapons[key]
export const goSet = (key: string): Item | undefined => GEAR.sets[key]

type V = number | string | undefined
interface Env { read: (p: string[]) => V }

function ev(n: N, env: Env): V {
  const o = n.o ?? []
  const num = (i: number) => { const x = ev(o[i], env); return typeof x === 'number' ? x : 0 }
  switch (n.op) {
    case 'const': return n.v
    case 'read': return env.read(n.p!)
    case 'add': return o.reduce((a, _, i) => a + num(i), 0)
    case 'mul': return o.reduce((a, _, i) => a * num(i), 1)
    case 'min': return Math.min(...o.map((_, i) => num(i)))
    case 'max': return Math.max(...o.map((_, i) => num(i)))
    case 'sum_frac': { const a = num(0), b = num(1); return a + b ? a / (a + b) : 0 }
    case 'threshold': return num(0) >= num(1) ? ev(o[2], env) : ev(o[3], env)
    case 'match': return ev(o[0], env) === ev(o[1], env) ? ev(o[2], env) : ev(o[3], env)
    case 'lookup': { const k = ev(o[0], env); const hit = n.t?.[String(k)]; return hit ? ev(hit, env) : o[1] ? ev(o[1], env) : undefined }
    case 'subscript': return n.l![num(0)]
    case 'prio': for (const x of o) { const v = ev(x, env); if (v !== undefined) return v } return undefined
    case 'small': { const vs = o.map((x) => ev(x, env)).filter((x): x is string => typeof x === 'string'); return vs.sort()[0] }
    case 'res': { const r = num(0); return r < 0 ? 1 - r / 2 : r >= 0.75 ? 1 / (4 * r + 1) : 1 - r }
    default: return 0
  }
}

/** our condition id for a GO conditional of a weapon or set */
export const goCondId = (item: string, id: string) => `${item}.${id}`

/** the GO state string for our condition value (toggle: true -> its single state; stacks: n -> state n) */
function stateOf(c: GoCond, v: number | boolean | string | undefined): string | undefined {
  if (v === undefined || v === false || v === 0) return undefined
  if (c.states.length === 1) return c.states[0]
  if (typeof v === 'string') return v
  const n = typeof v === 'number' ? v : 1
  return numericStates(c) ? String(n) : c.states[n - 1]
}
const numericStates = (c: GoCond) => c.states.every((s, i) => s === String(i + 1))

const BOL_SOURCES = new Set(['Arlecchino', 'Clorinde'])
const BOL_WEAPONS = new Set(['FinaleOfTheDeep', 'FlowingPurity'])
const ELEMENTS_ALL = ['pyro', 'hydro', 'electro', 'cryo', 'anemo', 'geo', 'dendro']
const eleOf = (k: string) => (getCharacter(k) as unknown as { element: string }).element
const regionOf = (k: string) => (getCharacter(k) as unknown as { region?: string }).region
/** characters whose kit turns reactions into Lunar or Stellar Glimmer ones (app/alchemy.ts LUNAR_BY, STELLAR_BY; the
 * Moonsign characters' kits) */
const STELLAR_SWIRLERS = ['Sandrone', 'Odette', 'TravelerCryo', 'Vesna', 'Anastasya']
const STELLAR_ANY = [...STELLAR_SWIRLERS, 'Mitya', 'Danica']
const LUNAR_BLOOMERS = ['Lauma', 'Nefer']
const isMoonsign = (k: string) => !!getKit(k)?.isMoonsign

/** characters whose own HP keeps changing in combat (their kits drain or spend it), and Furina, who drains the whole
 * party's: "after HP changes" stacks (Marechaussee Hunter, Tome of the Eternal Flow...) build up only with them */
const HP_CHANGERS = new Set(['Furina', 'Neuvillette', 'HuTao', 'Lyney', 'Wriothesley', 'Dehya', 'Sigewinne', 'Xiao'])

export function goCondDef(item: string, c: GoCond, itemName: Text): CondDef {
  const label = { en: `${itemName.en}: ${c.name.en}`, ru: `${itemName.ru}: ${c.name.ru}` }
  if (c.states.length === 1) return { id: goCondId(item, c.id), label, kind: 'toggle', default: true, defaultFor: stateDefault(c.name.en) }
  const avg = c.states.indexOf('avg')
  // Bond of Life stacks (Absolution, Fragment of Harmonic Whimsy): only with a Bond of Life in the team (Arlecchino,
  // Clorinde, or the holder's own Finale of the Deep / Flowing Purity)
  if (/bond of life (value )?increases|value of a bond of life/i.test(c.name.en))
    return { id: goCondId(item, c.id), label, kind: 'stacks', max: c.states.length, default: c.states.length,
      defaultFor: (team, owner) => (team.members.some((m) => !m.ghost && BOL_SOURCES.has(m.key)) || BOL_WEAPONS.has(team.members[owner].weapon.key) ? c.states.length : 0) }
  // a count the team decides (Chain Breaker: party members from Natlan or of another element than the holder's)
  if (/natlan or non-matching/i.test(c.name.en))
    return { id: goCondId(item, c.id), label, kind: 'stacks', max: c.states.length, default: c.states.length,
      defaultFor: (team, owner) => { const own = eleOf(team.members[owner].key); return Math.min(c.states.length, team.members.filter((m) => !m.ghost && (regionOf(m.key) === 'natlan' || eleOf(m.key) !== own)).length) } }
  // an element to pick (Archaic Petra's shard): the first of them the team has, none without one
  if (c.states.length > 1 && c.states.every((x) => ELEMENTS_ALL.includes(x)))
    return { id: goCondId(item, c.id), label, kind: 'stacks', max: c.states.length, default: 1,
      options: c.states.map((x, i) => c.labels?.[i] ?? { en: x, ru: x }),
      defaultFor: (team) => { const i = c.states.findIndex((x) => team.members.some((m) => !m.ghost && eleOf(m.key) === x)); return i >= 0 ? i + 1 : 0 } }
  // (Max, 5 Dec 2026: Marechaussee's three stacks were assumed on Alhaitham, whose HP nothing in his team changes)
  if (/after (a teammate's )?hp changes/i.test(c.name.en)) {
    const teammate = /teammate/i.test(c.name.en)
    return {
      id: goCondId(item, c.id), label, kind: 'stacks', max: c.states.length, default: c.states.length,
      defaultFor: (team, owner) => team.members.some((m, j) => !m.ghost && (m.key === 'Furina' || (HP_CHANGERS.has(m.key) && (teammate ? j !== owner : j === owner)))) ? c.states.length : 0,
    }
  }
  return {
    id: goCondId(item, c.id), label, kind: 'stacks', max: c.states.length,
    // stacks: the most; choices (element, mode): the first, or the average where GO offers one; an override (Gilded
    // Dreams' count of same / other element teammates): none, so the count comes from the team itself
    default: /^override/.test(c.id) ? 0 : numericStates(c) ? c.states.length : avg >= 0 ? avg + 1 : 1,
    options: numericStates(c) ? undefined : c.states.map((s, i) => c.labels?.[i] ?? { en: s, ru: s }),
  }
}

// Defaults for states the team decides (no rotation needed): shields, HP thresholds, enemy auras.
const SHIELDERS = new Set(['Zhongli', 'Noelle', 'Diona', 'Layla', 'Thoma', 'Kirara', 'Xinyan', 'Beidou', 'Candace', 'Yanfei', 'Citlali', 'Baizhu', 'Lynette', 'Kachina'])
/** characters that play below half HP (their kits drain it) */
const LOW_HP = new Set(['HuTao', 'Xiao', 'Dehya', 'Arlecchino', 'Wriothesley', 'Clorinde'])
const ELE_WORD: Record<string, string> = { pyro: 'pyro', burning: 'pyro', hydro: 'hydro', cryo: 'cryo', electro: 'electro', anemo: 'anemo', geo: 'geo', dendro: 'dendro' }
/** A condition on the enemy's HP in its text ("Enemy HP less than 30%", "vs enemies below 50% HP"): below or above
 * which share, or undefined */
export function enemyHpThreshold(text: string): { below: boolean; x: number } | undefined {
  const n = text.toLowerCase()
  if (!/enem|opponent|target/.test(n) || /than (?:chongyun|her|his|the character)/.test(n)) return undefined
  const m = n.match(/hp\s*%?\s*(less than|below|lower than|≤|<|greater than|above|more than|higher than|≥|>)\s*(\d+)\s*%/)
    ?? n.match(/(less than|below|lower than|greater than|above|more than|higher than)\s*(\d+)\s*%\s*hp/)
  if (!m) return undefined
  return { below: /less|below|lower|≤|</.test(m[1]), x: +m[2] / 100 }
}

export function stateDefault(name: string): CondDef['defaultFor'] {
  const n = name.toLowerCase()
  const has = (team: TeamCtx, pred: (key: string, ele: string) => boolean) => team.members.some((m) => !m.ghost && pred(m.key, (getCharacter(m.key) as unknown as { element: string }).element))
  if (/not protected by a shield|while not protected/.test(n)) return (team) => !has(team, (k) => SHIELDERS.has(k))
  if (/protected by a shield/.test(n)) return (team) => has(team, (k) => SHIELDERS.has(k))
  if (/after creating a shield/.test(n)) return (team, owner) => SHIELDERS.has(team.members[owner].key)
  // the enemy's HP: the share of the fight it spends there (below 30% for the last 30% of its HP...)
  const enemy = n.match(/enemy hp (less|below|lower|greater|above|more) than (\d+)%/)
  if (enemy) { const x = +enemy[2] / 100; const v = /less|below|lower/.test(enemy[1]) ? x : 1 - x; return () => v }
  // no Energy: always for characters whose Burst costs none (Skirk); for the rest only the moments after a Burst
  if (/has 0 energy|no energy|energy is 0/.test(n)) return (team, owner) => burstEnergyCost(team.members[owner].key) === 0
  // reactions that need a teammate to exist at all (Stellar Glimmer, Lunar, Superconduct, an element's reactions):
  // off without one (Max, 5 Dec 2026: the audit after Obsidian's Nightsoul default)
  if (/stellar swirl/.test(n) && !/frozen/.test(n)) return (team) => has(team, (k) => STELLAR_SWIRLERS.includes(k))
  if (/stellar glimmer/.test(n)) return (team) => has(team, (k) => STELLAR_ANY.includes(k))
  if (/(triggers?|dealing) (a )?lunar-bloom/.test(n)) return (team) => has(team, (k) => LUNAR_BLOOMERS.includes(k))
  if (/lunar reaction/.test(n)) return (team) => has(team, (k) => isMoonsign(k))
  if (/superconduct/.test(n)) return (team) => (has(team, (_k, e) => e === 'cryo') && has(team, (_k, e) => e === 'electro')) || has(team, (k) => STELLAR_ANY.includes(k))
  const related = n.match(/\b((?:pyro|hydro|electro|cryo|anemo|geo|dendro)(?: or (?:pyro|hydro|electro|cryo|anemo|geo|dendro))*)-related/)
  if (related) { const eles = related[1].split(' or '); return (team) => has(team, (_k, e) => eles.includes(e)) }
  // Nightsoul's Blessing (Obsidian Codex, Scroll of the Hero of Cinder City, A Thousand Blazing Suns): only a holder
  // who can enter it, Natlan's characters and the Pyro Traveler (Max, 5 Dec 2026: Obsidian's 2-piece on Alhaitham)
  if (/nightsoul/.test(n)) return (team, owner) => { const k = team.members[owner].key; return k === 'TravelerPyro' || (getCharacter(k) as unknown as { region?: string }).region === 'natlan' }
  if (/hp (less|below|lower) than/.test(n)) return (team, owner) => LOW_HP.has(team.members[owner].key)
  if (/hp (greater|above|more) than/.test(n)) return (team, owner) => !LOW_HP.has(team.members[owner].key)
  const aura = n.match(/(?:enemy|opponent)s? (?:is |are )?affected by ([a-z ,]+?)(?:$|\.|\()/)
  if (aura) {
    const eles = Object.entries(ELE_WORD).filter(([w]) => aura[1].includes(w)).map(([, e]) => e)
    if (eles.length) return (team) => has(team, (_k, e) => eles.includes(e))
  }
  return undefined
}

const REGIONS = ['mondstadt', 'liyue', 'inazuma', 'sumeru', 'fontaine', 'natlan', 'snezhnaya', 'khaenriah', 'nodKrai']

/** Environment for member `who` (the holder), with `recv` the receiver of a team buff. */
function envFor(ctx: BuffCtx, who: number, recv: number, conds: Map<string, string | undefined>, nonStack: (k: string) => string | undefined): Env {
  const m = ctx.member(who)
  const ch = (i: number) => getCharacter(ctx.member(i).key) as unknown as { element: string; weaponType: string; region?: string }
  const charRead = (i: number, p: string[]): V => {
    switch (p[0]) {
      case 'charKey': return ctx.member(i).key
      case 'charEle': return ch(i).element
      case 'weaponType': return ch(i).weaponType
      case 'flags':
        // Radiance of the holder (a Revelation character in a Polestar Field or after a Stellar Swirl, or a Stellar
        // character's own); none: undefined
        if (p[1] === 'radiance') return i !== ctx.owner ? undefined : radianceOf(ctx)
        return p[1] === 'isHexerei' ? (HEX.has(ctx.member(i).key) ? 1 : 0) : 0
      default: return undefined
    }
  }
  const read = (p: string[]): V => {
    switch (p[0]) {
      case 'weapon':
        if (p[1] === 'refinement') return m.weapon.refinement
        if (p[1] === 'key') return m.weapon.key
        return 0 // base stat and substat: our engine adds them
      case 'artSet': return m.artifacts.sets[p[1]] ?? 0
      case 'conditional': return conds.get(`${p[1]}.${p[2]}`)
      case 'nonStacking': return nonStack(p[1])
      case 'activeCharKey': return ctx.member(ctx.team.active).key
      case 'active': return charRead(ctx.team.active, p.slice(1))
      case 'target': return charRead(recv, p.slice(1))
      case 'premod': return ctx.premod[who]?.[p[1]] ?? 0
      case 'total': return ctx.total[who]?.[p[1]] ?? 0
      case 'base': return ctx.base[who]?.[p[1] as 'atk'] ?? 0
      case 'tally': {
        const k = p[1]
        if (k in ctx.tally.element) return ctx.tally.element[k]
        if (k === 'moonsign') return ctx.tally.moonsign
        if (k === 'hexerei') return ctx.tally.hexerei
        if (k === 'maxEleMas') return Math.max(...ctx.total.map((s) => s.eleMas ?? 0))
        if (REGIONS.includes(k)) return ctx.team.members.filter((m, i) => !m.ghost && ch(i).region === k).length
        return 0
      }
      default: return charRead(who, p)
    }
  }
  return { read }
}
// Hexerei characters (aggregate.ts HEXEREI); kept here to avoid an import cycle
const HEX = new Set(['Albedo', 'Durin', 'Fischl', 'Klee', 'Lohen', 'Mona', 'Nicole', 'Prune', 'Razor', 'Sucrose', 'Varka', 'Venti'])

/** every GO weapon/set item a member holds (weapon, and sets with 2+ pieces) */
function itemsOf(ctx: BuffCtx, i: number): [string, Item][] {
  const m = ctx.member(i)
  const out: [string, Item][] = []
  const w = goWeapon(m.weapon.key)
  if (w) out.push([m.weapon.key, w])
  for (const [k, n] of Object.entries(m.artifacts.sets)) { const s = goSet(k); if (s && n >= 2) out.push([k, s]) }
  return out
}

/** Condition values of member i's GO items: GO state strings, plus the conditions held between two states (a toggle
 * at its average uptime 0..1, a stack count like 2.3): those are averaged over both neighbours. */
function condsOf(ctx: BuffCtx, i: number, read: (id: string) => number | boolean | string | undefined) {
  const states = new Map<string, string | undefined>()
  const fractional: { key: string; lo: string | undefined; hi: string | undefined; f: number }[] = []
  for (const [key, it] of itemsOf(ctx, i))
    for (const c of it.conds ?? []) {
      const v = read(goCondId(key, c.id))
      const k = `${key}.${c.id}`
      if (typeof v === 'number' && !Number.isInteger(v) && v > 0) {
        // other holders' copies (non-stacking) read it rounded
        if (c.states.length === 1 && v < 1) { fractional.push({ key: k, lo: undefined, hi: c.states[0], f: v }); states.set(k, v >= 0.5 ? c.states[0] : undefined); continue }
        if (numericStates(c)) {
          const lo = Math.floor(v), hi = Math.min(Math.ceil(v), c.states.length)
          fractional.push({ key: k, lo: lo ? String(lo) : undefined, hi: String(hi), f: v - lo })
          states.set(k, String(Math.round(v) || '') || undefined)
          continue
        }
      }
      states.set(k, stateOf(c, v))
    }
  return { states, fractional }
}

/** condsOf per team object: a member's conditions depend only on the team (its conditions, defaults and gear), and
 * computeTeamStats() asks for the same ones for every buff and pass. Teams are not changed once built (a changed team
 * is a new object), so the cache lives as long as the team does. */
const CONDS_CACHE = new WeakMap<TeamCtx, Map<string, ReturnType<typeof condsOf>>>()
function condsCached(ctx: BuffCtx, i: number, read: (id: string) => number | boolean | string | undefined) {
  let m = CONDS_CACHE.get(ctx.team)
  if (!m) { m = new Map(); CONDS_CACHE.set(ctx.team, m) }
  // (the holder's own conditions read through ctx.cond, with their defaults; another member's through team.conds)
  const k = `${i === ctx.owner ? 'o' : 'x'}${i}`
  let v = m.get(k)
  if (!v) { v = condsOf(ctx, i, read); m.set(k, v) }
  return v
}

/** evaluate one section for holder `who` -> receiver `recv`, averaging over fractional toggles */
function evalSection(ctx: BuffCtx, who: number, recv: number, item: string, sec: Record<string, N>): StatsOut {
  const condRead = (i: number) => (id: string) => {
    if (i === ctx.owner) return ctx.cond(id)
    // another holder's condition (non-stacking): read through the team's conditions
    const k = `${ctx.team.members[i].key}.${id}`
    return ctx.team.conds[k] ?? true
  }
  const own = condsCached(ctx, who, condRead(who))
  const others = ctx.team.members.map((_, j) => (j === who ? own : condsCached(ctx, j, condRead(j))))
  const nonStack = (st: Map<string, string | undefined>) => {
    const memo = new Map<string, string | undefined>()
    return (k: string): string | undefined => {
      if (memo.has(k)) return memo.get(k)
      const v = nonStackOf(st, k)
      memo.set(k, v)
      return v
    }
  }
  // (an entry may read another one: Celestial Gift's Light's Guidance is given only while no Mortal Hymn of that element
  // is, so its entry reads Mortal Hymn's; read as empty, both were given and their bonuses added up)
  const nonStackOf = (st: Map<string, string | undefined>, k: string, seen: ReadonlySet<string> = new Set()): string | undefined => {
    const vals: string[] = []
    const inner = (k2: string) => (seen.has(k2) || k2 === k ? undefined : nonStackOf(st, k2, new Set([...seen, k])))
    ctx.team.members.forEach((_, j) => {
      const ej = envFor(ctx, j, j, j === who ? st : others[j].states, inner)
      for (const [, it] of itemsOf(ctx, j)) { const n = it.ns?.[k]; if (n) { const v = ev(n, ej); if (typeof v === 'string' && v) vals.push(v) } }
    })
    return vals.sort()[0]
  }
  const out: StatsOut = {}
  // the item's own fractional conditions; and those a non-stacking entry of it reads (same item)
  const fr = own.fractional.filter((x) => x.key.startsWith(item + '.'))
  const combos = 1 << fr.length
  for (let c = 0; c < combos; c++) {
    let w = 1
    const st = new Map(own.states)
    fr.forEach((x, b) => { const on = (c >> b) & 1; w *= on ? x.f : 1 - x.f; st.set(x.key, on ? x.hi : x.lo) })
    if (!w) continue
    const env = envFor(ctx, who, recv, st, nonStack(st))
    for (const [stat, n] of Object.entries(sec)) {
      const v = ev(n, env)
      if (typeof v === 'number' && v) out[stat] = ((out[stat] as number | undefined) ?? 0) + v * w
    }
  }
  return out
}

/** Buffs of a GO weapon or set: the holder's own stats and the team buff, with the item's conditions. */
export function goBuffs(item: string, it: Item, name: Text): Buff[] {
  const conds = (it.conds ?? []).map((c) => goCondDef(item, c, name))
  const out: Buff[] = []
  // (a rotation may give the flat DMG addition gcsim took for one hit as "<item>.flatAmount": such additions are worked
  // out as the hit lands, whatever stats the hit itself keeps: Light of Foliar Incision on a late projection)
  if (it.self) out.push({ id: `go.${item}`, label: name, target: 'self', conds, value: (ctx) => {
    const s = evalSection(ctx, ctx.owner, ctx.owner, item, it.self!)
    const amt = ctx.cond(goCondId(item, 'flatAmount'))
    if (typeof amt !== 'number') return s
    const o: Record<string, number> = { ...(s as Record<string, number>) }
    for (const k of Object.keys(o)) if (k.endsWith('dmgInc') && o[k]) o[k] = amt
    return o as typeof s
  } })
  if (it.team) out.push({ id: `go.${item}.team`, label: name, target: 'team', conds: it.self ? [] : conds, value: (ctx) => evalSection(ctx, ctx.owner, ctx.target, item, it.team!) })
  if (!out.length && conds.length) out.push({ id: `go.${item}`, label: name, target: 'self', conds, value: () => ({}) })
  return out
}

const PROC_NAME: Record<string, Text> = {
  dmgAoe: { en: 'proc (AoE)', ru: 'срабатывание (по области)' },
  dmgOnCryoOp: { en: 'proc vs Cryo-affected', ru: 'срабатывание по врагу под Крио' },
}
const PROC: Text = { en: 'proc DMG', ru: 'урон срабатывания' }

/** Damage procs of member ctx.owner's weapon (Aquila, Skyward...): base value (GO's formula with the holder's stats and
 * conditions) and element (null: the holder's). Hand-written weapons have none here. */
export function goProcs(ctx: BuffCtx, names: (item: string) => Text): { id: string; label: Text; base: number; ele: string | null }[] {
  const out: { id: string; label: Text; base: number; ele: string | null }[] = []
  const m = ctx.member(ctx.owner)
  const it = goWeapon(m.weapon.key)
  if (!it?.procs) return out
  const own = condsOf(ctx, ctx.owner, (id) => ctx.cond(id))
  const env = envFor(ctx, ctx.owner, ctx.owner, own.states, () => undefined)
  for (const p of it.procs) {
    const v = ev(p.base, env)
    if (typeof v !== 'number' || !v) continue
    const n = names(m.weapon.key), k = PROC_NAME[p.name] ?? PROC
    out.push({ id: `${m.weapon.key}.${p.name}`, label: { en: `${n.en}: ${k.en}`, ru: `${n.ru}: ${k.ru}` }, base: v, ele: p.ele })
  }
  return out
}
