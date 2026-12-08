// Core types. Stat keys follow Genshin Optimizer naming so kits can be ported from GO sheets:
//   hp, hp_, atk, atk_, def, def_, eleMas, enerRech_, critRate_, critDMG_,
//   <ele>_dmg_, <move>_dmg_, dmg_, <ele>_critRate_, <ele>_critDMG_, <ele>_dmgInc, <move>_dmgInc,
//   <lunar>_dmg_, <lunar>_baseDmg_, <lunar>_dmgInc, <lunar>_directDmgInc, <lunar>_reactionDmgInc,
//   <lunar>_specialDmg_ (Elevation), <lunar>_critDMG_, <ele>_enemyRes_, enemyDefRed_, enemyDefIgn_
// Percent stats are fractions (0.466 = 46.6%).

export type Stats = Record<string, number>
/** what buffs return; empty branches may leave keys undefined */
export type StatsOut = Record<string, number | undefined>
export type Element = 'pyro' | 'hydro' | 'electro' | 'cryo' | 'anemo' | 'geo' | 'dendro' | 'physical'
export type Move = 'normal' | 'charged' | 'plunging' | 'skill' | 'burst' | 'other'
export type Lunar = 'lunarcharged' | 'lunarbloom' | 'lunarcrystallize'
export type Talent = 'auto' | 'skill' | 'burst'
export type Lang = 'en' | 'ru'
export type Text = Record<Lang, string>

export interface WeaponInput {
  key: string
  level: number
  /** as MemberInput.ascended */
  ascended?: boolean
  refinement: number // 1..5
}

export type SubKey =
  | 'hp' | 'hp_' | 'atk' | 'atk_' | 'def' | 'def_' | 'eleMas' | 'enerRech_' | 'critRate_' | 'critDMG_'

export interface ArtifactInput {
  /** set key -> pieces (2 or 4) */
  sets: Record<string, number>
  sands: string
  goblet: string
  circlet: string
  /** liquid (non-fixed) substat rolls; KQMS adds 2 fixed rolls of every substat */
  liquid: Partial<Record<SubKey, number>>
  /** the player's own artifacts (imported): the sum of their main and sub stats, which then replaces the KQMS
   * standard above (sets still come from `sets`) */
  real?: Partial<Record<string, number>>
}

export interface MemberInput {
  key: string
  level: number
  constellation: number
  /** false: not yet ascended at a cap level (the game's 80/80); default true (80/90) */
  ascended?: boolean
  talents: Record<Talent, number> // displayed level before C3/C5 boosts
  weapon: WeaponInput
  artifacts: ArtifactInput
  /** where the stats come from: 'kqm' (liquid rolls), 'screen' (the player's character screen, fitted into
   * artifacts.real: engine/screen.ts), 'mine' (imported or library artifacts in artifacts.real). Undefined: KQM, or
   * Mine when artifacts.real is set (old links) */
  mode?: 'kqm' | 'screen' | 'mine'
  /** Stats mode: the player has typed numbers (artifacts.real is their fit); unlocked, the slot follows KQM */
  screenLocked?: boolean
  /** Stats mode: the numbers were read with this team (elemental resonance on the screen) */
  screenInTeam?: boolean
  /** Mine mode: the library build the slot came from (this device only; on another device the slot is a snapshot) */
  buildId?: string
  /** the build's revision when the slot took it (a newer one in the library can be pulled) */
  buildRev?: number
  /** only the holder of a weapon or set added on its own (an Alchemy modifier): its gear's effects count, its kit's
   * buffs and rows, its element, Moonsign and region do not */
  ghost?: boolean
}

export interface Enemy {
  level: number
  res: number // base RES for all elements
  /** RES to particular elements where it differs from `res` (a boss's 70% to its own element) */
  resBy?: Partial<Record<Element, number>>
  /** elements the enemy takes no damage from (a Pyro Regisvine's core to Pyro...): their hits and reactions deal 0 */
  immune?: Element[]
  /** how many such enemies (1 when undefined): gcsim places them side by side and its run counts the hits on each */
  count?: number
  /** the enemy picked from the list, if any (its name for the page; level, RES and HP come from it) */
  kind?: string
  /** the enemy's HP when the fight is "until it dies": conditions on its HP follow the damage dealt, the rotation ends
   * at the kill (undefined: those conditions are estimates, the share of a fight spent there) */
  hp?: number
}

/** Toggle / slider values for conditional buffs, keyed "<owner>.<id>". */
export type Conds = Record<string, number | boolean | string | undefined>

export interface TeamCtx {
  members: MemberInput[]
  /** index of the on-field character */
  active: number
  conds: Conds
  enemy: Enemy
  /** the party's Moonsign and Hexerei counts given by hand (Alchemy: a character without its teammates); the tally
   * takes the larger of these and the members' own */
  counts?: { moonsign?: number; hexerei?: number }
}

/** What a buff can read while it is evaluated. */
export interface BuffCtx {
  team: TeamCtx
  /** member that owns the buff (character, weapon or set holder) */
  owner: number
  /** member receiving the buff */
  target: number
  /** stats from the previous iteration (fixed-point), indexed by member */
  total: Stats[]
  /** stats before percentage conversions are applied, previous iteration */
  premod: Stats[]
  cond: (id: string) => number | boolean | string | undefined
  tally: Tally
  /** character + weapon base HP/ATK/DEF (what % bonuses scale), indexed by member */
  base: { hp: number; atk: number; def: number }[]
  member: (i: number) => MemberInput
}

