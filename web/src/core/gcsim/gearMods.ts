// Weapon and set effects per hit from a gcsim run: gcsim lists, on every damage event, the modifiers active on that hit
// ("athousandblazingsuns-buff", "nob-4pc", "scroll-4pc-nightsoul-pyro", "vvhydro"...). Each is matched to the holder's
// weapon or set (key, or gcsim's short names) and to the condition of that item it stands for, so the hit gets the effect
// exactly when gcsim gave it. Stack conditions are set to their maximum when the effect is on (gcsim logs the value, not
// the count).
import type { Conds, TeamCtx } from '../engine/types'
import { goCondId, goSet, goWeapon } from '../gear/goGear'
import { computeTeamStats } from '../engine/aggregate'
import type { Query } from '../presets/gcsim'

const ALIAS: Record<string, string> = {
  nob: 'noblesseoblige', vv: 'viridescentvenerer', troupe: 'goldentroupe', mh: 'marechausseehunter', emblem: 'emblemofseveredfate',
  cw: 'crimsonwitchofflames', tom: 'tenacityofthemillelith', totm: 'tenacityofthemillelith', hod: 'heartofdepth', sr: 'shimenawasreminiscence',
  scroll: 'scrolloftheheroofcindercity', eternalflow: 'tomeoftheeternalflow', millennial: 'freedomsworn', freedom: 'freedomsworn',
  aquila: 'aquilafavonia', mistsplitter: 'mistsplitterreforged', vermillion: 'vermillionhereafter', echoes: 'echoesofanoffering',
  deep: 'finaleofthedeepgalleries', foliar: 'lightoffoliarincision', gd: 'gildeddreams', dm: 'deepwoodmemories', flower: 'flowerofparadiselost',
  pf: 'paleflame', pines: 'songofbrokenpines', shim: 'shimenawasreminiscence', husk: 'huskofopulentdreams', nighttimewhispers: 'nighttimewhispersintheechoingwoods',
  footprint: 'footprintoftherainbow', homa: 'staffofhoma', jadecutter: 'primordialjadecutter', engulfing: 'engulfinglightning', moonglow: 'everlastingmoonglow',
  calamity: 'calamityqueller', khaj: 'keyofkhajnisut', elegy: 'elegyfortheend', symphonist: 'symphonistofscents', polar: 'polarstar',
  starsealed: 'starsealededict', scarletsands: 'staffofthescarletsands', desert: 'desertpavilionchronicle', crimson: 'crimsonwitchofflames', bs: 'blizzardstrayer', ohc: 'oceanhuedclam',
  furnace: 'heartofthefurnace', disenchantment: 'disenchantmentindeepshadow',
  // (gcsim's own short names of the newer and some older items: its modifier keys as its weapon/artifact code adds them;
  // '|' where two items use the same key)
  amos: 'amosbow', thus: 'breezebornerefrain', breezeborne: 'breezebornerefrain', stirring: 'thedaybreakchronicles', heartstrings: 'silvershowerheartstrings',
  rainbow: 'rainbowserpentsrainbow', scion: 'scionoftheblazingsun', twilight: 'fadingtwilight', windblume: 'windblumeode',
  pathfinders: 'angelosheptades', cashflow: 'cashflowsupervision', crane: 'cranesechoingcall', dodoco: 'dodocotales',
  etherlight: 'etherlightspindlelute', jadefall: 'jadefallssplendor', nightweavers: 'nightweaverslookingglass',
  prayer: 'nightweaverslookingglass', new: 'nightweaverslookingglass', oathsworn: 'oathsworneye', lost: 'lostprayertothesacredwinds',
  reliquary: 'reliquaryoftruth', solar: 'solarpearl', sunny: 'sunnymorningsleepin', ttds: 'thrillingtalesofdragonslayers',
  widsith: 'thewidsith', bell: 'thebell', canopy: 'fangofthemountainking', forest: 'forestregalia|sapwoodblade',
  golden: 'forgedbythegoldenmelody', skyrider: 'skyridergreatsword|skyridersword', spine: 'serpentspine', wolf: 'wolfsgravestone',
  unforgivable: 'disasterandremorse', irreparable: 'disasterandremorse', dragonbane: 'dragonsbane', missive: 'missivewindspear',
  stillwood: 'moonpiercer', primordial: 'primordialjadewingedspear', prototype: 'prototypestarglitter', tamayuratei: 'tamayurateinoohanashi',
  alleyflash: 'thealleyflash', blade: 'athameartis', dockhands: 'thedockhandsassistant', haran: 'harangeppakufutsu', ripping: 'harangeppakufutsu',
  harbinger: 'harbingerofdawn', blessing: 'adaycarvedfromrisingwinds', resolve: 'adaycarvedfromrisingwinds', archaic: 'archaicpetra',
  aubade: 'aubadeofmorningstarandmoon', bloodstained: 'bloodstainedchivalry', bolide: 'retracingbolide', maiden: 'maidenbeloved',
  skys: 'nightoftheskysunveiling', silken: 'silkenmoonsserenade', nd: 'nymphsdream', sodp: 'songofdayspast', ts: 'thundersoother',
  verm: 'vermillionhereafter', vg: 'vourukashasglow',
}
/** keys whose first word two items share: the longer prefix decides */
// (Golden Majesty: one gcsim modifier for Summit Shaper, Vortex Vanquisher and Memory of Dust, weapons/common/goldenmajesty.go)
const PREFIX: [string, string][] = [['gleaming-moon-intent', 'nightoftheskysunveiling'], ['gleaming-moon-devotion', 'silkenmoonsserenade'], ['golden-majesty', 'summitshaper|vortexvanquisher|memoryofdust']]
const STACK_COUNTER: Record<string, string> = { HuskOfOpulentDreams: 'HK', CalamityQueller: 'CQ' }
const MILLENNIAL = ['FreedomSworn', 'SongOfBrokenPines', 'ElegyForTheEnd']
const ELEMENTS = ['pyro', 'hydro', 'cryo', 'electro', 'anemo', 'geo', 'dendro']
export const STAT_OF: Record<string, string[]> = {
  'atk%': ['atk_'], 'hp%': ['hp_'], 'def%': ['def_'], atk: ['atk', 'atk_total'], hp: ['hp'], def: ['def'], em: ['eleMas', 'eleMas_total'], er: ['enerRech_'],
  cr: ['critRate_'], cd: ['critDMG_'], heal: ['heal_'], 'phys%': ['physical_dmg_'], 'atkspd%': ['atkSPD_'],
  ...Object.fromEntries(ELEMENTS.map((e) => [`${e}%`, [`${e}_dmg_`]])),
}

