// The presets of teams.ts against their gcsim runs: every gcsim hit paired with a kit row (or a known reason), and
// this engine's total within 0.5% of gcsim's.
import { describe, expect, it } from 'vitest'
import { PRESETS, PRESET_VARIANTS } from '.'
import { TEAM_SPECS } from './teams'
import { rotationFromGcsim } from './gcsim'
import { simulate, timedSets } from '../engine/rotation'
import { computeTeamStats } from '../engine/aggregate'

describe('presets from teams.ts against their gcsim run', () => {
  for (const s of TEAM_SPECS) {
    it(`${s.id}: sample present, every hit paired, within 0.5%`, () => {
      const p = [...PRESETS, ...PRESET_VARIANTS].find((x) => x.id === s.id)
      expect(p, `no sample: GEN_TEAMS=${s.id}`).toBeDefined()
      const tl = p!.timeline!
      const r = rotationFromGcsim(tl)
      expect(r.unmatched).toEqual(tl.knownUnmatched ?? [])
      const fx = tl.fixture
      const gcsim = fx.hits.reduce((a, h) => a + h.avg, 0) + fx.trans.reduce((a, h) => a + h.avg, 0)
      const mine = simulate(p!.team(), p!.rotation()).total
      ;(globalThis as unknown as { process: { stdout: { write: (s: string) => void } } }).process.stdout.write(`TEAM ${s.id}: ${(mine / 1e3).toFixed(1)}k vs gcsim ${(gcsim / 1e3).toFixed(1)}k (${((mine / gcsim - 1) * 100).toFixed(2)}%), ${(fx.len ?? 0) / 60}s\n`)
      // TEAM_DIAG=<id>: gcsim and this engine per kit row (each hit with the set timing of the whole rotation)
      const env = (globalThis as unknown as { process: { env: Record<string, string> } }).process.env
      if (env.TEAM_DIAG === s.id) {
        const team = p!.team(), rot = timedSets(team, r.rotation)
        const idx = new Map(r.rotation.events.map((e, i) => [e, i]))
        const by = new Map<string, { g: number; m: number; n: number; first?: string }>()
        for (const mt of r.matches) {
          const i = idx.get(mt.event)!
          const one = simulate(team, { ...rot, events: [rot.events[i]] }).total
          const who = 'member' in mt.event ? mt.event.member : mt.event.owner
          const k = `${team.members[who].key} ${mt.label}`
          const b = by.get(k) ?? { g: 0, m: 0, n: 0 }
          b.g += mt.gcsim; b.m += one; b.n++
          if (!b.first && Math.abs(one / mt.gcsim - 1) > 0.003) b.first = `@${Math.round(mt.event.t * 60)} g ${mt.gcsim.toFixed(0)} m ${one.toFixed(0)} ${JSON.stringify(Object.fromEntries(Object.entries(rot.events[i].conds ?? {}).filter(([k, v]) => v !== false && !k.startsWith('team.dendro'))))}${'condsBy' in rot.events[i] && (rot.events[i] as { condsBy?: object }).condsBy ? ' BY ' + JSON.stringify(Object.fromEntries(Object.entries((rot.events[i] as { condsBy: Record<string, Record<string, unknown>> }).condsBy).map(([j, c]) => [j, Object.fromEntries(Object.entries(c).filter(([k, v]) => v !== false && !k.startsWith('team.dendro')))]))) : ''}`
          by.set(k, b)
          // TEAM_HITS=<regex>: every hit of the rows it matches
          if (env.TEAM_HITS && new RegExp(env.TEAM_HITS).test(k)) (globalThis as unknown as { process: { stdout: { write: (s: string) => void } } }).process.stdout.write(`HIT ${k} @${Math.round(mt.event.t * 60)} g ${mt.gcsim.toFixed(0)} m ${one.toFixed(0)} ${((one / mt.gcsim - 1) * 100).toFixed(2)}%\n`)
        }
        // TEAM_AT=<frame>: each contributor's EM and Lunar bonuses on the reactions there
        for (const f of (env.TEAM_AT ?? '').split(',').filter(Boolean).map(Number)) for (const e of rot.events.filter((x) => Math.round(x.t * 60) === f && 'contributors' in x)) {
          const ev = e as unknown as { contributors: number[]; condsBy?: Record<number, Record<string, unknown>>; conds?: Record<string, unknown>; reaction: string; active?: number }
          for (const c of ev.contributors) {
            const st = computeTeamStats({ ...team, active: ev.active ?? rot.active, conds: { ...team.conds, ...(ev.condsBy?.[c] ?? ev.conds) } as never }).total[c] as Record<string, number>
            ;(globalThis as unknown as { process: { stdout: { write: (s: string) => void } } }).process.stdout.write(`AT ${f} ${ev.reaction} c${c} em ${st.eleMas?.toFixed(2)} ${Object.entries(st).filter(([k, v]) => v && /lunar|critRate_|critDMG_/.test(k)).map(([k, v]) => `${k}=${(+v).toFixed(4)}`).join(' ')}\n`)
          }
        }
        // (and the hitter's stats on the direct hits there, beside gcsim's modifiers on them)
        for (const f of (env.TEAM_AT ?? '').split(',').filter(Boolean).map(Number)) for (const mt of r.matches.filter((x) => Math.round(x.event.t * 60) === f && 'member' in x.event)) {
          const ev = rot.events[idx.get(mt.event)!] as unknown as { member: number; conds?: Record<string, unknown>; active?: number }
          const st = computeTeamStats({ ...team, active: ev.active ?? rot.active, conds: { ...team.conds, ...ev.conds } as never }).total[ev.member] as Record<string, number>
          const h = fx.hits.find((x) => x.f === f && x.c === ev.member)
          ;(globalThis as unknown as { process: { stdout: { write: (s: string) => void } } }).process.stdout.write(`AT ${f} ${mt.label} ${Object.entries(st).filter(([k, v]) => v && /^(atk|atk_|critRate_|critDMG_|eleMas|hp|def|.*dmg_|.*dmgInc|enemyDefRed_|.*res_)$/.test(k)).map(([k, v]) => `${k}=${(+v).toFixed(4)}`).join(' ')}\n   gcsim ${JSON.stringify(h?.modStats)}\n`)
        }
        for (const [k, b] of by) (globalThis as unknown as { process: { stdout: { write: (s: string) => void } } }).process.stdout.write(`ROW ${k.padEnd(46)} x${b.n} gcsim ${b.g.toFixed(0).padStart(9)} here ${b.m.toFixed(0).padStart(9)} ${((b.m / b.g - 1) * 100).toFixed(2)}% ${b.first ?? ''}\n`)
      }
      expect(Math.abs(mine / gcsim - 1)).toBeLessThan(0.005)
    }, 60000)
  }
})
