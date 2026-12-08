// The enemy's elemental auras: gauges, their decay, and which reactions an application triggers.
// Rules follow gauge theory as gcsim implements it (pkg/reactable, MIT) and are checked against gcsim's element log
// (aura.test.ts for the stored preset runs, gcsim/gcsimAura.test.ts for fresh runs). One enemy; durability units as
// in gcsim's log: 25 = 1U of the applied gauge, an aura keeps 0.8 of it.
//
// Not modelled here: Lunar reactions (Lunar-Charged, Lunar-Bloom, Lunar-Crystallize replace the base reaction when a
// Moonsign character enables them) and what happens to Dendro Cores after they spawn (who hits them is geometry).
import type { Element } from './types'

export type AuraKey = 'electro' | 'pyro' | 'cryo' | 'hydro' | 'fuel' | 'dendro' | 'quicken' | 'frozen' | 'burning'
export const AURA_KEYS: AuraKey[] = ['electro', 'pyro', 'cryo', 'hydro', 'fuel', 'dendro', 'quicken', 'frozen', 'burning']

const ZERO = 1e-11
const FRZ_DELTA = 2.5 / 3600
const FRZ_CAP = 10 / 60
/** aura modifiers a reaction with the element consumes */
const MODS: Record<string, AuraKey[]> = { electro: ['electro'], pyro: ['pyro', 'burning'], cryo: ['cryo'], hydro: ['hydro'], dendro: ['fuel', 'dendro'], quicken: ['quicken'], frozen: ['frozen'] }

export interface AuraApplication {
  /** frame the hit lands */
  f: number
  member: number
  element: Element
  /** durability applied, 25 per 1U; 0 for a hit under ICD or without an element */
  dur: number
  /** blunt hit (claymore, plunge, explosion): shatters Frozen. Geo hits always do. */
  blunt?: boolean
  /** poise damage of a blunt hit: it wears Frozen down by 0.15 of itself first, and a Frozen that ends this way breaks
   *  without Shattered damage */
  poise?: number
}

export interface AuraReaction {
  f: number
  member: number
  /** names as on the timeline: vaporize, melt, overloaded, electrocharged, superconduct, swirl, shattered, bloom,
   *  burning, crystallize, freeze, quicken, aggravate, spread */
  kind: string
  /** swirled or crystallized element */
  ele?: string
  /** multiplier of an amplifying reaction, before Elemental Mastery */
  amp?: number
  /** false when the reaction happened but its damage is on the shared cooldown, or it deals none */
  dmg: boolean
}

/** Where an enemy bends the rules. Nothing uses it yet: enemies with their own aura behaviour (innate auras, elemental
 *  shields, immunity to an element, bosses that cannot be frozen) are a separate piece of work and plug in here. */
export interface EnemyAuraRules {
  /** share of Freeze the enemy resists; 1 = cannot be frozen */
  freezeResist?: number
  /** Electro-Charged is Lunar-Charged here (a Moonsign team): Hydro and Electro still sit together, but the ticks and
   *  what they take come as their own applications ('lunarcharged', as gcsim logs them), none from the model */
  lunarCharged?: boolean
  /** sees every application before the aura does: return null to drop it, or a changed one */
  onApply?: (a: AuraApplication, sim: AuraSim) => AuraApplication | null
}

/** Internal cooldown of elemental application: per character and ICD tag, `seq` says which hits of a window apply
 *  (standard: the first of every three), and the window restarts `reset` frames after its first hit. */
