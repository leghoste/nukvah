// Elemental resonance (4-member parties). Values from the in-game descriptions (GO elementalResonance).
import type { Buff, Tally } from './types'

const t = (en: string, ru: string) => ({ en, ru })

// Polestar Field (GO sheets/src/Reaction.tsx; gcsim polestar-field mods): with a Cryo or Electro member, characters in the field
// get Stellar-Conduct multiplier and Cryo/Electro DMG by field stacks (0..12).
// The field comes only from Stellar-Conduct, and Superconduct becomes Stellar-Conduct only with a member whose locked
// passive says so (game text, passive3): Mitya, Odette, Sandrone, the Cryo Traveler, Anastasya, Danica. Default (2026-11-29, Max: "check the
// sources"): 8 stacks with such a member and Cryo + Electro in the party (what gcsim reached in our Odette/Sandrone test
// rotations), else 0 (gcsim gives no field bonus to Eula / Raiden / Rosaria; GO's condition defaults to off).
export const STELLAR_CONDUCT_ENABLERS = ['Mitya', 'Odette', 'Sandrone', 'TravelerCryo', 'Anastasya', 'Danica']
const POLESTAR_MULT = [0, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1]
const POLESTAR_DMG = [0.2, 0.29, 0.3, 0.31, 0.32, 0.33, 0.34, 0.35, 0.36, 0.37, 0.38, 0.39, 0.4]

function polestarBuffs(tally: Tally): Buff[] {
  if ((tally.element.cryo ?? 0) + (tally.element.electro ?? 0) < 1) return []
  const out: Buff[] = []
  // Superconduct (and Stellar-Conduct, which replaces it) lowers Physical RES by 40% for 12s (game text; GO Reaction.tsx
  // superconduct_physical_enemyRes_; gcsim applies it in our Odette/Sandrone runs)
  if ((tally.element.cryo ?? 0) >= 1 && (tally.element.electro ?? 0) >= 1)
    out.push({ id: 'superconduct', label: t('Superconduct: Physical RES −40%', 'Сверхпроводник: физ. сопротивление −40%'), target: 'team',
      cond: { id: 'team.superconduct', label: t('Enemy hit by Superconduct (12s)', 'Враг под сверхпроводником (12 с)'), kind: 'toggle', default: true },
      value: () => ({ physical_enemyRes_: -0.4 }) })
  return [...out, {
    id: 'polestarField', label: t('Polestar Field: Stellar-Conduct multiplier and Cryo/Electro DMG (characters in the field)', 'Предел путеводной звезды: множитель Звёздного проводника и крио/электро урон (персонажам в поле)'),
    // (every character inside, not the active one alone: game wiki and gcsim; GO's sheet shows the active character's)
    target: 'team',
    cond: { id: 'team.polestarStacks', label: t('Polestar Field stacks (0 = no field)', 'Стаки Предела путеводной звезды (0 = нет поля)'), kind: 'stacks', max: 12, default: 0,
      defaultFor: (team) => (team.members.some((m) => STELLAR_CONDUCT_ENABLERS.includes(m.key)) && (tally.element.cryo ?? 0) >= 1 && (tally.element.electro ?? 0) >= 1 ? 8 : 0) },
    value: (c) => {
      const n = Math.min(12, Math.max(0, Number(c.cond('team.polestarStacks') ?? 0)))
      // a rotation tells whether the field stands (team.polestarField): a new field has no stacks yet and still gives
      // its first 20%; without that word, no stacks means no field
      const field = c.cond('team.polestarField')
      if (field === false || (!n && field !== true)) return {}
      return { ...(n ? { stellarconduct_mult_: POLESTAR_MULT[n] } : {}), cryo_dmg_: POLESTAR_DMG[n], electro_dmg_: POLESTAR_DMG[n] }
    },
  }]
}

