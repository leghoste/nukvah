// Rotation presets built from gcsim sample logs (gcsim.app → Sample → Generate; exported as fixtures/gcsim-<name>.json).
// Every gcsim hit becomes a rotation event with the same time, on-field character and amplifying reaction, and with the
// conditions gcsim's log shows at that moment (statuses, Fanfare, HP, Burst timers) mapped to this engine's conditions.
// The same events, evaluated by this engine, reproduce gcsim's rotation total (verify/gcsimTimeline.test.ts).
import { buffCtx, computeTeamStats, HELD, type TeamStats } from '../engine/aggregate'
import type { AmpOrCatalyze, Transformative } from '../engine/damage'
import { getCharacter, getKit } from '../engine/registry'
import type { FlatEvent, HitEvent, ReactionEvent, Rotation, RotationEvent, TransEvent } from '../engine/rotation'
import type { Conds, Element, Lunar, TeamCtx } from '../engine/types'
import { hitTalentLevel } from '../kits/util'
import { rowCtx, rowLevel, rowsOf } from '../engine/rows'
import { kitInfer } from '../gcsim/kitMods'
import { teamAlhaithamHyperbloom, teamArleOverload, teamAyakaFreeze, teamChasca, teamClorinde, teamHuTao, teamHydro, teamHyperbloom, teamLyney, teamMavuika, teamNational, teamNavia, teamNilou, teamSkirk, teamWanderer, teamGanyuMelt, teamEula, teamYoimiya } from '../verify/gcsimTeams'
import arle from './fixtures/gcsim-arle.json'
import ganyu from './fixtures/gcsim-ganyu.json'
import eula from './fixtures/gcsim-eula.json'
import yoimiya from './fixtures/gcsim-yoimiya.json'
import ayaka from './fixtures/gcsim-ayaka.json'
import chasca from './fixtures/gcsim-chasca.json'
import clorinde from './fixtures/gcsim-clorinde.json'
import haitham from './fixtures/gcsim-haitham.json'
import hutao from './fixtures/gcsim-hutao.json'
import hyper from './fixtures/gcsim-hyper.json'
import hydro from './fixtures/gcsim-hydro.json'
import lyney from './fixtures/gcsim-lyney.json'
import mavuika from './fixtures/gcsim-mavuika.json'
import national from './fixtures/gcsim-national.json'
import navia from './fixtures/gcsim-navia.json'
import nilou from './fixtures/gcsim-nilou.json'
import skirk from './fixtures/gcsim-skirk.json'
import wanderer from './fixtures/gcsim-wanderer.json'

export interface Fixture {
  note: string
  /** mv: gcsim talent multiplier; HP-scaling hits have mv 0 and their scaled part in fl (flat), with the hitter's hp */
  hits: { f: number; c: number; a: number; e: number; mv: number; avg: number; amp: string; abil: string; fl?: number; hp?: number; off?: string[]; snap?: number; src?: number; sa?: number; mods?: string[]; modStats?: Record<string, Record<string, number>>; contrib?: number[]; /** Stellar Swirl: what gcsim lists for each contributor's part (stat modifiers, reaction bonuses); a Lunar reaction: what procs added to each part */ contribInfo?: Record<number, { mods?: string[]; modStats: Record<string, Record<string, number>> }> }[]
  /** a: on-field character (older fixtures leave it out: the triggering character is assumed on field) */
  /** crit: gcsim gave the reaction a CRIT Rate (a fresh run's log; absent in older samples) */
  trans: { f: number; c: number; a?: number; r: string; ele: string; avg: number; crit?: boolean; /** an addition gcsim names in the reaction's hit ("(Mizuki C1)") */ proc?: string; procAdd?: number; /** reaction bonuses gcsim listed for it, by modifier name */ rb?: Record<string, number> }[]
  actions: { f: number; c: number; a: string }[]
  status: { f: number; c: number; k: string; x: number }[]
  /** keys gcsim adds to characters as stat or attack modifiers: a hit lists those it had, so one not listed with a
   * hit of its owner was not on it (fixtures made before this field: the keys some hit lists) */
  modKeys?: string[]
  /** numeric timelines: k 'h' = HP %, 'F' = Furina's Fanfare */
  counters: { f: number; c: number; k: string; v: number }[]
  /** frames of one rotation (a pass of a looped run, gcsim/fixture.ts windowFixture); else up to the last hit */
  len?: number
  /** a nuke: one pass from the fight's start (full Energy), up to its last hit; not looped, so its damage is read for
   * that window and not as DPS next to looped rotations */
  once?: true
  /** every elemental application gcsim logged on an enemy: frame, character, target (1 = the first enemy), element
   * applied, its gauge (gcsim durability: 25 = 1U), then the auras on the target before and after it
   * ("pyro:19.7,dendro:8", gcsim durability), and the ability. Samples stored before 2 Dec 2026 have none. */
  auras?: [number, number, number, string, number, string, string, string][]
  /** reactions that deal no damage of their own, read from the same log: [frame, character, kind] with kind
   * crystallize / freeze / quicken / burning-start */
  reacts?: [number, number, string][]
}
type RawFixture = Omit<Fixture, 'status' | 'counters'> & { status: unknown[]; counters?: unknown[] }
/** status and counters may be stored as arrays [f, c, key, x|v] to keep fixtures small */
/** A sample's length in seconds: a looped run's pass (len); a nuke up to the frame after its last hit; otherwise up to
 * its last hit, rounded up to whole seconds */
export function sampleSeconds(fx: Pick<Fixture, 'len' | 'once' | 'hits' | 'trans'>): number {
  if (fx.len) return fx.len / 60
  const last = Math.max(0, ...fx.hits.map((h) => h.f), ...fx.trans.map((h) => h.f))
  return fx.once ? (last + 1) / 60 : Math.ceil(last / 60)
}
export const loadFixture = (raw: unknown): Fixture => {
  const r = raw as RawFixture
  const row = (x: unknown) => (Array.isArray(x) ? x : null)
  return {
    ...r,
    status: r.status.map((x) => { const a = row(x); return a ? { f: a[0], c: a[1], k: a[2], x: a[3] } : x as Fixture['status'][number] }),
    counters: (r.counters ?? []).map((x) => { const a = row(x); return a ? { f: a[0], c: a[1], k: a[2], v: a[3] } : x as Fixture['counters'][number] }),
  }
}

/** Mavuika A4's seconds since the Burst: from the DMG bonus gcsim gave the hit (40% at full Fighting Spirit, 2% less
 * per second), else from her A4 status (whose run of refreshes can reach back to the previous Burst) */
export function mavuikaA4(q: Query, i: number): number {
  const v = q.hit?.modStats?.['mavuika-a4-buff']?.['dmg%']
  if (typeof v === 'number') return Math.max(0, Math.min(20, Math.round(20 * (1 - v / 0.4))))
  const t = q.since('mavuika-a4', i) ?? (q.up('mavuika-burst', i) ? 0 : undefined)
  return t === undefined ? 20 : Math.floor(t)
}

/** What a timeline's `timed` function can ask about gcsim's state just before frame f */
export interface Query {
  f: number
  hitter: number
  active: number
  /** status `key` up on character c (or on anyone with c = -1 / undefined) */
  up: (key: string, c?: number) => boolean
  /** like up, at the hit itself even when the ability snapshots (enemy debuffs) */
  upAtHit: (key: string, c?: number) => boolean
  /** whether a status was up that many seconds before the hit's frame */
  upAgo: (key: string, c: number | undefined, s: number) => boolean
  /** distinct status keys matching re up on character c */
  count: (re: RegExp, c: number) => number
  /** seconds since status `key` (on c, or anyone) started, if it is up; `latest`: since its last application, not
   * the start of the run of overlapping ones (a new Burst restarting a timer the previous one left running) */
  since: (key: string, c?: number, latest?: boolean) => number | undefined
  /** as `since`, at the hit's own frame (for effects gcsim works out as the hit lands, whenever its stats were taken) */
  sinceAtHit: (key: string, c?: number, latest?: boolean) => number | undefined
  /** last value of counter k for character c */
  counter: (k: string, c: number) => number | undefined
  /** element of party member c */
  eleOf?: (c: number) => string
  /** names of the timed effects gcsim has up on character c at this moment (those with an expiry) */
  timedOn: (c: number, withThisFrame?: boolean, permanent?: boolean) => string[]
  /** seconds since character c last started an action matching re (skill, burst...), if it has */
  sinceAction?: (c: number, re: RegExp) => number | undefined
  /** the gcsim hit being matched: element, flat_dmg, rejected mods, mv, ability, on-field character at the hit */
  hit?: { e: Element; fl?: number; /** the hitter's Max HP, logged with a hit that has flat damage */ hp?: number; off?: string[]; mv?: number; abil?: string; a?: number; mods?: string[]; modStats?: Record<string, Record<string, number>>; /** read statuses as they stand at the hit's frame, not from the modifiers listed with it (those are of the moment its stats were taken) */ liveRead?: boolean; /** one contributor's part of a Lunar reaction or Stellar Swirl hit: the enemy's RES shred as gcsim has it then */ reactionPart?: boolean }
  /** for a transformative reaction, which gcsim logs without modifiers: its owner's hit next to it, for gear effects only */
  borrow?: Query['hit']
}
interface StatusCond {
  /** gcsim status key */
  key: string
  /** this engine's condition key (as in team.conds) and its value while the status is up / down */
  cond: string
  on: boolean | number
  off: boolean | number
  /** 'hitter': the status must be on the character dealing the hit; 'any': on anyone (or the enemy) */
  who: 'hitter' | 'any'
  /** read at the hit even when the ability snapshots (enemy debuffs such as RES shred apply live) */
  live?: boolean
}
/** Abilities that snapshot buffs: their hits read the conditions at the snapshot frame, not at the hit */
interface Snapshot {
  abil: RegExp
  /** 'first': the first hit of the ability after the caster's last `action`; 'cast': the frame of that action;
   *  'source': the frame gcsim made the attack on, when the hit lands later (fixture `src`) */
  at: 'first' | 'cast' | 'source'
  /** with 'source': a hit whose fixture names no source frame (older samples) takes the caster's last `action` */
  orCast?: boolean
  c: number
  /** (not read for 'source') several: whichever of them the caster used last (Fischl's Oz comes with her Skill or her Burst) */
  action: 'skill' | 'burst' | 'aim' | ('skill' | 'burst' | 'aim')[]
}
export interface GcsimTimeline {
  fixture: Fixture
  /** the gcsim action script of the sample (one rotation), as in the fixture note */
  script: string
  team: () => TeamCtx
  conds: Conds
  status: StatusCond[]
  /** conditions computed from gcsim's state at the hit (numeric timelines) */
  timed?: (q: Query) => Conds
  snapshot?: Snapshot[]
  /** conditions to try other values of when a hit does not match as computed (a count gcsim reads at another moment,
   * e.g. how many party members' HP Furina's Salon consumed) */
  retry?: Record<string, (number | boolean)[]>
  /** [member, gcsim ability name, this kit's row] for hits gcsim logs as flat damage only, paired by name when the
   * multiplier read back from the flat damage fits no row */
  abilRows?: [number, RegExp, string][]
  /** false: the timeline's own rules decide every condition it needs (the site's presets, checked member by member
   * against gcsim), so the characters' unmapped conditions are not read from the hits' modifiers (gcsim/kitMods.ts) */
  infer?: boolean
  /** rotations the script holds (Fischl's Skill and Burst on alternate rotations: two in one script) */
  rotations?: number
  /** the script of the stored test-gear sample (`fixture`), when `script` has grown since (one rotation of two) */
  sampleScript?: string
  /** gcsim hits this engine cannot pair up, with the reason (left out of the rotation) */
  knownUnmatched?: string[]
}