export interface IcdRule { reset: number; seq: number[] }
export const ICD_STANDARD: IcdRule = { reset: 150, seq: [1, 0, 0] }
export const ICD_BURNING: IcdRule = { reset: 120, seq: [1, 0, 0, 0, 0, 0, 0, 0] }
export class IcdTracker {
  private s: Map<string, { until: number; n: number }>
  constructor(from?: [string, { until: number; n: number }][]) { this.s = new Map(from?.map(([k, v]) => [k, { ...v }])) }
  save(): [string, { until: number; n: number }][] { return [...this.s].map(([k, v]) => [k, { ...v }]) }
  /** share of the hit's gauge that applies (0 or 1); `key` = character + ICD tag; no tag means no ICD */
  applies(key: string | null, f: number, rule: IcdRule = ICD_STANDARD): number {
    if (key === null) return 1
    let st = this.s.get(key)
    if (!st || f >= st.until) { st = { until: f + rule.reset, n: 0 }; this.s.set(key, st) }
    const v = rule.seq[st.n % rule.seq.length]
    st.n++
    return v
  }
}

export class AuraSim {
  dur: Record<AuraKey, number> = { electro: 0, pyro: 0, cryo: 0, hydro: 0, fuel: 0, dendro: 0, quicken: 0, frozen: 0, burning: 0 }
  rate: Record<AuraKey, number> = { electro: 0, pyro: 0, cryo: 0, hydro: 0, fuel: 0, dendro: 0, quicken: 0, frozen: FRZ_CAP, burning: 0 }
  f = 0
  /** reactions of the scheduled kind (Electro-Charged and Burning ticks) since they were last taken */
  pending: AuraReaction[] = []
  private ec = -1
  private ecMember = 0
  private burn = -1
  private burnMember = 0
  private gcd: Record<string, number> = {}
  private tasks: { f: number; run: () => void }[] = []
  private icd = new IcdTracker()
  private attachQ: [AuraKey, number][] = []
  private rules: EnemyAuraRules
  constructor(rules: EnemyAuraRules = {}) { this.rules = rules }

  /** auras present, in units (U) */
  state(): Partial<Record<AuraKey, number>> {
    this.settle()
    const o: Partial<Record<AuraKey, number>> = {}
    for (const k of AURA_KEYS) if (k !== 'fuel' && this.dur[k] > ZERO) o[k] = this.dur[k] / 25
    return o
  }

  private has(k: AuraKey) { return this.dur[k] >= ZERO }
  private cut(k: AuraKey, amt: number) { this.dur[k] -= Math.min(amt, this.dur[k]) }
  private remove(k: AuraKey) { this.dur[k] = 0; this.rate[k] = 0 }
  private reduce(ele: string, dur: number, factor: number): number {
    let reduced = 0
    for (const k of MODS[ele]) {
      if (this.dur[k] < ZERO) continue
      const red = Math.min(dur * factor, this.dur[k])
      this.cut(k, red)
      reduced = Math.max(reduced, red)
    }
    return reduced / factor
  }
  private attach(k: AuraKey, amt: number, length: number) {
    if (this.dur[k] > ZERO) this.dur[k] = Math.max(this.dur[k], amt)
    else { this.dur[k] = amt; if (length > ZERO) this.rate[k] = amt / length }
  }
  /** Pyro and Quicken: an application at least as strong as what is left restarts the aura with its own decay */
  private attachRefresh(k: AuraKey, amt: number, length: number) {
    if (amt < this.dur[k]) return
    this.dur[k] = amt
    this.rate[k] = amt / length
  }
  private attachNormal(k: AuraKey, dur: number) {
    if (k === 'pyro') this.attachRefresh('pyro', 0.8 * dur, 6 * dur + 420)
    else this.attach(k, 0.8 * dur, 6 * dur + 420)
  }
  private ready(k: string, frames: number) {
    if (this.gcd[k] !== undefined && this.f < this.gcd[k]) return false
    this.gcd[k] = this.f + frames
    return true
  }
  private burningCheck() { if (this.dur.burning < ZERO && this.dur.fuel > ZERO) { this.burn = -1; this.remove('fuel') } }
  private checkEC() { if (this.dur.electro < ZERO || this.dur.hydro < ZERO) this.ec = -1 }
  private at(f: number, run: () => void) { this.tasks.push({ f, run }) }

