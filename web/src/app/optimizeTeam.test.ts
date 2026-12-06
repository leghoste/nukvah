import { describe, expect, it } from 'vitest'
import { optimizeTeam, pickDisjoint, teamSettings, topDisjoint, totalOf, type TeamRunner } from './optimizeTeam'
import { defaultSettings, memberWith, prepareJob, type OptSettings } from './optimizer'
import { toCtx } from './calc'
import type { TeamState } from './state'
import { PRESETS } from '../core/presets'
import { simulate } from '../core/engine/rotation'
import { runShare } from '../core/optimizer/job'
import { rollArtifact, rng } from '../core/optimizer/synth'
import { emptyLibrary, SLOTS, type LibArt, type Library } from '../core/library/types'

describe('team distribution', () => {
  it('takes the best combination without a shared piece', () => {
    // member 0 wants piece a most, member 1 too; giving a to member 1 and b to member 0 adds more in total
    const opts = [
      [{ ids: [], gain: 0 }, { ids: ['a'], gain: 10 }, { ids: ['b'], gain: 9 }],
      [{ ids: [], gain: 0 }, { ids: ['a'], gain: 8 }, { ids: ['c'], gain: 1 }],
    ]
    expect(pickDisjoint(opts)).toEqual([2, 1])
  })
  it('keeps a member on its own build when that frees a better piece', () => {
    const opts = [
      [{ ids: ['x'], gain: 0 }, { ids: ['y'], gain: 2 }],
      [{ ids: [], gain: 0 }, { ids: ['x'], gain: 5 }],
    ]
    expect(pickDisjoint(opts)).toEqual([1, 1])
  })
  it('ranks the m best combinations and counts copies of a weapon', () => {
    const opts = [
      [{ res: ['w:A'], gain: 0 }, { res: ['w:B'], gain: 6 }],
      [{ res: ['w:C'], gain: 0 }, { res: ['w:B'], gain: 5 }],
    ]
    // one copy of B: only one of them gets it
    expect(topDisjoint(opts, 3)).toEqual([[1, 0], [0, 1], [0, 0]])
    // two copies: both
    expect(topDisjoint(opts, 1, (r) => (r === 'w:B' ? 2 : 1))).toEqual([[1, 1]])
  })
})

/** a preset team as the calculator holds it; members `bare` without artifacts (so any build is a gain for them, and
 * they compete for the same pieces) */
function teamOf(id: string, bare: number[] = []): TeamState {
  const t = PRESETS.find((p) => p.id === id)!.team()
  const members = t.members.map((m, i) => (bare.includes(i) ? { ...m, mode: 'mine' as const, artifacts: { ...m.artifacts, sets: {}, real: {} } } : m))
  return { name: '', members, conds: {}, enemy: t.enemy }
}

/** members' searches and the exact check as plain calls (no workers in tests) */
function plainRunner(lib: Library, s: OptSettings): TeamRunner {
  return {
    async search(team, i, extra, top, budgetMs) {
      const prep = prepareJob(team, i, lib, { ...teamSettings(s), budget: budgetMs / 1000 }, 'en', extra)
      if (typeof prep === 'string') return null
      const r = await runShare({ ...prep.job, top, budgetMs }, 0, 1, () => -Infinity, async () => {}, () => {})
      return { prep, builds: r.builds, proved: r.status === 'proved' }
    },
    async evaluate(teams, rotation) {
      const sims = teams.map((t) => simulate(toCtx(t), rotation))
      return { totals: sims.map((x) => x.total), by: sims.map((x) => x.byMember) }
    },
    cancel() {},
  }
}

/** a few pieces per slot, so that every combination can be tried: `per[k]` pieces in slot k, sets from `sets` */
function tinyLibrary(per: number[], sets: string[], seed: number): Library {
  const r = rng(seed)
  const arts: LibArt[] = []
  SLOTS.forEach((slot, k) => { for (let j = 0; j < per[k]; j++) arts.push(rollArtifact(r, sets[Math.floor(r() * sets.length)], slot, 20, `${slot}${j}`)) })
  return { ...emptyLibrary(), arts }
}

