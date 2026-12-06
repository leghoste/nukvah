// Port of GO libs/gi/sheets/src/Characters/Linnea/index.tsx.
import data from '../../data/characters/Linnea.json'
import type { Kit } from '../engine/types'
import { getCharacter, getKit } from '../engine/registry'
import { autoRows, num, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
// GO dm.skill: 0 Pummeler (x2), 1 Heavy Overdrive Hammer, 2 Million Ton Crush, 3 duration, 4 cd
const LCR = 'lunarcrystallize'
const c1 = (i: number) => scalar(sp, 'constellation1', i)
const c6 = (i: number) => scalar(sp, 'constellation6', i)

export const Linnea: Kit = {
  key: 'Linnea',
  isMoonsign: true,
  c3: 'skill',
  c5: 'burst',
  hits: [
    ...autoRows(data),
    { id: 'pummeler', label: t('Lumi Pound-Pound Pummeler (each)', 'Луми: Тум-тум-молот (каждый)'), talent: 'skill', element: 'geo', move: 'skill', kind: { type: 'talent', scaling: { def: S[0] } } },
    { id: 'hammer', label: t('Lumi Heavy Overdrive Hammer (Lunar)', 'Луми: Тяжёлый молот (лунный)'), talent: 'skill', element: 'geo', move: 'skill', kind: { type: 'lunarDirect', lunar: LCR, scaling: { def: S[1] } } },
    {
      id: 'crush', label: t('Lumi Million Ton Crush (Lunar)', 'Луми: Миллион тонн (лунный)'), talent: 'skill', element: 'geo', move: 'skill',
      kind: { type: 'lunarDirect', lunar: LCR, scaling: { def: S[2] } },
      // GO: C1 Lumi stacks replace the team C1 bonus on this hit; C2 adds Lumi CRIT DMG
      extra: (c) => {
        const m = c.member(c.owner)
        const out: Record<string, number> = {}
        // (a gcsim run gives what Field Catalog added to this very hit: c1Amount, through the c1Team buff)
        if (m.constellation >= 1 && typeof c.cond('c1Amount') !== 'number') {
          const stacks = Math.min(num(c.cond('c1LumiStacks')), m.constellation >= 6 ? 2 * c1(4) : c1(4))
          const per = m.constellation >= 6 ? c6(2) * c1(5) : c1(5)
          const team = num(c.cond('c1TeamStacks')) ? (m.constellation >= 6 ? c6(1) * c6(2) * c1(3) : c1(3)) : 0
          out[`${LCR}_dmgInc`] = (stacks * per - team) * ownerTotal(c, 'def')
        }
        // C2: "Additionally" the Crush's own CRIT DMG +150%, Moondrift Harmony or not (game text; gcsim the same)
        if (m.constellation >= 2) out.critDMG_ = scalar(sp, 'constellation2', 2)
        return out
      },
    },
  ],
  buffs: [
    {
      id: 'a0Base', label: t('Moonsign: Base DMG Bonus from DEF', 'Лунное знамение: базовый бонус от защиты'), target: 'team',
      value: (c) => ({ [`${LCR}_baseDmg_`]: Math.min(scalar(sp, 'passive3', 0) * ownerTotal(c, 'def') / 100, scalar(sp, 'passive3', 1)) }),
    },
    {
      id: 'a1', label: t('A1: Lumi lowers Geo RES', 'A1: Луми снижает гео-сопротивление'), target: 'team', minAsc: 1,
      cond: { id: 'a1Lumi', label: t('Lumi on field', 'Луми на поле'), kind: 'toggle', default: true },
      value: (c) => ({ geo_enemyRes_: -(c.tally.moonsign >= 2 ? scalar(sp, 'passive1', 1) : scalar(sp, 'passive1', 0)) }),
    },
    {
      // GO: to the active character if it is Moonsign, otherwise to Linnea herself
      id: 'a4', label: t('A4: EM from DEF', 'A4: мастерство от защиты'), target: 'active', minAsc: 4,
      value: (c) => (getKit(c.member(c.team.active).key)?.isMoonsign ? { eleMas: scalar(sp, 'passive2', 0) * ownerTotal(c, 'def') } : {}),
    },
    {
      id: 'a4self', label: t('A4: EM from DEF (non-Moonsign active)', 'A4: мастерство от защиты (активный не лунный)'), target: 'self', minAsc: 4,
      value: (c) => (getKit(c.member(c.team.active).key)?.isMoonsign ? {} : { eleMas: scalar(sp, 'passive2', 0) * ownerTotal(c, 'def') }),
    },
    {
      id: 'c1Team', label: t('C1: Field Catalog stacks for the party', 'C1: стаки каталога для отряда'), target: 'team', minConst: 1,
      cond: { id: 'c1TeamStacks', label: t('Field Catalog stack consumed', 'Стак каталога потрачен'), kind: 'toggle', default: false },
      value: (c) => {
        const amt = c.cond('c1Amount')
        if (typeof amt === 'number') return { [`${LCR}_dmgInc`]: amt }
        const m = c.member(c.owner)
        const k = m.constellation >= 6 ? c6(1) * c6(2) * c1(3) : c1(3)
        return { [`${LCR}_dmgInc`]: k * ownerTotal(c, 'def') }
      },
    },
    {
      id: 'c2', label: t('C2: Hydro/Geo CRIT DMG after Moondrift Harmony', 'C2: крит. урон гидро/гео после гармонии'), target: 'team', minConst: 2,
      cond: { id: 'c2Moondrift', label: t('Moondrift Harmony triggered', 'Гармония луноплавов сработала'), kind: 'toggle', default: true },
      value: (c) => {
        const ele = getCharacter(c.member(c.target).key).element
        return ele === 'hydro' || ele === 'geo' ? { critDMG_: scalar(sp, 'constellation2', 0) } : {}
      },
    },
    // C4: "within 5s after Moondrift Harmony", for her as for the active character (game text)
    { id: 'c4self', label: t('C4: DEF', 'C4: защита'), target: 'self', minConst: 4,
      cond: { id: 'c4Moondrift', label: t('Moondrift Harmony triggered', 'Гармония луноплавов сработала'), kind: 'toggle', default: true },
      value: () => ({ def_: scalar(sp, 'constellation4', 1) }) },
    {
      id: 'c4active', label: t('C4: active character DEF', 'C4: защита активного'), target: 'active', minConst: 4,
      cond: { id: 'c4Moondrift', label: t('Moondrift Harmony triggered', 'Гармония луноплавов сработала'), kind: 'toggle', default: true },
      value: () => ({ def_: scalar(sp, 'constellation4', 2) }),
    },
    {
      id: 'c6', label: t('C6: Lunar-Crystallize Elevation', 'C6: Возвышение лунного кристалла'), target: 'team', minConst: 6,
      value: (c) => (c.tally.moonsign >= 2 ? { [`${LCR}_specialDmg_`]: c6(0) } : {}),
    },
  ],
}
