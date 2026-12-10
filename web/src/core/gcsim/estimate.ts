// The rotation's timing before any run: each action's length from gcsim's own frame data (data/frames.json: the
// cancel tables parsed from gcsim's sources, and gcsim runs of each character's basic strings for the hitlag and for
// characters whose tables could not be parsed), how much of its animation the next action cuts, the swaps between
// characters (gcsim: 12 frames, and a swap at most once a second) and the waits for a Skill or Burst still on
// cooldown (the game's CD from the talent tables; charges as gcsim gives them). Energy is not counted: the site's
// looped runs assume Bursts are ready, as KQM standards do. gcsim's run is what counts; this is the estimate shown
// before it.
import framesData from '../../data/frames.json'
import cooldownsData from '../../data/cooldowns.json'
import { getCharacter } from '../engine/registry'
import type { GcsimAction } from './config'
import { formsOf, type Form, type Txt } from './forms'
import { spedFrames, spedUp } from '../engine/atkSpd'

type Table = Record<string, number>
interface Frames { cancels?: Record<string, Table | Table[]>; measured?: { seq: Record<string, [string, number, number, number, string][]> } }
const FRAMES = (framesData as unknown as { chars: Record<string, Frames> }).chars

export const SWAP_FRAMES = 12
const SWAP_CD = 60
/** gcsim's cancel-table key for the next action */
const NEXT: Record<string, string> = { attack: 'Attack', charge: 'Charge', aim: 'Aim', skill: 'Skill', burst: 'Burst', dash: 'Dash', jump: 'Jump', walk: 'Walk', wait: 'Wait', high_plunge: 'HighPlunge', low_plunge: 'LowPlunge' }
export const baseOf = (a: string) => a.replace(/[:[].*$/, '')
const holdOf = (a: string) => +(a.match(/hold=(\d)/)?.[1] ?? NaN)
/** skill charges gcsim gives (SetNumCharges in internal/characters) */
const CHARGES: Record<string, (c: number) => number> = {
  Amber: (c) => (c >= 4 ? 2 : 1), Baizhu: (c) => (c >= 1 ? 2 : 1), Ganyu: (c) => (c >= 2 ? 2 : 1), Lynette: (c) => (c >= 4 ? 2 : 1),
  Shenhe: (c) => (c >= 1 ? 2 : 1), Sucrose: (c) => (c >= 1 ? 2 : 1), Xianyun: (c) => (c >= 1 ? 2 : 1), Xiao: (c) => (c >= 1 ? 3 : 2),
  Yelan: (c) => (c >= 1 ? 2 : 1), LanYan: (c) => (c >= 6 ? 2 : 1), Klee: () => 2, Navia: () => 2, YaeMiko: () => 3, Varesa: () => 2,
  Nefer: () => 2,
}

/** A cooldown as gcsim keeps it (template/character/cooldown.go): charges, and the recharges queued one after another,
 * each from the frame the one before it ended; a reset gives one charge back and drops the running recharge, a
 * reduction shortens the running one (a reset when it is shorter than the reduction) */
export class Cooldown {
  queue: number[] = []
  start = 0
  max: number
  left: number
  /** the frame the last reset gave a charge back (a reset can come later than the frame asked: Arlecchino's) */
  since = -Infinity
  constructor(max: number) { this.max = max; this.left = max }
  settle(t: number) { while (this.queue.length && this.start + this.queue[0] <= t) { this.start += this.queue.shift()!; this.left++ } }
  /** the frame a charge is there (t itself when one is) */
  readyAt(t: number) { this.settle(t); return this.left > 0 ? Math.max(t, this.since) : this.start + this.queue[0] }
  use(t: number, len: number) { this.settle(t); if (!this.queue.length) this.start = t; this.queue.push(len); this.left = Math.max(0, this.left - 1); this.since = -Infinity }
  reset(t: number) { this.settle(t); if (this.left >= this.max || !this.queue.length) return; this.left++; this.queue.shift(); this.start = t; this.since = t }
  reduce(t: number, v: number) {
    this.settle(t)
    if (this.left >= this.max || !this.queue.length) return
    const remain = this.start + this.queue[0] - t
    if (v >= remain) this.reset(t); else { this.queue[0] = remain - v; this.start = t }
  }
}

type RuleSt = Record<string, number>
interface CdCtx {
  key: string; a: string; b: string
  /** the action's form (forms.ts) */
  form?: Form
  /** the frame the action starts (after its wait) */
  t: number
  c: number; st: RuleSt
  cd: (k: string) => Cooldown
  /** opponents on the field (Xiao's C6 needs two hit by one Plunge) */
  enemies: number
  /** a member applies Pyro, Hydro, Electro or Cryo (Mizuki's Swirls extend Dreamdrifter, A1) */
  swirl: boolean
}
/** Cooldown rules beyond the talent tables' CD, as gcsim implements them (internal/characters/<name>), each checked
 * against gcsim runs of the same lists at every constellation (chargesAudit.test.ts) */
interface CdRule {
  /** before the member's action at t: a timer that ran out since its last one */
  tick?: (x: CdCtx) => void
  /** how the action takes its cooldown: `free` needs a charge but uses none (Chevreuse's C4 holds), `none` neither
   * waits nor uses one, `len` (and `delay`) its length in frames instead of gcsim's measured one, `key` a cooldown of
   * its own (Cyno's Skill in his Burst), `notBefore` a frame it cannot start before (Fischl's Skill while her Burst's Oz
   * is out); asked once before the wait
   * (`commit` false: the state stays as it is) and once at the frame the action starts */
  use?: (x: CdCtx & { len: number; commit: boolean }) => { free?: boolean; none?: boolean; len?: number; delay?: number; key?: string; notBefore?: number } | undefined
  /** after the action started at t: the cooldowns it resets or shortens */
  after?: (x: CdCtx) => void
  /** the frame a swap away from the character can start (Wanderer cannot leave the field while he flies) */
  swapAt?: (st: RuleSt) => number
  /** the frame any action of the character can start at the earliest (no attacks in Mizuki's Dreamdrifter, Zibai's
   * Stride waits for Radiance), whatever its form */
  block?: (x: CdCtx) => number | undefined
}
const isHoldA = (a: string) => /hold=[1-9]/.test(a)
const isPlunge = (b: string) => b === 'high_plunge' || b === 'low_plunge'
/** the Burst resets the Skill's cooldown (one charge) `delay` frames after it starts */
const burstResets = (minCons = 0, delay = 0): CdRule => ({ after: ({ b, t, c, cd }) => { if (b === 'burst' && c >= minCons) cd('skill').reset(t + delay) } })
const XIANYUN_STATE = [220, 238, 179]
/** a Skill that enters a state and, pressed again in it, leaves it (Nightsoul's Blessing and the like): the cooldown
 * starts when the state ends, at that second press or when its time is up (`dur`; else gcsim's measured delay, the
 * state's length when it is left alone); `swap`: no swap out while in it (gcsim ActionReady) */
const toggle = (o: { dur?: number; swap?: boolean } = {}): CdRule => ({
  use: ({ b, t, st }) => (b !== 'skill' ? undefined : t < (st.on ?? -1) ? { none: true } : o.dur !== undefined ? { delay: o.dur } : undefined),
  after: ({ key, b, t, c, st, cd }) => {
    if (b !== 'skill') return
    if (t < (st.on ?? -1)) { const q = cd('skill'); if (q.start > t) q.start = t; st.on = -1; return }
    st.on = t + (o.dur ?? gcsimCd(key, 'skill', c)?.delay ?? 0)
  },
  ...(o.swap ? { swapAt: (st: RuleSt) => st.on ?? -1 } : {}),
})
/** the Skill again within `win` frames of a Skill (or in its state) is a move of its own without a cooldown, once */
const recastWindow = (win: (a: string) => [number, number], minCons = 0): CdRule => ({
  use: ({ b, t, c, st }) => (b === 'skill' && c >= minCons && t >= (st.wa ?? Infinity) && t < (st.wb ?? -1) ? { none: true } : undefined),
  after: ({ a, b, t, st }) => {
    if (b !== 'skill') { if (b === 'attack' || b === 'charge') { st.wa = Infinity; st.wb = -1 } return }
    if (t >= (st.wa ?? Infinity) && t < (st.wb ?? -1)) { st.wa = Infinity; st.wb = -1; return }
    const [x, y] = win(a); st.wa = t + x; st.wb = t + y
  },
})
/** while the Burst's state lasts (`dur` frames from its start), the Skill takes no cooldown (`once`: the Skill ends
 * the state) */
const freeInBurst = (dur: number, once = false): CdRule => ({
  use: ({ b, t, st, commit }) => {
    if (b !== 'skill' || t >= (st.q ?? -1)) return undefined
    if (commit && once) st.q = -1
    return { none: true }
  },
  after: ({ b, t, st }) => { if (b === 'burst') st.q = t + dur },
})
const CD_RULES: Record<string, CdRule> = {
  // the Burst brings her Skill back 107 frames in (arlecchino/burst.go)
  Arlecchino: burstResets(0, 107),
  // C1: the Burst resets the Skill (kazuha/burst.go)
  KaedeharaKazuha: burstResets(1),
  // A4: Glacial Illumination resets Icetide Vortex (eula/asc.go)
  Eula: burstResets(),
  // A1: Lightning Fang resets Claw and Thunder (its 18% shorter CD is in gcsim's measured cooldowns; razor/asc.go)
  Razor: burstResets(),
  // A4: the Skill's CD halved inside his Burst's field (12 s; A1's 20% is in the measured cooldowns; bennett/asc.go)
  Bennett: {
    after: ({ b, t, st }) => { if (b === 'burst') st.field = t + 34 + 720 },
    use: ({ b, t, st, len }) => (b === 'skill' && t < (st.field ?? -1) ? { len: Math.floor(len * 0.5) } : undefined),
  },
  // A1: each Sesshou Sakura the Burst destroys resets a charge of the Skill (a Sakura lasts 14 s; yaemiko/kitsune.go)
  YaeMiko: {
    after: ({ b, t, st, cd }) => {
      if (b === 'skill') { st.k3 = st.k2 ?? -1; st.k2 = st.k1 ?? -1; st.k1 = t + 14 * 60 }
      if (b === 'burst') { for (const k of ['k1', 'k2', 'k3']) if ((st[k] ?? -1) > t) cd('skill').reset(t); st.k1 = st.k2 = st.k3 = -1 }
    },
  },
  // C4: after the Burst, two held Skills take no cooldown (6 s; chevreuse/cons.go c4, skill.go skillHold): with the
  // Skill ready before the Burst, three held shots in a row
  Chevreuse: {
    after: ({ b, t, c, st }) => { if (b === 'burst' && c >= 4) { st.c4 = t + 360; st.c4left = 2 } },
    use: ({ a, b, t, c, st, commit }) => {
      if (b !== 'skill' || c < 4 || !isHoldA(a) || t >= (st.c4 ?? -1) || !(st.c4left > 0)) return undefined
      if (commit) st.c4left--
      return { free: true }
    },
  },
  // Cloud Transmogrification: Skyladder up to three times on one cooldown (forms.ts gives the leaps their frames);
  // ended without Driftcloud Wave, the next CD is 3 s shorter; C6: 16 s after the Burst, eight Skills without
  // cooldown (xianyun/skill.go, cons.go)
  Xianyun: {
    tick: ({ t, st, cd }) => {
      if (st.end && t >= st.end) { cd('skill').reduce(st.end, 180); st.end = 0; st.leaps = 0 }
    },
    // (no Normal or Charged Attacks in it: xianyun.go ActionReady)
    block: ({ b, t, st }) => ((b === 'attack' || b === 'charge') && st.end && t < st.end ? st.end : undefined),
    use: ({ b, t, c, st, commit }) => {
      if (b !== 'skill') return undefined
      if (st.end && t < st.end && st.leaps < 3) return { none: true }
      if (c >= 6 && t < (st.c6 ?? -1) && st.c6left > 0) { if (commit) st.c6left--; return { none: true } }
      return undefined
    },
    after: ({ b, t, c, st }) => {
      if (b === 'skill') {
        if (!(st.end && t < st.end && st.leaps < 3)) st.leaps = 0
        st.end = t + XIANYUN_STATE[st.leaps]; st.leaps++
      }
      if (isPlunge(b) && st.end && t < st.end) { st.end = 0; st.leaps = 0 }
      if (b === 'burst' && c >= 6) { st.c6 = t + 960; st.c6left = 8 }
    },
  },
  // Nightsoul's Blessing and the like: the Skill again leaves it, the cooldown runs from then (chasca, ifa, mualani,
  // xilonen skill.go exitNightsoul; Wanderer's 100 Kuugoryoku points, one per 6 frames: wanderer/skill.go)
  Chasca: toggle({ swap: true }),
  Ifa: toggle({ swap: true }),
  Mualani: toggle(),
  Xilonen: toggle(),
  Wanderer: toggle({ dur: 600, swap: true }),
  // in Shadow Pursuit only the Skill again (it ends it): other moves wait for its end (jahoda/skill.go)
  Jahoda: { ...toggle(), block: ({ b, t, st }) => (b !== 'skill' && t < (st.on ?? -1) ? st.on : undefined) },
  // Spirit Steed's Stride (forms.ts) waits for 70 Radiance (100 at most): 1 every 6 frames in her state (15 s), 5 for a
  // Normal Attack hit (once per 0.5 s), C6 half as much again; it takes 70 (C6 all of it); four Strides end the state
  // (C1 five, and 100 Radiance on the Skill). Lunar-Crystallize reactions (35, once per 4 s) are left to gcsim's run
  // (zibai/skill.go, cons.go)
  Zibai: (() => {
    const rad = (st: RuleSt, t: number, c: number) => Math.min(100, st.rad + ((t - st.radAt) / 6) * (c >= 6 ? 1.5 : 1))
    return {
      block: ({ b, t, c, st, cd, form }: CdCtx) => {
        // (her state over, the Skill is a new one and waits for its cooldown)
        if (b === 'skill' && form?.cd === null && t >= (st.on ?? -1)) return cd('skill').readyAt(t)
        if (b !== 'skill' || t >= (st.on ?? -1)) return undefined
        const need = st.radAt + Math.ceil((Math.max(0, 70 - st.rad) / (c >= 6 ? 1.5 : 1)) * 6)
        // (not before the state ends: then a new Skill, on its cooldown)
        return need < st.on ? need : Math.max(st.on, cd('skill').readyAt(t))
      },
      after: ({ a, b, t, c, st }: CdCtx) => {
        const eff = c >= 6 ? 1.5 : 1
        if (b === 'skill') {
          if (t < (st.on ?? -1)) {
            st.rad = c >= 6 ? 0 : Math.max(0, rad(st, t, c) - 70); st.radAt = t; st.n = (st.n ?? 0) + 1
            if (st.n >= (c >= 1 ? 5 : 4)) st.on = t
          } else { st.on = t + 900; st.rad = c >= 1 ? 100 : 0; st.radAt = t; st.n = 0 }
        }
        if (b === 'burst' && t < (st.on ?? -1)) st.on += 102
        if (b === 'attack' && t < (st.on ?? -1)) { st.rad = Math.min(100, rad(st, t, c) + 5 * eff * Math.min(countOf(a), 1 + Math.floor(((countOf(a) - 1) * 25) / 30))); st.radAt = t }
      },
    }
  })(),
  // a tap within 6 s of the Skill switches the Detection Core's state, without a cooldown, once every 1.5 s (our gcsim
  // patch, mitya/mitya.go canSwitch)
  Mitya: {
    use: ({ a, b, t, st }) => (b === 'skill' && !isHoldA(a) && t < (st.win ?? -1) ? { none: true } : undefined),
    block: ({ a, b, t, st }) => (b === 'skill' && !isHoldA(a) && t < (st.win ?? -1) && t < (st.lock ?? -1) ? st.lock : undefined),
    after: ({ a, b, t, st }) => {
      if (b !== 'skill') return
      if (!isHoldA(a) && t < (st.win ?? -1)) { st.lock = t + 90; return }
      st.win = t + 360; st.lock = t + 90
    },
  },
  // Windborne Sword needs a Sword Essence (forms.ts marks one without it): with none she waits until Armed for Action
  // ends (15 s) and the Skill is ready again (our gcsim patch, vesna/vesna.go ActionReady)
  Vesna: {
    block: ({ b, t, st, cd, form }) => (b === 'skill' && form?.variable && t < (st.armed ?? -1) ? Math.max(st.armed, cd('skill').readyAt(t)) : undefined),
    after: ({ b, t, st, form }) => { if (b === 'skill' && !form?.short) st.armed = t + 900 },
  },
  // her recast (forms.ts) only within 394 frames of her Skill or 6 s of her Burst: later it is a new Skill on its
  // cooldown (odette/skill.go, burst.go)
  Odette: {
    block: ({ b, t, st, cd, form }) => (b === 'skill' && form?.cd === null && t >= (st.w ?? -1) ? cd('skill').readyAt(t) : undefined),
    after: ({ b, t, st, form }) => { if (b === 'skill' && form?.cd !== null) st.w = t + 394; if (b === 'burst') st.w = t + 360 + 30 },
  },
  // leaving Melee Stance: the cooldown by the time spent in it (7 s under 2 s, 8 s under 4, 9 s under 5, then 5 s or 6 s
  // plus the time, 45 s from 30 s on; C1 20% shorter), none after a Burst in it at C6 (tartaglia/skill.go)
  Tartaglia: {
    use: ({ b, t, c, st }) => {
      if (b !== 'skill' || !st.melee) return undefined
      if (st.mlQ) return { free: true }
      const m = t - st.e
      const cd = m < 120 ? 420 : m < 240 ? 480 : m < 300 ? 540 : m < 480 ? 300 + m : m < 1800 ? 360 + m : 2700
      return { len: Math.floor(cd * (c >= 1 ? 0.8 : 1)), delay: 11 }
    },
    after: ({ b, t, c, st }) => {
      if (b === 'skill') { if (st.melee) { st.melee = 0; st.mlQ = 0 } else { st.melee = 1; st.e = t } }
      if (b === 'burst' && st.melee && c >= 6) st.mlQ = 1
    },
  },
  // the Skill in Dreamdrifter (5 s) ends it (mizuki/skill.go)
  // (in it only a dash, the Burst, a walk, a stay (gcsim's wait) or a swap: other moves wait for its end; mizuki/mizuki.go ActionReady)
  YumemizukiMizuki: {
    use: ({ b, t, st }) => (b === 'skill' && t < (st.on ?? -1) ? { none: true } : undefined),
    after: ({ b, t, st, swirl }) => { if (b === 'skill') st.on = t < (st.on ?? -1) ? -1 : t + dreamLen(swirl) },
    block: ({ b, t, st }) => (!['skill', 'dash', 'burst', 'walk', 'wait'].includes(b) && t < (st.on ?? -1) ? st.on : undefined),
  },
  // Chiori's Tailoring window after the upward sweep (tap 26..104, hold 42..119 frames; chiori/skill.go, asc.go); a
  // Normal Attack in it uses it too
  // C6: once Tailoring is done (at the latest when its window ends), the Skill's CD is 12 s shorter (chiori/cons.go)
  Chiori: (() => {
    const r = recastWindow((a) => (isHoldA(a) ? [42, 119] : [26, 104]))
    return { ...r, after: (x: CdCtx) => { const fresh = x.b === 'skill' && !(x.t >= (x.st.wa ?? Infinity) && x.t < (x.st.wb ?? -1)); r.after!(x); if (fresh && x.c >= 6) x.cd('skill').reduce(x.st.wb, 720) } }
  })(),
  // the Skill in his Burst (182 frames; lyney/skill.go) and Dehya's kick in hers (4.1 s; dehya/skill.go) take none
  Lyney: freeInBurst(182, true),
  Dehya: freeInBurst(246),
  // Shadowhunter's Ambush resets Pressurized Floe, whose CD is 3 s in its 10 s (freminet/burst.go, skill.go)
  Freminet: {
    after: ({ b, t, st, cd }) => { if (b === 'burst') { cd('skill').reset(t); st.q = t + 600 } },
    use: ({ b, t, st }) => (b === 'skill' && t < (st.q ?? -1) ? { len: 180 } : undefined),
  },
  // Pactsworn Pathclearer: his Burst (712 frames, +4 s for each of its first two Skills), or 379 frames after a Skill
  // out of it with Witch's Revelation (on by default, as here; no extension): a Skill in it is Mortuary Rite, on a 3 s
  // cooldown of its own. Each Skill starts both cooldowns that have a charge (cyno/skill.go triggerSkillCD, stellar.go)
  Cyno: {
    use: ({ b, t, st, commit }) => {
      if (b !== 'skill') return undefined
      const inQ = t < (st.q ?? -1)
      if (commit) st.inQ = inQ ? 1 : 0
      return inQ ? { key: 'skillB', len: 180, delay: 17 } : undefined
    },
    after: ({ b, t, st, cd }) => {
      if (b === 'burst') { st.q = t + 712; st.ext = 0 }
      if (b !== 'skill') return
      const other = cd(st.inQ ? 'skill' : 'skillB')
      if (other.readyAt(t) === t) other.use(t + 17, st.inQ ? 450 : 180)
      if (st.inQ) { if ((st.ext ?? 0) < 2) { st.q += 240; st.ext = (st.ext ?? 0) + 1 } }
      else { st.q = t + 379; st.ext = 2 }
    },
  },
  // no Skill while Oz is out: her Burst's stays 10 s after its animation (C6 12 s; fischl/skill.go queueOz)
  Fischl: {
    after: ({ b, t, c, st }) => { if (b === 'burst') st.oz = t + 713 + (c >= 6 ? 120 : 0) },
    use: ({ b, t, st }) => (b === 'skill' && t < (st.oz ?? -1) ? { notBefore: st.oz } : undefined),
  },
  // Witch's Revelation (on by default, as here): 15 s off the Skill's CD at once (qiqi/stellar.go)
  Qiqi: { use: ({ b, len }) => (b === 'skill' ? { len: Math.max(0, len - 900) } : undefined) },
  // Man Chai links up with him (on the field) 100 frames after the Burst's hit, and 92 after a Bestial Ascent Plunge
  // in the Burst's 12 s, and resets the Skill (gaming/burst.go queueManChai, plunge.go)
  Gaming: {
    after: ({ b, t, st, cd }) => {
      const mc = (at: number) => { const q = cd('skill'); if (q.readyAt(t) > t) { q.reset(at); st.mc = -1 } else st.mc = at }
      if (b === 'burst') { st.q = t + 36 + 720; mc(t + 61 + 100) }
      if (b === 'high_plunge' && t < (st.q ?? -1)) mc(t + 33 + 92)
      if (b === 'skill' && t < (st.mc ?? -1)) { cd('skill').reset(st.mc); st.mc = -1 }
    },
  },
  // A4: every 4 Normal or Charged Attack hits take 1 s off the Skill's CD (noelle/asc.go)
  Noelle: {
    after: ({ a, b, t, st, cd }) => {
      if (b !== 'attack' && b !== 'charge') return
      st.hits = (st.hits ?? 0) + (b === 'attack' ? countOf(a) : 1)
      while (st.hits >= 4) { st.hits -= 4; cd('skill').reduce(t, 60) }
    },
  },
  // C1: a Projection Attack's hit (one per 1.6 s while she attacks with a Mirror out) takes 1.2 s off the Skill
  // (alhaitham/cons.go, skill.go)
  Alhaitham: {
    after: ({ a, b, t, c, st, cd }) => {
      if (b === 'skill') st.mirror = 1
      if (c < 1 || !st.mirror || (b !== 'attack' && b !== 'charge' && !isPlunge(b))) return
      for (let k = 0; k < (b === 'attack' ? countOf(a) : 1); k++) {
        const at = t + k * 25
        if (at >= (st.proj ?? -Infinity)) { st.proj = at + 96; cd('skill').reduce(at, 72) }
      }
    },
  },
  // C6: in his Burst, a Plunge that hits two opponents gives a charge back, and for 1.2 s the Skill takes none
  // (xiao/cons.go c6cb, skill.go)
  Xiao: {
    after: ({ b, t, c, st, cd, enemies }) => {
      if (b === 'burst') st.q = t + 57 + 15 * 60
      if (c >= 6 && enemies >= 2 && isPlunge(b) && t < (st.q ?? -1) && t >= (st.c6 ?? -1)) { cd('skill').reset(t + 46); st.c6 = t + 46 + 72 }
    },
    use: ({ b, t, st }) => (b === 'skill' && t < (st.c6 ?? -1) ? { free: true } : undefined),
  },
}

type Row = { label: { en: string }; parts: { values: number[] }[] }
/** gcsim's own cooldowns (data/cooldowns.json, measured by cooldowns.gen.test.ts: each move alone in a run at every
 * constellation): [frames, frames after the action's start it begins, from constellation] */
const GCSIM_CDS = cooldownsData as unknown as Record<string, Partial<Record<'skill' | 'hold' | 'burst', [number, number, number][]>>>
/** a move's cooldown as gcsim sets it at constellation c: its length and when it starts (undefined: not measured) */
export function gcsimCd(key: string, move: 'skill' | 'hold' | 'burst', c: number): { len: number; delay: number } | undefined {
  const rows = GCSIM_CDS[key]?.[move === 'hold' && !GCSIM_CDS[key]?.hold ? 'skill' : move]
  const r = rows?.filter((x) => x[2] <= c).at(-1)
  return r ? { len: r[0], delay: r[1] } : undefined
}
/** the Skill's (press, hold) and the Burst's CD in seconds from the talent tables (where gcsim's run gave none) */
function cdsOf(key: string): { skill?: number; hold?: number; burst?: number } {
  let t: Record<string, { rows: unknown[] }> = {}
  try { t = getCharacter(key).talents } catch { return {} }
  const find = (tal: string, re: RegExp) => (t[tal]?.rows as Row[] | undefined)?.find((r) => re.test(r.label.en))
  const skill = find('skill', /^(Skill |Elemental Skill |Press )?CD$/i) ?? find('skill', /^CD\b/i)
  const hold = find('skill', /hold.*CD|CD.*hold/i)
  const burst = find('burst', /^CD$/i)
  return {
    skill: skill?.parts[0]?.values[0],
    hold: hold?.parts[0]?.values[0] ?? skill?.parts[1]?.values[0] ?? skill?.parts[0]?.values[0],
    burst: burst?.parts[0]?.values[0],
  }
}

/** a table named in the character's cancels (a hit or a charge level of a list) */
function table(f: Frames, name: string, idx = 0): Table | undefined {
  const t = f.cancels?.[name]
  if (!t) return undefined
  return Array.isArray(t) ? t[Math.min(idx, t.length - 1)] : t
}
const first = (f: Frames, names: string[], idx = 0) => { for (const n of names) { const t = table(f, n, idx); if (t) return t } return undefined }
/** what the gcsim runs of the character's strings measured (expected frames, hitlag) */
function measured(f: Frames, seq: string, i = 0): { exp: number; lag: number } | undefined {
  const s = f.measured?.seq[seq]?.[i]
  return s ? { exp: s[1], lag: s[3] } : undefined
}

/** the cancel table of one action (attack: hit `hit` of the string) */
export function tableOf(key: string, a: string, hit: number, form: Form | undefined): { t: Table; lag: number; hits: number } {
  const f = FRAMES[key] ?? {}
  const b = baseOf(a)
  const named = form?.frames ?? (form?.table ? table(f, form.table, form.idx ?? (b === 'aim' ? holdOf(a) || 0 : hit)) : undefined)
  const hits = Array.isArray(f.cancels?.attackFrames) ? f.cancels!.attackFrames.length : Array.isArray(f.cancels?.attackFramesNormal) ? (f.cancels!.attackFramesNormal as Table[]).length : (f.measured?.seq['attack:6']?.length ?? 6)
  const fallback = (seq: string, i: number, toAttack?: string): Table => {
    const m = measured(f, seq, i), n = toAttack ? measured(f, toAttack, 0) : undefined
    return { default: m?.exp ?? 30, ...(n ? { Attack: n.exp } : {}) }
  }
  const lagOf = (seq: string, i = 0) => measured(f, seq, i)?.lag ?? 0
  switch (b) {
    case 'attack': {
      const t = named ?? first(f, ['attackFrames', 'attackFramesNormal'], hit)
      return { t: t ?? { default: measured(f, 'attack:6', hit % 6)?.exp ?? 25, Attack: measured(f, 'attack:6', hit % 6)?.exp ?? 25 }, lag: lagOf('attack:6', hit % 6), hits }
    }
    case 'charge': return { t: named ?? first(f, ['chargeFrames', 'chargeFramesNormal', 'swordCAFrames']) ?? fallback('attack, charge', 1), lag: lagOf('attack, charge', 1), hits }
    case 'aim': {
      const lv = Number.isNaN(holdOf(a)) ? 1 : holdOf(a)
      return { t: named ?? first(f, ['aimedFrames'], lv) ?? fallback('aim', 0), lag: 0, hits }
    }
    case 'skill': {
      const hold = holdOf(a) > 0
      const press = () => first(f, ['skillFrames', 'skillPressFrames', 'skillTapFrames', 'skillFramesNormal'])
      // (a hold gcsim runs as the press, its measured string the same: the press's table)
      const same = JSON.stringify(f.measured?.seq['skill[hold=1]']?.[0]?.slice(1, 4)) === JSON.stringify(f.measured?.seq['skill']?.[0]?.slice(1, 4))
      const t = named ?? (hold ? first(f, ['skillHoldFrames', 'skillFramesHold', 'skillLeapFrames']) ?? (same ? press() : undefined) : press())
      return { t: t ?? fallback(hold ? 'skill[hold=1]' : 'skill', 0, hold ? undefined : 'skill, attack:6'), lag: lagOf(hold ? 'skill[hold=1]' : 'skill'), hits }
    }
    case 'burst': return { t: named ?? first(f, ['burstFrames', 'burstFramesNormal', 'burstFramesGrounded', 'burstFramesNS']) ?? fallback('burst', 0, 'burst, attack:6'), lag: lagOf('burst'), hits }
    case 'high_plunge': return { t: named ?? first(f, ['highPlungeFrames']) ?? { default: 70 }, lag: 0, hits }
    case 'low_plunge': return { t: named ?? first(f, ['lowPlungeFrames']) ?? { default: 70 }, lag: 0, hits }
    case 'dash': return { t: named ?? first(f, ['dashFrames']) ?? { default: measured(f, 'dash')?.exp ?? 20 }, lag: 0, hits }
    case 'jump': {
      // a plunge straight out of the jump (Xianyun's Starwicker, a Stellar Swirl lift): gcsim lets it start 4 frames in
      // for a low plunge and 8 for a high one, 5 and 9 with a sword or polearm (template/character/stam.go Jump); any
      // other action waits out the whole jump
      const long = ['sword', 'polearm'].includes(getCharacter(key).weaponType) ? 1 : 0
      return { t: named ?? { default: measured(f, 'jump')?.exp ?? 30, LowPlunge: 4 + long, HighPlunge: 8 + long }, lag: 0, hits }
    }
    // (a walk: as many frames as gcsim's `f`, 1 by default; anything can follow it at once)
    case 'walk': return { t: { default: Math.max(1, paramOf(a, 'f') ?? 1) }, lag: 0, hits }
    // (a stay on the field, gcsim's wait(f): the character stands by, as Mizuki drifts in Dreamdrifter)
    case 'wait': return { t: { default: Math.max(1, paramOf(a, 'f') ?? 1) }, lag: 0, hits }
    default: return { t: { default: 30 }, lag: 0, hits }
  }
}

/** Actions whose length gcsim decides as the fight goes (Max, 6 Dec 2026: mark them, let their length be set, take it
 * from a run): Neuvillette's Judgment lasts until it is let go or runs out, Mavuika's Flamestrider spin until a hit
 * lands, Chasca's Multitarget Fire by the shells charged, held Skills by how long they are held. Where gcsim takes the
 * length as a parameter, `param` says which and its frames, measured with gcsim's own runs (action start to the next
 * one, cc50429 + our patches): Judgment 9 frames for one tick, then 25 a tick (6 + 25 × (ticks − 1)), the whole
 * beam 176; Multitarget Fire 40, 57, 75, 89, 110, 127 frames for 1..6 shells; Nahida's held Skill 58 + hold,
 * Sayu's 110 + hold, Kirara's 72 + hold frames. */
export interface Variable {
  why: Txt
  param?: { key: string; label: Txt; min: number; max: number; step: number; def: number; seconds?: boolean; frames: (v: number) => number
    /** no "as gcsim decides": the length is the parameter itself (a stay on the field) */
    fixed?: boolean }
}
/** Mizuki's Dreamdrifter (mizuki/skill.go, asc.go): 5 s from the Skill, 2.5 s more for each of her first two Swirls in
 * it (A1, once per 0.3 s); a swap or another Skill ends it. Her continuous attacks come every 44 frames from 18 frames
 * after the Skill. Nothing else is needed of her in it, so it is an action of its own: a stay on the field (gcsim's
 * `wait(f)`) for as long as it is set. */
export const DREAM_BASE = 300, DREAM_EXT = 150, DREAM_MAX = DREAM_BASE + 2 * DREAM_EXT
/** Dreamdrifter's length as the estimate takes it: both A1 extensions when a member applies an element her drifting
 * can Swirl; hitlag of the hits in it stretches it (gcsim's run of Mizuki / Odette / Faruzan / Escoffier: her last
 * continuous attack 620 frames after the Skill) */
const dreamLen = (swirl: boolean) => (swirl ? DREAM_MAX + 30 : DREAM_BASE + 15)
const swirlable = (keys: string[]) => keys.some((k) => ['pyro', 'hydro', 'electro', 'cryo'].includes(getCharacter(k).element))
/** a member's stay on the field (`wait[f=N]`) */
export const isStay = (a: string) => /^wait(\[f=\d+\])?$/.test(a)
const HOLD = (base: number, max: number, why: Txt): Variable => ({ why, param: { key: 'hold', label: { en: 'held', ru: 'удержание' }, min: 1, max, step: 6, def: 1, seconds: true, frames: (v) => base + v } })
const CHASCA_SHELLS = [40, 57, 75, 89, 110, 127]
export function variableOf(key: string, a: string, form?: Form): Variable | undefined {
  const b = baseOf(a)
  if (key === 'Neuvillette' && b === 'charge' && !/short=1/.test(a)) return { why: { en: 'Judgment: its charging (up to 3.5 s) is shorter for every Sourcewater Droplet it takes, then the beam (up to 2.9 s) lasts until it is let go', ru: 'Суд: зарядка (до 3,5 с) короче на каждую взятую Каплю источника, затем луч (до 2,9 с) длится, пока его держат' }, param: { key: 'ticks', label: { en: 'ticks', ru: 'тиков' }, min: 1, max: 7, step: 1, def: 7, frames: (v) => Math.min(176, v <= 1 ? 9 : 6 + 25 * (v - 1)) } }
  if (key === 'Chasca' && b === 'aim' && form?.short?.en === 'Multitarget Fire') return { why: { en: 'Multitarget Fire lasts as long as shells are charged', ru: 'Огонь по множеству целей длится, пока заряжаются пули' }, param: { key: 'bullets', label: { en: 'shells', ru: 'пуль' }, min: 1, max: 6, step: 1, def: 6, frames: (v) => CHASCA_SHELLS[Math.min(6, Math.max(1, v)) - 1] } }
  if (key === 'Mavuika' && b === 'charge' && form?.table?.startsWith('bike')) return { why: { en: 'Flamestrider spins until a hit lands and Fighting Spirit lasts', ru: 'Байк крутится, пока не попадёт и пока хватает Боевого духа' } }
  if (b === 'skill' && /hold=/.test(a)) {
    if (key === 'Nahida') return HOLD(58, 300, { en: 'held as long as the mark is aimed', ru: 'держится, пока ведётся прицел' })
    if (key === 'Sayu') return HOLD(110, 600, { en: 'the roll lasts as long as it is held', ru: 'катится, пока навык удерживают' })
    if (key === 'Kirara') return HOLD(72, 600, { en: 'the dash lasts as long as it is held', ru: 'бежит, пока навык удерживают' })
  }
  if (b === 'wait') return { why: key === 'YumemizukiMizuki'
    ? { en: 'Dreamdrifter: 5 s from the Skill, +2.5 s for each of her first two Swirls in it (A1, up to 10 s); a swap or another Skill ends it', ru: 'Странница снов: 5 с от навыка, +2,5 с за каждое из первых двух её рассеиваний в ней (A1, до 10 с); смена персонажа или повторный навык её прерывает' }
    : { en: 'stays on the field for as long as set', ru: 'остаётся на поле, сколько задано' },
  // (without a length: to the state's end, as gcsim has it)
  param: { key: 'f', label: { en: 'on the field', ru: 'на поле' }, min: 12, max: DREAM_MAX, step: 6, def: DREAM_MAX - 120, seconds: true, frames: (v) => v } }
  if (form?.variable) return { why: form.variable }
  return undefined
}

/** Frames of Mizuki's Dreamdrifter left at the end of the list (0: not in it): from her last Skill that entered it,
 * with her on the field since; `extended` counts both A1 extensions (her Swirls need an element on the enemy) */
export function dreamLeft(acts: GcsimAction[], keys: string[], est: Estimate, extended: boolean): number {
  const last = acts.at(-1)
  if (!last || keys[last.member] !== 'YumemizukiMizuki') return 0
  let on = -1
  for (let i = 0; i < acts.length; i++) {
    const x = acts[i]
    if (x.member !== last.member) { on = -1; continue }
    if (baseOf(x.a) === 'skill') on = on >= 0 ? -1 : est.steps[i].start
  }
  if (on < 0) return 0
  return Math.max(0, on + dreamLen(extended) - est.total)
}

/** Mizuki's stay in Dreamdrifter to its end after the list, as the estimate takes it (frames; 0: not in it, or
 * less than 0.2 s of it left) */
export function dreamStay(acts: GcsimAction[], keys: string[], cons: number[], opts: EstOpts = {}): number {
  const f = dreamLeft(acts, keys, estimate(acts, keys, cons, undefined, undefined, opts), swirlable(keys))
  return f >= 12 ? f : 0
}
/** an action's parameter value (`charge[ticks=4]` -> 4), undefined when not set */
export const paramOf = (a: string, k: string) => { const m = a.match(new RegExp('[[,]' + k + '=(\\d+)')); return m ? +m[1] : undefined }
/** the action with a parameter set (`charge` -> `charge[ticks=4]`) */
export function withParam(a: string, k: string, v: number): string {
  const m = a.match(/^([a-z_]+)(\[[^\]]*\])?(:\d+)?$/)
  if (!m) return a
  const ps = (m[2] ? m[2].slice(1, -1).split(',').filter(Boolean) : []).filter((x) => !x.startsWith(k + '='))
  return `${m[1]}[${[...ps, `${k}=${v}`].join(',')}]${m[3] ?? ''}`
}