export interface Tally {
  element: Record<string, number>
  moonsign: number
  /** Hexerei characters in the party (Witch's Homework done); 2+ unlock their "Hexerei: Secret Rite" passives */
  hexerei: number
}

export type BuffTarget = 'self' | 'team' | 'others' | 'active'

export interface CondDef {
  id: string
  label: Text
  /** boolean toggle or a list of numeric options */
  kind: 'toggle' | 'stacks'
  max?: number
  /** cap that depends on the team (wins over `max`), e.g. a stack limit raised by a constellation */
  maxFor?: (team: TeamCtx, owner: number) => number
  /** labels of options 1..max when they are choices rather than counts (an element, a mode) */
  options?: Text[]
  default?: number | boolean
  /** default that depends on the team (wins over `default`), e.g. how many reaction kinds the party can trigger */
  defaultFor?: (team: TeamCtx, owner: number) => number | boolean
}

export interface Buff {
  id: string
  label: Text
  target: BuffTarget
  /** omitted = always active */
  cond?: CondDef
  /** minimum constellation / ascension phase, character buffs only */
  minConst?: number
  /** the last constellation it acts at, where a higher one replaces it (Mualani's C1 condition, which her C6 makes always on) */
  maxConst?: number
  minAsc?: number
  /** further conditions the buff reads (GO weapon/set sheets), listed in the UI like `cond` */
  conds?: CondDef[]
  /** shown on the game's character screen (the Stats mode fits against that screen, engine/screen.ts). Default: buffs
   * without a condition are, buffs with one are not; set it where the game differs (a combat-only buff without a
   * condition: false; a condition the screen shows as met: true, at its default) */
  screen?: boolean
  value: (ctx: BuffCtx) => StatsOut
}

export type Stellar = 'stellarconduct' | 'stellarswirl'

export type HitKind =
  | { type: 'talent'; scaling: Partial<Record<'atk' | 'def' | 'hp' | 'eleMas', number[]>> | ((ctx: HitCtx) => number) }
  | { type: 'lunarDirect'; lunar: Lunar; scaling: Partial<Record<'atk' | 'def' | 'hp' | 'eleMas', number[]>> }
  /** Stellar Glimmer direct damage (GO stellarDmgNode): Stellar-Conduct or Stellar Swirl, RES of `resist` */
  | { type: 'stellarDirect'; stellar: Stellar; resist: Element; scaling: Partial<Record<'atk' | 'def' | 'hp' | 'eleMas', number[]>> | ((ctx: HitCtx) => number) }

export interface HitDef {
  id: string
  label: Text
  talent: Talent
  element: Element
  move: Move
  kind: HitKind
  /** extra stats local to this hit (e.g. Zibai A1 on Stride 2) */
  extra?: (ctx: BuffCtx) => StatsOut
  /** special multiplier on the scaled part (GO specialMultiplier), e.g. Zibai C4 */
  special?: (ctx: BuffCtx) => number
  /** the multiplier gcsim logs for this row where it differs from the game's (gcsim's own slip): its hit is paired by
   * this value, the damage stays the game's */
  simMv?: number
  /** a factor gcsim puts on this row in a state where the game does not (its own slip): its hit is paired with the
   * factor, the damage stays the game's */
  simSpecial?: (ctx: BuffCtx) => number
  /** an addition to the row's multiplier that gcsim makes where the game does not (its own slip; Mualani's C1 on a
   * Sharky's Bite that is not a Surging one): its hit is paired with the addition, the damage stays the game's */
  simInc?: (ctx: BuffCtx) => number
  /** the talent whose level gcsim reads this row at, where it is not the row's own (Mavuika's Flamestrider attacks,
   * rows of her Skill that gcsim scales with the Normal Attack level): its hit is paired at that level */
  simTalent?: Talent
  /** the row's separate hits when it is shown as their total ("67.6%+81.2%"): multiplier arrays by talent level, so a
   * rotation that logs one of them alone can still be paired with the row */
  parts?: number[][]
  /** hit exists only under a condition, e.g. Moonsign >= 2 */
  enabled?: (ctx: BuffCtx) => boolean
  /** a row this kit also gives the other party members (Nicole's Arcane Projections, "considered as having been dealt
   * by" the character): each of them deals it with their own stats and element, at this kit's talent level; its
   * extra/special/enabled see this kit's owner as owner and the member dealing it as target (engine/rows.ts) */
  lend?: { label: Text }
}

export interface HitCtx {
  stats: Stats
  talentLevel: number
}

export interface Kit {
  key: string
  isMoonsign?: boolean
  /** talents raised by +3 at C3 and C5 */
  c3: Talent
  c5: Talent
  hits: HitDef[]
  buffs: Buff[]
  /** built from talent tables only: no passives, constellations or special mechanics */
  generic?: boolean
  /** ported from one source only (e.g. GO) and not yet checked against an independent one */
  unverified?: boolean
  /** an infusion this character gives the on-field Sword, Claymore or Polearm user (Bennett's C6 field, Chongyun's
   * Skill field): the wielder's physical Normal, Charged and Plunging rows take its element while `when` holds (the
   * giver as owner, the wielder as target) and no infusion of the wielder's own does (engine/registry.ts) */
  teamInfusion?: { element: Element; weapons: string[]; when: (c: BuffCtx) => boolean }
}

export interface GearPassive {
  key: string
  buffs: (refinement: number) => Buff[]
}
