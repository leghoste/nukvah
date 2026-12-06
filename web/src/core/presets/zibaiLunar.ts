// Preset: Zibai / Linnea / Columbina / Illuga, 2 × 18s (Columbina Burst every other rotation).
// Timeline ported 1:1 from reference/model.py build_timeline() so the two can be compared.
// Timings are rounded from KQM descriptions, not frame data.
import type { MemberInput, TeamCtx } from '../engine/types'
import type { HitEvent, ReactionEvent, Rotation, RotationEvent } from '../engine/rotation'

export const ZIBAI = 0, LINNEA = 1, COLUMBINA = 2, ILLUGA = 3
const ROT = 18
export const CYCLE = 2 * ROT

type Kind = 'geo' | 'hydro' | 'lcrys' | 'cast'
interface Raw { t: number; who: number; kind: Kind; hit?: string; count?: number; active?: number }

function domainOn(t: number) {
  return (t >= 1.6 && t <= 21.6) || t >= 37.6
}

export interface ZibaiRotationOptions {
  /**
   * 'events' (default): buff uptime follows the timeline (Nightingale's Song stacks, SMS/NSU/NCC triggers,
   * Columbina A1 stacks), as gcsim does. 'model': buffs always on, exactly as reference/model.py.
   */
  uptime?: 'events' | 'model'
  /** false drops Lumi's hits (for comparisons with gcsim, which has no Linnea yet) */
  withLinnea?: boolean
  /**
   * Nightingale's Song stacks per Burst. 36 = 21 + 15 from Geo Constructs, per the game text and KQM
   * ("each Burst cast effectively grants 36"). gcsim (b107b5d) only ever grants 21: Moondrifts do not add stacks there.
   */
  songStacks?: number
  /** override element application rules, e.g. Lumi's ICD (not confirmed by gcsim) */
  apply?: Record<string, { ele: 'hydro' | 'geo'; units: number; icd?: string } | null>
}

/**
 * Element applications per hit (gcsim internal/characters/*: Durability and ICDTag). 'std' = standard ICD:
 * applies on the 1st hit and every 3rd hit after, or again 2.5s after the sequence started.
 * Lumi is not in gcsim. KQM Linnea quick guide, Mechanics: "each instance of these double hits will apply Geo once"
 * (Pummeler, no ICD). Hammer's application is not documented; a 1U Geo hit without ICD is assumed.
 * Sensitivity of the team total to these choices: about ±2%.
 */
const APPLY: Record<string, { ele: 'hydro' | 'geo'; units: number; icd?: string }> = {
  'C.skill': { ele: 'hydro', units: 25 }, 'C.burst': { ele: 'hydro', units: 50 }, 'C.ripple': { ele: 'hydro', units: 25 },
  'I.burst': { ele: 'geo', units: 25 }, 'I.press': { ele: 'geo', units: 25 }, 'I.c2Aedon': { ele: 'geo', units: 25 },
  'Z.shift1': { ele: 'geo', units: 25, icd: 'zibaiNA' }, 'Z.shift2': { ele: 'geo', units: 25, icd: 'zibaiNA' },
  'Z.shift3': { ele: 'geo', units: 25, icd: 'zibaiNA' }, 'Z.shift4': { ele: 'geo', units: 25, icd: 'zibaiNA' },
  'Z.shift4Gleam': { ele: 'geo', units: 25 }, 'Z.stride1': { ele: 'geo', units: 25 }, 'Z.stride2': { ele: 'geo', units: 25 },
  'Z.burst1': { ele: 'geo', units: 25 }, 'Z.burst2': { ele: 'geo', units: 25 },
  'L.pummeler': { ele: 'geo', units: 25 }, 'L.hammer': { ele: 'geo', units: 25 },
}
const WHO_LETTER = ['Z', 'L', 'C', 'I']