/** the action without a parameter (back to gcsim's own length) */
export function withoutParam(a: string, k: string): string {
  const m = a.match(/^([a-z_]+)(\[[^\]]*\])?(:\d+)?$/)
  if (!m || !m[2]) return a
  const ps = m[2].slice(1, -1).split(',').filter((x) => x && !x.startsWith(k + '='))
  return `${m[1]}${ps.length ? `[${ps.join(',')}]` : ''}${m[3] ?? ''}`
}
/** frames each action of the list took in a gcsim run of it (its executed actions in order; an `attack:4` is four),
 * for the actions of variable length; undefined where the run does not match the list */
export function measuredFrom(executed: { f: number; c: number; a: string }[], acts: GcsimAction[],
  /** where the pass ends (frames, as the actions'): the last action runs up to it (the swap back to the first one's character off) */
  end?: number): (number | undefined)[] | undefined {
  // (swaps and waits are gcsim's own between the list's actions)
  // (a stay of the list's own, `wait[f=N]`, is gcsim's executed wait; other waits are skipped)
  const ex = executed.filter((x) => !/^(swap|delay|noop)/.test(x.a))
  const starts: number[] = []
  let j = 0
  for (const x of acts) {
    while (ex[j] && /^wait/.test(ex[j].a) && !isStay(x.a)) j++
    // (a stay to the state's end is gcsim's loop of waits while it lasts: one or more in a row)
    if (isStay(x.a)) { if (!/^wait/.test(ex[j]?.a ?? '')) return undefined; starts.push(ex[j].f); while (/^wait/.test(ex[j]?.a ?? '')) j++; continue }
    if (ex[j]?.c !== x.member || baseOf(ex[j].a) !== baseOf(x.a)) return undefined
    starts.push(ex[j].f)
    j += countOf(x.a)
  }
  return acts.map((x, i) => (i + 1 < acts.length ? starts[i + 1] - starts[i] - (acts[i + 1].member !== x.member ? SWAP_FRAMES : 0)
    : end !== undefined ? end - starts[i] - (acts[0].member !== x.member ? SWAP_FRAMES : 0) : undefined))
}

