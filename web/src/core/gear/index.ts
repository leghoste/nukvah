// Weapon and artifact set passives. Stat-only refinement bonuses (e.g. Moonshard DEF%) come from data
// (refinementBonus); only conditional or non-stat effects live here. Values per refinement are taken
// from the passive text in GO localization (web/src/data/weapons.json).
import type { Buff, BuffCtx } from '../engine/types'
import { allLunar, t } from '../kits/util'

const r = (vals: number[]) => (ref: number) => vals[ref - 1]
const LCR = 'lunarcrystallize'

export const WEAPON_PASSIVES: Record<string, (refinement: number) => Buff[]> = {
  LightbearingMoonshard: (ref) => [{
    id: 'moonshard', label: t('Lunar-Crystallize DMG after Skill', 'Урон кристаллизации после навыка'), target: 'self',
    cond: { id: 'moonshard', label: t('Within 5s of Elemental Skill', '5 с после навыка'), kind: 'toggle', default: true },
    value: () => ({ [`${LCR}_dmg_`]: r([0.64, 0.8, 0.96, 1.12, 1.28])(ref) }),
  }],
  GoldenFrostboundOath: (ref) => [
    {
      id: 'gfoFavor', label: t("Frost Fae's Favor", 'Благосклонность морозной феи'), target: 'self',
      cond: { id: 'gfoFavor', label: t('Skill or Lunar-Crystallize hit (6s)', 'Попадание навыком или кристаллизацией (6 с)'), kind: 'toggle', default: true },
      value: () => ({ geo_dmg_: r([0.4, 0.5, 0.6, 0.7, 0.8])(ref), [`${LCR}_dmg_`]: r([0.4, 0.5, 0.6, 0.7, 0.8])(ref) }),
    },
    {
      id: 'gfoMischief', label: t("Frost Fae's Mischief", 'Проказы морозной феи'), target: 'others',
      cond: { id: 'gfoMischief', label: t('Favor active and Moondrifts nearby', 'Благосклонность и луноплавы рядом'), kind: 'toggle', default: true },
      value: () => ({ geo_dmg_: r([0.2, 0.25, 0.3, 0.35, 0.4])(ref), [`${LCR}_dmg_`]: r([0.2, 0.25, 0.3, 0.35, 0.4])(ref) }),
    },
  ],
  NocturnesCurtainCall: (ref) => [{
    id: 'ncc', label: t("Bountiful Sea's Sacred Wine", 'Священное вино щедрого моря'), target: 'self',
    cond: { id: 'ncc', label: t('After Lunar reaction (12s)', 'После лунной реакции (12 с)'), kind: 'toggle', default: true },
    value: () => ({ hp_: r([0.14, 0.16, 0.18, 0.2, 0.22])(ref), ...allLunar('_critDMG_', r([0.6, 0.8, 1, 1.2, 1.4])(ref)) }),
  }],
  DragonsBane: (ref) => [{
    id: 'dragonsBane', label: t('vs Hydro/Pyro-affected enemies', 'Против врагов под гидро/пиро'), target: 'self',
    cond: { id: 'dragonsBane', label: t('Enemy affected by Hydro or Pyro', 'Враг под гидро или пиро'), kind: 'toggle', default: true },
    value: () => ({ dmg_: r([0.2, 0.24, 0.28, 0.32, 0.36])(ref) }),
  }],
  HarbingerOfDawn: (ref) => [{
    id: 'harbinger', label: t('HP above 90%', 'HP выше 90%'), target: 'self',
    cond: { id: 'harbinger', label: t('HP above 90%', 'HP выше 90%'), kind: 'toggle', default: true },
    value: () => ({ critRate_: r([0.14, 0.175, 0.21, 0.245, 0.28])(ref) }),
  }],
  Slingshot: (ref) => [{
    id: 'slingshot', label: t('Hit within 0.3s', 'Попадание за 0,3 с'), target: 'self',
    cond: { id: 'slingshot', label: t('Normal/Charged hit within 0.3s', 'Обычная/заряженная за 0,3 с'), kind: 'toggle', default: true },
    value: () => ({ normal_dmg_: r([0.36, 0.42, 0.48, 0.54, 0.6])(ref), charged_dmg_: r([0.36, 0.42, 0.48, 0.54, 0.6])(ref) }),
  }],
}