export function resonanceBuffs(tally: Tally): Buff[] {
  const n = (e: string) => tally.element[e] ?? 0
  const total = Object.values(tally.element).reduce((a, b) => a + b, 0)
  const polestar = polestarBuffs(tally)
  if (total < 4) return polestar
  const out: Buff[] = [...polestar]
  if (n('geo') >= 2) {
    // Game text (GO localization, Enduring Rock): active when protected by a shield OR when Moondrifts from
    // Lunar-Crystallize are nearby. gcsim (pkg/simulation/setup.go) applies +15% DMG to the active character
    // only, and the −20% Geo RES (15s) from damage the active character deals.
    const cond = {
      id: 'team.geoResonance',
      label: t('Shielded or Moondrifts nearby', 'Под щитом или рядом луноплавы'),
      kind: 'toggle' as const,
      default: true,
    }
    out.push(
      { id: 'geoResonanceDmg', label: t('Geo Resonance: +15% DMG (active character)', 'Гео-резонанс: +15% урона (активному)'), target: 'active', cond, value: () => ({ dmg_: 0.15 }) },
      // the shred lasts 15s after a shielded character's hit, so it can outlast or precede the shield (gcsim geo-res status)
      { id: 'geoResonanceRes', label: t('Geo Resonance: −20% Geo RES', 'Гео-резонанс: −20% гео-сопротивления'), target: 'team',
        cond: { id: 'team.geoResonanceShred', label: t('Enemy hit by a shielded character (15s)', 'Враг поражён персонажем под щитом (15 с)'), kind: 'toggle', default: true },
        value: () => ({ geo_enemyRes_: -0.2 }) },
    )
  }
  if (n('hydro') >= 2) out.push({ id: 'hydroResonance', label: t('Hydro Resonance: +25% HP', 'Гидро-резонанс: +25% HP'), target: 'team', value: () => ({ hp_: 0.25 }) })
  if (n('pyro') >= 2) out.push({ id: 'pyroResonance', label: t('Pyro Resonance: +25% ATK', 'Пиро-резонанс: +25% атаки'), target: 'team', value: () => ({ atk_: 0.25 }) })
  if (n('cryo') >= 2)
    out.push({
      id: 'cryoResonance', label: t('Cryo Resonance: +15% CRIT Rate vs Frozen/Cryo', 'Крио-резонанс: +15% шанса крита'), target: 'team',
      cond: { id: 'team.cryoAffected', label: t('Enemy Frozen or affected by Cryo', 'Враг под крио'), kind: 'toggle', default: true },
      value: () => ({ critRate_: 0.15 }),
    })
  if (n('dendro') >= 2) {
    // game text (Sprawling Greenery): +50 EM; +30 for 6s after Burning/Quicken/Bloom, +20 for 6s after Aggravate/Spread/
    // Hyperbloom/Burgeon (gcsim dendro-res-50/-30/-20). On by default when the party can trigger those reactions.
    const quicken = n('electro') >= 1
    const r30 = quicken || n('pyro') >= 1 || n('hydro') >= 1
    const r20 = quicken || (n('hydro') >= 1 && n('pyro') >= 1)
    out.push(
      { id: 'dendroResonance', label: t('Dendro Resonance: +50 EM', 'Дендро-резонанс: +50 МС'), target: 'team', value: () => ({ eleMas: 50 }) },
      { id: 'dendroResonance30', label: t('Dendro Resonance: +30 EM after Burning/Quicken/Bloom', 'Дендро-резонанс: +30 МС после горения/стимуляции/бутонизации'), target: 'team',
        cond: { id: 'team.dendroRes30', label: t('Burning, Quicken or Bloom triggered (6s)', 'Было горение, стимуляция или бутонизация (6 с)'), kind: 'toggle', default: r30 },
        value: () => ({ eleMas: 30 }) },
      { id: 'dendroResonance20', label: t('Dendro Resonance: +20 EM after Aggravate/Spread/Hyperbloom/Burgeon', 'Дендро-резонанс: +20 МС после обострения/разрастания/вегетации/цветения'), target: 'team',
        cond: { id: 'team.dendroRes20', label: t('Aggravate, Spread, Hyperbloom or Burgeon triggered (6s)', 'Было обострение, разрастание, вегетация или цветение (6 с)'), kind: 'toggle', default: r20 },
        value: () => ({ eleMas: 20 }) },
    )
  }
  return out
}