  /** one frame of decay */
  private tick() {
    for (const k of ['electro', 'pyro', 'cryo', 'hydro', 'fuel'] as AuraKey[]) {
      if (this.rate[k] !== 0 && this.dur[k] > ZERO) { this.cut(k, this.rate[k]); if (this.dur[k] <= ZERO) this.rate[k] = 0 }
    }
    if (this.burn > -1 && this.dur.fuel < ZERO) { this.burn = -1; this.remove('burning'); this.remove('dendro'); this.remove('quicken') }
    for (const k of ['dendro', 'quicken'] as AuraKey[]) {
      if (this.dur[k] < ZERO) continue
      let rate = this.rate[k]
      // while burning, Dendro and Quicken burn away at the fuel's pace
      if (this.dur.fuel > ZERO) { rate = this.rate.fuel; if (k === 'dendro') rate = Math.max(rate, this.rate.dendro * 2) }
      this.cut(k, rate)
      if (this.dur[k] <= ZERO) this.rate[k] = 0
    }
    if (this.dur.frozen > ZERO) {
      // Frozen thaws faster the longer it lasts, and the pace recovers twice as fast once it is gone
      this.rate.frozen += FRZ_DELTA
      this.cut('frozen', this.rate.frozen / (1 - (this.rules.freezeResist ?? 0)))
    } else if (this.rate.frozen > FRZ_CAP) this.rate.frozen = Math.max(FRZ_CAP, this.rate.frozen - FRZ_DELTA * 2)
    if (this.ec > -1) this.checkEC()
  }

  /** the state between hits, to try a hit and take it back (not across `advance`) */
  save() {
    return { dur: { ...this.dur }, rate: { ...this.rate }, ec: this.ec, ecMember: this.ecMember, burn: this.burn, burnMember: this.burnMember, gcd: { ...this.gcd }, tasks: [...this.tasks], attachQ: [...this.attachQ], icd: this.icd.save(), pending: [...this.pending] }
  }
  load(s: ReturnType<AuraSim['save']>) {
    Object.assign(this, { ...s, dur: { ...s.dur }, rate: { ...s.rate }, gcd: { ...s.gcd }, tasks: [...s.tasks], attachQ: [...s.attachQ], pending: [...s.pending] })
    this.icd = new IcdTracker(s.icd)
  }

  /** attaches what the frame's hits left to attach */
  settle() {
    for (const [k, d] of this.attachQ) this.attachNormal(k, d)
    this.attachQ = []
  }

  /** runs decay and scheduled ticks up to frame `f` */
  advance(f: number) {
    if (f > this.f) this.settle()
    while (this.f < f) {
      this.f++
      this.tick()
      if (this.tasks.length) {
        const due = this.tasks.filter((t) => t.f <= this.f)
        if (due.length) { this.tasks = this.tasks.filter((t) => t.f > this.f); for (const t of due) t.run() }
      }
    }
  }