/** Sourcewater Droplets, things on the field in gcsim (template/sourcewaterdroplet, 878 frames each): Neuvillette's
 * Skill makes 3, his Burst 6, Sigewinne's Skill 2, the Hydro Traveler's held Skill 5 in gcsim's runs (A1: a Dewdrop
 * hit makes one a second, up to four, plus one). His Judgment takes up to 3 of any source at its start: its Legal
 * Evaluation (209 frames) is 57, 111 or all 209 frames shorter for 1, 2, 3 (gcsim neuvillette/charge.go); then 3
 * frames, the beam's ticks (173 frames whole) and its end lag before the next action; 14 frames of wind-up from a dash,
 * jump, walk or swap. Checked against gcsim runs: 210 frames Judgment to Judgment with 3 Droplets, 415 with none. */
const DROPLET_LIFE = 878
const DROPLETS: Record<string, (a: string) => number> = {
  Neuvillette: (a) => (baseOf(a) === 'skill' ? 3 : baseOf(a) === 'burst' ? 6 : 0),
  Sigewinne: (a) => (baseOf(a) === 'skill' ? 2 : 0),
  TravelerHydro: (a) => (baseOf(a) === 'skill' && /hold=[1-9]/.test(a) ? 5 : 0),
}
const LEGAL_EVAL = 209, LEGAL_CUT = [0, 57, 111, 209]
const JUDGMENT_END: Record<string, number> = { default: 51, Walk: 36, Charge: 30, Swap: 27, Burst: 0, Skill: 0, Dash: 0, Jump: 0 }
/** the Judgment's ticks as gcsim times them: 6 frames to the first, 22 to the second, 25 each after; 173 the whole beam */
const judgmentTicks = (t?: number) => (t === undefined ? 173 : Math.min(173, t <= 1 ? 6 : 6 + 22 + 25 * (t - 2)))

