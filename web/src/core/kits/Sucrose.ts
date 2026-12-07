// Port of GO libs/gi/sheets/src/Characters/Sucrose/index.tsx (incl. the Hexerei "Secret Rite" locked passive).
import data from '../../data/characters/Sucrose.json'
import type { HitDef, Kit } from '../engine/types'
import { getCharacter } from '../engine/registry'
import { HEXEREI } from '../engine/aggregate'
import { absorbedElement, extendGeneric, scalar, t, hexereiOn, HEXEREI_TOGGLE, ABSORB_COND, moveDmg, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const B = sp.burst
// GO dm.burst: 0 DoT, 1 absorbed-element DMG; passive1: EM +50 to party members of the swirled element;
// passive2: party EM + 20% of Sucrose's EM after her Skill/Burst hits; C6 absorbed-element DMG +20% for the party.
// Absorbed element here = first Pyro/Hydro/Electro/Cryo teammate in party order.
const ABS = ['pyro', 'hydro', 'electro', 'cryo'] as const

export const Sucrose: Kit = extendGeneric(data, {
  drop: ['burst1'],
  hits: ABS.map((e): HitDef => ({
    id: `absorb_${e}`, label: t(`Burst: absorbed ${e} DMG`, `Взрыв: поглощённый урон (${e})`), talent: 'burst', element: e, move: 'burst',
    kind: { type: 'talent', scaling: { atk: B[1] } }, enabled: (c) => absorbedElement(c) === e,
  })),
  buffs: [
    { id: 'a1', label: t('A1: EM +50 to members of the swirled element', 'A1: МС +50 персонажам рассеянного элемента'), target: 'others', minAsc: 1,
      cond: { id: 'swirl', label: t('After a Swirl (8s)', 'После рассеивания (8 с)'), kind: 'toggle', default: true },
      // (a rotation that knows who holds the buff tells it per hit, a1Held: whatever element her Swirl was of)
      value: (c) => (c.cond('a1Held') === true || getCharacter(c.team.members[c.target].key)?.element === absorbedElement(c) ? { eleMas: scalar(sp, 'passive1', 0) } : {}) },
    { id: 'a4', label: t("A4: party EM + 20% of Sucrose's EM", 'A4: МС отряда + 20% МС Сахарозы'), target: 'others', minAsc: 4,
      cond: { id: 'skillHit', label: t('After her Skill/Burst hits (8s)', 'После попадания навыком/взрывом (8 с)'), kind: 'toggle', default: true },
      // (a rotation gives the amount gcsim had on the hit, a4Amount: her EM as her Skill or Burst hit, with what she
      // had on the field then)
      value: (c) => ({ eleMas: typeof c.cond('a4Amount') === 'number' ? c.cond('a4Amount') as number : scalar(sp, 'passive2', 0) * (c.premod[c.owner].eleMas ?? 0) }) },
    { id: 'c6', label: t('C6: absorbed-element DMG +20%', 'C6: урон поглощённого элемента +20%'), target: 'team', minConst: 6,
      // (for the Burst's duration once it absorbed; Hexerei: a Hexerei character gets 8.57% more, the constellation's
      // second value in the game data, as gcsim applies it)
      cond: { id: 'c6Active', label: t('Burst absorbed an element (its duration)', 'Взрыв поглотил элемент (пока действует)'), kind: 'toggle', default: true },
      value: (c) => { const e = absorbedElement(c); return e ? { [`${e}_dmg_`]: scalar(sp, 'constellation6', 0) + (hexereiOn(c) && HEXEREI.has(c.team.members[c.target].key) ? scalar(sp, 'constellation6', 1) : 0) } : {} } },
    ABSORB_COND,
    HEXEREI_TOGGLE,
    { id: 'hexSmall', label: t('Hexerei: party DMG +5.71% after a Small Wind Spirit', 'Ведьмовство: урон отряда +5.71% после малого духа ветра'), target: 'team',
      cond: { id: 'lockAfterSkill', label: t('After the Skill (15s)', 'После навыка (15 с)'), kind: 'toggle', default: true },
      value: (c) => (hexereiOn(c) ? moveDmg(scalar(sp, 'lockedPassive', 1)) : {}) },
    { id: 'hexLarge', label: t('Hexerei: Hexerei DMG +7.14% after a Large Wind Spirit', 'Ведьмовство: урон Ведьмовских персонажей +7.14% после большого духа ветра'), target: 'team',
      cond: { id: 'lockAfterBurst', label: t('After the Burst (20s)', 'После взрыва (20 с)'), kind: 'toggle', default: true },
      value: (c) => (hexereiOn(c) && HEXEREI.has(c.team.members[c.target].key) ? moveDmg(scalar(sp, 'lockedPassive', 3)) : {}) },
  ],
})
