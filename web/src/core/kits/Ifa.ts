// Port of GO libs/gi/sheets/src/Characters/Ifa/index.tsx.
import data from '../../data/characters/Ifa.json'
import type { BuffCtx, HitDef, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { absorbedElement, extendGeneric, ownerCap, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
const B = sp.burst
const RU: Record<string, string> = { pyro: 'пиро', hydro: 'гидро', electro: 'электро', cryo: 'крио' }
// GO dm.skill[0] Tonicshot (Normal Attack DMG scaled by the Skill talent); dm.burst: 0 Skill DMG, 1 Sedation Mark DMG
// (element of the mark); passive1: per Rescue Essential, party Swirl / Electro-Charged DMG +1.5%, Lunar-Charged +0.2%
// (GO constant), Stellar Swirl +0.24%; up to 150 (C2: +50); passive2 EM +80 after a Nightsoul Burst; C4 EM +100 after
// the Burst; C6 extra 120% ATK Anemo hit (Normal Attack DMG)
/** Rescue Essentials limit: 150, C2 raises it by 50 */
const essentialsCap = ownerCap((m) => scalar(sp, 'passive1', 2) + (m.constellation >= 2 ? scalar(sp, 'constellation2', 2) : 0))
const essentials = (c: BuffCtx) => essentialsCap.read(c, 'a1Essentials')
const mark = (e: 'pyro' | 'hydro' | 'electro' | 'cryo'): HitDef => ({
  id: `mark_${e}`, label: t(`Burst: Sedation Mark (${e})`, `Взрыв: метка седации (${RU[e]})`), talent: 'burst', element: e, move: 'burst',
  kind: { type: 'talent', scaling: { atk: B[1] } }, enabled: (c) => absorbedElement(c) === e,
})

export const Ifa: Kit = extendGeneric(data, {
  drop: ['skill0', 'burst1'],
  hits: [
    { id: 'tonic', label: t('Tonicshot (Normal Attack DMG)', 'Тонизирующий выстрел (урон обычной атаки)'), talent: 'skill', element: 'anemo', move: 'normal',
      kind: { type: 'talent', scaling: { atk: S[0] } } },
    { id: 'markAnemo', label: t('Burst: Sedation Mark (Anemo, no absorbable teammate)', 'Взрыв: метка седации (анемо, без поглощаемого элемента)'), talent: 'burst', element: 'anemo', move: 'burst',
      kind: { type: 'talent', scaling: { atk: B[1] } }, enabled: (c) => absorbedElement(c) === undefined },
    mark('pyro'), mark('hydro'), mark('electro'), mark('cryo'),
    { id: 'c6', label: t('C6: extra hit (120% ATK)', 'C6: доп. удар (120% атаки)'), talent: 'skill', element: 'anemo', move: 'normal',
      kind: { type: 'talent', scaling: ({ stats }) => scalar(sp, 'constellation6', 0) * (stats.atk ?? 0) }, enabled: (c) => c.member(c.owner).constellation >= 6 },
  ],
  buffs: [
    { id: 'a1', label: t('A1: Rescue Essentials (party Swirl / Electro-Charged / Lunar-Charged / Stellar Swirl DMG)', 'A1: эссенции спасения (рассеивание / заряжение / лунное заряжение / звёздное рассеивание отряда)'), target: 'team', minAsc: 1,
      cond: { id: 'a1Essentials', label: t('Rescue Essentials', 'Эссенции спасения'), kind: 'stacks', max: 200, maxFor: essentialsCap.maxFor, defaultFor: essentialsCap.maxFor },
      value: (c) => {
        const n = essentials(c)
        return { swirl_dmg_: n * scalar(sp, 'passive1', 3), electrocharged_dmg_: n * scalar(sp, 'passive1', 3), lunarcharged_dmg_: n * 0.002, stellarswirl_dmg_: n * scalar(sp, 'passive1', 4) }
      } },
    { id: 'a4', label: t('A4: EM +80 after a Nightsoul Burst', 'A4: МС +80 после Вспышки Ночного духа'), target: 'self', minAsc: 4,
      cond: { id: 'a4NsBurst', label: t('After a Nightsoul Burst (10s)', 'После Вспышки Ночного духа (10 с)'), kind: 'toggle', default: true },
      value: (c) => (ascOf(c.member(c.owner)) >= 4 ? { eleMas: scalar(sp, 'passive2', 0) } : {}) },
    { id: 'c4', label: t('C4: EM +100 after the Burst', 'C4: МС +100 после взрыва'), target: 'self', minConst: 4,
      cond: { id: 'c4AfterBurst', label: t('After the Burst (15s)', 'После взрыва (15 с)'), kind: 'toggle', default: true },
      value: () => ({ eleMas: scalar(sp, 'constellation4', 0) }) },
  ],
})