/**
 * Hydro aura with gauge (applied 0.8×units, decays over 2.5s per unit + 7s; same element refreshes to the max).
 * A Geo application on Hydro triggers Lunar-Crystallize and removes 0.5×its units (gcsim reactable TryAddLCr).
 * Every 3 triggers with Moondrifts up give a Moondrift Harmony (3 hits), with a short ICD.
 */
function auraTriggers(ev: Raw[], override: ZibaiRotationOptions['apply'] = {}) {
  const sorted = [...ev].sort((a, b) => a.t - b.t)
  let aura = 0, rate = 0, last = 0
  const icd: Record<string, { start: number; n: number }> = {}
  const trigs: number[] = [], harms: number[] = []
  let count = 0, harmIcdUntil = -1
  for (const e of sorted) {
    const k = e.hit ? `${WHO_LETTER[e.who]}.${e.hit}` : ''
    const ap = k in (override ?? {}) ? override![k] ?? undefined : APPLY[k]
    if (!ap) continue
    aura = Math.max(0, aura - rate * (e.t - last)); last = e.t
    if (ap.icd) {
      const st = icd[ap.icd]
      if (!st || e.t - st.start >= 2.5) icd[ap.icd] = { start: e.t, n: 1 }
      else { st.n++; if ((st.n - 1) % 3 !== 0) continue }
    }
    if (ap.ele === 'hydro') {
      const a = 0.8 * ap.units
      if (aura <= 0) { aura = a; rate = a / (2.5 * (ap.units / 25) + 7) } else aura = Math.max(aura, a)
    } else if (aura > 0) {
      aura = Math.max(0, aura - 0.5 * ap.units)
      trigs.push(e.t)
      count = Math.min(count + 1, 6)
      if (count >= 3 && e.t >= harmIcdUntil && trigs.length > 1) {
        count -= 3
        harms.push(e.t + 0.2)
        harmIcdUntil = e.t + 37 / 60
      }
    }
  }
  return { trigs, harms }
}

// effect gained after the triggering hit: the trigger itself does not benefit
const within = (starts: number[], len: number) => (t: number) => starts.some((s) => t > s && t <= s + len)