/** Gleaming Moon sets: each distinct effect in the party gives every member +10% Lunar Reaction DMG. */
const GLEAMING_MOON: Record<string, string> = {
  NightOfTheSkysUnveiling: 'intent',
  SilkenMoonsSerenade: 'devotion',
}

function gleamingMoonBuff(setKey: string): Buff {
  return {
    id: `gleamingMoon_${GLEAMING_MOON[setKey]}`,
    label: t('Gleaming Moon: +10% Lunar Reaction DMG', 'Сияющая луна: +10% урона лунных реакций'),
    target: 'team',
    cond: { id: `gleamingMoon_${GLEAMING_MOON[setKey]}`, label: t('Gleaming Moon effect active', 'Эффект сияющей луны активен'), kind: 'toggle', default: true },
    value: (c: BuffCtx) => {
      // count each distinct effect once: only the first holder in the party contributes
      const first = c.team.members.findIndex((m) => (m.artifacts.sets[setKey] ?? 0) >= 4)
      return first === c.owner ? allLunar('_dmg_', 0.1) : {}
    },
  }
}

export const SET_PASSIVES: Record<string, { 2?: Buff[]; 4?: Buff[] }> = {
  NightOfTheSkysUnveiling: {
    2: [{ id: 'nsu2', label: t('2pc: EM +80', '2 шт.: МС +80'), target: 'self', value: () => ({ eleMas: 80 }) }],
    4: [
      {
        id: 'nsu4', label: t('Gleaming Moon: Intent (CRIT Rate)', 'Сияющая луна: намерение (шанс крита)'), target: 'self',
        // (on a rotation its uptime comes from the rotation's Lunar reactions while the holder is on the field:
        // engine/rotation.ts timedSets; the toggle stays for single hits and the player's own choice)
        cond: { id: 'nsuIntent', label: t('On field after a Lunar reaction (4s)', 'На поле после лунной реакции (4 с)'), kind: 'toggle', default: true },
        value: (c) => ({ critRate_: c.tally.moonsign >= 2 ? 0.3 : 0.15 }),
      },
      gleamingMoonBuff('NightOfTheSkysUnveiling'),
    ],
  },
  SilkenMoonsSerenade: {
    2: [{ id: 'sms2', label: t('2pc: ER +20%', '2 шт.: ВЭ +20%'), target: 'self', value: () => ({ enerRech_: 0.2 }) }],
    4: [
      {
        id: 'sms4', label: t('Gleaming Moon: Devotion (party EM)', 'Сияющая луна: преданность (МС отряду)'), target: 'team',
        cond: { id: 'smsDevotion', label: t('After dealing Elemental DMG (8s)', 'После элементального урона (8 с)'), kind: 'toggle', default: true },
        value: (c) => {
          const first = c.team.members.findIndex((m) => (m.artifacts.sets.SilkenMoonsSerenade ?? 0) >= 4)
          return first === c.owner ? { eleMas: c.tally.moonsign >= 2 ? 120 : 60 } : {}
        },
      },
      gleamingMoonBuff('SilkenMoonsSerenade'),
    ],
  },
  AubadeOfMorningstarAndMoon: {
    2: [{ id: 'aubade2', label: t('2pc: EM +80', '2 шт.: МС +80'), target: 'self', value: () => ({ eleMas: 80 }) }],
    4: [{
      id: 'aubade4', label: t('Off-field Lunar Reaction DMG', 'Урон лунных реакций вне поля'), target: 'self',
      cond: { id: 'aubadeOffField', label: t('Off-field (and first 3s on field)', 'Вне поля (и первые 3 с на поле)'), kind: 'toggle', default: true },
      // (on the field the bonus stays for the first 3s, "This effect will disappear after the equipping character is
      // active for 3s": a rotation marks those moments as aubadeGrace, engine/rotation.ts timedSets)
      value: (c) => (c.team.active === c.owner && !c.cond('aubadeGrace') ? {} : allLunar('_dmg_', 0.2 + (c.tally.moonsign >= 2 ? 0.4 : 0))),
    }],
  },
}