  /** A hit lands: the reactions it triggers, in order (scheduled ticks that came due before it first) */
  apply(app: AuraApplication): AuraReaction[] {
    this.advance(app.f)
    const out = this.pending
    this.pending = []
    const a0 = this.rules.onApply ? this.rules.onApply(app, this) : app
    if (!a0) return out
    const a = { ...a0, reacted: false }
    const push = (kind: string, dmg: boolean, extra: Partial<AuraReaction> = {}) => out.push({ f: this.f, member: a.member, kind, dmg, ...extra })
    // Shatter: a blunt or Geo hit on a frozen enemy removes Frozen whole
    if (this.dur.frozen >= ZERO && a.blunt && a.poise) this.cut('frozen', 0.15 * a.poise)
    if (this.dur.frozen >= ZERO && (a.blunt || a.element === 'geo')) { this.cut('frozen', 200); push('shattered', this.ready('shatter', 12)) }
    // a Lunar-Charged tick, as gcsim logs it (an application of no gauge after the tick's hit): it takes 0.4U of both
    // auras, as an Electro-Charged tick does (gcsim reactable/lunarcharged.go reduceLCAuraCB)
    if ((a.element as string) === 'lunarcharged') { this.cut('electro', 10); this.cut('hydro', 10); this.checkEC(); return out }
    if (a.dur <= 0 || a.element === 'physical') return out
    const left = () => a.dur >= ZERO
    const spend = (c: number) => { a.dur = Math.max(a.dur - c, 0); a.reacted = true }

    const overload = () => {
      if (!left()) return
      if (a.element === 'electro') { if (!this.has('pyro') && !this.has('burning')) return; spend(this.reduce('pyro', a.dur, 1)); this.burningCheck() }
      else { if (!this.has('electro')) return; spend(this.reduce('electro', a.dur, 1)) }
      push('overloaded', this.ready('overload', 6))
    }
    const vaporize = () => {
      if (!left()) return
      if (a.element === 'pyro') {
        if (!this.has('hydro') || this.dur.frozen > ZERO) return
        spend(this.reduce('hydro', a.dur, 0.5)); push('vaporize', true, { amp: 1.5 })
      } else {
        if (!this.has('pyro') && !this.has('burning')) return
        spend(this.reduce('pyro', a.dur, 2)); this.burningCheck(); push('vaporize', true, { amp: 2 })
      }
    }
    const melt = () => {
      if (!left()) return
      if (a.element === 'pyro') {
        if (!this.has('cryo') && !this.has('frozen')) return
        const c = this.reduce('cryo', a.dur, 2), fz = this.reduce('frozen', a.dur, 2)
        spend(Math.max(c, fz)); push('melt', true, { amp: 2 })
      } else {
        if (!this.has('pyro') && !this.has('burning')) return
        // (the Cryo hit keeps its gauge here, as in gcsim)
        this.reduce('pyro', a.dur, 0.5); a.reacted = true; this.burningCheck(); push('melt', true, { amp: 1.5 })
      }
    }
    const addEC = () => {
      if (!left() || this.dur.frozen > ZERO) return
      const other: AuraKey = a.element === 'hydro' ? 'electro' : 'hydro'
      if (!this.has(other)) return
      if (!a.reacted) this.attachNormal(a.element as AuraKey, a.dur)
      a.reacted = true
      this.ecMember = a.member
      if (this.rules.lunarCharged) return
      if (this.ec === -1) {
        const src = (this.ec = this.f)
        const hit = () => {
          this.pending.push({ f: this.f, member: this.ecMember, kind: 'electrocharged', dmg: true })
          // each damaging tick takes 0.4U of both auras a moment later
          this.at(this.f + 6, () => { if (this.dur.electro < ZERO || this.dur.hydro < ZERO) return; this.cut('electro', 10); this.cut('hydro', 10); this.checkEC() })
        }
        const next = () => { if (this.ec !== src || this.dur.electro < ZERO || this.dur.hydro < ZERO) return; hit(); this.at(this.f + 60, next) }
        this.at(this.f + 10, hit)
        this.at(this.f + 70, next)
      }
    }
    const superconduct = () => {
      if (!left() || this.dur.frozen >= ZERO) return
      const other: AuraKey = a.element === 'electro' ? 'cryo' : 'electro'
      if (!this.has(other)) return
      spend(this.reduce(other, a.dur, 1)); push('superconduct', this.ready('superconduct', 6))
    }
    const frozenSuperconduct = () => {
      if (!left() || this.dur.frozen < ZERO) return
      a.dur -= this.reduce('cryo', a.dur, 1)
      this.reduce('frozen', a.dur, 1)
      a.dur = 0; a.reacted = true
      push('superconduct', this.ready('superconduct', 6))
    }
    const aggravateSpread = (kind: string) => { if (left() && this.has('quicken')) push(kind, true) }
    const quicken = () => {
      if (!left()) return
      const other: AuraKey = a.element === 'dendro' ? 'electro' : 'dendro'
      if (!this.has(other)) return
      const c = this.reduce(other, a.dur, 1)
      spend(c)
      this.attachRefresh('quicken', c, 12 * c + 360)
      push('quicken', false)
      // Quicken next to Hydro blooms right after (once the hit itself has reacted with the Hydro)
      if (this.dur.hydro >= ZERO) {
        const member = a.member
        this.at(this.f, () => {
          if (this.dur.quicken < ZERO || this.dur.hydro < ZERO) return
          this.cut('quicken', this.reduce('hydro', this.dur.quicken, 2))
          this.pending.push({ f: this.f, member, kind: 'bloom', dmg: false })
        })
      }
    }
    const burning = () => {
      if (!left()) return
      let dendro = this.dur.dendro
      if (a.element === 'pyro') { if (!this.has('dendro') && !this.has('quicken')) return }
      else { if (!this.has('pyro') && !this.has('burning')) return; dendro = Math.max(dendro, a.dur * 0.8) }
      const fuel = (d: number, mult: number) => { this.dur.fuel = mult * d; this.rate.fuel = Math.max(10 / 60, (mult * d) / (6 * d + 420)) }
      if (this.dur.fuel < ZERO) {
        fuel(Math.max(dendro, this.dur.quicken), 1)
        this.dur.burning = 50
        this.burnMember = a.member
        push('burning', false)
        if (this.burn === -1) {
          const src = (this.burn = this.f)
          let n = 1
          const t = () => {
            if (this.burn !== src || this.dur.fuel < ZERO || this.dur.burning < ZERO) return
            if (n !== 9) {
              this.pending.push({ f: this.f, member: this.burnMember, kind: 'burning', dmg: true })
              // the tick is a 1U Pyro hit on the enemy with an ICD of its own
              const g = 25 * this.icd.applies('burning', this.f, ICD_BURNING)
              if (g > 0) { const rs = this.apply({ f: this.f, member: this.burnMember, element: 'pyro', dur: g }); this.pending.push(...rs) }
            }
            this.settle()
            n++
            this.at(this.f + 15, t)
          }
          this.at(this.f + 15, t)
        }
        // (the trigger still attaches: Pyro and Dendro sit next to Burning)
        return
      }
      if (a.element === 'dendro') fuel(a.dur, 0.8)
      this.burnMember = a.member
    }
    const freeze = () => {
      if (!left()) return
      const other: AuraKey = a.element === 'hydro' ? 'cryo' : 'hydro'
      if (this.dur[other] < ZERO) return
      const d = Math.min(this.dur[other], a.dur)
      if ((this.rules.freezeResist ?? 0) < 1) this.attach('frozen', 2 * d, 0)
      this.cut(other, d)
      // (gcsim: only a Hydro trigger spends its gauge here; either way nothing is left to attach)
      spend(a.element === 'hydro' ? d : 0)
      push('freeze', false)
    }
    const bloom = () => {
      if (!left()) return
      if (a.element === 'hydro') {
        if (!(this.dur.dendro > ZERO || this.dur.quicken > ZERO || this.dur.fuel > ZERO)) return
        spend(Math.max(this.reduce('dendro', a.dur, 0.5), this.reduce('quicken', a.dur, 0.5)))
      } else {
        if (!this.has('hydro')) return
        spend(this.reduce('hydro', a.dur, 2))
      }
      push('bloom', false)
    }
    const swirl = (k: 'electro' | 'pyro' | 'hydro' | 'cryo' | 'frozen') => {
      if (!left() || !this.has(k)) return
      const rd = this.reduce(k, a.dur, 0.5)
      a.dur -= rd; a.reacted = true
      const ele = k === 'frozen' ? 'cryo' : k
      push('swirl', this.ready('swirl-' + ele, 6), { ele })
      // Electro-Charged: what is left of the hit swirls the Hydro too
      if (k === 'electro' && a.dur > ZERO && this.dur.hydro > ZERO) { swirl('hydro'); this.checkEC() }
    }
    const crystallize = (k: 'electro' | 'pyro' | 'hydro' | 'cryo' | 'frozen') => {
      if (k === 'pyro' ? !(this.dur.pyro > ZERO || this.dur.burning > ZERO) : !(this.dur[k] > ZERO)) return
      if (!left() || !this.ready('crystallize', 60)) return
      spend(this.reduce(k, a.dur, 0.5))
      push('crystallize', false, { ele: k === 'frozen' ? 'cryo' : k })
      if (k === 'electro' && this.dur.hydro > ZERO) this.checkEC()
    }

    switch (a.element) {
      case 'electro': aggravateSpread('aggravate'); overload(); addEC(); frozenSuperconduct(); superconduct(); quicken(); break
      case 'pyro': overload(); vaporize(); melt(); burning(); break
      case 'cryo': superconduct(); melt(); freeze(); break
      case 'hydro': vaporize(); freeze(); bloom(); addEC(); break
      case 'anemo': swirl('electro'); swirl('pyro'); swirl('hydro'); swirl('cryo'); swirl('frozen'); break
      case 'geo': crystallize('electro'); crystallize('hydro'); crystallize('cryo'); crystallize('pyro'); crystallize('frozen'); break
      case 'dendro': aggravateSpread('spread'); quicken(); burning(); bloom(); break
    }
    // no reaction: the element stays on the enemy as an aura. As in gcsim, it attaches once every hit of the frame
    // has reacted: two hits landing in one frame both meet the aura that was there before them.
    if (a.dur >= ZERO && !a.reacted && ['pyro', 'electro', 'hydro', 'cryo', 'dendro'].includes(a.element)) this.attachQ.push([a.element as AuraKey, a.dur])
    return out
  }