export function zibaiLunarRotation(opts: ZibaiRotationOptions = {}): Rotation {
  const uptime = opts.uptime ?? 'events'
  const ev: Raw[] = []
  for (let r = 0; r < 2; r++) {
    const T = r * ROT
    ev.push({ t: T + 0.4, who: COLUMBINA, kind: 'hydro', hit: 'skill', active: COLUMBINA })
    ev.push({ t: T + 0.5, who: COLUMBINA, kind: 'lcrys', hit: 'giCrystallize', active: COLUMBINA })
    if (r === 0) ev.push({ t: T + 1.6, who: COLUMBINA, kind: 'hydro', hit: 'burst', active: COLUMBINA })
    ev.push({ t: T + 4.4, who: ILLUGA, kind: 'geo', hit: 'burst', active: ILLUGA })
    ev.push({ t: T + 5.2, who: ILLUGA, kind: 'geo', hit: 'press', active: ILLUGA })
    for (const k of [6.5, 12.5]) ev.push({ t: T + k, who: COLUMBINA, kind: 'lcrys', hit: 'giCrystallize' })
    for (let k = 1; k <= 8; k++) ev.push({ t: T + 2 * k, who: COLUMBINA, kind: 'hydro', hit: 'ripple' })
    ev.push({ t: T + 5.6, who: ZIBAI, kind: 'cast' })
    let s = T + 5.9
    const combo = (s: number): Raw[] => [
      { t: s + 0.3, who: ZIBAI, kind: 'geo', hit: 'shift1' },
      { t: s + 0.6, who: ZIBAI, kind: 'geo', hit: 'shift2' },
      { t: s + 0.95, who: ZIBAI, kind: 'geo', hit: 'shift3' },
      { t: s + 1.05, who: ZIBAI, kind: 'geo', hit: 'shift3' },
      { t: s + 1.4, who: ZIBAI, kind: 'geo', hit: 'shift4' },
      { t: s + 1.5, who: ZIBAI, kind: 'lcrys', hit: 'shift4Gleam' },
      { t: s + 1.9, who: ZIBAI, kind: 'geo', hit: 'stride1' },
      { t: s + 2.1, who: ZIBAI, kind: 'lcrys', hit: 'stride2' },
    ]
    ev.push(...combo(s)); s += 2.5
    ev.push(
      { t: s + 0.3, who: ZIBAI, kind: 'geo', hit: 'shift1' },
      { t: s + 1.0, who: ZIBAI, kind: 'geo', hit: 'burst1' },
      { t: s + 1.3, who: ZIBAI, kind: 'lcrys', hit: 'burst2' },
    )
    s += 1.6
    for (let i = 0; i < 3; i++) { ev.push(...combo(s)); s += 2.5 }
  }
  // Lumi with Moondrifts nearby: one cycle of ~5.28s = Heavy Overdrive Hammer, then three Pound-Pound Pummeler
  // attacks (2 Geo hits each) at +1.32s, +3.30s and +3.96s. Measured frame by frame from the in-game damage
  // meter of a C0 Zibai / Linnea / Columbina / Illuga run (youtube.com/watch?v=cVJYbsdW52Q, 2026-11-29);
  // matches KQM's "Hammer around once per 5 seconds". model.py used Pummeler every 2s and Hammer every 5s.
  if (opts.withLinnea !== false) {
    if (uptime === 'model') {
      for (let k = 0; k < 18; k++) {
        const t = 1 + 2 * k
        ev.push({ t, who: LINNEA, kind: 'geo', hit: 'pummeler' }, { t: t + 0.15, who: LINNEA, kind: 'geo', hit: 'pummeler' })
      }
      for (let k = 0; k < 7; k++) ev.push({ t: 2.5 + 5 * k, who: LINNEA, kind: 'lcrys', hit: 'hammer' })
    } else {
      const CYCLE_LUMI = 5.28
      for (let h = 2.5; h < CYCLE; h += CYCLE_LUMI) {
        ev.push({ t: h, who: LINNEA, kind: 'lcrys', hit: 'hammer' })
        for (const d of [1.32, 3.3, 3.96]) {
          if (h + d >= CYCLE) continue
          ev.push({ t: h + d, who: LINNEA, kind: 'geo', hit: 'pummeler' }, { t: h + d + 0.1, who: LINNEA, kind: 'geo', hit: 'pummeler' })
        }
      }
    }
  }
  ev.sort((a, b) => a.t - b.t)

  // Lunar-Crystallize triggers: each Hydro application is consumed by the next Geo hit.
  const geoTimes = ev.filter((e) => e.kind === 'geo').map((e) => e.t).sort((a, b) => a - b)
  const trig = new Set<number>()
  for (const h of ev.filter((e) => e.kind === 'hydro').map((e) => e.t).sort((a, b) => a - b)) {
    const next = geoTimes.find((g) => g > h)
    if (next !== undefined) trig.add(Math.round(next * 100) / 100)
  }
  let trigs = [...trig].sort((a, b) => a - b)
  // Moondrift Harmony after every 3rd trigger
  let harms: number[] = []
  for (let i = 2; i < trigs.length; i += 3) harms.push(trigs[i] + 0.2)

  // Nightingale's Song: 21 stacks + 15 from Geo Constructs (Moondrifts are always up here) per Burst, 20s.
  // Consumed by Geo talent hits and direct Lunar-Crystallize hits of the on-field character (gcsim illuga/burst.go).
  // Illuga C2 Aedon: one hit per 7 stacks consumed.
  const SONG_STACKS = opts.songStacks ?? 36
  const songOn = new Map<Raw, boolean>()
  if (uptime === 'model') {
    for (let r = 0; r < 2; r++) {
      const T = r * ROT
      const zh = ev.filter((e) => e.who === ZIBAI && (e.kind === 'geo' || e.kind === 'lcrys') && e.t >= T && e.t < T + ROT).map((e) => e.t).slice(0, 36)
      for (let i = 6; i < zh.length; i += 7) ev.push({ t: zh[i] + 0.1, who: ILLUGA, kind: 'geo', hit: 'c2Aedon' })
    }
  } else {
    const sorted = [...ev].sort((a, b) => a.t - b.t)
    const aedon: Raw[] = []
    for (const burst of sorted.filter((e) => e.who === ILLUGA && e.hit === 'burst')) {
      let stacks = SONG_STACKS, used = 0
      for (const e of sorted) {
        // the Burst hit itself already consumes a stack (gcsim log: 'Illuga Song proc' on Shadowless Reflection)
        if (e.t < burst.t || e.t > burst.t + 20) continue
        const onField = (e.active ?? ZIBAI) === e.who
        if (!onField || (e.kind !== 'geo' && e.kind !== 'lcrys')) continue
        if (stacks <= 0) { songOn.set(e, false); continue }
        songOn.set(e, true); stacks--; used++
        if (used % 7 === 0) aedon.push({ t: e.t + 0.1, who: ILLUGA, kind: 'geo', hit: 'c2Aedon' })
      }
    }
    ev.push(...aedon)
    ;({ trigs, harms } = auraTriggers(ev, opts.apply))
  }

  const moonfallSrc = [...ev.filter((e) => e.kind === 'cast').map((e) => e.t), ...harms].sort((a, b) => a - b)
  // Event-driven set and weapon effects
  const illugaHits = ev.filter((e) => e.who === ILLUGA).map((e) => e.t)
  const devotion = within(illugaHits, 8) // SMS 4pc: 8s after Illuga deals Elemental DMG
  const zibaiOnField = (t: number) => (t % ROT) >= 5.6 // Zibai takes the field with her E
  const intent = within(trigs.filter(zibaiOnField), 4) // NSU 4pc: 4s after a Lunar reaction while Zibai is on field
  const giTimes = ev.filter((e) => e.who === COLUMBINA && e.hit === 'giCrystallize').map((e) => e.t).sort((a, b) => a - b)
  const ncc = within(giTimes, 12) // NCC: 12s after dealing Lunar Reaction DMG
  const a1Stacks = (t: number) => { // Columbina A1: +1 stack per Gravity Interference, 10s, max 3
    let n = 0, last = -Infinity
    for (const g of giTimes) { if (g > t) break; n = g - last <= 10 ? Math.min(n + 1, 3) : 1; last = g }
    return t - last <= 10 ? n : 0
  }
  const condsAt = (t: number, e?: Raw) => ({
    'Columbina.burstDomain': domainOn(t),
    'Zibai.a1Moonfall': moonfallSrc.some((s) => t - s >= 0 && t - s <= 4),
    ...(uptime === 'events' ? {
      'Illuga.burstSong': e ? songOn.get(e) ?? false : false,
      'Illuga.smsDevotion': devotion(t),
      'Illuga.gleamingMoon_devotion': devotion(t),
      'Zibai.nsuIntent': intent(t),
      'Zibai.gleamingMoon_intent': intent(t),
      'Columbina.ncc': ncc(t),
      'Columbina.a1Stacks': a1Stacks(t),
      // Geo Resonance needs a shield or Moondrifts nearby: none before the first Lunar-Crystallize
      'team.geoResonance': trigs.length > 0 && t > trigs[0],
      'team.geoResonanceShred': trigs.length > 0 && t > trigs[0],
    // (model.py has every set effect on all the time; Intent would otherwise follow the rotation's Lunar reactions,
    // engine/rotation.ts timedSets)
    } : { 'Zibai.nsuIntent': true, 'Zibai.gleamingMoon_intent': true }),
  })

  const events: RotationEvent[] = []
  for (const e of ev) {
    if (e.kind === 'cast' || !e.hit) continue
    events.push({ t: e.t, member: e.who, hit: e.hit, conds: condsAt(e.t, e), ...(e.active !== undefined ? { active: e.active } : {}) } satisfies HitEvent)
  }
  for (const t of harms) {
    const dom = domainOn(t)
    events.push({
      // gcsim counts every character that applied Hydro or triggered with Geo; model.py left Illuga out
      t, reaction: 'lunarcrystallize', contributors: uptime === 'model' ? [ZIBAI, COLUMBINA, LINNEA] : opts.withLinnea === false ? [ZIBAI, COLUMBINA, ILLUGA] : [ZIBAI, COLUMBINA, LINNEA, ILLUGA],
      // 3 Moondrifts per Harmony; in the Lunar Domain each has a 33% chance of an extra hit
      // (Columbina A4, gcsim columbina/asc.go LcrExtraHitOverride = 0.33)
      count: 3 * (dom ? 1.33 : 1), owner: ZIBAI, conds: condsAt(t),
    } satisfies ReactionEvent)
  }
  events.sort((a, b) => a.t - b.t)
  return { duration: CYCLE, rotations: 2, active: ZIBAI, events }
}