interface Item { key: string; owner: number; conds: { id: string; states: string[]; team?: boolean; trigger?: string; dur?: number }[] }

/** the weapon/set items of the team that have conditions */
export function teamItems(team: TeamCtx): Item[] {
  const out: Item[] = []
  team.members.forEach((m, i) => {
    const w = goWeapon(m.weapon.key)
    if (w?.conds?.length) out.push({ key: m.weapon.key, owner: i, conds: w.conds })
    for (const [k, n] of Object.entries(m.artifacts.sets)) { const s = goSet(k); if (s?.conds?.length && n >= 2) out.push({ key: k, owner: i, conds: s.conds }) }
  })
  return out
}

/** item a gcsim modifier key belongs to, or undefined */
const TRIGGER: Record<string, RegExp> = { skill: /^skill/, burst: /^burst/, skillOrBurst: /^(skill|burst)/ }

/** The copy of the item a gcsim modifier comes from (gcsim names the item, not its holder). Two members with the same
 * item: a team effect triggered by an action (Noblesse after a Burst) is the copy whose holder did that action last,
 * within its duration; any other effect is the hitter's own copy (Chasca's and Mavuika's Obsidian Codex). */
function itemOf(mod: string, items: Item[], q?: Query): Item | undefined {
  const m = mod.toLowerCase()
  const head = m.split(/[-_ %]/)[0]
  const named = PREFIX.find(([p]) => m.startsWith(p))?.[1] ?? ALIAS[head] ?? (head.startsWith('vv') ? 'viridescentvenerer' : head)
  let found = items.filter((it) => named.split('|').includes(it.key.toLowerCase()))
  // (the Millennial Movement ATK bonus has one name in gcsim for Freedom-Sworn, Song of Broken Pines and Elegy for the End)
  if (head === 'millennial') found = items.filter((it) => MILLENNIAL.includes(it.key))
  if (!found.length) found = items.filter((it) => m.replace(/[^a-z]/g, '').startsWith(it.key.toLowerCase()))
  if (found.length < 2 || !q) return found[0]
  const teamTrig = condsFor(mod, found[0]).find((c) => c.team && c.trigger && TRIGGER[c.trigger])
  if (teamTrig && q.sinceAction) {
    const by = found.map((it) => ({ it, s: q.sinceAction!(it.owner, TRIGGER[teamTrig.trigger!]) })).filter((x) => x.s !== undefined && x.s <= (teamTrig.dur ?? Infinity) + 0.5)
    if (by.length) return by.sort((a, b) => a.s! - b.s!)[0].it
  }
  // Scroll of the Hero of Cinder City on two holders: this engine's values tie the 12% of a reaction to its holder's own
  // element as well (the holder reacted), so the copy is the one whose holder's element gcsim lists that part for (the 12%, or Nightsoul's 28%)
  if (found[0].key === 'ScrollOfTheHeroOfCinderCity' && q.hit?.mods && q.eleOf) {
    const part = /nightsoul/.test(m) ? 'scroll-4pc-nightsoul-' : 'scroll-4pc-'
    const own = found.filter((it) => q.hit!.mods!.includes(`${part}${q.eleOf!(it.owner)}`))
    if (own.length) return own.find((it) => it.owner === q.hitter) ?? own[0]
  }
  return found.find((it) => it.owner === q.hitter) ?? found[0]
}

const TRIGGER_WORDS = new Set(['skill', 'burst', 'normal', 'charged', 'plunge'])

/** conditions of `it` a modifier stands for: those naming its piece count, element or trigger, else all of them */
function condsFor(mod: string, it: Item): Item['conds'] {
  const m = mod.toLowerCase()
  const pc = m.match(/(\d)pc/)?.[1]
  const ele = ELEMENTS.find((e) => m.includes(e))
  let cs = it.conds
  if (pc) { const f = cs.filter((c) => c.id.toLowerCase().includes(pc) || c.id.toLowerCase().startsWith('set' + pc)); if (f.length) cs = f }
  if (ele) { const f = cs.filter((c) => c.id.toLowerCase().includes(ele)); if (f.length) cs = f }
  // a name ending in what set it off (beacon-of-the-reed-sea-skill): the conditions named after that, not the item's
  // other one with the same value (Beacon's ATK after taking DMG, which gcsim never sets off without enemy attacks)
  const tail = m.split(/[-_ ]/).at(-1)
  if (tail && TRIGGER_WORDS.has(tail)) { const f = cs.filter((c) => c.id.toLowerCase().includes(tail)); if (f.length) cs = f }
  if (/nightsoul/.test(m)) { const f = cs.filter((c) => /nightsoul/i.test(c.id)); if (f.length) cs = f }
  else if (it.key === 'ScrollOfTheHeroOfCinderCity') cs = cs.filter((c) => !/nightsoul/i.test(c.id))
  return cs
}