/** every way to dress members `who` from the library (each member: as it is, or five pieces), each piece once */
let bruteBest = ''
function bruteForce(team: TeamState, who: number[], lib: Library): number {
  const bySlot = SLOTS.map((s) => lib.arts.filter((a) => a.slotKey === s))
  const builds: string[][] = [[]]
  const grow = (k: number, acc: string[]) => { if (k === 5) { builds.push(acc); return } for (const a of bySlot[k]) grow(k + 1, [...acc, a.id]) }
  grow(0, [])
  let best = -Infinity
  const cur: string[][] = who.map(() => [])
  const go = (w: number, used: Set<string>, t: TeamState) => {
    if (w === who.length) { const v = totalOf(t, 'en').total; if (v > best) { best = v; bruteBest = cur.map((b) => b.join(',') || '-').join(' / ') } return }
    for (const b of builds) {
      if (b.some((id) => used.has(id))) continue
      const i = who[w]
      const next = b.length ? { ...t, members: t.members.map((m, j) => (j === i ? memberWith(m, { ids: b }, lib) : m)) } : t
      cur[w] = b
      go(w + 1, new Set([...used, ...b]), next)
    }
  }
  go(0, new Set(), team)
  return best
}

describe('whole-team search', () => {
  // (two members free, two locked; 3·2·2·2·2 = 48 builds each, all of them in every list, so the search's lists are
  // exhaustive and the answer must be the true best)
  const SEEDS = (process.env.TEAM_SEEDS ?? '3').split(',').map(Number)
  const cases: [string, number[], string[], number][] = SEEDS.flatMap((k) => [
    ['navia-crystallize', [0, 1], ['NoblesseOblige', 'GladiatorsFinale', 'NymphsDream', 'CrimsonWitchOfFlames'], k],
    ['raiden-national', [0, 2], ['EmblemOfSeveredFate', 'NoblesseOblige', 'GladiatorsFinale'], k + 2],
    ['neuvillette-hydro', [1, 2], ['ViridescentVenerer', 'NoblesseOblige', 'GoldenTroupe', 'GladiatorsFinale'], k + 4],
  ] as [string, number[], string[], number][])
  for (const [id, who, sets, seed] of cases) {
    it(`finds the best of every combination (${id})`, async () => {
      const team = teamOf(id, who)
      const lib = tinyLibrary([3, 2, 2, 2, 2], sets, seed)
      const s: OptSettings = { ...defaultSettings(), er: 'off', minRarity: 4, budget: 120 }
      const locked = team.members.map((_, i) => i).filter((i) => !who.includes(i))
      const f = await optimizeTeam(team, lib, s, 'en', () => {}, { locked }, plainRunner(lib, s)).done
      const truth = bruteForce(team, who, lib)
      expect(f.total / truth).toBeCloseTo(1, 9)
      // nothing twice
      const ids = f.picks.flatMap((p) => p?.build.ids ?? [])
      expect(new Set(ids).size).toBe(ids.length)
      expect(f.before.length).toBe(team.members.length)
      expect(f.settled && f.proved).toBe(true)
    }, 120000)
  }
})

// (three free members, lists shorter than the 108 builds each can wear: the search's heuristics against every
// combination; slow, run with TEAM3=1 and TEAM_SEEDS)
describe.skipIf(!process.env.TEAM3)('whole-team search, three free members', () => {
  const SEEDS = (process.env.TEAM_SEEDS ?? '3').split(',').map(Number)
  for (const k of SEEDS) {
    it(`finds the best of every combination (navia-crystallize, seed ${k})`, async () => {
      const who = [0, 1, 2]
      const team = teamOf('navia-crystallize', who)
      const lib = tinyLibrary([3, 3, 3, 2, 2], ['NoblesseOblige', 'GladiatorsFinale', 'NymphsDream', 'CrimsonWitchOfFlames'], k)
      const s: OptSettings = { ...defaultSettings(), er: 'off', minRarity: 4, budget: 300 }
      const f = await optimizeTeam(team, lib, s, 'en', () => {}, { locked: [3] }, plainRunner(lib, s)).done
      const truth = bruteForce(team, who, lib)
      console.log('three', k, 'found', f.total.toFixed(0), 'truth', truth.toFixed(0), ((f.total / truth - 1) * 100).toFixed(2) + '%', 'rounds', f.rounds, '| found', f.picks.slice(0, 3).map((p) => p?.build.ids.join(',') ?? '-').join(' / '), '| truth', bruteBest)
      expect(f.total / truth).toBeCloseTo(1, 9)
    }, 600000)
  }
})