export interface ZibaiScenario {
  zibaiSig: boolean
  linneaSig: boolean
}

export function zibaiLunarTeam(sc: ZibaiScenario, liquids?: {
  zibai: { alloc: Partial<Record<string, number>>; circlet: string }
  linnea: { alloc: Partial<Record<string, number>>; circlet: string }
}): TeamCtx {
  const z = liquids?.zibai ?? { alloc: { critRate_: 5, critDMG_: 9 }, circlet: 'critRate_' }
  const l = liquids?.linnea ?? { alloc: { critRate_: 8, critDMG_: 6, def_: 6 }, circlet: 'critRate_' }
  const members: MemberInput[] = [
    {
      key: 'Zibai', level: 90, constellation: 0, talents: { auto: 10, skill: 10, burst: 10 },
      weapon: sc.zibaiSig ? { key: 'LightbearingMoonshard', level: 90, refinement: 1 } : { key: 'HarbingerOfDawn', level: 90, refinement: 5 },
      artifacts: { sets: { NightOfTheSkysUnveiling: 4 }, sands: 'def_', goblet: 'def_', circlet: z.circlet, liquid: { ...z.alloc, enerRech_: 6 } },
    },
    {
      key: 'Linnea', level: 90, constellation: 0, talents: { auto: 10, skill: 10, burst: 10 },
      weapon: sc.linneaSig ? { key: 'GoldenFrostboundOath', level: 90, refinement: 1 } : { key: 'Slingshot', level: 90, refinement: 5 },
      artifacts: { sets: { AubadeOfMorningstarAndMoon: 4 }, sands: 'def_', goblet: 'def_', circlet: l.circlet, liquid: l.alloc },
    },
    {
      key: 'Columbina', level: 90, constellation: 0, talents: { auto: 10, skill: 10, burst: 10 },
      weapon: { key: 'NocturnesCurtainCall', level: 90, refinement: 1 },
      artifacts: { sets: { AubadeOfMorningstarAndMoon: 4 }, sands: 'hp_', goblet: 'hp_', circlet: 'critRate_', liquid: { hp_: 6, critRate_: 6, critDMG_: 8 } },
    },
    {
      key: 'Illuga', level: 90, constellation: 6, talents: { auto: 10, skill: 10, burst: 10 },
      weapon: { key: 'DragonsBane', level: 90, refinement: 5 },
      artifacts: { sets: { SilkenMoonsSerenade: 4 }, sands: 'eleMas', goblet: 'eleMas', circlet: 'eleMas', liquid: { critRate_: 10, critDMG_: 4, eleMas: 4, enerRech_: 2 } },
    },
  ]
  return {
    members, active: ZIBAI, enemy: { level: 100, res: 0.1 },
    conds: { 'Columbina.a1Stacks': 2 },
  }
}