/** gear conditions a Lunar reaction's part reads off its holder's gcsim status (the bonus is a timed modifier of the
 * holder: gcsim bloodsoakedruins.go, fracturedhalo.go) */
const PART_STATUS: Record<string, Record<string, string>> = {
  BloodsoakedRuins: { afterBurst: 'bloodsoakedruins-lc', afterLc: 'bloodsoakedruins-cd' },
  FracturedHalo: { afterShield: 'fracturedhalo-lc-buff' },
}

/** A timeline `timed` part: every gear condition of the team, on for this hit when gcsim had its modifier on it. */
export function gearTimed(team: TeamCtx): (q: Query) => Conds {
  const items = teamItems(team)
  // a stack condition's count: gcsim logs the effect's value, so compare it with the value this item gives with only
  // that condition at full stacks; a modifier counts for the condition whose multiple it is
  const top = new Map<string, number>()
  const stackConds = items.flatMap((it) => it.conds.filter((c) => c.states.length > 1 && c.states.every((st, i) => st === String(i + 1))).map((c) => ({ it, c })))
  for (const { it, c } of stackConds) {
    const conds: Conds = { ...team.conds }
    for (const x of items) for (const d of x.conds) conds[`${team.members[x.owner].key}.${goCondId(x.key, d.id)}`] = false
    conds[`${team.members[it.owner].key}.${goCondId(it.key, c.id)}`] = c.states.length
    const base: Conds = { ...conds, [`${team.members[it.owner].key}.${goCondId(it.key, c.id)}`]: 0 }
    const val = (cs: Conds) => {
      const ts = computeTeamStats({ ...team, conds: cs })
      const out: Record<string, number> = {}
      for (const list of ts.applied) for (const a of list) if (a.owner === it.owner && (a.id === `go.${it.key}` || a.id === `go.${it.key}.team`)) for (const [k, v] of Object.entries(a.stats)) out[k] = Math.max(out[k] ?? 0, Math.abs(Number(v)) || 0)
      return out
    }
    const on = val(conds), off = val(base)
    // the stat this condition alone adds at full stacks
    const d = Math.max(0, ...Object.keys(on).map((k) => on[k] - (off[k] ?? 0)))
    if (d > 0) top.set(`${it.key}|${it.owner}|${c.id}`, d)
  }
  const countOf = (it: Item, c: Item['conds'][number], mod: string, q: Query): number | undefined => {
    const max = c.states.length
    const t = top.get(`${it.key}|${it.owner}|${c.id}`)
    const seen = Object.entries(q.hit?.modStats?.[mod] ?? {}).filter(([k]) => k !== 'expiry_frame').map(([, v]) => Math.abs(v))
    if (!t || !seen.length) return it.conds.length === 1 ? max : undefined
    for (const v of seen) {
      const n = Math.round(max * v / t)
      if (n >= 1 && n <= max && Math.abs(n * t / max - v) <= 0.02 * t) return n
    }
    return undefined
  }
  // An item with several conditions (Golden Troupe's set and off-field parts, Blizzard Strayer's Cryo and Frozen,
  // Homa's two ATK parts): every combination of them, with the values this engine gives for it. A modifier gcsim
  // logs with its values takes the smallest combination that gives all of them.
  type Combo = { set: Record<string, number | boolean | string>; vals: [string, number][]; size: number }
  // (per on-field character: an item's values can depend on it, as Golden Troupe's and Symphonist's off-field parts)
  const keyOf = (it: Item, id: string) => `${team.members[it.owner].key}.${goCondId(it.key, id)}`
  const byActive = new Map<number, Map<Item, Combo[]>>()
  const combosAt = (active: number): Map<Item, Combo[]> => {
    const hit = byActive.get(active)
    if (hit) return hit
    const combos = new Map<Item, Combo[]>()
    for (const it of items) {
      // toggles on/off, stacks 0..max, choices (Blizzard Strayer's Cryo / Frozen) off or each state
      const opts: (boolean | number | string)[][] = it.conds.map((c) => (c.states.length === 1 ? [false, true] : c.states.every((st, i) => st === String(i + 1)) ? Array.from({ length: c.states.length + 1 }, (_, i) => i) : [false, ...c.states]))
      if (!it.conds.length || opts.reduce((a, o) => a * o.length, 1) > 64) continue
      const base: Conds = { ...team.conds }
      for (const x of items) for (const d of x.conds) base[keyOf(x, d.id)] = false
      const list: { set: Record<string, number | boolean | string>; vals: [string, number][]; size: number }[] = []
      const walk = (i: number, set: Record<string, number | boolean | string>) => {
        if (i === it.conds.length) {
          const cs: Conds = { ...base }
          for (const [id, v] of Object.entries(set)) cs[keyOf(it, id)] = v
          const ts = computeTeamStats({ ...team, active, conds: cs })
          const vals: [string, number][] = []
          for (const l of ts.applied) for (const a of l) if (a.owner === it.owner && (a.id === `go.${it.key}` || a.id === `go.${it.key}.team`)) for (const [k, v] of Object.entries(a.stats)) { const x = Math.abs(Number(v)) || 0; if (x && !vals.some(([k2, y]) => k2 === k && Math.abs(y - x) <= 1e-6)) vals.push([k, x]) }
          list.push({ set: { ...set }, vals, size: Object.entries(set).reduce((a, [id, v]) => a + (v === true || typeof v === 'string' ? 1 : typeof v === 'number' ? v / it.conds.find((c) => c.id === id)!.states.length : 0), 0) })
          return
        }
        for (const v of opts[i]!) walk(i + 1, { ...set, [it.conds[i].id]: v })
      }
      walk(0, {})
      combos.set(it, list.sort((a, b) => a.size - b.size))
    }
    byActive.set(active, combos)
    return combos
  }
  const combos = combosAt(team.active)
  const flatOnly = new Set<string>()
  for (const [it, list] of combos) {
    const base = list.find((c) => c.size === 0)
    for (const c of it.conds) {
      const full = list.filter((x) => Object.entries(x.set).every(([id, v]) => (id === c.id) === !!v)).at(-1)
      const added = full?.vals.filter(([k, v]) => !base?.vals.some(([k2, v2]) => k2 === k && Math.abs(v2 - v) < 1e-9)) ?? []
      if (added.length && added.every(([k]) => k.endsWith('dmgInc'))) flatOnly.add(keyOf(it, c.id))
    }
  }
  /** the item's conditions for one modifier from the values gcsim logged with it: the smallest combinations giving
   * all of them (several equally small ones together: Finale of the Deep Galleries' Normal and Burst parts log the
   * same 60%), 'none' when gcsim logged it with no value, undefined when nothing fits */
  const comboFor = (it: Item, mod: string, q: Query): Record<string, number | boolean | string> | 'none' | undefined => {
    const rec = q.hit?.modStats?.[mod]
    if (!rec) return undefined
    // (the on-field character an item's value depends on: as the hit lands, else as its stats were taken)
    const actives = [...new Set([q.hit?.a ?? q.active ?? team.active, q.active ?? team.active])]
    let res: Record<string, number | boolean | string> | 'none' | undefined
    for (const act of actives) { res = comboAt(it, mod, rec, act); if (res) break }
    return res
  }
  const comboAt = (it: Item, mod: string, rec: Record<string, number>, active: number): Record<string, number | boolean | string> | 'none' | undefined => {
    const list = combosAt(active).get(it)
    if (!list) return undefined
    const seen = Object.entries(rec).filter(([k, v]) => k !== 'expiry_frame' && Math.abs(v) > 0).map(([k, v]) => [k, Math.abs(v)] as [string, number])
    if (!seen.length) {
      // gcsim logs no value for flat-damage additions (Light of Foliar Incision, Everlasting Moonglow): conditions whose
      // only effect here is a flat DMG increase are on; for any other an empty modifier adds nothing (Polar Star at 0)
      const base = list.find((c) => c.size === 0)
      const flat: Record<string, number | boolean | string> = {}
      for (const c of condsFor(mod, it)) {
        const full = list.filter((x) => Object.entries(x.set).every(([id, v]) => (id === c.id) === !!v)).at(-1)
        const added = full?.vals.filter(([k, v]) => !base?.vals.some(([k2, v2]) => k2 === k && Math.abs(v2 - v) < 1e-9)) ?? []
        if (full && added.length && added.every(([k]) => k.endsWith('dmgInc'))) flat[c.id] = full.set[c.id]
      }
      return Object.keys(flat).length ? flat : 'none'
    }
    const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-4, 0.02 * b)
    // gcsim's stat names against this engine's (dmg% is any DMG bonus; flat ATK may be total-stage ATK here)
    // (a reaction bonus's amount, 'amt', is a reaction DMG bonus: Stellar-Conduct's, a Lunar reaction's)
    const same = (g: string, k: string) => (STAT_OF[g] ? STAT_OF[g].includes(k) : g === 'dmg%' ? k.endsWith('dmg_') : g === 'amt' ? /^(stellar|lunar)\w*_dmg_$/.test(k) : false)
    // only among the conditions the modifier's name allows (vvhydro: the Hydro swirl one)
    const allowed = new Set(condsFor(mod, it).map((c) => c.id))
    // (gcsim logs a set's 4-piece apart from its 2-piece, this engine's values add them where they raise the same stat:
    // Crimson Witch's stacks on its 15% Pyro, Vermillion Hereafter's 8% and stacks on its 18% ATK; the 4-piece modifier
    // is then this engine's value less the 2-piece's, which is the combination with nothing on)
    const two = /4pc/i.test(mod) ? list.find((c) => c.size === 0)?.vals ?? [] : []
    const less = (k: string, x: number) => x - (two.find(([k2]) => k2 === k)?.[1] ?? 0)
    const fit = list.filter((c) => Object.entries(c.set).every(([id, v]) => allowed.has(id) || !v) && seen.every(([g, v]) => c.vals.some(([k, x]) => same(g, k) && near(v, less(k, x)))))
    if (!fit.length) {
      // a value that depends on a stat someone else's effect moves (Homa's share of a Max HP that Yelan's C4 stacks
      // raise) is a little off every combination counted with the team's defaults: the clearly nearest one
      const dist = (c: Combo) => Math.max(...seen.map(([g, v]) => Math.min(Infinity, ...c.vals.filter(([k]) => same(g, k)).map(([k, x]) => Math.abs(v - less(k, x)) / Math.max(less(k, x), 1e-9)))))
      const ranked = list.filter((c) => Object.entries(c.set).every(([id, v]) => allowed.has(id) || !v)).map((c) => ({ c, d: dist(c) })).sort((p, q) => p.d - q.d)
      if (!ranked.length || ranked[0].d > 0.15 || (ranked[1] && ranked[1].d < 2 * ranked[0].d)) return undefined
      fit.push(ranked[0].c)
    }
    const out: Record<string, number | boolean | string> = {}
    for (const c of fit.filter((x) => x.size === fit[0].size)) for (const [id, v] of Object.entries(c.set)) if (v && !out[id]) out[id] = v
    return out
  }

  // items some hit's modifiers have set a condition of: the only ones a reaction borrows from its owner's hit (an effect
  // on reactions alone, as Flower of Paradise Lost's stacks, never shows among a hit's modifiers; a set's RES shred
  // shows only on hits of its element, which the reaction's may not be, and is read off the enemy instead)
  const shown = new Set<Item>()
  // the states each holder's own hits had for its items (frame, condition states): another member's hit while the
  // effect is still up on the holder takes the latest of them (Summit Shaper's stacks on Valeriy, read by his Offensive
  // Directive on Mitya's hits)
  // (timed: every modifier of the item on that hit had an end, so that none up means the effect is over)
  const ownStates = new Map<Item, { f: number; conds: Conds; timed: boolean; mods: string[] }[]>()
  return (q0) => {
    const out: Conds = {}
    const trans = !q0.hit
    // effects on the enemy that a reaction meets (4-piece Viridescent Venerer, Deepwood Memories): gcsim keeps them as
    // statuses of the enemy, up from the frame after the hit that set them
    const enemy: Conds = {}
    // (a Lunar reaction's or a Stellar Swirl's part meets them too: its hit lists no modifiers of its own, and without
    // these its RES shred would keep the default, Viridescent Venerer's on for every element)
    const part = !!q0.hit?.reactionPart
    if (trans || part) for (const it of items) {
      if (it.key === 'ViridescentVenerer') for (const e of ELEMENTS) for (const c of it.conds) if (c.id.toLowerCase().includes(e)) enemy[keyOf(it, c.id)] = q0.up(`vv${e}`)
      if (it.key === 'DeepwoodMemories') for (const c of it.conds) enemy[keyOf(it, c.id)] = q0.up('dm-4pc')
      // (a part has no modifier list: gear whose Lunar bonus is a timed effect of its holder reads gcsim's status of it,
      // for the holder's own part or, as Fractured Halo's Electrifying Edict, everyone's)
      if (part) for (const [id, st] of Object.entries(PART_STATUS[it.key] ?? {})) if (it.conds.some((c) => c.id === id)) enemy[keyOf(it, id)] = q0.up(st, it.owner)
      if (part) continue
      // Flower of Paradise Lost: its stacks act on reactions only (no hit lists them); gcsim logs each one gained, and
      // they last while its 10s effect does
      if (it.key === 'FlowerOfParadiseLost' && it.owner === q0.hitter) {
        const n = q0.counter('FP', it.owner), c = it.conds.find((x) => /stack/i.test(x.id))
        if (n !== undefined && c) enemy[keyOf(it, c.id)] = q0.up('flower-4pc-buff', it.owner) ? n : 0
      }
    }
    const q = trans && q0.borrow ? { ...q0, hit: q0.borrow } : q0
    if (!q.hit?.mods) return enemy
    // (conditions that only add flat DMG, which gcsim adds without a modifier: their default uptime stays)
    for (const it of items) for (const c of it.conds) if (!flatOnly.has(keyOf(it, c.id))) out[keyOf(it, c.id)] = false
    // a stack effect gcsim keeps as one modifier per stack ("whitelake-frostfeather-atk-1", "-2", "-3", each with one
    // stack's value): those modifiers add up
    const group = (mod: string) => mod.replace(/-\d+$/, '')
    const perStack = (mod: string) => /-\d+$/.test(mod) && q.hit!.mods!.filter((x) => /-\d+$/.test(x) && group(x) === group(mod)).length > 1
    // (reaction bonuses, as Heart of the Furnace's 4-piece Stellar DMG for the party, are logged apart from the stat
    // modifiers: each one's amount is on the hit's modStats beside 'react-bonus')
    const reactMods = q.hit.modStats?.['react-bonus'] ? Object.keys(q.hit.modStats).filter((k) => k !== 'react-bonus' && !q.hit!.mods!.includes(k) && typeof q.hit!.modStats![k].amt === 'number') : []
    for (const mod of [...q.hit.mods, ...reactMods]) {
      const it = itemOf(mod, items, q)
      if (!it) continue
      const combo = comboFor(it, mod, q)
      if (combo === 'none') continue
      // (a reaction bonus no combination gives is the item's own unconditional one, as Crimson Witch's +15% to Melt and
      // Vaporize: its amount is no stack count)
      if (!combo && reactMods.includes(mod)) continue
      if (combo) {
        for (const [id, v] of Object.entries(combo)) {
          const k = keyOf(it, id)
          const had = typeof out[k] === 'number' ? (out[k] as number) : 0
          if (v === true || typeof v === 'string') out[k] = v
          else if (typeof v === 'number' && v > 0) out[k] = perStack(mod) ? Math.min(it.conds.find((c) => c.id === id)?.states.length ?? Infinity, had + v) : Math.max(had, v)
        }
        continue
      }
      for (const c of condsFor(mod, it)) {
        const k = `${team.members[it.owner].key}.${goCondId(it.key, c.id)}`
        // several of the item's modifiers may stand for one stack condition (Tome's HP% and its DMG bonus): the most
        if (c.states.length === 1) { out[k] = true; continue }
        const n = countOf(it, c, mod, q)
        if (n !== undefined) out[k] = Math.max(typeof out[k] === 'number' ? (out[k] as number) : 0, n)
      }
    }
    if (!trans) for (const it of items) {
      const mods = it.owner === q.hitter ? q.hit.mods.filter((m) => itemOf(m, [it]) === it) : []
      if (!mods.length) continue
      const list = ownStates.get(it) ?? []
      const timed = mods.every((m) => (q.hit!.modStats?.[m]?.expiry_frame ?? -1) >= 0)
      if (!list.some((x) => x.f === q.f)) list.push({ f: q.f, conds: Object.fromEntries(it.conds.map((c) => [keyOf(it, c.id), out[keyOf(it, c.id)] ?? false])), timed, mods })
      ownStates.set(it, list.sort((a, b) => a.f - b.f))
    }
    // Night of the Sky's Unveiling: its Gleaming Moon: Intent CRIT Rate is this engine's own toggle (gear/index.ts
    // nsuIntent), which a rotation otherwise works out from its Lunar reactions: on the holder's own hit, as gcsim lists it
    if (!trans) for (const it of items) if (it.key === 'NightOfTheSkysUnveiling' && it.owner === q.hitter && (team.members[it.owner].artifacts.sets.NightOfTheSkysUnveiling ?? 0) >= 4) out[`${team.members[it.owner].key}.nsuIntent`] = q.hit.mods.includes('gleaming-moon-intent-cr')
    // Golden Troupe: gcsim logs the 4-piece Skill bonus on its own (25%, 50% once off field for 2s), this engine's
    // values add the 2-piece too, so the combinations above never fit it
    const gt = q.hit.modStats?.['troupe-4pc']?.['dmg%']
    if (typeof gt === 'number') { const it = items.find((x) => x.key === 'GoldenTroupe' && x.owner === q.hitter); if (it) out[keyOf(it, 'set4')] = gt > 0.3 }
    // Staff of the Scarlet Sands: the Skill stacks' ATK comes from the wielder's EM at the hit, which a stack count
    // read off a fixed top value misses; the ratio to the passive's own ATK (52% against 28% of EM a stack) gives it
    const ss = q.hit.modStats?.['scarletsands']?.atk, sk = q.hit.modStats?.['scarletsands-skill']?.atk
    if (typeof ss === 'number' && ss > 0) {
      const it = items.find((x) => x.key === 'StaffOfTheScarletSands' && x.owner === q.hitter)
      const c = it?.conds.find((x) => x.states.length > 1)
      if (it && c) out[keyOf(it, c.id)] = typeof sk === 'number' ? Math.min(c.states.length, Math.round((sk / ss) * 52 / 28)) : 0
    }
    // Tulaytullah's Remembrance: one stack count in gcsim (one a second, two a Normal hit, ten at most), two conditions
    // here with too many combinations to try: the logged Normal DMG bonus gives the stacks (none logged: none yet)
    if (q.hit.mods.includes('tulaytullahsremembrance-na-dmg')) {
      const it = items.find((x) => x.key === 'TulaytullahsRemembrance' && x.owner === q.hitter)
      const time = it?.conds.find((x) => /time/i.test(x.id)), hit = it?.conds.find((x) => /hit/i.test(x.id))
      if (it && time && hit) {
        const per = 0.036 + 0.012 * (team.members[it.owner].weapon?.refinement ?? 1)
        const n = Math.round((q.hit.modStats?.['tulaytullahsremembrance-na-dmg']?.['dmg%'] ?? 0) / per)
        const t = Math.min(n, time.states.length)
        out[keyOf(it, time.id)] = t; out[keyOf(it, hit.id)] = Math.min(hit.states.length, Math.ceil((n - t) / 2))
      }
    }
    // Another character's own timed effect never shows among this hit's modifiers, yet its holder's stats may feed the
    // hit (Yun Jin's DEF with Footprint of the Rainbow up, for her Burst's bonus to Yoimiya's attacks): on while gcsim
    // has that effect up on its holder. Stack counts are not known this way and keep their default.
    let hitterUp: string[] | undefined
    for (const it of items) {
      if (it.owner === q.hitter) continue
      const up = q.timedOn(it.owner).filter((k) => itemOf(k, [it]) === it)
      const last = ownStates.get(it)?.filter((x) => x.f <= q.f).at(-1)
      // (what this hit's own modifiers show stays: a party effect of the item that reached the hitter)
      const shownHere = (c: Item['conds'][number]) => { const v = out[keyOf(it, c.id)]; return v === true || (typeof v === 'number' && v > 0) || (typeof v === 'string' && v !== '') }
      if (last && up.length && it.conds.length > 1) {
        for (const c of it.conds) if (!c.team && !shownHere(c)) out[keyOf(it, c.id)] = last.conds[keyOf(it, c.id)]
        continue
      }
      // (and an effect of the holder's that only ever showed with an end, none of it up now: over, its stacks at 0)
      if (last?.timed && !up.length) {
        for (const c of it.conds) if (!c.team && !shownHere(c)) out[keyOf(it, c.id)] = c.states.length === 1 ? false : 0
        continue
      }
      for (const c of it.conds) {
        const k = keyOf(it, c.id)
        // (a party effect's condition also gates its holder's own part, as Heart of the Furnace's 4-piece ATK for its
        // holder beside the party's Stellar DMG, which applies once whoever holds it: where another copy's party part is
        // on for this hit, this copy's is on too while the modifier of its own part, as the holder's last own hit listed
        // it, is still up on the holder and not on the hitter)
        if (c.team) {
          if (c.states.length === 1 && items.some((o) => o !== it && o.key === it.key && out[keyOf(o, c.id)] === true)
            && last?.mods.some((m) => up.includes(m) && condsFor(m, it).includes(c) && !(hitterUp ??= q.timedOn(q.hitter)).includes(m))) out[k] = true
          continue
        }
        if (c.states.length === 1) { if (up.some((m) => condsFor(m, it).includes(c))) out[k] = true }
        else if (out[k] === false) delete out[k]
      }
    }
    // A hit read for the moment it lands (the EM of a Spread or Aggravate on a hit whose stats were taken earlier): the
    // hitter's own timed effects as gcsim has them up by then, the one this very hit set off included (Gilded Dreams)
    if (q.hit?.liveRead) for (const it of items) {
      if (it.owner !== q.hitter) continue
      const up = q.timedOn(it.owner, true).filter((k) => itemOf(k, [it]) === it)
      for (const c of it.conds) if (c.states.length === 1) out[keyOf(it, c.id)] = up.some((m) => condsFor(m, it).includes(c))
    }
    // (and a party effect of someone else's item that reached the hitter after this hit's stats were taken: Instructor's
    // EM from the reaction that set this very hit off)
    if (q.hit?.liveRead) for (const it of items) {
      if (it.owner === q.hitter) continue
      const up = q.timedOn(q.hitter, true).filter((k) => itemOf(k, [it]) === it)
      for (const c of it.conds) if (c.team && c.states.length === 1 && up.some((m) => condsFor(m, it).includes(c))) out[keyOf(it, c.id)] = true
    }
    // Light of Foliar Incision: the flat DMG on the hits gcsim added it to (the first Normal hit only starts the effect,
    // which then ends after 28 hits or 12s)
    if (!trans) for (const it of items) if (it.key === 'LightOfFoliarIncision' && it.owner === q.hitter && it.conds[0]) out[keyOf(it, it.conds[0].id)] = q.hit!.mods!.includes('foliar-proc')
    const foliar = q.hit.modStats?.['foliar-proc']?.flat
    if (!trans && typeof foliar === 'number') for (const it of items) if (it.key === 'LightOfFoliarIncision' && it.owner === q.hitter) out[keyOf(it, 'flatAmount')] = foliar
    // Stacks gcsim logs as they come and go, for an item whose holder's stats may feed another's hit (Husk of Opulent
    // Dreams' DEF for Yun Jin's Burst, Calamity Queller's ATK for Shenhe's quills)
    for (const it of items) {
      const key = STACK_COUNTER[it.key]
      if (!key || it.owner === q.hitter) continue
      const n = q.counter(key, it.owner), c = it.conds.find((x) => /stack/i.test(x.id))
      if (n !== undefined && c) out[keyOf(it, c.id)] = c.states.length > 1 ? n : n >= 4
    }
    if (trans) {
      // (only the owner's own gear: a team effect from another's item is listed on the borrowed hit as of the moment that
      // hit's stats were taken, which for a summon's hit may be long before; it keeps its default)
      const keep = new Set(items.filter((it) => it.owner === q.hitter && shown.has(it)).flatMap((it) => it.conds.map((c) => keyOf(it, c.id))))
      for (const k of Object.keys(out)) if (!keep.has(k)) delete out[k]
      // a team effect of another's item (Elegy for the End's EM, Noblesse): on while gcsim has it up on the reaction's owner
      const mine = q0.timedOn(q0.hitter, false, true)
      for (const it of items) {
        if (it.owner === q0.hitter || !shown.has(it)) continue
        const up = mine.filter((k) => itemOf(k, [it]) === it)
        for (const c of it.conds) if (c.team && c.states.length === 1) out[keyOf(it, c.id)] = up.some((m) => condsFor(m, it).includes(c))
      }
      Object.assign(out, enemy)
    } else {
      for (const it of items) if (it.conds.some((c) => out[keyOf(it, c.id)])) shown.add(it)
      if (part) Object.assign(out, enemy)
    }
    return out
  }
}

