// The whole team dressed at once (rebuilt 6 Dec 2026 from the design doc «Nukvah: подбор сборок на весь отряд»): one pool
// for the team, where a piece and a copy of a weapon go to one member only; the goal is the team's damage over its
// rotation. Each round:
//   1. every member gets a list of its best builds with the others as they are;
//   2. a member that would lose its best to a teammate also gets its best without the taken pieces ("an answer to the
//      conflict"), so its list always holds what it can have next to the others;
//   3. the combinations without a resource used twice are ranked by their summed gains, and the best few are worked out
//      exactly (simulate(), in workers): gains do not add up when two members wear a team-wide set or a support's stats
//      feed the others;
//   4. the best of those, checked once more as the calculator computes it, is taken if the team's damage grew.
// Rounds repeat with the new builds (a support's new stats change what the others' are worth). A member may come out
// weaker when the team comes out stronger (Max, 6 Dec 2026): the result keeps each member's damage before and after.
import type { Lang, MemberInput } from '../core/engine/types'
import { simulate, type Rotation } from '../core/engine/rotation'
import { SLOTS, type Library } from '../core/library/types'
import { runEvals, runJob } from '../core/optimizer/run'
import type { Build as Found } from '../core/optimizer/search'
import { rotationOf, toCtx } from './calc'
import { memberWith, prepareJob, weaponKind, type OptSettings, type PoolExtra, type Prepared } from './optimizer'
import type { TeamState } from './state'

export interface TeamPick {
  member: number
  build: Found
  prep: Prepared
}

export interface TeamProgress {
  round: number
  member: number
  done: number
  of: number
  /** lists, answers to conflicts, the exact check of the combinations */
  phase?: 'lists' | 'conflicts' | 'combos'
}

export interface TeamFinal {
  /** per member: the build it gets, or null when it keeps its own */
  picks: (TeamPick | null)[]
  /** the team's damage per rotation set before, and with the picks */
  base: number
  total: number
  /** each member's own damage before and after (who lost how much, for the result's footnote) */
  before: number[]
  after: number[]
  rounds: number
  /** every member's own search proved its list */
  proved: boolean
  /** the last round found nothing better: no member alone and no combination of the lists improves the team */
  settled: boolean
  /** searches stopped by time: at most this much more for the team (a fraction of its damage, gains taken as adding up) */
  gap?: number
}

/** what the search must leave as it is: members kept whole (their pieces stay theirs), pieces of other saved teams */
export interface TeamOptions {
  locked?: number[]
  exclude?: Set<string>
}

/** one entry of a member's list: what it uses (piece ids, weapon kinds), what it adds to the team, the build */
export interface Option {
  res: string[]
  gain: number
  pick: TeamPick | null
}

/** how a member's search and the exact check run: workers on the page (pageRunner), plain calls in tests */
export interface TeamRunner {
  /** (gap: a search stopped by time, at most this much better, as a fraction of its best) */
  search(team: TeamState, i: number, extra: PoolExtra, top: number, budgetMs: number): Promise<{ prep: Prepared; builds: Found[]; proved: boolean; gap?: number } | null>
  evaluate(teams: TeamState[], rotation: Rotation): Promise<{ totals: number[]; by: number[][] }>
  cancel(): void
}

const ROUNDS = 3
/** builds per member's list, per answer to a conflict, combinations worked out exactly per round */
const LIST = 50
const ANSWER = 3
const COMBOS = 32
/** the calculator's own number is taken for this many of the best combinations */
const VERIFY = 3

/** the member's own pieces now (a library build in "Mine" mode) */
function ownPieces(t: TeamState, i: number, lib: Library): string[] {
  const m = t.members[i]
  const b = m.buildId ? lib.builds.find((x) => x.id === m.buildId) : undefined
  return b ? SLOTS.map((s) => b.arts[s]).filter((x): x is string => !!x) : []
}