export interface EstStep {
  /** frame the action starts (after its swap and its wait) */
  start: number
  /** frames until the next action starts (the last action: its whole animation) */
  dur: number
  /** its whole animation (a string of attacks: up to its last hit's whole animation) */
  full: number
  /** frames of the animation the next action cuts (0 when the next one simply follows on) */
  cut: number
  /** the swap to this action's character before it */
  swap: number
  /** waiting for the Skill or Burst to come off cooldown before it (or for the last character to be able to leave) */
  wait: number
  /** what it waits for: 'skill', 'burst', a form's own cooldown, 'field' (the character before cannot leave yet) or
   * 'state' (the character's own state holds it back) */
  waitFor?: 'skill' | 'burst' | 'field' | string
  /** gear that may cut that wait short by chance (Sacrificial weapons), or does by something the estimate does not
   * follow (Thundering Fury's reactions, the Gambler's defeated opponents) */
  cutBy?: CutBy[]
  /** this Skill took no cooldown (Chevreuse's C4 holds, Xianyun's later leaps and C6, Xiao's C6) */
  free?: boolean
  /** a length gcsim decides as the fight goes (see Variable) */
  variable?: Variable
  /** its length taken from gcsim's last run of this list */
  fromRun?: boolean
  /** Neuvillette's Judgment: the Sourcewater Droplets it took (each shortens its Legal Evaluation) */
  drops?: number
}
export interface Estimate {
  steps: EstStep[]; total: number; cut: number; swaps: number; waits: number
  /** the waits on average once Sacrificial weapons' chances to end them are counted (frames; = waits without them) */
  waitsAvg: number
}