/** Character effects a rotation fixes at a moment that gcsim logs with their value: Nahida's A1 (EM at Burst cast),
 *  Rosaria's A4 (Crit Rate at Burst cast), Alhaitham's A4 (DMG bonus as the hit lands). */
export function charTimed(team: TeamCtx): (q: Query) => Conds {
  const nahida = team.members.findIndex((m) => m.key === 'Nahida')
  const rosaria = team.members.findIndex((m) => m.key === 'Rosaria')
  const xianyun = team.members.findIndex((m) => m.key === 'Xianyun')
  const iansan = team.members.findIndex((m) => m.key === 'Iansan')
  const nicole = team.members.findIndex((m) => m.key === 'Nicole')
  const illuga = team.members.findIndex((m) => m.key === 'Illuga')
  const dmc = team.members.findIndex((m) => m.key === 'TravelerDendro')
  return (q0) => {
    const out: Conds = {}
    // (a reaction borrows its owner's hit next to it only while that hit was made by the same on-field character)
    const q = !q0.hit && q0.borrow && q0.borrow.a === q0.active ? { ...q0, hit: q0.borrow } : q0
    const em = nahida >= 0 ? q.hit?.modStats?.['nahida-a1']?.em ?? q.counter('nahida-a1-em', 0) : undefined
    if (typeof em === 'number') out['Nahida.a1EmAmount'] = em
    // Rosaria's A4: 15% of her Crit Rate as it was when the Burst was cast (her A1's 12% included if it was up)
    const cr = rosaria >= 0 ? q.hit?.modStats?.['rosaria-a4']?.cr : undefined
    if (typeof cr === 'number') out['Rosaria.a4Amount'] = cr
    // Alhaitham's A4: DMG bonus from his EM as the hit lands (gcsim logs it with the hit)
    const a4 = q.hit?.modStats?.['alhaitham-a4']?.['dmg%']
    if (typeof a4 === 'number' && team.members[q.hitter]?.key === 'Alhaitham') out['Alhaitham.a4Amount'] = a4
    // Dendro Traveler's A4 likewise (DMG bonus from the EM as the hit lands)
    const dmcA4 = q.hit?.modStats?.['dmc-a4']?.['dmg%']
    if (typeof dmcA4 === 'number' && team.members[q.hitter]?.key === 'TravelerDendro') out['TravelerDendro.a4Amount'] = dmcA4
    // and C6's bonus for the element the Lamp took in, there once a Lotuslight Transfiguration happened (a new Lamp
    // starts without one)
    const c6 = dmc >= 0 ? q.hit?.modStats?.['dmc-c6'] : undefined
    if (c6) out['TravelerDendro.c6Transfig'] = c6['hydro%'] ? 1 : c6['electro%'] ? 2 : c6['pyro%'] ? 3 : 0
    const tig = q.hit?.modStats?.['tighnari-a4']?.['dmg%']
    if (typeof tig === 'number' && team.members[q.hitter]?.key === 'Tighnari') out['Tighnari.a4Amount'] = tig
    // Shenhe's quill: its amount is her ATK as the hit lands, while a snapshotting hit keeps the stats of its cast (her
    // own Burst ticks, Kazuha's Burst DoT): the amount gcsim logged with the hit
    const quill = q.hit?.modStats?.['shenhe-quill']?.flat
    if (typeof quill === 'number' && team.members.some((m) => m.key === 'Shenhe')) out['Shenhe.quillAmount'] = quill
    // Xianyun: A1's Crit Rate for plunges by its stacks (4/6/8/10%, logged with the hit) and A4's flat DMG for the
    // plunge that took a Starwicker stack (gcsim logs the amount; its marker status lasts one frame after the hit)
    if (xianyun >= 0 && q.hit?.mods) {
      const cr = q.hit.modStats?.['xianyun-a1-buff']?.cr ?? 0
      out['Xianyun.a1Stacks'] = cr > 0 ? Math.max(1, Math.min(4, Math.round(cr / 0.02) - 1)) : 0
      const sw = q.hit.modStats?.['xianyun-a4']?.flat
      out['Xianyun.a4HasStacks'] = typeof sw === 'number'
      if (typeof sw === 'number') out['Xianyun.a4Amount'] = sw
    }
    // Iansan's Burst: the ATK the on-field character has from it, by her Nightsoul points of the moment (gcsim lists
    // the amount with the hit; none listed, no bonus: the Burst is over or the hitter was off the field)
    if (iansan >= 0 && q.hit?.mods) {
      const atk = q.hit.modStats?.['iansan-burst-buff']?.atk ?? 0
      out['Iansan.burstNs'] = atk > 0 ? 42 : 0
      if (atk > 0) out['Iansan.burstAtk'] = atk
    }
    // Nicole's Grace of Kenosis: the ATK taken from her own as the Skill was cast (gcsim lists the amount with the hit)
    if (nicole >= 0 && q.hit?.mods) {
      const atk = q.hit.modStats?.['grace-of-kenosis']?.atk ?? 0
      out['Nicole.skillGraceActive'] = atk > 0
      if (atk > 0) out['Nicole.graceAmount'] = atk
    }
    // Illuga's Nightingale's Song: the hits that took a stack, with the amount from his EM as the hit landed
    if (illuga >= 0 && q.hit?.mods) {
      const amt = q.hit.modStats?.['illuga-song']?.flat
      out['Illuga.burstSong'] = typeof amt === 'number'
      if (typeof amt === 'number') out['Illuga.songAmount'] = amt
    }
    // Ascendant Gleam: the amount gcsim had for this Lunar hit (none: no non-Moonsign character's Skill or Burst in the last 20s)
    if (q.hit) { const gleam = q.hit.modStats?.['ascendant-gleam']?.amt ?? 0; out['team.gleam'] = gleam > 0; out['team.gleamAmount'] = gleam }
    // Furina's Salon Members: the members above 50% HP are counted as the attack is sent off (gcsim's drain logs), not
    // as it lands, when its own drain may have taken one of them below the line
    const salon = q.hit?.modStats?.['furina-salon']?.n
    if (typeof salon === 'number' && team.members[q.hitter]?.key === 'Furina') out['Furina.skillHpConsumeStacks'] = salon
    return out
  }
}