  /** a state taken from a log (durabilities by gcsim's names), for stepping through recorded applications */
  static from(dur: Partial<Record<AuraKey, number>>, rules: EnemyAuraRules = {}): AuraSim {
    const s = new AuraSim(rules)
    for (const [k, v] of Object.entries(dur)) s.dur[k as AuraKey] = v as number
    return s
  }
}

/** One application as a run recorded it or as the model replayed it (gauge and auras in U) */
export interface AuraStep { t: number; member: number; element: string; gauge: number; before: Record<string, number>; after: Record<string, number>; abil: string }

/** Runs recorded applications through the model in time order, from the auras the first one met: the same list with
 *  the auras before and after each as the model has them, and the reactions each triggered (scheduled ticks that came
 *  due since the previous step are listed with the step that follows them); `index` is each step's place in the input. Used when a rotation's hits are moved:
 *  the applications keep their gauge and ICD outcome, the auras and reactions are worked out anew. */
export function replayAuras(steps: AuraStep[], rules: EnemyAuraRules = {}): { steps: AuraStep[]; reactions: AuraReaction[][]; index: number[] } {
  const order = steps.map((s, i) => ({ s, i })).sort((a, b) => a.s.t - b.s.t || a.i - b.i)
  const sim = new AuraSim(steps.some((s) => s.element === 'lunarcharged') ? { ...rules, lunarCharged: true } : rules)
  const first = order[0]?.s
  if (first) {
    sim.f = Math.round(first.t * 60)
    for (const [k, v] of Object.entries(first.before)) if (k in sim.dur) {
      sim.dur[k as AuraKey] = v * 25
      // what is left of an aura met at the start decays as a 1U application's would
      if (k !== 'frozen' && k !== 'burning') sim.rate[k as AuraKey] = 20 / 570
    }
  }
  const view = () => Object.fromEntries(Object.entries(sim.state()).map(([k, v]) => [k, Math.round((v as number) * 1000) / 1000]))
  const out: AuraStep[] = [], reactions: AuraReaction[][] = []
  for (const { s } of order) {
    sim.advance(Math.round(s.t * 60))
    const before = view()
    const rs = sim.apply({ f: Math.round(s.t * 60), member: s.member, element: s.element as Element, dur: s.gauge * 25 })
    out.push({ ...s, before, after: view() })
    reactions.push(rs)
  }
  return { steps: out, reactions, index: order.map((x) => x.i) }
}