/** Citlali C1: a Stellar Blade spent on this hit, as a fresh run logs it (gcsim/fixture.ts); stored samples keep the default */
const citlaliC1 = (q: Query): Conds => (q.hit?.mods?.includes('citlali-c1-blade') ? { 'Citlali.c1BladeConsume': true } : q.hit?.mods?.includes('citlali-c1-none') ? { 'Citlali.c1BladeConsume': false } : {})

export const TIMELINES: Record<'national' | 'hydro' | 'mavuika' | 'hutao' | 'skirk' | 'chasca' | 'arle' | 'haitham' | 'nilou' | 'ayaka' | 'hyper' | 'clorinde' | 'navia' | 'lyney' | 'wanderer' | 'ganyu' | 'eula' | 'yoimiya', GcsimTimeline> = {
  national: {
    fixture: loadFixture(national),
    // the fixture note abbreviates Raiden's part; the hits show (N3 C) x3, N2 C
    script: 'raiden skill; xingqiu burst, attack, skill; bennett burst, skill; xiangling burst, attack, skill; bennett attack, skill; raiden burst, (attack:3, charge) x3, attack:2, charge',
    team: teamNational,
    // gcsim's Raiden gains 48 Resolve from this rotation's 220 Burst energy (Musou Shinsetsu talent 721.44% + 48 × 7%)
    conds: { 'RaidenShogun.burstResolve': 48 },
    status: [{ key: 'bennett-field', cond: 'Bennett.activeInArea', on: true, off: false, who: 'hitter' }],
    // a fresh run (gcsim in the browser) logs Raiden's Resolve at her Burst as counter R; the sample above did not
    timed: (q) => { const r = q.counter('R', 0); return r === undefined ? {} : { 'RaidenShogun.burstResolve': r } },
    // gcsim (as in game) snapshots Pyronado when it starts spinning and Guoba when it is thrown
    snapshot: [{ abil: /^Pyronado$/, at: 'first', c: 2, action: 'burst' }, { abil: /^Guoba$/, at: 'cast', c: 2, action: 'skill' }],
  },
  hydro: {
    retry: { 'Furina.skillHpConsumeStacks': [4, 3, 2, 1, 0] },
    fixture: loadFixture(hydro),
    script: 'furina skill, burst; yelan burst, skill; kazuha skill, high_plunge; neuvillette burst, skill, charge x3; kazuha skill, high_plunge; neuvillette charge x2',
    team: teamHydro,
    conds: { 'KaedeharaKazuha.swirl_pyro': false, 'KaedeharaKazuha.swirl_electro': false, 'KaedeharaKazuha.swirl_cryo': false },
    status: [
      { key: 'yelanburst', cond: 'Yelan.burstActive', on: true, off: false, who: 'any' },
      { key: 'kazuha-a4-hydro', cond: 'KaedeharaKazuha.swirl_hydro', on: true, off: false, who: 'hitter' }],
    timed: (q) => {
      const hp = (c: number) => q.counter('h', c) ?? 100
      return {
        // Neuvillette A1: one stack per kind of Hydro reaction seen (here only Hydro Swirl)
        'Neuvillette.a1Stacks': q.count(/^neuvillette-a1-/, 0),
        // Neuvillette A4: HP above 30%
        'Neuvillette.a4Hp': Math.max(0, Math.min(50, hp(0) - 30)),
        // Fanfare while Furina's Burst lasts
        'Furina.burstFanfare': q.up('furina-burst', 1) ? q.counter('F', 1) ?? 0 : 0,
        // Salon Members: +10% per party member above 50% HP (whose HP they consume)
        'Furina.skillHpConsumeStacks': [0, 1, 2, 3].filter((c) => hp(c) > 50).length,
        // Yelan A4: +3.5% per second since the Burst, for the on-field character
        'Yelan.a4Stacks': yelanA4(q, 3),
      }
    },
    // gcsim keeps a per-member count of party members whose HP each Salon Member consumed; the log does not say which
    // member a consumption belongs to, so the >50% HP rule above misses this one Crabaletta hit (gcsim 4 members, rule 3)
    // (the Crabaletta hit gcsim made with a different Salon count now matches through retry)
  },
  mavuika: {
    fixture: loadFixture(mavuika),
    script: 'mavuika skill; xilonen skill, attack:2; bennett skill, burst; citlali skill, burst, attack; mavuika burst, charge:3, charge[final=1], dash, charge:3, charge[final=1]; wait 208',
    team: teamMavuika,
    conds: {},
    status: [
      { key: 'bennett-field', cond: 'Bennett.activeInArea', on: true, off: false, who: 'hitter' },
      { key: 'xilonen-e-shred-pyro', cond: 'Xilonen.sourceActive', on: true, off: false, who: 'any' },
      { key: 'citlali-a1-pyro', cond: 'Citlali.a1NsFreezeMelt', on: true, off: false, who: 'any' },
      { key: 'mavuika-a1', cond: 'Mavuika.a1NsBurst', on: true, off: false, who: 'hitter' },
      { key: 'mavuika-burst', cond: 'Mavuika.burstActive', on: true, off: false, who: 'hitter' },
      { key: 'mavuika-c2', cond: 'Mavuika.c2RingForm', on: true, off: false, who: 'any', live: true },
      { key: 'xilonen-a4', cond: 'Xilonen.nsBurst', on: true, off: false, who: 'hitter' },
      { key: 'nightsoul-blessing', cond: 'Xilonen.nsBlessing', on: true, off: false, who: 'hitter' },
    ],
    // Mavuika A4: the on-field character's DMG bonus decays over 20s after the Burst; it is up from the Burst hit itself
    timed: (q) => {
      return { 'Mavuika.a4TimeSinceBurst': mavuikaA4(q, 0), ...citlaliC1(q) }
    },
  },
  hutao: {
    fixture: loadFixture(hutao),
    script: 'xingqiu skill, burst, attack; zhongli skill[hold=1]; yelan skill, burst; hutao skill, (attack, charge) x8, burst',
    team: teamHuTao,
    conds: {},
    status: [
      { key: 'yelanburst', cond: 'Yelan.burstActive', on: true, off: false, who: 'any' },
      { key: 'paramita', cond: 'HuTao.GuideToAfterlifeVoyage', on: true, off: false, who: 'hitter' },
      { key: 'zhongli-pyro', cond: 'Zhongli.skill', on: true, off: false, who: 'any', live: true },
      { key: 'hutao-a1', cond: 'HuTao.FlutterBy', on: true, off: false, who: 'hitter' },
    ],
    snapshot: [{ abil: /^Stone Stele \(Tick\)$/, at: 'source', orCast: true, c: 3, action: 'skill' }],
    timed: (q) => {
      return {
        // Hu Tao A4 below 50% HP (she stays at 70-80% here)
        'HuTao.SanguineRouge': (q.counter('h', 0) ?? 100) < 50,
        'Yelan.a4Stacks': yelanA4(q, 2),
        // Paramita's ATK only while Hu Tao is on the field: a Blood Blossom ticking after the swap out has none
        ...(q.hitter === 0 && q.hit?.mods ? { 'HuTao.GuideToAfterlifeVoyage': q.hit.mods.includes('paramita') } : {}),
      }
    },
  },
  skirk: {
    retry: { 'Furina.skillHpConsumeStacks': [4, 3, 2, 1, 0] },
    fixture: loadFixture(skirk),
    script: 'furina skill, dash, burst; citlali skill, attack; escoffier skill, burst; skirk skill, attack:5, dash, attack:2, burst, attack:5, dash, attack:5, charge, attack:5',
    team: teamSkirk,
    conds: {},
    status: [
      { key: 'escoffier-a4-shred-cryo', cond: 'Escoffier.a4SkillBurstHit', on: true, off: false, who: 'any' },
      { key: 'citlali-a1-hydro', cond: 'Citlali.a1NsFreezeMelt', on: true, off: false, who: 'any' },
    ],
    timed: (q) => {
      const hp = (c: number) => q.counter('h', c) ?? 100
      return {
        // Skirk A4: one Death's Crossing stack per Cryo/Hydro teammate Skill/Burst
        'Skirk.a4DeathStacks': q.count(/^deaths-crossing-char/, 0),
        // Void Rifts Extinction absorbed (a fresh run's counter; none in this sample)
        'Skirk.burstVoidAbsorb': q.counter('V', 0) ?? 0,
        // C2: ATK +70% from 39 frames after Havoc: Extinction (gcsim skirk/cons.go c2OnBurstExtinction) for 12.5s
        ...(q.hitter === 0 && q.hit?.mods
          ? { 'Skirk.c2AfterExtinction': q.hit.mods.includes('skirk-c2'), 'Skirk.burstExtinctionDmg': q.hit.mods.includes('skirk-burst-extinction-dmg') }
          : { 'Skirk.c2AfterExtinction': (q.since('skirk-burst-extinction', 0) ?? -1) >= 39 / 60 }),
        ...(q.hit?.mods && q.hit.e === 'cryo' ? { 'Escoffier.c1AfterSkillBurst': q.hit.mods.includes('escoffier-c1') } : {}),
        'Furina.burstFanfare': q.up('furina-burst', 2) ? q.counter('F', 2) ?? 0 : 0,
        'Furina.skillHpConsumeStacks': [0, 1, 2, 3].filter((c) => hp(c) > 50).length,
        ...citlaliC1(q),
      }
    },
  },
  chasca: {
    retry: { 'Furina.skillHpConsumeStacks': [4, 3, 2, 1, 0] },
    fixture: loadFixture(chasca),
    script: 'furina skill, burst; citlali skill; bennett burst, skill; chasca skill, aim x3, burst',
    team: teamChasca,
    conds: {},
    status: [
      { key: 'bennett-field', cond: 'Bennett.activeInArea', on: true, off: false, who: 'hitter' },
      { key: 'citlali-a1-hydro', cond: 'Citlali.a1NsFreezeMelt', on: true, off: false, who: 'any' },
    ],
    timed: (q) => {
      const hp = (c: number) => q.counter('h', c) ?? 100
      return {
        'Furina.burstFanfare': q.up('furina-burst', 2) ? q.counter('F', 2) ?? 0 : 0,
        'Furina.skillHpConsumeStacks': [0, 1, 2, 3].filter((c) => hp(c) > 50).length,
        ...citlaliC1(q),
      }
    },
  },
  arle: {
    fixture: loadFixture(arle),
    // two rotations, Fischl's Skill in one and her Burst in the other (her Skill's 25 s cooldown), as in KQM's rotation
    script: 'fischl skill; chevreuse skill, burst; bennett burst, skill; arlecchino skill, charge, attack:5, attack:5, attack:3, burst; fischl burst; chevreuse skill, burst; bennett burst, skill; arlecchino skill, charge, attack:5, attack:5, attack:3, burst',
    rotations: 2,
    sampleScript: 'fischl skill; chevreuse skill, burst; bennett burst, skill; arlecchino skill, charge, attack:5, attack:5, attack:3, burst',
    team: teamArleOverload,
    // Fischl's Hexerei Overloaded bonus and Chevreuse's Overcharged Ball (her Charged Attack) never happen in this sample
    conds: { 'Fischl.lockOverload': false, 'Fischl.lockEcLc': false, 'Chevreuse.a4AfterBall': false },
    status: [
      { key: 'bennett-field', cond: 'Bennett.activeInArea', on: true, off: false, who: 'hitter' },
      { key: 'chev-a1-pyro', cond: 'Chevreuse.a1AfterOverload', on: true, off: false, who: 'any' },
    ],
    // (Chevreuse's grenade and its shells carry the stats of the cast: she has left the field when they land)
    snapshot: [{ abil: /^Explosive Grenade|^Secondary Explosive Shell/, at: 'source', orCast: true, c: 1, action: 'burst' }],
    // Bond of Life as gcsim tracks it: set by the Charged Attack, consumed by each Masque hit, cleared by the Burst
    timed: (q) => ({ 'Arlecchino.bondPercent': q.counter('B', 0) ?? 0 }),
  },
  haitham: {
    fixture: loadFixture(haitham),
    // the KQM gcsim DB rotation for this team (Max played it in game: 75.5k DPS against 74-79k here), the turn where
    // Kuki has no Burst: Xingqiu E D Q N1 > Nahida E N1 > Alhaitham Q (no Mirrors: 3 come 2s later) > Kuki N1 E >
    // Alhaitham 2[N3D] N1E N3D N3C 3[N3D] N3 C; the same order as KQM's quick guide for Kuki/Yelan/Xingqiu
    script: 'xingqiu skill, dash, burst, attack; nahida skill, attack; alhaitham burst; kuki attack, skill; alhaitham attack:3, dash, attack:3, dash, attack, skill, attack:3, dash, attack:3, charge, attack:3, dash, attack:3, dash, attack:3, dash, attack:3, charge',
    team: teamAlhaithamHyperbloom,
    conds: {},
    status: [
      { key: 'nahida-a1', cond: 'Nahida.condA1ActiveInBurst', on: true, off: false, who: 'any' },
      { key: 'dendro-res-30', cond: 'team.dendroRes30', on: true, off: false, who: 'hitter' },
      { key: 'dendro-res-20', cond: 'team.dendroRes20', on: true, off: false, who: 'hitter' },
      { key: 'xingqiuburst', cond: 'Xingqiu.skill', on: true, off: false, who: 'hitter' },
      { key: 'kuki-c6', cond: 'KukiShinobu.c6', on: true, off: false, who: 'hitter' },
    ],
    // Dendro infusion while Alhaitham has Chisel-Light Mirrors (gcsim's count, logged as counter M)
    timed: (q) => ({ 'Alhaitham.withMirrors': (q.counter('M', 0) ?? 0) > 0 }),
  },
  nilou: {
    fixture: loadFixture(nilou),
    script: 'nilou skill, attack:3; nahida skill, burst; kokomi skill; collei skill, burst; nilou burst; nahida attack:3, attack:3',
    team: teamNilou,
    // Kokomi never uses her Burst in this sample
    conds: { 'SangonomiyaKokomi.burst': false },
    status: [
      { key: 'nilou-a1', cond: 'Nilou.a1AfterSkill', on: true, off: false, who: 'any' },
      { key: 'nilou-a1-em', cond: 'Nilou.a1DendroHitEm', on: true, off: false, who: 'hitter' },
      { key: 'nahida-a1', cond: 'Nahida.condA1ActiveInBurst', on: true, off: false, who: 'any' },
      { key: 'dendro-res-30', cond: 'team.dendroRes30', on: true, off: false, who: 'hitter' },
      { key: 'dendro-res-20', cond: 'team.dendroRes20', on: true, off: false, who: 'hitter' },
    ],
  },
  ayaka: {
    fixture: loadFixture(ayaka),
    script: 'kokomi skill; shenhe skill, burst; kazuha skill, high_plunge, burst; ayaka dash, skill, burst, attack:2, charge, attack:2, charge',
    team: teamAyakaFreeze,
    // gcsim snapshots these abilities' stat buffs at the cast (Kazuha A4, Shenhe A1, ...); attack mods such as Shenhe's
    // A4 press bonus, RES shred and quills apply at the hit (marked live)
    snapshot: [
      { abil: /^Hyouka$/, at: 'cast', c: 0, action: 'skill' },
      { abil: /^Divine Maiden's Deliverance/, at: 'cast', c: 1, action: 'burst' },
      { abil: /^Kazuha Slash/, at: 'cast', c: 2, action: 'burst' },
      { abil: /^Bake-Kurage$/, at: 'cast', c: 3, action: 'skill' },
      // (Soumetsu keeps the stats of its cast: Shenhe's field bonus for the on-field character stays with it after Ayaka leaves)
      { abil: /^Soumetsu/, at: 'source', orCast: true, c: 0, action: 'burst' },
    ],
    // Kokomi never uses her Burst here; Kazuha swirls only Hydro and Cryo
    conds: { 'SangonomiyaKokomi.burst': false, 'KaedeharaKazuha.swirl_pyro': false, 'KaedeharaKazuha.swirl_electro': false },
    status: [
      { key: 'shenhe-burst-shred-cryo', cond: 'Shenhe.burst', on: true, off: false, who: 'any', live: true },
      { key: 'shenhe-a1', cond: 'Shenhe.asc1', on: true, off: false, who: 'hitter' },
      { key: 'shenhe-a4-press', cond: 'Shenhe.asc4', on: true, off: false, who: 'hitter', live: true },
      { key: 'kazuha-a4-hydro', cond: 'KaedeharaKazuha.swirl_hydro', on: true, off: false, who: 'hitter' },
      { key: 'kazuha-a4-cryo', cond: 'KaedeharaKazuha.swirl_cryo', on: true, off: false, who: 'hitter' },
      { key: 'ayaka-a1', cond: 'KamisatoAyaka.afterSkillA1', on: true, off: false, who: 'hitter' },
      { key: 'ayaka-a4', cond: 'KamisatoAyaka.afterApplySprint', on: true, off: false, who: 'hitter' },
    ],
    timed: (q) => ({
      // a Cryo hit with gcsim flat damage consumed one of Shenhe's quills
      'Shenhe.quill': q.hit?.e === 'cryo' && (q.hit.fl ?? 0) > 0,
      // Ayaka's Cryo infusion: her Normal/Charged hits are Cryo while it lasts
      'KamisatoAyaka.afterSprint': q.hit?.e !== 'physical',
      // Cryo Resonance CRIT only against a Cryo-affected or Frozen enemy (gcsim rejects it on the first hits)
      'team.cryoAffected': !(q.hit?.off ?? []).includes('cryo-res'),
      // Kazuha's Skill and Burst absorb Hydro first (Kokomi's aura), then Cryo
      ...(q.hitter === 2 && q.hit && ABSORB_IDX[q.hit.e] ? { 'KaedeharaKazuha.absorbed': ABSORB_IDX[q.hit.e] } : {}),
    }),
  },
  hyper: {
    fixture: loadFixture(hyper),
    script: 'nahida skill, burst; xingqiu skill, burst; yelan skill, burst; kuki skill; nahida attack:4 x3',
    team: teamHyperbloom,
    // Remaining 0.3%: gcsim refreshes Nahida's A4 bonus on a timer, so her Tri-Karma at frame 171 (Xingqiu on field)
    // still uses the EM she had with her own A1 while on field (A4 +41% DMG); in game and here, off-field Nahida has no A1
    conds: {},
    status: [
      { key: 'yelanburst', cond: 'Yelan.burstActive', on: true, off: false, who: 'any' },
      { key: 'nahida-a1', cond: 'Nahida.condA1ActiveInBurst', on: true, off: false, who: 'any' }],
    timed: (q) => {
      return { 'Yelan.a4Stacks': yelanA4(q, 2) }
    },
  },
  clorinde: {
    fixture: loadFixture(clorinde),
    script: 'nahida skill, burst; fischl skill; kuki skill; clorinde skill, attack:3 x3, burst, skill, attack:3 x2; nahida skill, burst; fischl burst; kuki skill; clorinde skill, attack:3 x3, burst, skill, attack:3 x2',
    rotations: 2,
    sampleScript: 'nahida skill, burst; fischl skill; kuki skill; clorinde skill, attack:3 x3, burst, skill, attack:3 x2',
    team: teamClorinde,
    conds: {},
    status: [{ key: 'nahida-a1', cond: 'Nahida.condA1ActiveInBurst', on: true, off: false, who: 'any' }],
    // Clorinde A4: CRIT Rate stacks from Bond of Life changes; A1: the Electro reaction stacks gcsim counted for the hit
    // (all 3 in samples older than that count)
    timed: (q) => ({ 'Clorinde.a4BondChanges': q.counter('S', 0) ?? 0, 'Clorinde.a1Reactions': q.counter('C', 0) ?? 3 }),
  },
  navia: {
    fixture: loadFixture(navia),
    script: 'xingqiu skill, burst; bennett burst, skill; xiangling burst, skill; navia burst, skill[hold=1], attack:3 x2, skill[hold=1]',
    team: teamNavia,
    conds: {},
    status: [
      { key: 'bennett-field', cond: 'Bennett.activeInArea', on: true, off: false, who: 'hitter' },
      { key: 'navia-a1-dmg', cond: 'Navia.a1AfterSkill', on: true, off: false, who: 'hitter' },
    ],
    // Pyronado snapshots when it starts spinning, Guoba when thrown (as in the national timeline)
    snapshot: [{ abil: /^Pyronado$/, at: 'first', c: 1, action: 'burst' }, { abil: /^Guoba$/, at: 'cast', c: 1, action: 'skill' }],
    // each Shardshot's shrapnel and pellets hit, as gcsim logs them
    timed: (q) => ({ 'Navia.skillCharges': q.counter('K', 0) ?? 0, 'Navia.shotsHit': q.counter('P', 0) ?? 0 }),
  },
  lyney: {
    fixture: loadFixture(lyney),
    script: 'bennett burst, skill; xiangling burst, skill; kazuha skill, high_plunge, burst; lyney burst, aim, aim, skill, aim, aim, aim',
    team: teamLyney,
    conds: { 'KaedeharaKazuha.swirl_hydro': false, 'KaedeharaKazuha.swirl_electro': false, 'KaedeharaKazuha.swirl_cryo': false },
    status: [
      { key: 'bennett-field', cond: 'Bennett.activeInArea', on: true, off: false, who: 'hitter' },
      { key: 'kazuha-a4-pyro', cond: 'KaedeharaKazuha.swirl_pyro', on: true, off: false, who: 'hitter' },
    ],
    snapshot: [
      { abil: /^Pyronado$/, at: 'first', c: 3, action: 'burst' }, { abil: /^Guoba$/, at: 'cast', c: 3, action: 'skill' },
      { abil: /^Kazuha Slash/, at: 'cast', c: 2, action: 'burst' },
    ],
    // Pyrotechnic Strikes snapshot when their Grin-Malkin Hat appears (fixture `snap`).
    // gcsim folds Lyney's A1 (+80% ATK, Pyrotechnic Strike after an HP-draining Prop Arrow) and Prop Surplus stacks
    // (Skill 300.96% + 95.76% ATK per stack at talent 10) into the hit's talent %: read them back from it
    timed: (q) => {
      const out: Conds = {}
      if (q.hit?.abil === 'Pyrotechnic Strike') out['Lyney.a1DrainHp'] = (q.hit.mv ?? 0) > 4
      if (q.hit?.abil === 'Bewildering Lights') out['Lyney.propStacks'] = Math.round(((q.hit.mv ?? 0) - 3.0096) / 0.9576)
      return out
    },
  },
  wanderer: {
    retry: { 'Furina.skillHpConsumeStacks': [4, 3, 2, 1, 0] },
    fixture: loadFixture(wanderer),
    script: 'furina skill, burst; bennett burst, skill; faruzan skill, aim, burst; wanderer skill, attack:3 x3, burst',
    team: teamWanderer,
    conds: { 'Wanderer.skillCryoContact': false },
    status: [
      { key: 'bennett-field', cond: 'Bennett.activeInArea', on: true, off: false, who: 'hitter' },
      { key: 'faruzan-q-shred', cond: 'Faruzan.burstHit', on: true, off: false, who: 'any' },
      { key: 'faruzan-q-dmg-bonus', cond: 'Faruzan.burstBenefit', on: true, off: false, who: 'hitter' },
      { key: 'windfavored-state', cond: 'Wanderer.afterSkill', on: true, off: false, who: 'hitter' },
      { key: 'wanderer-a1-pyro', cond: 'Wanderer.skillPyroContact', on: true, off: false, who: 'hitter' },
    ],
    timed: (q) => {
      const hp = (c: number) => q.counter('h', c) ?? 100
      return {
        'Furina.burstFanfare': q.up('furina-burst', 3) ? q.counter('F', 3) ?? 0 : 0,
        'Furina.skillHpConsumeStacks': [0, 1, 2, 3].filter((c) => hp(c) > 50).length,
        // Faruzan A4 (Hurricane Guard): gcsim's flat bonus on this Anemo hit
        'Faruzan.a4Active': q.hit?.e === 'anemo' && (q.hit.fl ?? 0) > 0,
      }
    },
  },
  ganyu: {
    fixture: loadFixture(ganyu),
    script: 'zhongli skill[hold=1]; bennett burst, skill; xiangling burst, skill; ganyu skill, burst, aim x4',
    team: teamGanyuMelt,
    conds: {},
    status: [
      { key: 'bennett-field', cond: 'Bennett.activeInArea', on: true, off: false, who: 'hitter' },
      { key: 'zhongli-cryo', cond: 'Zhongli.skill', on: true, off: false, who: 'any', live: true },
      { key: 'ganyu-field', cond: 'Ganyu.A4', on: true, off: false, who: 'hitter' },
    ],
    // Ice Lotus and Celestial Shower snapshot at the cast (before Bennett's field reaches Ganyu)
    snapshot: [
      { abil: /^Pyronado$/, at: 'first', c: 2, action: 'burst' }, { abil: /^Guoba$/, at: 'cast', c: 2, action: 'skill' },
      { abil: /^Ice Lotus$/, at: 'cast', c: 0, action: 'skill' }, { abil: /^Celestial Shower$/, at: 'cast', c: 0, action: 'burst' },
      // (Frostflake Arrows snapshot at the release: an arrow landing after the swap out keeps Ganyu's field buffs)
      { abil: /^Frostflake Arrow/, at: 'cast', c: 0, action: 'aim' },
    ],
    // Ganyu A1: CRIT Rate for a Frostflake Arrow (and its bloom) fired within 5s of the previous one (gcsim 'a1 adding crit rate')
    timed: (q) => ({ 'Ganyu.A1': (q.counter('A', 0) ?? 0) > 0 }),
  },
  eula: {
    fixture: loadFixture(eula),
    script: 'zhongli skill[hold=1]; raiden skill; rosaria skill, burst; eula skill, burst, attack:4, skill[hold=1], attack:4 x2',
    team: teamEula,
    // Zhongli's Stele and Rosaria's Burst DoT snapshot at the cast (stat buffs: Rosaria A1/A4); RES shreds stay live
    snapshot: [
      { abil: /^Stone Stele \(Tick\)$/, at: 'source', orCast: true, c: 3, action: 'skill' },
      { abil: /^Rites of Termination \(DoT\)$/, at: 'cast', c: 2, action: 'burst' },
    ],
    // no Polestar Field in this sample (gcsim gives Cryo/Electro hits no field bonus); the engine's default is 8 stacks
    conds: { 'team.polestarStacks': 0 },
    status: [
      { key: 'superconduct-phys-shred', cond: 'team.superconduct', on: true, off: false, who: 'any', live: true },
      { key: 'zhongli-physical', cond: 'Zhongli.skill', on: true, off: false, who: 'any', live: true },
      { key: 'eula-icewhirl-shred-phys', cond: 'Eula.grimheartConsumed', on: true, off: false, who: 'any', live: true },
      { key: 'rosaria-a1', cond: 'Rosaria.RosariaA1', on: true, off: false, who: 'hitter' },
      { key: 'rosaria-a4', cond: 'Rosaria.RosariaA4', on: true, off: false, who: 'hitter' },
      { key: 'raiden-e', cond: 'RaidenShogun.skillEye', on: true, off: false, who: 'hitter' },
      { key: 'raiden-e', cond: 'RaidenShogun.skillEyeTeam', on: true, off: false, who: 'hitter' },
    ],
    timed: (q) => ({
      // Cryo Resonance CRIT only against a Cryo-affected or Frozen enemy (gcsim rejects it per hit)
      'team.cryoAffected': !(q.hit?.off ?? []).includes('cryo-res'),
      // Grimheart stacks (DEF) and Lightfall Sword Energy stacks, as gcsim counts them
      'Eula.Grimheart': q.counter('G', 0) ?? 0,
      'Eula.LightfallSword': q.counter('L', 0) ?? 0,
    }),
  },
  yoimiya: {
    fixture: loadFixture(yoimiya),
    script: 'zhongli skill[hold=1]; yelan skill, burst; yunjin skill, burst; yoimiya skill, attack:5 x3, burst',
    team: teamYoimiya,
    conds: {},
    status: [
      { key: 'yelanburst', cond: 'Yelan.burstActive', on: true, off: false, who: 'any' },
      { key: 'zhongli-pyro', cond: 'Zhongli.skill', on: true, off: false, who: 'any', live: true },
      { key: 'yunjin-q', cond: 'YunJin.skill', on: true, off: false, who: 'hitter' },
      { key: 'yoimiyaskill', cond: 'Yoimiya.skill', on: true, off: false, who: 'hitter' },
      { key: 'aurous-blaze', cond: 'Yoimiya.burst', on: true, off: false, who: 'any' },
    ],
    snapshot: [{ abil: /^Stone Stele \(Tick\)$/, at: 'source', orCast: true, c: 2, action: 'skill' }],
    timed: (q) => {
      return {
        'Yelan.a4Stacks': yelanA4(q, 3),
        // Yoimiya A1 stacks (Pyro DMG +2% each), read from gcsim's per-hit yoimiya-a1 bonus
        'Yoimiya.a1': yoimiyaA1(q, 0),
        // Geo Resonance: the DMG bonus as gcsim applies it per hit (on-field character, shielded), the Geo RES shred
        // while gcsim's geo-res debuff is on the enemy
        'team.geoResonance': !(q.hit?.off ?? []).includes('geo-res'),
        'team.geoResonanceShred': q.upAtHit('geo-res', -1),
      }
    },
  },
}

/** The fixture's element log as the rotation's aura samples (first enemy, gauge units) and damage-less reaction marks */
export function aurasOf(fx: Pick<Fixture, 'auras' | 'reacts'>): Pick<Rotation, 'auras' | 'marks'> {
  if (!fx.auras) return {}
  const first = Math.min(...fx.auras.map((x) => x[2]))
  const parse = (p: string) => Object.fromEntries(p ? p.split(',').map((x) => { const [k, d] = x.split(':'); return [k, +d / 25] }) : [])
  return {
    auras: fx.auras.filter((x) => x[2] === first).map((x) => ({ t: x[0] / 60, member: x[1], element: x[3], gauge: x[4] / 25, before: parse(x[5]), after: parse(x[6]), abil: x[7] })),
    marks: (fx.reacts ?? []).map(([f, c, kind]) => { const [k, ele] = kind.split('-'); return { t: f / 60, member: c, kind: k, ...(ele ? { ele } : {}) } }),
  }
}

for (const tl of Object.values(TIMELINES)) tl.infer = false
const NAHIDA_C2 = new Set<string>(['burning', 'bloom', 'hyperbloom', 'burgeon'])
const ABSORB_IDX: Partial<Record<Element, number>> = { pyro: 1, hydro: 2, electro: 3, cryo: 4 }
const LUNAR_ABIL: Record<string, Lunar> = { lunarcharged: 'lunarcharged', lunarbloom: 'lunarbloom', lunarcrystallize: 'lunarcrystallize' }
/** hits gcsim logs under another element than the kit's row (direct Lunar DMG): by ability name */
const NAMED_HITS: { abil: RegExp; key: string; hit: string; e?: number; /** only while the hitter has this gcsim status as the hit's stats are taken */ status?: string }[] = [
  // Hydro Traveler: a Dewdrop and a Spiritbreath Thorn have the same multiplier
  { abil: /^Dewdrop/, key: 'TravelerHydro', hit: 'dewdrop' },
  // Wriothesley's Rebuke: Vaulting Fist (and its C6 icicle): the Charged Attack's multiplier with the Rebuke's bonuses
  { abil: /^Rebuke: Vaulting Fist/, key: 'Wriothesley', hit: 'rebuke' },
  // Klee's A1: a Charged Attack that spends an Explosive Spark (gcsim adds its 50% to the hit's own stats)
  { abil: /^Charge$/, key: 'Klee', hit: 'spark', status: 'a1-spark' },
  // Chasca's Multitarget Fire taps: gcsim logs them as "Normal N" with the Normal Attack multipliers; the game text,
  // GO and genshin.aspirine.su give the Skill's own tap multiplier (36% at level 1), which this engine uses
  { abil: /^Normal \d+$/, key: 'Chasca', hit: 'tap', e: 16 },
  // Skirk C1: gcsim's crystal blade per Void Rift absorbed
  { abil: /^Far to Fall/, key: 'Skirk', hit: 'c1' },
  // Anemo Traveler's Gust Surge: gcsim has 37.6% and 18.8% a tick at level 1, which are Venti's Burst; the game data
  // (GO's datamine, genshin.aspirine.su's tables) gives 80.8% and 24.8%, which this engine uses
  { abil: /^Gust Surge$/, key: 'TravelerAnemo', hit: 'burst0' },
  ...([['pyro', 12], ['hydro', 13], ['cryo', 14], ['electro', 15]] as const).map(([e, n]) => ({ abil: /^Gust Surge \(Absorbed\)$/, key: 'TravelerAnemo', hit: `absorb_${e}`, e: n })),
  { abil: /^Gravity Interference \(Lunar-Charged\)/, key: 'Columbina', hit: 'giCharged' },
  { abil: /^Gravity Interference \(Lunar-Bloom\)/, key: 'Columbina', hit: 'giBloom' },
  { abil: /^Gravity Interference \(Lunar-Crystallize\)/, key: 'Columbina', hit: 'giCrystallize' },
]
const ELE: Record<number, Element> = { 12: 'pyro', 13: 'hydro', 14: 'cryo', 15: 'electro', 16: 'anemo', 17: 'geo', 18: 'dendro', 19: 'physical' }
const TRANS: Record<string, Transformative> = { overload: 'overloaded', electrocharged: 'electrocharged', superconduct: 'superconduct', swirl: 'swirl', shatter: 'shattered', bloom: 'bloom', burgeon: 'burgeon', hyperbloom: 'hyperbloom', burning: 'burning' }

/** Yoimiya's A1 stacks on a hit: the Pyro DMG bonus gcsim logged with it (2% a stack), none when the hit has none; on
 *  another character's hit the count her A4 took at the Burst (ATK 10% + 1% a stack, as gcsim logged it). A sample
 *  without modifier values (the older ones) gives the last count logged before the hit. */
export const yoimiyaA1 = (q: Query, i: number): number => {
  const last = q.counter('Y', i) ?? 0
  if (!q.hit?.modStats) return last
  if (q.hitter === i) return Math.round((q.hit.modStats['yoimiya-a1']?.['pyro%'] ?? 0) / 0.02)
  const a4 = q.hit.modStats['yoimiya-a4']?.['atk%']
  return typeof a4 === 'number' ? Math.max(0, Math.round((a4 - 0.1) / 0.01)) : last
}

/** Yelan's A4 stacks for a hit: gcsim works the bonus out as the hit lands (an attack modifier), for the character on
 *  field at that moment only, so a hit whose stats were taken earlier (Zhongli's stele, cast before he left) gets it
 *  by the hit's frame and not at all once its owner is off field. */
export const yelanA4 = (q: Query, yelan: number): number => {
  if (q.hit?.a !== undefined && q.hit.a !== q.hitter) return -1
  const t = q.sinceAtHit('yelanburst', yelan)
  return t === undefined ? 0 : Math.min(14, Math.floor(t))
}

export interface GcsimMatch {
  /** rotation event built for this gcsim hit (or group of hits) */
  event: HitEvent | TransEvent | ReactionEvent | FlatEvent
  /** gcsim's average damage for it */
  gcsim: number
  label: string
}

/** Build this engine's rotation from a gcsim timeline; `matches` pairs every event with gcsim's damage. */
export function rotationFromGcsim(tl: GcsimTimeline): { rotation: Rotation; matches: GcsimMatch[]; unmatched: string[] } {
  const base = tl.team()
  const fx = tl.fixture
  // gcsim keeps one timer per status and character: a refresh or extension replaces the expiry (it may shorten it, as
  // Skirk's Extinction ending early), so a status is up when its latest entry before f has not expired
  const latest = new Map<string, Fixture['status'][number][]>()
  for (const x of fx.status) { const k = `${x.k}|${x.c}`; const l = latest.get(k) ?? []; l.push(x); latest.set(k, l) }
  for (const l of latest.values()) l.sort((p, q) => p.f - q.f)
  const modKeys = new Set<string>()
  for (const h of fx.hits) for (const m of h.mods ?? []) modKeys.add(m)
  for (const k of fx.modKeys ?? []) modKeys.add(k)
  // (a modifier, on stats, RES or DEF, acts while its expiry is after the frame; a status counts as up through its
  // expiry frame: gcsim character/stats.go and enemy/mods.go against modifier.FindCheckExpiry)
  const strict = (k: string) => modKeys.has(k) || modKeys.has(`res:${k}`) || modKeys.has(`def:${k}`)
  const on = (x: Fixture['status'][number], f: number) => {
    if (x.f >= f) return false
    let last = x
    for (const y of latest.get(`${x.k}|${x.c}`)!) { if (y.f >= f) break; last = y }
    return last === x && (f < x.x || (f === x.x && !strict(x.k)) || x.x < 0)
  }
  const live = (f: number, key: string, c?: number) => fx.status.filter((x) => x.k === key && on(x, f) && (c === undefined || c < 0 || x.c === c))
  // (statuses gcsim keeps on characters only, never on the enemy)
  const charKeys = new Set(fx.status.filter((x) => x.c >= 0).map((x) => x.k))
  for (const x of fx.status) if (x.c < 0) charKeys.delete(x.k)
  const kit = tl.infer === false ? undefined : kitInfer(base, new Set([...tl.status.map((x) => x.cond), ...Object.keys(tl.conds)]), new Set(tl.status.map((x) => x.key)))
  const condsAt = (f: number, hitter: number, active = hitter, hit?: Query['hit'], hitF = f, borrow?: Query['hit']): Conds => {
    const out: Conds = { ...tl.conds }
    // several statuses may stand for one condition (Zhongli's shred per element): it is on when any of them is up
    const set = new Set<string>()
    for (const s of tl.status) {
      // (a modifier gcsim applied to the hit under the status's own name: up for it, as it was at the snapshot)
      // (and a hitter's own effect that gcsim lists among hits' modifiers is up for this hit only when listed with it:
      // one that came a frame before a hit already on its way, as Kazuha's A4 after Yelan's dice left, is not)
      // (the same for an effect on the on-field character, as Nahida's A1, when the hitter is that character)
      // (and one gcsim lists with the hit as "condition not met": Emilie's A4 with no Burning enemy)
      const own = s.who !== 'any' || (hit?.a === hitter && charKeys.has(s.key))
      const up = (!hit?.liveRead && !!hit?.mods?.includes(s.key)) || (!(hit?.mods && !hit.liveRead && own && (modKeys.has(s.key) || hit.off?.includes(s.key))) && live(s.live ? hitF : f, s.key, s.who === 'any' ? -1 : hitter).length > 0)
      if (up) { out[s.cond] = s.on; set.add(s.cond) } else if (!set.has(s.cond)) out[s.cond] = s.off
      // (an on-field effect gcsim still has on the hitter after it left the field)
      if (up && s.who === 'hitter' && active !== hitter) out[HELD + s.cond] = hitter
    }
    const sinceAt = (f: number, key: string, c?: number, latest?: boolean) => {
      if (!live(f, key, c).length) return undefined
      // start of the run of overlapping applications that is still up
      const all = fx.status.filter((x) => x.k === key && (c === undefined || c < 0 || x.c === c) && x.f < f).sort((a, b) => a.f - b.f)
      let start = all[all.length - 1].f
      if (!latest) for (let i = all.length - 2; i >= 0; i--) { if (all[i].x < 0 || all[i].x >= all[i + 1].f) start = all[i].f; else break }
      return (f - start) / 60
    }
    // (own conditions no rule maps: as the hit's listed modifiers show them; a rule below may still decide)
    if (kit && hit && !hit.liveRead) Object.assign(out, kit(hit, hitter, active))
    if (tl.timed) {
      const q: Query = {
        f, hitter, active, hit, borrow,
        up: (key, c) => live(f, key, c).length > 0,
        upAtHit: (key, c) => live(hitF, key, c).length > 0,
        upAgo: (key, c, s) => live(f - Math.round(s * 60) + 1, key, c).length > 0,
        count: (re, c) => new Set(fx.status.filter((x) => re.test(x.k) && x.c === c && on(x, f)).map((x) => x.k)).size,
        since: (key, c, latest) => sinceAt(f, key, c, latest),
        sinceAtHit: (key, c, latest) => sinceAt(hitF, key, c, latest),
        eleOf: (c) => getCharacter(base.members[c].key).element,
        timedOn: (c, now, perm) => [...new Set(fx.status.filter((x) => x.c === c && (perm || x.x >= 0) && on(x, now ? hitF + 1 : f)).map((x) => x.k))],
        counter: (k, c) => { const v = fx.counters.filter((x) => x.k === k && x.c === c && x.f < f); return v.length ? v[v.length - 1].v : undefined },
        sinceAction: (c, re) => { const a = fx.actions.filter((x) => x.c === c && x.f <= f && re.test(x.a)).pop(); return a ? (f - a.f) / 60 : undefined },
      }
      Object.assign(out, tl.timed(q))
    }
    // Cryo Resonance (Crit Rate against enemies with Cryo or Frozen): as gcsim took it for this hit, in any team
    // (a Stellar Swirl part lists its contributor's stat modifiers only: Cryo Resonance is an attack modifier that gcsim's
    // part has against the Cryo-swirled enemy)
    if (hit?.modStats?.['ssw-crit']) out['team.cryoAffected'] = hit.modStats['ssw-crit'].cr > 0.15 - 1e-6
    else if (hit?.mods && !/^Stellar Swirl/.test(hit.abil ?? '')) out['team.cryoAffected'] = hit.mods.includes('pre:cryo-res')
    else if (hit?.off?.includes('cryo-res')) out['team.cryoAffected'] = false
    return out
  }
  const cache = new Map<string, TeamStats>()
  const stats = (team: TeamCtx) => {
    const k = `${team.active}|${JSON.stringify(team.conds)}`
    if (!cache.has(k)) cache.set(k, computeTeamStats(team))
    return cache.get(k)!
  }
  const near = (x: number, y: number) => Math.abs(x - y) <= 0.001 * y + 1e-6
  // gcsim names a Stellar Glimmer hit by its reaction ("Prism Shot (Stellar-Swirl)"): only rows of that kind fit it, and
  // no such row fits a plain hit (Sandrone's Prism Shot and its Stellar Swirl hit share one multiplier)
  let stellarOf: string | null | undefined
  // a hit gcsim names by its constellation ("Prismatic Resonance Cannon (C4)") goes to the kit's rows of that
  // constellation first (ids c4...), where a third of another row happens to have the same multiplier
  let consOf: string | undefined
  /** this engine's hit id for a gcsim hit of member c with element e and multiplier mv, under these conditions */
  const findHit = (conds: Conds, active: number, c: number, e: Element, mv: number, prefer?: string, fl?: number, gfl?: number, only?: string, named?: string) => {
    const team = { ...base, active, conds: { ...base.conds, ...conds } }
    const ts = stats(team)
    const bc0 = buffCtx(team, ts, c)
    const unit = { atk: 1, hp: 1, def: 1, eleMas: 1 }
    const atkOnly = { atk: 1, hp: 0, def: 0, eleMas: 0 }
    // (the member's own rows and those a teammate lends it, each with its lender's context and talent level)
    const rows = (infused: boolean) => rowsOf(team, c).map((row) => ({ row, bc: rowCtx(team, ts, c, row, bc0) })).filter(({ row: { hit: h }, bc }) => (infused ? h.element === 'physical' && h.talent === 'auto' && e !== 'physical' : h.element === e) && (!h.enabled || h.enabled(bc)) && (stellarOf === undefined || (h.kind.type === 'stellarDirect' ? h.kind.stellar : null) === stellarOf)).map(({ row, bc }) => {
      const h = row.hit, m = team.members[row.lender], kit = getKit(m.key)!
      const lv = rowLevel(team, ts, row)
      const sc = h.kind.scaling
      const at = (arr: number[] | undefined) => (arr ? arr[Math.min(lv, arr.length) - 1] : 0)
      const mv0 = typeof sc === 'function' ? sc({ stats: unit, talentLevel: lv }) : Object.values(sc).reduce((acc, arr) => acc + at(arr), 0)
      // gcsim's `talent` is the ATK part only; an EM (or HP/DEF) part shows up in its flat_dmg
      const mvA = typeof sc === 'function' ? sc({ stats: atkOnly, talentLevel: lv }) : at(sc.atk)
      // (a multiplier on the move from a buff counts as the row's own: Xingqiu's C4 on his Skill)
      const sp = (h.special?.(bc) ?? 1) * (1 + (ts.total[c][`${h.move}_dmg_mult`] ?? 0))
      // the scaled part with the character's own stats, for rows gcsim logs only as flat damage (EM + DEF scalings)
      const flat = (typeof sc === 'function' ? sc({ stats: ts.total[c], talentLevel: lv }) : Object.entries(sc).reduce((acc, [st, arr]) => acc + at(arr) * (ts.total[c][st] ?? 0), 0)) * sp
      // a flat addition of the row itself that gcsim counts in the talent % (Skirk's Havoc: Ruin, Serpent's Subtlety)
      const ex = h.extra?.(bc)
      const inc = ex && ts.total[c].atk ? (ex[`${h.move}_dmgInc`] ?? 0) / ts.total[c].atk : 0
      // a row on HP, DEF or EM alone, which gcsim logs as flat damage with the row's flat addition in it (Mualani's
      // Burst with her A4 stacks): the addition as a share of that stat, part of the multiplier compared
      const only = typeof sc === 'function' ? [] : Object.keys(sc)
      const incS = only.length === 1 && only[0] !== 'atk' && ts.total[c][only[0]] ? ((ex?.[`${h.move}_dmgInc`] ?? 0) + (ts.total[c][`${h.move}_dmgInc`] ?? 0)) / ts.total[c][only[0]] : 0
      const parts = h.parts?.map((p) => at(p) * sp)
      // the flat addition of an ATK row, which gcsim logs beside the talent % (Ayato's Namisen stacks)
      // (a row whose scaling is worked out by a function counts when ATK alone moves it)
      const add = (typeof sc === 'function' ? mv0 > 0 && Math.abs(mvA - mv0) < 1e-9 : only.length === 1 && only[0] === 'atk') ? (ex?.[`${h.move}_dmgInc`] ?? 0) + (ts.total[c][`${h.move}_dmgInc`] ?? 0) : undefined
      if (h.simTalent) {
        const ls = hitTalentLevel(m, kit, h.simTalent, ts.total[c])
        const atS = (arr: number[] | undefined) => (arr ? arr[Math.min(ls, arr.length) - 1] : 0)
        const ms = typeof sc === 'function' ? sc({ stats: unit, talentLevel: ls }) : Object.values(sc).reduce((acc, arr) => acc + atS(arr), 0)
        // (a row gcsim logs as flat damage alone, on HP: that amount at gcsim's level too)
        const fs = (typeof sc === 'function' ? sc({ stats: ts.total[c], talentLevel: ls }) : Object.entries(sc).reduce((acc, [st, arr]) => acc + atS(arr) * (ts.total[c][st] ?? 0), 0)) * sp
        if (ls !== lv) return { h, bc, mv: ms * sp, mv0: ms, mvA: ms * sp, flat: fs, inc, incS, add, parts }
      }
      if (h.simMv !== undefined) return { h, bc, mv: h.simMv * sp, mv0: h.simMv, mvA: h.simMv * sp, flat, inc, incS, add, parts }
      const sim = h.simSpecial?.(bc) ?? 1
      return { h, bc, mv: mv0 * sp * sim, mv0, mvA: mvA * sp * sim, flat, inc, incS, add, parts }
    }).flatMap((x) => { const si = x.h.simInc?.(x.bc); return si ? [x, { ...x, mv: x.mv + si }] : [x] })
    // equal multipliers on different talents (Eula's hold Skill and Burst both 442.08%): prefer the talent of the
    // character's last Skill/Burst action
    const among = (list: ReturnType<typeof rows>, element?: Element) => {
      // (rows a hair apart, Sandrone's Bombardment 149.97% and her Stellar-Conduct beam 150.1%: the nearer one)
      // (rows of one multiplier that the hit's name tells apart, GcsimTimeline.abilRows: Nefer's Shade 1 at 172.8% of EM
      // and her second Phantasm hit at 57.66% ATK + 115.14% EM: the named one)
      const pick = (ok: (x: (typeof list)[number]) => boolean) => (named ? list.find((x) => ok(x) && x.h.id === named) : undefined) ?? list.find((x) => ok(x) && x.h.talent === prefer) ?? list.filter(ok).reduce<(typeof list)[number] | undefined>((b, x) => (!b || Math.abs(x.mv + x.incS - mv) < Math.abs(b.mv + b.incS - mv) - 1e-9 ? x : b), undefined)
      // (loose: only the row's base multiplier fits, not what its state makes of it: a retry of the state may fit whole)
      // (rows of one multiplier that differ by a flat addition, Yae Miko's Sakura bolt and its enhanced one: the row whose
      // addition is the one gcsim logged)
      const fits = (x: (typeof list)[number]) => gfl !== undefined && x.add !== undefined && x.add > 0 && Math.abs(x.add - gfl) <= 0.01 * gfl + 1
      const exact = pick((x) => near(x.mv + x.incS, mv) && fits(x)) ?? pick((x) => near(x.mv + x.incS, mv))
      const whole = exact ?? pick((x) => near(x.mv, mv)) ?? pick((x) => near(x.mv0, mv)) ?? pick((x) => x.mvA > 0 && x.mvA < x.mv && near(x.mvA, mv)) ?? pick((x) => x.inc > 0 && near(x.mv + x.inc, mv))
      if (whole) return { h: whole.h, share: undefined as number | undefined, element, loose: (!exact && (whole.mv !== whole.mv0 || whole.incS > 0)) || (gfl !== undefined && whole.add !== undefined && Math.abs(whole.add - gfl) > 0.01 * gfl + 1) }
      // one of n equal parts of a row ("67.6%+67.6%"), which gcsim logs as separate hits
      for (const n of [2, 3]) {
        const part = list.find((x) => near(x.mv / n, mv))
        if (part) return { h: part.h, share: 1 / n, element }
      }
      // one hit of a row shown as a total of unequal hits (Bennett's charged Skill "142.8%+156.4%")
      for (const x of list) { const p = x.parts?.find((v) => near(v, mv)); if (p && x.mv > 0) return { h: x.h, share: p / x.mv, element } }
      const byFlat = fl ? pick((x) => x.flat > 0 && Math.abs(x.flat / fl - 1) < 0.015) : undefined
      if (byFlat) return { h: byFlat.h, share: undefined as number | undefined, element }
      return undefined
    }
    // the kit's rows of this element; else a Physical Normal/Charged/Plunging row that someone's infusion turned into
    // this element (Candace's Burst, Chongyun's field, Bennett C6, a kit whose own infusion has no twin rows)
    // a row named for the hit (GcsimTimeline.abilRows): it keeps the flat damage gcsim made it with, as a share of the
    // row's with the stats as they stand at the hit
    if (only) {
      const x = rows(false).find((r) => r.h.id === only)
      return x ? { h: x.h, share: fl && x.flat > 0 ? fl / x.flat : undefined, element: undefined as Element | undefined } : undefined
    }
    if (consOf) { const own = among(rows(false).filter((x) => x.h.id.startsWith(consOf!))); if (own && own.share === undefined) return own }
    if (consOf && stellarOf === null) { stellarOf = undefined; const own = among(rows(false).filter((x) => x.h.id.startsWith(consOf!))); stellarOf = null; if (own && own.share === undefined) return own }
    const first = among(rows(false)) ?? among(rows(true), e)
    // (a Stellar hit gcsim names without its reaction, Sandrone's C4 cannon: any row once no plain one fits)
    if (first || stellarOf !== null) return first
    stellarOf = undefined
    const any = among(rows(false)) ?? among(rows(true), e)
    stellarOf = null
    return any
  }
  // frame and on-field character whose conditions a hit uses (snapshot rules)
  // (the character on the field as the hit lands, where its buffs are read in another's state without a snapshot
  // time: a hit built while its own character was on the field; set effects timed by the field read it)
  const fieldOf = (ev: Fixture['hits'][number], w: { f: number; a: number }) => (w.f >= ev.f - 1 && w.a !== ev.a && ev.a !== undefined ? { field: ev.a } : {})
  const when = (ev: Fixture['hits'][number]): { f: number; a: number } => {
    // a hit whose snapshot frame the fixture names (e.g. Lyney's Pyrotechnic Strike: when its Grin-Malkin Hat appeared)
    if (ev.snap !== undefined) return { f: ev.snap + 1, a: ev.a }
    const snap = tl.snapshot?.find((s) => s.c === ev.c && s.abil.test(ev.abil))
    // (no rule of its own: a hit built while its character was on the field and landing after the swap keeps the
    // on-field values of what depends on that, as Symphonist of Scents' ATK on Escoffier's Frosty Parfait)
    if (!snap) return { f: ev.f, a: ev.sa === ev.c && ev.src !== undefined ? ev.sa : ev.a }
    // 'source': the frame gcsim built the attack on (a hit that lands some frames after its stats were taken)
    // (one built before the pass, in a looped run the last pass's, as the Stone Stele a C1 Zhongli keeps standing: the
    // pass's own one of the same ability stands for it, the state before the pass being outside the window)
    if (snap.at === 'source' && ev.src !== undefined && ev.src < 0) {
      const own = fx.hits.filter((h) => h.c === ev.c && h.abil === ev.abil && h.src !== undefined && h.src >= 0).sort((x, y) => x.src! - y.src!)[0]
      if (own) return { f: own.src! + 1, a: own.sa ?? own.a }
    }
    if (snap.at === 'source' && (ev.src !== undefined || !snap.orCast)) return ev.src !== undefined ? { f: ev.src + 1, a: ev.sa ?? ev.a } : { f: ev.f, a: ev.a }
    const cast = fx.actions.filter((x) => x.c === snap.c && (Array.isArray(snap.action) ? (snap.action as string[]).includes(x.a) : x.a === snap.action) && x.f <= ev.f).pop()
    if (!cast) return { f: ev.f, a: ev.a }
    if (snap.at === 'cast' || snap.at === 'source') return { f: cast.f + 1, a: snap.c }
    const first = fx.hits.find((h) => h.c === ev.c && h.abil === ev.abil && h.f >= cast.f)!
    return { f: first.f, a: first.a }
  }
  const matches: GcsimMatch[] = []
  const unmatched: string[] = []
  // (a status a hit spends, as Klee's Explosive Spark: gcsim logs no end for it)
  const spent = new Set<object>()
  const key = (c: number) => base.members[c].key
  // hits that only match as a group: gcsim splits multi-part rows ("Fatal Rainscreen 0", "... 1") that this engine shows as one total
  const pending = new Map<string, { mv: number; avg: number; t: number; f: number; hf: number; off?: string[]; a: number; c: number; e: Element; amp: string; names: string[]; parts: { t: number; mv: number; avg: number; amp: string }[] }>()
  // Lunar reactions: one gcsim entry per reaction hit, owned by the character that last triggered it, with the
  // contributing characters logged just before; this engine combines their contributions (0.6 / 0.3 / 0.05 / 0.05)
  const lunarHits: { f: number; r: Lunar | 'stellarswirl' | 'stellardetonation'; mult?: number; c: number; contrib: number[]; avg: number; a: number; ev: Fixture['hits'][number] }[] = []
  // (Stellar Swirl: each reaction adds a stack to the vortex, whose Detonation hits at 2, or at 3 from three stacks)
  let sswStacks = 0, sswAt = -1
  for (const ev of fx.hits) {
    if (ev.abil === 'Stellar Swirl' || ev.abil === 'Stellar Swirl Detonation') {
      const det = ev.abil !== 'Stellar Swirl'
      if (!det && ev.f !== sswAt) { sswStacks = Math.min(6, sswStacks + 1); sswAt = ev.f }
      // (our build logs the Detonation's own multiplier: a window's first may carry stacks from before it)
      lunarHits.push({ f: ev.f, r: det ? 'stellardetonation' : 'stellarswirl', mult: det ? ev.modStats?.['ssw-det']?.mult ?? (sswStacks >= 3 ? 3 : 2) : 0.75, c: ev.c, contrib: ev.contrib ?? [ev.c], avg: ev.avg, a: ev.a, ev })
      if (det) sswStacks = 0
      continue
    }
    const lunar = LUNAR_ABIL[ev.abil]
    if (lunar) { lunarHits.push({ f: ev.f, r: lunar, c: ev.c, contrib: ev.contrib ?? [ev.c], avg: ev.avg, a: ev.a, ev }); continue }
    // Ocean-Hued Clam's Sea-Dyed Foam: 90% of the healing it gathered, which gcsim logs as the hit's flat DMG (this engine
    // does not compute healing); only the enemy's Physical RES reduces it
    if (ev.abil === 'Sea-Dyed Foam' && ev.fl) {
      const w = when(ev)
      matches.push({ event: { t: ev.f / 60, member: ev.c, flat: ev.fl, element: 'physical', label: 'Sea-Dyed Foam', conds: condsAt(w.f, ev.c, w.a, { e: 'physical', fl: ev.fl, abil: ev.abil, a: ev.a, mods: ev.mods, modStats: ev.modStats }, ev.f), active: w.a }, gcsim: ev.avg, label: `${key(ev.c)}.foam` })
      continue
    }
    // direct Lunar hits gcsim logs under the reaction's element: matched by name
    const named = NAMED_HITS.find((x) => x.abil.test(ev.abil) && base.members[ev.c]?.key === x.key && (x.e === undefined || x.e === ev.e) && (!x.status || live(ev.src ?? ev.f, x.status, ev.c).some((y) => !spent.has(y) && !!spent.add(y))))
    if (named) {
      const w = when(ev)
      const conds = condsAt(w.f, ev.c, w.a, { e: ELE[ev.e], fl: ev.fl, hp: ev.hp, off: ev.off, mv: ev.mv, abil: ev.abil, a: ev.a, mods: ev.mods, modStats: ev.modStats }, ev.f)
      // (amplified like any hit: Klee's Charged Attack with a spark may Vaporize)
      const amp = (ev.amp || undefined) as AmpOrCatalyze | undefined
      matches.push({ event: { t: ev.f / 60, member: ev.c, hit: named.hit, conds, active: w.a, ...fieldOf(ev, w), ...(amp ? { reaction: amp } : {}) }, gcsim: ev.avg, label: `${key(ev.c)}.${named.hit}${amp ? `+${amp}` : ''}` })
      continue
    }
    const amp = (ev.amp || undefined) as AmpOrCatalyze | undefined
    const w = when(ev)
    const mv = ev.mv || (ev.fl && ev.hp ? ev.fl / ev.hp : 0)
    const conds = condsAt(w.f, ev.c, w.a, { e: ELE[ev.e], fl: ev.fl, hp: ev.hp, off: ev.off, mv: ev.mv, abil: ev.abil, a: ev.a, mods: ev.mods, modStats: ev.modStats }, ev.f)
    const lastAct = fx.actions.filter((x) => x.c === ev.c && x.f <= ev.f && /^(skill|burst)/.test(x.a)).pop()?.a.replace(/\[.*$/, '')
    consOf = /\(C([1-6])\)/.exec(ev.abil ?? '')?.[1]; consOf = consOf && `c${consOf}`
    stellarOf = /\(Stellar[- ]Conduct\)/.test(ev.abil ?? '') ? 'stellarconduct' : /\(Stellar[- ]Swirl\)/.test(ev.abil ?? '') ? 'stellarswirl' : null
    const byName = tl.abilRows?.find(([c, re]) => c === ev.c && re.test(ev.abil))?.[2]
    let found = findHit(conds, w.a, ev.c, ELE[ev.e], mv, lastAct, ev.mv ? undefined : ev.fl, tl.retry && ev.mv ? ev.fl ?? 0 : undefined, undefined, byName)
    if ((!found || ('loose' in found && found.loose)) && tl.retry) {
      const was = found
      found = undefined
      for (const [k, vals] of Object.entries(tl.retry)) {
        for (const v of vals) { const f = findHit({ ...conds, [k]: v }, w.a, ev.c, ELE[ev.e], mv, lastAct, ev.mv ? undefined : ev.fl, ev.mv ? ev.fl ?? 0 : undefined); if (f && !('loose' in f && f.loose)) { found = f; conds[k] = v; break } }
        if (found) break
      }
      found ??= was
    }
    if (!ev.mv && ev.fl) {
      // (flat damage off a stat that moved between the attack's making and its landing, as Furina's off the Max HP her
      // C2 keeps changing: the multiplier read back from it fits no row, or by chance another one)
      const id = tl.abilRows?.find(([c, re]) => c === ev.c && re.test(ev.abil))?.[2]
      if (id && (!found || found.h.id !== id || found.share !== undefined || ('loose' in found && found.loose))) found = findHit(conds, w.a, ev.c, ELE[ev.e], -1, lastAct, ev.fl, undefined, id) ?? found
    }
    // rows split into unequal parts (Hu Tao's "Fatal Rainscreen 0" / "1") still match as a group below
    if (found) {
      const hit = found.h
      matches.push({ event: { t: ev.f / 60, member: ev.c, hit: hit.id, conds, active: w.a, ...fieldOf(ev, w), reaction: amp, share: found.share, ...(found.element ? { element: found.element } : {}), ...(w.f < ev.f - 1 || (ev.src !== undefined && (amp === 'aggravate' || amp === 'spread')) ? { ...(w.f < ev.f - 1 ? { snap: (w.f - 1) / 60 } : {}), ...(amp === 'aggravate' || amp === 'spread' ? { live: { conds: condsAt(ev.f, ev.c, ev.a, { e: ELE[ev.e], fl: ev.fl, off: ev.off, mv: ev.mv, abil: ev.abil, a: ev.a, mods: ev.mods, modStats: ev.modStats, liveRead: true }, ev.f), active: ev.a } } : {}) } : {}) }, gcsim: ev.avg, label: `${key(ev.c)}.${hit.id}${found.share ? ' (part)' : ''}${amp ? `+${amp}` : ''}` })
      continue
    }
    // split parts differ only in their last number: "Fatal Rainscreen 0"/"1", "Ravaging Confession (Hit 1)"/"(Hit 2)"
    // (parts may react differently: the first of Xingqiu's two Rainscreen hits vaporizes, the second finds no Pyro)
    const gk = `${ev.c}|${ev.abil.replace(/\d+(\)?)$/, '$1')}`
    const g = pending.get(gk) ?? { mv: 0, avg: 0, t: ev.f / 60, f: w.f, hf: ev.f, a: w.a, c: ev.c, e: ELE[ev.e], amp: ev.amp, names: [], off: ev.off, parts: [] }
    g.mv += mv; g.avg += ev.avg; g.names.push(ev.abil); g.parts.push({ t: ev.f / 60, mv, avg: ev.avg, amp: ev.amp })
    // the group's first hit stands for it (rejected mods, live statuses)
    const gConds = condsAt(g.f, g.c, g.a, { e: g.e, off: g.off }, g.hf)
    consOf = undefined
    stellarOf = undefined
    const gf = findHit(gConds, g.a, g.c, g.e, g.mv)
    const gh = gf?.h, gEle = gf?.element ? { element: gf.element } : {}
    if (gh && g.parts.every((p) => p.amp === g.amp)) {
      matches.push({ event: { t: g.t, member: g.c, hit: gh.id, conds: gConds, active: g.a, reaction: (g.amp || undefined) as AmpOrCatalyze | undefined, ...gEle }, gcsim: g.avg, label: `${key(g.c)}.${gh.id}${g.amp ? `+${g.amp}` : ''}` })
      pending.delete(gk)
    } else if (gh) {
      // each part as its share of the row, with its own reaction
      for (const p of g.parts) matches.push({ event: { t: p.t, member: g.c, hit: gh.id, conds: gConds, active: g.a, reaction: (p.amp || undefined) as AmpOrCatalyze | undefined, share: p.mv / g.mv, ...gEle }, gcsim: p.avg, label: `${key(g.c)}.${gh.id} (part)${p.amp ? `+${p.amp}` : ''}` })
      pending.delete(gk)
    } else pending.set(gk, g)
  }
  // hits no kit row matches are named in `unmatched` and stay in the rotation with gcsim's own expected damage, so a
  // run never loses damage silently
  for (const g of pending.values()) {
    unmatched.push(`${key(g.c)} ${g.names.join(' + ')} (${g.e} ${g.mv.toFixed(4)})`)
    g.parts.forEach((p, i) => matches.push({ event: { t: p.t, member: g.c, flat: p.avg, raw: true, element: g.e, label: g.names[i], active: g.a, ...(p.amp ? { reaction: p.amp as AmpOrCatalyze } : {}) }, gcsim: p.avg, label: `${key(g.c)}.gcsim:${g.names[i]}` }))
  }
  for (const g of lunarHits) {
    // every contributor's part is built from that character's own state (an effect that is on one of them only, as
    // Sucrose's A1 on the swirled element's members); gcsim lists no modifiers with the reaction's hit but the
    // Ascendant Gleam bonus
    const gleam = g.ev.modStats?.['ascendant-gleam']
    const hit0: Query['hit'] = { e: ELE[g.ev.e], reactionPart: true, ...(gleam ? { modStats: { 'ascendant-gleam': gleam } } : {}) }
    // (a Stellar Swirl contributor's part has its own list in gcsim's log)
    // (the reaction hit's own RES modifiers, as Viridescent Venerer's Cryo shred on a Detonation, stand for every part:
    // a part's list has its contributor's stat modifiers only)
    const resKeys = (g.ev.mods ?? []).filter((x) => x.startsWith('res:')).map((x) => x.slice(4))
    const resMods = resKeys.flatMap((k) => [k, `res:${k}`]), resStats = Object.fromEntries(resKeys.filter((k) => g.ev.modStats?.[k]).map((k) => [k, g.ev.modStats![k]]))
    const hitOf = (i: number): Query['hit'] => { const ci = g.ev.contribInfo?.[i]; return ci ? { e: ELE[g.ev.e], abil: g.ev.abil, reactionPart: true, mods: ci.mods ? [...ci.mods, ...resMods] : undefined, modStats: { ...resStats, ...ci.modStats } } : hit0 }
    const hit = hitOf(g.c)
    // (a Lunar reaction's parts are worked out on its source frame and land some frames later: the state of that frame,
    // as a Burst's buff that ended in between still counted)
    const at = g.r !== 'stellarswirl' && g.r !== 'stellardetonation' && g.ev.src !== undefined && g.ev.src >= 0 && g.ev.src < g.f ? g.ev.src + 1 : g.f
    // (the reaction is credited to its trigger, who need not be among those whose parts count: at least the first of them)
    const condsBy = Object.fromEntries(g.contrib.filter((i) => i !== g.c || g.ev.contribInfo).map((i) => [i, condsAt(at, i, g.a, hitOf(i))]))
    matches.push({ event: { t: g.f / 60, reaction: g.r, ...(g.mult !== undefined ? { mult: g.mult } : {}), contributors: g.contrib, count: 1, owner: g.c, conds: condsAt(at, g.c, g.a, hit), ...(Object.keys(condsBy).length ? { condsBy } : {}), active: g.a }, gcsim: g.avg, label: `${key(g.c)}.${g.r}` })
  }
  // a transformative reaction is logged without modifiers: its owner's gear effects are read off that character's own
  // hits. The first hit built within 2s after it comes first (what the reaction itself set off, as Gilded Dreams' EM,
  // is already up for its damage), else the latest one before it that is not an old snapshot
  const gearOf = (c: number, f: number): Query['hit'] | undefined => {
    let next: Fixture['hits'][number] | undefined, prev: Fixture['hits'][number] | undefined
    for (const h of fx.hits) {
      if (h.c !== c || !h.mods) continue
      if ((h.src ?? h.f) > f && h.f - f <= 120 && (!next || h.f < next.f)) next = h
      if (h.f <= f && f - h.f <= 120 && (h.src === undefined || h.f - h.src <= 60) && (!prev || h.f >= prev.f)) prev = h
    }
    const best = next ?? prev
    return best ? { e: ELE[best.e], a: best.a, mods: best.mods, modStats: best.modStats } : undefined
  }
  // (a fresh run's log has the modifiers of every hit; an older sample knows nothing of a reaction's crit)
  const fresh = fx.hits.some((h) => h.mods)
  for (const ev of fx.trans) {
    const r = TRANS[ev.r]
    if (!r) { unmatched.push(`reaction ${ev.r}`); continue }
    const conds = condsAt(ev.f, ev.c, ev.a ?? ev.c, undefined, ev.f, gearOf(ev.c, ev.f))
    // Nahida's C2 lets the Bloom family and Burning crit on enemies her Seed of Skandha marks: as gcsim had it for this hit
    if (fresh && NAHIDA_C2.has(r) && base.members.some((m) => m.key === 'Nahida' && m.constellation >= 2)) conds['Nahida.c2Marked'] = !!ev.crit
    // Mona's C1 is on the member for 8s from a hit on an Omen enemy: as gcsim had it when it worked the reaction out
    if (fresh && ev.rb && base.members.some((m) => m.key === 'Mona' && m.constellation >= 1)) { const v = Number(ev.rb['mona-c1']) || 0; conds['Mona.c1Active'] = v > 0; conds['Mona.c1OffField'] = v > 0.2 }
    // Mizuki's C1 adds to one Swirl per mark on the enemy (3s of every 3.5s): gcsim names the Swirls that took it
    if (fresh && r === 'swirl' && base.members.some((m) => m.key === 'YumemizukiMizuki' && m.constellation >= 1)) { conds['YumemizukiMizuki.c1Awaiting'] = ev.proc === 'mizuki-c1'; if (ev.procAdd) conds['YumemizukiMizuki.c1Em'] = ev.procAdd / 11 }
    matches.push({ event: { t: ev.f / 60, trans: r, member: ev.c, swirlEle: r === 'swirl' ? ev.ele as Element : undefined, conds, active: ev.a ?? ev.c }, gcsim: ev.avg, label: `${key(ev.c)}.${r}` })
  }
  const events: RotationEvent[] = matches.map((m) => m.event).sort((a, b) => a.t - b.t)
  const last = Math.max(...fx.hits.map((h) => h.f), ...fx.trans.map((h) => h.f))
  // gcsim's HP, Bond of Life, Fanfare and healing over the rotation, per character (for the timeline)
  const KIND: Record<string, NonNullable<Rotation['meters']>[number]['kind']> = { h: 'hp', D: 'bond', B: 'bond', F: 'fanfare', HL: 'heal' }
  const meters: NonNullable<Rotation['meters']> = []
  for (const c of fx.counters) {
    const kind = KIND[c.k]
    if (!kind || c.c < 0 || c.f > last) continue
    let m = meters.find((x) => x.member === c.c && x.kind === kind)
    if (!m) meters.push((m = { member: c.c, kind, pts: [] }))
    m.pts.push({ t: c.f / 60, v: c.v })
  }
  // (a line that never moves says nothing: full HP all along, no Bond of Life)
  const shown = meters.filter((m) => m.kind === 'heal' || m.pts.some((p) => Math.abs(p.v - m.pts[0].v) > 0.01) || (m.kind !== 'hp' && m.pts[0].v > 0))
  return { rotation: { duration: sampleSeconds(fx), ...(fx.len ? { looped: fx.len / 60 } : {}), ...(fx.once ? { once: true as const } : {}), rotations: tl.rotations ?? 1, active: base.active, events, meters: shown.length ? shown : undefined, ...aurasOf(fx) }, matches, unmatched }
}