/** the team's damage and each member's share, as the calculator computes them */
export function totalOf(t: TeamState, lang: Lang): { total: number; by: number[] } {
  const ctx = toCtx(t)
  const r = rotationOf(t, ctx, lang)
  if (!r) return { total: 0, by: t.members.map(() => 0) }
  const sim = simulate(ctx, r.rotation, lang)
  return { total: sim.total, by: sim.byMember }
}

/** how many members may use a resource at once: a piece one (or as many as wear it already), a weapon kind as many as
 * the library has copies of it (or as many as hold it already: a weapon typed into the calculator) */
function capacities(own: string[][], lib: Library): (r: string) => number {
  const cap = new Map<string, number>()
  for (const w of lib.weapons) if (!w.gone) { const k = weaponKind(w); cap.set(k, (cap.get(k) ?? 0) + 1) }
  const using = new Map<string, number>()
  for (const res of own) for (const r of res) using.set(r, (using.get(r) ?? 0) + 1)
  for (const [r, n] of using) cap.set(r, Math.max(cap.get(r) ?? 1, n))
  return (r) => cap.get(r) ?? 1
}

/** what a build uses: its pieces and its weapon's kind (the held one when the search did not choose) */
function resOf(b: { ids: string[]; weapon?: number }, m: MemberInput, weapons?: Prepared['weapons']): string[] {
  const w = b.weapon !== undefined ? weapons?.[b.weapon]?.input : undefined
  return [...b.ids.filter(Boolean), weaponKind(w ?? m.weapon)]
}

const sameRes = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

/** the m combinations of one entry per member without a resource used past its capacity, with the largest sums of
 * gains: a branch and bound, members with the largest possible gain first, a bound against the m-th sum found */
export function topDisjoint(options: { res: string[]; gain: number }[][], m: number, cap: (r: string) => number = () => 1): number[][] {
  const n = options.length
  const sorted = options.map((o) => o.map((x, j) => ({ x, j })).sort((a, b) => b.x.gain - a.x.gain))
  const order = [...Array(n).keys()].sort((a, b) => (sorted[b][0]?.x.gain ?? 0) - (sorted[a][0]?.x.gain ?? 0))
  const best = order.map((i) => sorted[i][0]?.x.gain ?? 0)
  const rest = order.map((_, k) => best.slice(k).reduce((a, x) => a + x, 0))
  rest.push(0)
  const found: { sum: number; ch: number[] }[] = []
  const floor = () => (found.length >= m ? found[found.length - 1].sum : -Infinity)
  const cur: number[] = new Array(n).fill(0)
  const used = new Map<string, number>()
  const go = (k: number, sum: number) => {
    if (k === n) {
      const at = found.findIndex((f) => f.sum < sum)
      found.splice(at < 0 ? found.length : at, 0, { sum, ch: [...cur] })
      if (found.length > m) found.pop()
      return
    }
    if (sum + rest[k] <= floor()) return
    const i = order[k]
    for (const { x, j } of sorted[i]) {
      if (sum + x.gain + rest[k + 1] <= floor()) break
      if (x.res.some((r) => (used.get(r) ?? 0) >= cap(r))) continue
      for (const r of x.res) used.set(r, (used.get(r) ?? 0) + 1)
      cur[i] = j
      go(k + 1, sum + x.gain)
      for (const r of x.res) used.set(r, used.get(r)! - 1)
    }
    cur[i] = 0
  }
  go(0, 0)
  return found.map((f) => f.ch)
}

/** the single best combination (pieces only, each once) */
export function pickDisjoint(options: { ids: string[]; gain: number }[][]): number[] {
  return topDisjoint(options.map((o) => o.map((x) => ({ res: x.ids, gain: x.gain }))), 1)[0] ?? options.map(() => 0)
}

/** the team with the combination's builds on (entry 0 of each list: the member as it is) */
function wear(t: TeamState, options: Option[][], c: number[], lib: Library): TeamState {
  return { ...t, members: t.members.map((m, i) => { const o = options[i][c[i]]; return c[i] > 0 && o.pick ? memberWith(m, o.pick.build, lib, o.pick.prep.weapons) : m }) }
}

