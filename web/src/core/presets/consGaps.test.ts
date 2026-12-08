// The marks for constellations a preset's rotation covers only in part (core/presets/consGaps.ts) read
// data/presetConsGaps.json, written by GEN_CONS_GAPS from gcsim runs (core/gcsim/consGaps.gen.test.ts).
import { describe, expect, it } from 'vitest'
import { PRESETS, PRESET_VARIANTS, presetFor } from '.'
import { altPreset, consGaps, MARK_GAP } from './consGaps'
import data from '../../data/presetConsGaps.json'

const D = data as unknown as { checked: string[]; gaps: Record<string, Record<string, Record<string, number>>> }
const byId = (id: string) => [...PRESETS, ...PRESET_VARIANTS].find((p) => p.id === id)!

describe('constellation gaps of the presets', () => {
  it('every preset was checked against gcsim at its members’ other constellations', () => {
    const missing = [...PRESETS, ...PRESET_VARIANTS].filter((p) => p.timeline && !D.checked.includes(p.id)).map((p) => p.id)
    expect(missing, `GEN_CONS_GAPS=1 CONS_ONLY=${missing.join(',')}, then merge (docs/UPDATING.md)`).toEqual([])
  })

  it('a gap stands for a member at a constellation the preset’s run did not have', () => {
    for (const [id, by] of Object.entries(D.gaps)) {
      const p = byId(id)
      expect(p, id).toBeDefined()
      const sample = p.team().members
      for (const [key, cons] of Object.entries(by)) {
        const m = sample.find((x) => x.key === key)
        expect(m, `${id} ${key}`).toBeDefined()
        for (const c of Object.keys(cons)) expect(+c, `${id} ${key}`).not.toBe(m!.constellation)
      }
    }
  })

  it('the sample’s own constellations and a variant’s range are never marked', () => {
    for (const p of [...PRESETS, ...PRESET_VARIANTS]) expect(consGaps(p, p.team().members)).toEqual([])
    // Mualani: C0-C1 on the preset, C2+ on her C2 rotation, both match gcsim
    const keys = ['Mualani', 'Mavuika', 'Xilonen', 'Sucrose']
    for (let c = 0; c <= 6; c++) {
      const p = presetFor(keys, 'mualani-vaporize', [c, 0, 0, 0])!
      expect(consGaps(p, p.team().members.map((m, i) => (i === 0 ? { ...m, constellation: c } : m)))).toEqual([])
    }
  })

  it('the other preset offered covers the constellation, ahead of all a preset gcsim ran with it', () => {
    for (const [id, by] of Object.entries(D.gaps)) {
      const p = byId(id)
      for (const [key, cons] of Object.entries(by)) for (const c of Object.keys(cons)) {
        const alt = altPreset(key, +c, p)
        if (!alt) continue
        expect(alt.id).not.toBe(p.variantOf?.of ?? p.id)
        const q = presetFor(alt.members, alt.id, alt.team().members.map((m) => (m.key === key ? +c : m.constellation)))!
        expect(Math.abs(D.gaps[q.id]?.[key]?.[c] ?? 0), `${id} ${key} C${c} -> ${alt.id}`).toBeLessThan(MARK_GAP)
      }
    }
    // (Faruzan at C6 in the Xiao preset: the one KQM's guide plays with her C6)
    if (D.gaps['xiao-plunge']?.Faruzan?.[6] !== undefined) expect(altPreset('Faruzan', 6, byId('xiao-plunge'))?.id).toBe('xiao-faruzan-c6')
  })
})