/** gear that ends or shortens a Skill's cooldown. Sacrificial weapons (gcsim weapons/common/sacrificial.go, the
 * game's text the same): after the wielder's Elemental Skill DMG while on the field and the Skill on cooldown, a
 * 40/50/60/70/80% chance (R1..R5) to end it, once every 30/26/22/19/16 s; Thundering Fury (4): an Electro reaction
 * takes 1 s off, once every 0.8 s; the Gambler (4): defeating an opponent ends it, once every 15 s */
export type CutBy = { kind: 'sacrificial'; p: number; icd: number; weapon: string } | { kind: 'thunderingFury' } | { kind: 'gambler' }
export interface EstGear { weapon?: string; refinement?: number; sets?: Record<string, number> }
const SACRIFICIAL = new Set(['SacrificialSword', 'SacrificialGreatsword', 'SacrificialBow', 'SacrificialFragments'])
function sacrificialOf(g?: EstGear): { p: number; icd: number } | undefined {
  if (!g?.weapon || !SACRIFICIAL.has(g.weapon)) return undefined
  const r = Math.min(5, Math.max(1, g.refinement ?? 1))
  return { p: 0.3 + 0.1 * r, icd: 60 * (r >= 4 ? 19 - (r - 4) * 3 : 34 - r * 4) }
}
export interface EstOpts {
  /** each member's weapon and sets (the cooldown cuts above) */
  gear?: (EstGear | undefined)[]
  /** opponents on the field (1 when not given) */
  enemies?: number
  /** each member's ATK SPD (fraction): shortens Normal Attacks (and a few Charged Attacks) as gcsim does (engine/atkSpd.ts) */
  atkSpd?: number[]
}

