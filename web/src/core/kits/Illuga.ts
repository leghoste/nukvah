// Port of GO libs/gi/sheets/src/Characters/Illuga/index.tsx.
import data from '../../data/characters/Illuga.json'
import type { Kit } from '../engine/types'
import { ascOf } from '../stats'
import { at, autoRows, num, ownerTalentLevel, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
const B = sp.burst
// GO dm.skill: 0 press EM, 1 press DEF, 2 hold EM, 3 hold DEF
// GO dm.burst: 0 EM, 1 DEF, 2 geo_dmgInc (×EM), 3 lunarcrystallize_dmgInc (×EM), 4 stacks, 5 stacks per construct
const boosts = { c3: 'burst', c5: 'skill' } as const
const LCR = 'lunarcrystallize'
const p1 = (i: number) => scalar(sp, 'passive1', i)
const p2 = (i: number) => scalar(sp, 'passive2', i)
const c6 = (i: number) => scalar(sp, 'constellation6', i)
// A4 arrays indexed by number of Hydro + Geo party members (GO dm.passive2)
const A4_GEO = [-1, p2(0), p2(1), p2(2), p2(2)]
const A4_LCR = [-1, p2(3), p2(4), p2(5), p2(5)]

export const Illuga: Kit = {
  key: 'Illuga',
  isMoonsign: true,
  ...boosts,
  hits: [
    ...autoRows(data),
    { id: 'press', label: t('Skill Press DMG', 'Навык (нажатие)'), talent: 'skill', element: 'geo', move: 'skill', kind: { type: 'talent', scaling: { eleMas: S[0], def: S[1] } } },
    { id: 'hold', label: t('Skill Hold DMG', 'Навык (удержание)'), talent: 'skill', element: 'geo', move: 'skill', kind: { type: 'talent', scaling: { eleMas: S[2], def: S[3] } } },
    { id: 'burst', label: t('Burst DMG', 'Урон взрыва'), talent: 'burst', element: 'geo', move: 'burst', kind: { type: 'talent', scaling: { eleMas: B[0], def: B[1] } } },
    {
      id: 'c2Aedon', label: t('C2: Aedon (every 7 stacks)', 'C2: Аэдон (каждые 7 стаков)'), talent: 'burst', element: 'geo', move: 'burst',
      kind: {
        type: 'talent',
        scaling: ({ stats }) => scalar(sp, 'constellation2', 0) * (stats.eleMas ?? 0) + scalar(sp, 'constellation2', 1) * (stats.def ?? 0),
      },
      enabled: (c) => c.member(c.owner).constellation >= 2,
    },
  ],
  buffs: [
    {
      // Nightingale's Song: consumed by the active character's Geo hits. Stack count is a rotation concern.
      id: 'song', label: t("Nightingale's Song (active character)", 'Песнь соловья (активному)'), target: 'active',
      cond: { id: 'burstSong', label: t("Nightingale's Song stack available", 'Есть стак песни соловья'), kind: 'toggle', default: true },
      value: (c) => {
        const lv = ownerTalentLevel(c, boosts, 'burst')
        const em = ownerTotal(c, 'eleMas')
        const m = c.member(c.owner)
        const asc4 = ascOf(m) >= 4
        const n = Math.min((c.tally.element.hydro ?? 0) + (c.tally.element.geo ?? 0), 4)
        const geo = at(B[2], lv) + (asc4 && n >= 1 ? A4_GEO[n] : 0)
        const lcr = at(B[3], lv) + (asc4 && n >= 1 ? A4_LCR[n] : 0)
        // (a rotation gives the amount gcsim added to the hit, as Illuga.songAmount)
        const amt = c.cond('songAmount')
        return { geo_dmgInc: typeof amt === 'number' ? amt : geo * em, [`${LCR}_directDmgInc`]: lcr * em }
      },
    },
    {
      id: 'a1', label: t('A1: Geo CRIT for the party', 'A1: гео-крит отряду'), target: 'others', minAsc: 1,
      cond: { id: 'a1AfterSkillBurst', label: t('After Skill or Burst', 'После навыка или взрыва'), kind: 'toggle', default: true },
      value: (c) => {
        const C6 = c.member(c.owner).constellation >= 6
        const out: Record<string, number> = {
          geo_critRate_: C6 ? c6(0) : p1(0),
          geo_critDMG_: C6 ? c6(1) : p1(1),
        }
        if (c.tally.moonsign >= 2) out.eleMas = C6 ? c6(4) : p1(4)
        return out
      },
    },
    {
      id: 'c4', label: t('C4: DEF to active character', 'C4: защита активному'), target: 'active', minConst: 4,
      cond: { id: 'c4BurstActive', label: t('Burst active', 'Взрыв активен'), kind: 'toggle', default: true },
      value: () => ({ def: scalar(sp, 'constellation4', 0) }),
    },
  ],
}

export const illugaSongCond = (c: { cond: (id: string) => unknown }) => num(c.cond('burstSong'))