/** workers on the page: a member's search as the finder runs it for one member, the exact check dealt out to workers */
export function pageRunner(lib: Library, s: OptSettings, lang: Lang): TeamRunner {
  let running: { cancel: () => void } | null = null
  return {
    async search(team, i, extra, top, budgetMs) {
      const prep = prepareJob(team, i, lib, { ...teamSettings(s), budget: budgetMs / 1000 }, lang, extra)
      if (typeof prep === 'string') return null
      prep.job.top = top
      const h = runJob(prep.job, () => {})
      running = h
      const f = await h.done
      running = null
      return { prep, builds: f.builds, proved: f.status === 'proved', gap: f.gap }
    },
    async evaluate(teams, rotation) {
      const h = runEvals(teams.map(toCtx), rotation)
      running = h
      const r = await h.done
      running = null
      return r
    },
    cancel() { running?.cancel() },
  }
}

/** the finder's settings as a whole-team search uses them: the team's damage, any member's pieces allowed (the
 * combination keeps them apart), no single member's set or main-stat limits */
export const teamSettings = (s: OptSettings): OptSettings => ({ ...s, goal: 'team', keepTeam: false, four: '', mains: {} })

export function optimizeTeam(t0: TeamState, lib: Library, s: OptSettings, lang: Lang, onProgress: (p: TeamProgress) => void,
  opts: TeamOptions = {}, runner: TeamRunner = pageRunner(lib, s, lang)): { done: Promise<TeamFinal>; cancel: () => void } {
  let cancelled = false
  const n = t0.members.length
  const locked = new Set(opts.locked ?? [])
  const deadline = Date.now() + s.budget * 1000
  // a member's list search: the budget over the rounds and members, 3 s at least; an answer to a conflict, half that
  const each = Math.max(3000, (s.budget * 1000) / (ROUNDS * Math.max(1, n - locked.size)))
  const left = () => deadline - Date.now()
  const check = () => { if (cancelled) throw new Error('cancelled') }
  const done = (async (): Promise<TeamFinal> => {
    let team = t0
    const first = totalOf(team, lang)
    const base = first.total, before = first.by
    let total = base, after = before
    let picks: (TeamPick | null)[] = new Array(n).fill(null)
    let proved = true, rounds = 0, settled = false, open = 0
    // what no member may take: the pieces the player keeps out (other saved teams'), the locked members'
    const keepOut = new Set(opts.exclude)
    for (const i of locked) for (const id of ownPieces(t0, i, lib)) keepOut.add(id)
    for (let round = 0; round < ROUNDS; round++) {
      check()
      rounds = round + 1
      // 1. the lists (the status speaks of the last round's searches)
      const options: Option[][] = []
      open = 0
      proved = true
      for (let i = 0; i < n; i++) {
        const m = team.members[i]
        const own: Option = { res: [...(picks[i] ? picks[i]!.build.ids.filter(Boolean) : ownPieces(team, i, lib)), weaponKind(m.weapon)], gain: 0, pick: picks[i] }
        options.push([own])
        if (locked.has(i) || left() < 1000) continue
        onProgress({ round, member: i, done: i, of: n, phase: 'lists' })
        const r = await runner.search(team, i, { exclude: keepOut }, LIST, Math.min(each, left()))
        check()
        if (!r) continue
        if (!r.proved) proved = false
        if (r.gap && r.builds[0]) open += r.gap * r.builds[0].value
        for (const b of r.builds) options[i].push({ res: resOf(b, m, r.prep.weapons), gain: b.value - r.prep.current, pick: { member: i, build: b, prep: r.prep } })
      }
      const cap = capacities(options.map((o) => o[0].res), lib)
      // 2. answers to the conflicts: in the best combination, and in the best one where a member wears its own best,
      // a member that does not get its best gets its best without what the others there use (pieces, weapons with no
      // copy left). Twice at most: the answers move the combinations.
      const asked = new Set<string>()
      for (let pass = 0; pass < 2; pass++) {
        const scenes: number[][] = []
        const c0 = topDisjoint(options, 1, cap)[0]
        if (c0) scenes.push(c0)
        for (let i = 0; i < n; i++) {
          if (locked.has(i) || options[i].length < 2) continue
          const k = options[i].reduce((a, o, j) => (o.gain > options[i][a].gain ? j : a), 0)
          const c = topDisjoint(options.map((o, j) => (j === i ? [o[k]] : o)), 1, cap)[0]
          if (c) { c[i] = k; scenes.push(c) }
        }
        let added = false
        const tops = options.map((o) => Math.max(...o.map((x) => x.gain)))
        const atTop = (c: number[], j: number) => options[j][c[j]].gain >= tops[j] - 1e-9
        // (an answer to the members at their best only, and one to everyone else in the combination too)
        for (const c of scenes) for (const all of [false, true]) for (let i = 0; i < n; i++) {
          if (locked.has(i) || left() < 1000) continue
          if (atTop(c, i)) continue
          const used = new Map<string, number>()
          c.forEach((x, j) => { if (j !== i && (all || atTop(c, j))) for (const r of options[j][x].res) used.set(r, (used.get(r) ?? 0) + 1) })
          if (![...used.keys()].some((r) => options[i][0].res.includes(r) || !r.startsWith('w:'))) continue
          const exclude = new Set(keepOut), noWeapons = new Set<string>()
          for (const [r, k] of used) if (r.startsWith('w:')) { if (k >= cap(r)) noWeapons.add(r) } else exclude.add(r)
          const key = `${i}|${[...exclude].sort().join(',')}|${[...noWeapons].sort().join(',')}`
          if (asked.has(key)) continue
          asked.add(key)
          onProgress({ round, member: i, done: i, of: n, phase: 'conflicts' })
          const r = await runner.search(team, i, { exclude, noWeapons }, ANSWER, Math.min(each / 2, left()))
          check()
          if (!r) continue
          if (!r.proved) proved = false
          for (const b of r.builds) {
            const res = resOf(b, team.members[i], r.prep.weapons)
            if (options[i].some((o) => sameRes(o.res, res))) continue
            options[i].push({ res, gain: b.value - r.prep.current, pick: { member: i, build: b, prep: r.prep } })
            added = true
          }
        }
        if (!added) break
      }
      // 3. the best combinations by their summed gains, worked out exactly
      const combos = topDisjoint(options, COMBOS, cap).filter((c) => c.some((x) => x > 0))
      if (!combos.length) { settled = true; break }
      const rotation = options.flatMap((o) => o.slice(1)).find((o) => o.pick)?.pick!.prep.rotation
      if (!rotation) break
      onProgress({ round, member: 0, done: n, of: n, phase: 'combos' })
      const teams = combos.map((c) => wear(team, options, c, lib))
      const ev = await runner.evaluate(teams, rotation)
      check()
      // 4. the best few once more as the calculator computes them (its own rotation for the new gear)
      const ranked = teams.map((_, k) => k).sort((a, b) => ev.totals[b] - ev.totals[a]).slice(0, VERIFY)
      let bestK = -1, bestT = total, bestBy = after
      for (const k of ranked) {
        const x = totalOf(teams[k], lang)
        if (x.total > bestT) { bestT = x.total; bestK = k; bestBy = x.by }
      }
      if (bestK < 0 || bestT <= total * (1 + 1e-6)) { settled = true; break }
      const c = combos[bestK]
      picks = options.map((o, i) => (c[i] > 0 ? o[c[i]].pick : picks[i]))
      team = teams[bestK]
      total = bestT
      after = bestBy
    }
    return { picks, base, total, before, after, rounds, proved, settled, gap: open > 0 && total > 0 ? open / total : undefined }
  })()
  return { done, cancel: () => { cancelled = true; runner.cancel() } }
}