/** the rotation's estimated timing (frames, 60 a second) */
export function estimate(acts: GcsimAction[], keys: string[], cons: number[], forms: (Form | undefined)[] = formsOf(acts, keys, cons),
  /** frames each action took in gcsim's last run of this very list (for the actions of variable length) */
  measured?: (number | undefined)[], opts: EstOpts = {}): Estimate {
  const steps: EstStep[] = []
  const counter = keys.map(() => 0)
  // cooldown state per member and key (gcsim's charges and queued recharges), the members' rule states
  const cd = keys.map(() => new Map<string, Cooldown>())
  const ruleSt = keys.map((): RuleSt => ({}))
  const cds = keys.map(cdsOf)
  const enemies = opts.enemies ?? 1
  const swirl = swirlable(keys)
  // Sacrificial weapons: the frame each member's chance is back (it is counted as taken at each wait it may end)
  const sacAt = keys.map(() => -Infinity)
  let waitsAvg = 0
  let t = 0, active = acts[0]?.member ?? 0, lastSwap = -Infinity
  // Sourcewater Droplets on the field: the frame each runs out
  let droplets: number[] = []
  let cutAll = 0, swaps = 0, waits = 0
  for (let i = 0; i < acts.length; i++) {
    const x = acts[i], key = keys[x.member], form = forms[i]
    const b = baseOf(x.a)
    let swap = 0, held = 0
    if (x.member !== active) {
      // (a character who cannot leave the field yet holds the swap: Wanderer in flight, Chasca and Ifa in Nightsoul's
      // Blessing; it is counted as a wait)
      const until = CD_RULES[keys[active]]?.swapAt?.(ruleSt[active]) ?? -Infinity
      if (until > t) { held = until - t; t = until }
      // (a second swap within a second of the last waits for the swap cooldown)
      swap = SWAP_FRAMES + Math.max(0, lastSwap + SWAP_CD - t)
      t += swap; lastSwap = t - SWAP_FRAMES; swaps += swap
      counter[active] = 0
      active = x.member
    }
    // cooldowns: the form's own (Flins's Spearstorm), none (his short Burst), or the Skill's / Burst's, with the
    // character's own rules (CD_RULES)
    let wait = held, waitFor: string | undefined = held ? 'field' : undefined, cutBy: CutBy[] | undefined, free = false
    waits += held; waitsAvg += held
    const c = cons[x.member] ?? 0
    const rule = CD_RULES[key]
    const cdOf = (k: string) => {
      let s = cd[x.member].get(k)
      if (!s) { const max = k === 'skill' ? CHARGES[key]?.(c) ?? 1 : 1; s = new Cooldown(max); cd[x.member].set(k, s) }
      return s
    }
    const ctx = (at: number): CdCtx => ({ key, a: x.a, b, form, t: at, c, st: ruleSt[x.member], cd: cdOf, enemies, swirl })
    rule?.tick?.(ctx(t))
    // (an action the character's state holds back: counted as a wait for that state)
    const until = rule?.block?.(ctx(t))
    let blockedBy = 0
    if (until !== undefined && until > t) { blockedBy = until - t; wait += blockedBy; waits += blockedBy; waitsAvg += blockedBy; waitFor = 'state'; t = until; rule?.tick?.(ctx(t)) }
    const ck = form?.cd === null ? undefined : form?.cd?.key ?? (b === 'skill' || b === 'burst' ? b : undefined)
    if (ck) {
      const move = ck === 'burst' ? 'burst' : holdOf(x.a) > 0 ? 'hold' : 'skill'
      const g = !form?.cd && (ck === 'skill' || ck === 'burst') ? gcsimCd(key, move, c) : undefined
      let len = g?.len ?? Math.round(60 * (form?.cd?.s ?? cds[x.member][move] ?? 0))
      let delay = g?.delay ?? 0
      // (a free use still needs a charge: gcsim checks the cooldown before the action, the rule after)
      const pre = ck === b ? rule?.use?.({ ...ctx(t), len, commit: false }) : undefined
      if (pre?.none) { rule?.use?.({ ...ctx(t), len, commit: true }); free = true }
      else if (len > 0 || pre?.key) {
        // (the cooldown this use takes: Cyno's Skill in his Burst has one of its own)
        const s = cdOf(pre?.key ?? ck)
        let at = Math.max(s.readyAt(t), pre?.notBefore ?? -Infinity)
        // (a timer of the character's that runs out during the wait: Xianyun's 3 s off when her leaps end)
        if (at > t && rule?.tick) { rule.tick(ctx(at)); at = Math.max(s.readyAt(t), pre?.notBefore ?? -Infinity) }
        if (at > t) {
          wait += at - t; waitFor = ck
          // gear that may end this wait (a Skill's cooldown)
          if (ck === 'skill' && !(pre?.notBefore !== undefined && pre.notBefore >= at)) {
            const gr = opts.gear?.[x.member]
            const sac = sacrificialOf(gr)
            cutBy = []
            if (sac && t >= sacAt[x.member]) { cutBy.push({ kind: 'sacrificial', ...sac, weapon: gr!.weapon! }); waitsAvg -= sac.p * (at - t); sacAt[x.member] = t + sac.icd }
            if ((gr?.sets?.ThunderingFury ?? 0) >= 4) cutBy.push({ kind: 'thunderingFury' })
            if ((gr?.sets?.Gambler ?? 0) >= 4) cutBy.push({ kind: 'gambler' })
            if (!cutBy.length) cutBy = undefined
          }
          t = at
        }
        // (the rule again at the frame the action really starts: Chevreuse's C4 window may have run out meanwhile)
        const u = ck === b ? rule?.use?.({ ...ctx(t), len, commit: true }) : undefined
        if (u?.len !== undefined) len = u.len
        if (u?.delay !== undefined) delay = u.delay
        if (u?.free) free = true
        else if (len > 0) cdOf(u?.key ?? ck).use(t + delay, len)
        waits += wait - held - blockedBy
        waitsAvg += wait - held - blockedBy
      }
    }
    // the action's frames: to the next action's start (by the next action's kind), or the swap, or all of it
    const next = acts[i + 1]
    const nk = !next ? undefined : next.member !== x.member ? 'Swap' : NEXT[baseOf(next.a)] ?? 'default'
    let dur = 0, full = 0
    // (`attack:4` is four Normal Attacks, `charge:3` three Charged Attacks)
    const n = Math.max(1, +(x.a.match(/^[a-z_]+:(\d+)/)?.[1] ?? 1))
    const again = NEXT[b] ?? 'default'
    // (ATK SPD: the frames to the next action, never before the action's hitmark)
    const spd = spedUp(key, x.a) ? opts.atkSpd?.[x.member] ?? 0 : 0
    for (let k = 0; k < n; k++) {
      const hit = b === 'attack' ? counter[x.member] : 0
      const { t: tb, lag, hits } = tableOf(key, x.a, hit, form)
      const sp = (c: number) => (spd ? spedFrames(c, spd, tb.hitmark ?? 0) : c)
      const last = k === n - 1
      // (a stay, gcsim's wait, starts as soon as the action can be cancelled at all: its earliest entry; Mizuki's
      // Skill: 30 frames, its swap entry, against 50 for a walk)
      const earliest = () => Math.min(...Object.entries(tb).filter(([k2, v]) => k2 !== 'hitmark' && typeof v === 'number').map(([, v]) => v as number))
      const to = !last ? sp(tb[again] ?? tb.default) : nk === 'Wait' ? sp(earliest()) : nk ? sp(tb[nk] ?? tb.default) - (form?.less?.[nk] ?? 0) : sp(tb.default)
      dur += to + lag + (form?.extra ?? 0)
      full += (!last ? sp(tb[again] ?? tb.default) : sp(tb.default)) + lag + (form?.extra ?? 0)
      if (b === 'attack') counter[x.member] = (hit + 1) % hits
    }
    if (b !== 'attack') counter[x.member] = 0
    rule?.after?.(ctx(t))
    // what a cancel cuts: an attack's, a Charged Attack's, an aimed shot's or a plunge's animation cut by anything but
    // its own string going on, and any animation cut by a dash or a jump (a Skill flowing into the Burst is not counted)
    const cancels = nk === 'Dash' || nk === 'Jump' || nk === 'Walk' || (['attack', 'charge', 'aim', 'high_plunge', 'low_plunge'].includes(b) && nk !== again && nk !== 'default')
    const cut = nk && cancels ? Math.max(0, full - dur) : 0
    cutAll += cut
    // (a length gcsim decides: its parameter's frames, or the last run's)
    const variable = variableOf(key, x.a, form)
    let fromRun = false
    if (variable) {
      const v = variable.param ? paramOf(x.a, variable.param.key) : undefined
      if (v !== undefined && variable.param) { dur = full = n * variable.param.frames(v) }
      if (measured?.[i] !== undefined) { dur = measured[i]!; full = Math.max(full, dur); fromRun = true }
    }
    // a stay with no length set: Mizuki's to Dreamdrifter's end (gcsim's script waits while the state is on)
    if (b === 'wait' && paramOf(x.a, 'f') === undefined && !fromRun) dur = full = Math.max(1, (ruleSt[x.member].on ?? t) - t)
    // Neuvillette's Judgment: its Legal Evaluation shortened by the Droplets on the field when it starts
    let drops: number | undefined
    if (key === 'Neuvillette' && b === 'charge' && !/short=1/.test(x.a) && !fromRun) {
      dur = 0; full = 0
      for (let k = 0; k < n; k++) {
        droplets = droplets.filter((e) => e > t + dur).sort((p, q) => p - q)
        const took = Math.min(3, droplets.length)
        droplets = droplets.slice(took)
        drops = (drops ?? 0) + took
        const prev = k > 0 ? 'charge' : acts[i - 1] && acts[i - 1].member === x.member ? baseOf(acts[i - 1].a) : 'swap'
        const windup = ['dash', 'jump', 'walk', 'swap'].includes(prev) ? 14 : 0
        const core = windup + 3 + LEGAL_EVAL - LEGAL_CUT[took] + judgmentTicks(paramOf(x.a, 'ticks'))
        const last = k === n - 1
        dur += core + (last ? (nk ? JUDGMENT_END[nk] ?? JUDGMENT_END.default : JUDGMENT_END.default) : JUDGMENT_END.Charge)
        full += core + (last ? JUDGMENT_END.default : JUDGMENT_END.Charge)
      }
    }
    // (Droplets this action makes, for a Judgment later on)
    const made = DROPLETS[key]?.(x.a) ?? 0
    for (let k = 0; k < made; k++) droplets.push(t + DROPLET_LIFE)
    steps.push({ start: t, dur, full, cut, swap, wait, waitFor, ...(cutBy ? { cutBy } : {}), ...(free ? { free } : {}), ...(variable ? { variable } : {}), ...(fromRun ? { fromRun } : {}), ...(drops !== undefined ? { drops } : {}) })
    t += dur
  }
  return { steps, total: t, cut: cutAll, swaps, waits, waitsAvg: Math.max(0, waitsAvg) }
}

