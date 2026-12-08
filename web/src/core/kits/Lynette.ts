// Port of GO libs/gi/sheets/src/Characters/Lynette/index.tsx (other talent hits from the generic table).
import data from '../../data/characters/Lynette.json'
import type { BuffCtx, HitDef, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { absorbedElement, extendGeneric, num, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const B = sp.burst
const RU: Record<string, string> = { pyro: 'пиро', hydro: 'гидро', electro: 'электро', cryo: 'крио' }
// GO dm.burst[2] Vivid Shot (element the Bogglecat Box absorbed); passive1: party ATK +8/12/16/20% for 1/2/3/4 element
// types after the Burst; passive2: Burst DMG +15% once the Box absorbed an element, so on the Box's hits and Vivid Shots
// but not on the cast hit before it (gcsim lynette-a4, from the absorption); C6 Anemo infusion and Anemo DMG +20% after
// Enigma Thrust
const a4 = (c: BuffCtx) => (ascOf(c.member(c.owner)) >= 4 && absorbedElement(c) ? { burst_dmg_: scalar(sp, 'passive2', 0) } : {})
const shot = (e: 'pyro' | 'hydro' | 'electro' | 'cryo'): HitDef => ({
  id: `shot_${e}`, label: t(`Burst: Vivid Shot (${e})`, `Взрыв: яркий выстрел (${RU[e]})`), talent: 'burst', element: e, move: 'burst',
  kind: { type: 'talent', scaling: { atk: B[2] } }, enabled: (c) => absorbedElement(c) === e, extra: a4,
})
const c6 = (c: BuffCtx) => c.member(c.owner).constellation >= 6 && !!num(c.cond('c6AfterThrust'))

export const Lynette: Kit = extendGeneric(data, {
  drop: ['burst2'],
  patch: { burst1: { extra: a4 } },
  infusion: { element: 'anemo', when: c6 },
  hits: [shot('pyro'), shot('hydro'), shot('electro'), shot('cryo')],
  buffs: [
    { id: 'a1', label: t('A1: party ATK +8–20% by element types after the Burst', 'A1: атака отряда +8–20% по числу элементов после взрыва'), target: 'team', minAsc: 1,
      cond: { id: 'a1AfterBurst', label: t('After the Burst (10s)', 'После взрыва (10 с)'), kind: 'toggle', default: true },
      value: (c) => {
        const n = Math.min(4, Object.values(c.tally.element).filter((x) => (x ?? 0) > 0).length)
        return n ? { atk_: scalar(sp, 'passive1', n) } : {}
      } },
    { id: 'c6', label: t('C6: Anemo infusion, Anemo DMG +20% after Enigma Thrust', 'C6: анемо наделение, анемо урон +20% после выпада'), target: 'self', minConst: 6,
      cond: { id: 'c6AfterThrust', label: t('After Enigma Thrust (6s)', 'После выпада (6 с)'), kind: 'toggle', default: true },
      value: (c) => (c6(c) ? { anemo_dmg_: scalar(sp, 'constellation6', 0) } : {}) },
  ],
})
