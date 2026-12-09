import { describe, expect, it } from 'vitest'
import { condKey, teamBuffs } from '../core/engine/aggregate'
import characterIndex from '../data/characterIndex.json'
import { calculate, setRunAverages, toCtx } from './calc'
import { DEFAULT_ENEMY, defaultMember, type TeamState } from './state'
import type { Conds, TeamCtx } from '../core/engine/types'

// A team's own gcsim run (no preset) leaves each condition's average as the team's default. Stacks came out as a mean
// (2.54 Void Rifts), and kits read a count as an index into their talent tables: Max's Skirk / Escoffier / Mona /
// Vodyanitsa crashed the page after «Запустить симуляцию» (9 Dec 2026, 0.17.8, Skirk's Burst bonus at(B[5.54])).
const team = (keys: string[], weapons: Record<string, string> = {}): TeamState => ({
  name: '', conds: {}, enemy: DEFAULT_ENEMY,
  members: keys.map((k) => { const m = defaultMember(k); return weapons[k] ? { ...m, weapon: { ...m.weapon, key: weapons[k] } } : m }),
})
const finite = (t: TeamState) => {
  const res = calculate(t, 'ru')
  const bad = res.hits.filter((h) => !Number.isFinite(h.avg)).map((h) => `${t.members[h.member].key} ${h.id}`)
  expect(bad).toEqual([])
}

describe('a gcsim run’s averages as a team’s defaults', () => {
  it('Max’s Skirk / Escoffier / Mona / Vodyanitsa: the averages of the crashed run', () => {
    const t = team(['Skirk', 'Escoffier', 'Mona', 'Vodyanitsa'], { Skirk: 'Azurelight', Escoffier: 'SymphonistOfScents', Mona: 'FavoniusCodex', Vodyanitsa: 'ThrillingTalesOfDragonSlayers' })
    setRunAverages(t, { 'Skirk.burstExtinctionDmg': 0.32, 'Skirk.burstVoidAbsorb': 2.54, 'Skirk.a4DeathStacks': 3, 'Escoffier.a4SkillBurstHit': 1 })
    expect(toCtx(t).conds['Skirk.burstVoidAbsorb']).toBe(3)
    expect(toCtx(t).conds['Skirk.burstExtinctionDmg']).toBe(0.32)
    finite(t)
  })

  it('every character: stacks averaged to a fraction become a whole count, and every hit computes', () => {
    for (const { key } of characterIndex as { key: string }[]) {
      const t = team([key])
      const ctx: TeamCtx = { members: t.members, active: 0, conds: {}, enemy: t.enemy }
      const avg: Conds = {}
      for (const { owner, buff } of teamBuffs(ctx))
        for (const c of [buff.cond, ...(buff.conds ?? [])]) if (c?.kind === 'stacks') avg[condKey(ctx, owner, c.id)] = Math.max(0.4, (c.max ?? 1) - 0.46)
      setRunAverages(t, avg)
      for (const [k, v] of Object.entries(toCtx(t).conds)) if (k in avg) expect(Number.isInteger(v), `${k} = ${v}`).toBe(true)
      finite(t)
    }
  })
})