/** Normal Attacks to fill a wait before action `i`: whole strings first, then the longest part of one that still fits,
 * so the rotation gets no longer than it was with the wait (6 frames of slack); none for a short wait, or when an
 * attack there would change what a later action does (Durin's Normal Attack in his Skill's window is a Transmutation) */
export function fillFor(acts: GcsimAction[], keys: string[], cons: number[], i: number, opts: EstOpts = {}): { a: string[]; frames: number } | undefined {
  const est = (l: GcsimAction[]) => estimate(l, keys, cons, undefined, undefined, opts)
  const base = est(acts)
  if ((base.steps[i]?.wait ?? 0) < 15) return undefined
  const member = acts[i].member, hits = Math.min(6, hitsOf(keys[member]))
  const forms0 = formsOf(acts, keys, cons).map((f) => f?.short?.en)
  const fill: string[] = []
  for (let round = 0; round < 3; round++) {
    let best: string | undefined
    for (let n = 1; n <= hits; n++) {
      const a = n === 1 ? 'attack' : `attack:${n}`
      const next = [...acts.slice(0, i), ...[...fill, a].map((x) => ({ member, a: x })), ...acts.slice(i)]
      const f1 = formsOf(next, keys, cons).map((f) => f?.short?.en)
      const j = i + fill.length + 1
      if (f1.slice(j).some((s, k) => s !== forms0[i + k]) || f1.slice(i, j).some((s) => s !== undefined)) break
      if (est(next).total > base.total + 6) break
      best = a
    }
    if (!best) break
    fill.push(best)
    if (best !== (hits === 1 ? 'attack' : `attack:${hits}`)) break
  }
  if (!fill.length) return undefined
  const e = est([...acts.slice(0, i), ...fill.map((a) => ({ member, a })), ...acts.slice(i)])
  return { a: fill, frames: e.steps.slice(i, i + fill.length).reduce((t, s) => t + s.dur, 0) }
}

/** how many hits the character's Normal Attack string has (gcsim's tables) */
export function hitsOf(key: string): number {
  const f = FRAMES[key] ?? {}
  const t = f.cancels?.attackFrames ?? f.cancels?.attackFramesNormal
  return Array.isArray(t) ? t.length : Math.min(6, f.measured?.seq['attack:6']?.length ?? 5)
}

/** Walk cancel («волк-кэнсел»): a walk right after an action ends it sooner where gcsim's cancel table for it has a
 * Walk entry below the next action's (gcsim `walk`, 1 frame unless `walk[f=N]`, then anything at once). Most tables
 * have none (195 of 1191 in data/frames.json, and only 79 save 3 frames or more against the whole animation): there a
 * walk waits for the animation and saves nothing. The frames a walk right after action `i` saves before what comes
 * next (the end of the list: against the action's whole animation); 0 where it does not cancel */
export function walkSaving(acts: GcsimAction[], keys: string[], cons: number[], i: number, opts: EstOpts = {}): number {
  const x = acts[i]
  if (!x || baseOf(x.a) === 'walk' || baseOf(acts[i + 1]?.a ?? '') === 'walk') return 0
  const base = estimate(acts, keys, cons, undefined, undefined, opts)
  const next = estimate([...acts.slice(0, i + 1), { member: x.member, a: 'walk' }, ...acts.slice(i + 1)], keys, cons, undefined, undefined, opts)
  // (the start of the action after, or the end of the list)
  const was = i + 1 < acts.length ? base.steps[i + 1].start : base.total
  const now = i + 1 < acts.length ? next.steps[i + 2].start : next.total
  return Math.max(0, was - now)
}
/** a walk cancel worth offering: at least this many frames saved */
export const WALK_MIN = 3

/** where a dash can cut one Normal Attack hit at the earliest (its frame from the hit's start, gcsim's cancel table),
 * and the hit's whole animation */
export function dashCancel(key: string, a: string, hit: number, form?: Form): { at: number; full: number } {
  const { t, lag } = tableOf(key, a, hit, form)
  return { at: (t.Dash ?? t.default) + lag, full: t.default + lag }
}

/** `attack:4` is four Normal Attacks, `charge:3` three Charged Attacks: how many actions gcsim runs for one of the list */
export const countOf = (a: string) => +(a.match(/^[a-z_]+:(\d+)/)?.[1] ?? 1)
const attackOf = (n: number) => (n === 1 ? 'attack' : `attack:${n}`)
/** the list with a dash right after hit k (0-based) of the Normal Attack string at i (the string split there) */
export function dashAfter(list: GcsimAction[], i: number, k: number): GcsimAction[] {
  const x = list[i], n = countOf(x.a), dash = { member: x.member, a: 'dash' }
  if (k >= n - 1) return [...list.slice(0, i + 1), dash, ...list.slice(i + 1)]
  return [...list.slice(0, i), { member: x.member, a: attackOf(k + 1) }, dash, { member: x.member, a: attackOf(n - k - 1) }, ...list.slice(i + 1)]
}
