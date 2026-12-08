// Traveler kits per element, ported from GO libs/gi/sheets/src/Characters/Traveler<Element>F/<element>.tsx and the shared
// Traveler/index.tsx (talent hits from the generic table). Not yet modelled: the special Charged Attacks of the locked
// passive (Whirlwind, Verdessence, ...), Electro C6, Cryo's Stellar passives.
import anemoData from '../../data/characters/TravelerAnemo.json'
import cryoData from '../../data/characters/TravelerCryo.json'
import dendroData from '../../data/characters/TravelerDendro.json'
import electroData from '../../data/characters/TravelerElectro.json'
import geoData from '../../data/characters/TravelerGeo.json'
import hydroData from '../../data/characters/TravelerHydro.json'
import pyroData from '../../data/characters/TravelerPyro.json'
import { getCharacter } from '../engine/registry'
import type { Buff, BuffCtx, CondDef, HitDef, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { absorbedElement, at, extendGeneric, hitTalentLevel, num, ownerTotal, scalar, t, type SkillParam } from './util'

const RU: Record<string, string> = { pyro: 'пиро', hydro: 'гидро', electro: 'электро', cryo: 'крио' }

// GO Traveler/index.tsx: event and quest rewards (base ATK +3 'canned', +7 and EM +15, base HP +50 from Skirk's quest) and
// the locked passive's resonance buffs, one per element the Traveler has resonated with (lockedPassive[0..6]: Anemo CRIT
// Rate +10%, Geo DEF +20%, Electro ER +20%, Dendro EM +60, Hydro HP +20%, Pyro ATK +20%, Cryo CRIT DMG +20%).
// All on by default (story complete); gcsim applies all but Cryo.
const RESONANCE = [['anemo', 'critRate_', 'Анемо'], ['geo', 'def_', 'Гео'], ['electro', 'enerRech_', 'Электро'], ['dendro', 'eleMas', 'Дендро'],
  ['hydro', 'hp_', 'Гидро'], ['pyro', 'atk_', 'Пиро'], ['cryo', 'critDMG_', 'Крио']] as const
const shared = (sp: SkillParam): Buff[] => [
  { id: 'rewards', label: t('Event/quest rewards: base ATK +10, base HP +50, EM +15', 'Награды событий/заданий: базовая атака +10, базовое HP +50, МС +15'), target: 'self',
    cond: { id: 'bonusRewards', label: t('Rewards collected', 'Награды получены'), kind: 'toggle', default: true },
    value: () => ({ base_atk: 10, base_hp: 50, eleMas: 15 }) },
  ...RESONANCE.map(([ele, stat, ru], i): Buff => ({
    id: `res_${ele}`, label: t(`Resonance with ${ele}`, `Резонанс с элементом ${ru}`), target: 'self',
    cond: { id: `traveler${ele}`, label: t(`Resonated with ${ele}`, `Резонанс: ${ru}`), kind: 'toggle', default: true },
    value: () => ({ [stat]: scalar(sp, 'lockedPassive', i) }),
  })),
]
const asc = (c: BuffCtx, n: number) => ascOf(c.member(c.owner)) >= n
const cons = (c: BuffCtx) => c.member(c.owner).constellation

// Anemo: GO passive1 — the last Normal Attack hit releases a 60% ATK Anemo blade; burst[1] absorbed-element hit;
// C6 enemy Anemo RES and absorbed-element RES −20% in the Burst
const anemoSp = anemoData.skillParam as unknown as SkillParam
const anemoAbsorb = (e: 'pyro' | 'hydro' | 'electro' | 'cryo'): HitDef => ({
  id: `absorb_${e}`, label: t(`Burst: Additional Elemental DMG (${e})`, `Взрыв: доп. элементальный урон (${RU[e]})`), talent: 'burst', element: e, move: 'burst',
  kind: { type: 'talent', scaling: { atk: anemoSp.burst[1] } }, enabled: (c) => absorbedElement(c) === e,
})
export const TravelerAnemo: Kit = extendGeneric(anemoData, {
  drop: ['burst1'],
  hits: [
    { id: 'a1', label: t('A1: Slitting Wind (60% ATK)', 'A1: режущий ветер (60% атаки)'), talent: 'auto', element: 'anemo', move: 'other',
      kind: { type: 'talent', scaling: ({ stats }) => 0.6 * (stats.atk ?? 0) }, enabled: (c) => asc(c, 1) },
    anemoAbsorb('pyro'), anemoAbsorb('hydro'), anemoAbsorb('electro'), anemoAbsorb('cryo'),
  ],
  buffs: [
    ...shared(anemoData.skillParam as unknown as SkillParam),
    { id: 'c6', label: t('C6: enemy Anemo and absorbed-element RES −20%', 'C6: сопр. врага анемо и поглощённого элемента −20%'), target: 'team', minConst: 6,
      cond: { id: 'c6', label: t('Enemy in the Burst', 'Враг во взрыве'), kind: 'toggle', default: true },
      value: (c) => { const e = absorbedElement(c); return { anemo_enemyRes_: -0.2, ...(e ? { [`${e}_enemyRes_`]: -0.2 } : {}) } } },
  ],
})

// Geo: GO passive2 — the last hit of the Normal Attack combo adds 60% ATK Geo DMG; C1 on-field CRIT Rate +10% in the Burst
export const TravelerGeo: Kit = extendGeneric(geoData, {
  hits: [
    { id: 'a4', label: t('A4: Frenzied Rockslide (60% ATK)', 'A4: яростный обвал (60% атаки)'), talent: 'auto', element: 'geo', move: 'other',
      kind: { type: 'talent', scaling: ({ stats }) => 0.6 * (stats.atk ?? 0) }, enabled: (c) => asc(c, 4) },
  ],
  buffs: [
    ...shared(geoData.skillParam as unknown as SkillParam),
    { id: 'c1', label: t('C1: on-field CRIT Rate +10% inside the Burst', 'C1: шанс крита активного +10% внутри взрыва'), target: 'active', minConst: 1,
      cond: { id: 'c1BurstArea', label: t('Inside the Burst', 'Внутри взрыва'), kind: 'toggle', default: true }, value: () => ({ critRate_: 0.1 }) },
  ],
})

// Electro: C2 enemy Electro RES −15% after Falling Thunder hits
const electroSp = electroData.skillParam as unknown as SkillParam
export const TravelerElectro: Kit = extendGeneric(electroData, {
  // C6: every third Falling Thunder deals 200% of its DMG
  hits: [{ id: 'c6Thunder', label: t('C6: third Falling Thunder (200%)', 'C6: третий удар грома (200%)'), talent: 'burst', element: 'electro', move: 'burst',
    kind: { type: 'talent', scaling: { atk: (electroData.skillParam as unknown as SkillParam).burst[1] } }, special: () => scalar(electroData.skillParam as unknown as SkillParam, 'constellation6', 0), enabled: (c) => cons(c) >= 6 }],
  buffs: [
    ...shared(electroData.skillParam as unknown as SkillParam),
    { id: 'c2', label: t('C2: enemy Electro RES −15% after Falling Thunder', 'C2: электро сопр. врага −15% после удара грома'), target: 'team', minConst: 2,
      cond: { id: 'c2Thunder', label: t('Hit by Falling Thunder (8s)', 'Поражён громом (8 с)'), kind: 'toggle', default: true },
      value: () => ({ electro_enemyRes_: scalar(electroSp, 'constellation2', 1) }) },
  ],
})

// Dendro: GO passive1 — on-field character EM +6 per second in the Lea Lotus Lamp (10); passive2 — Skill DMG +0.15% and
// Burst DMG +0.1% per EM; C6 on-field Dendro DMG +12% (and the Lamp's transformed element)
const dendroSp = dendroData.skillParam as unknown as SkillParam
const LAMP_ELEMENTS = ['hydro', 'electro', 'pyro'] as const
const LAMP_TRANSFIG: CondDef = {
  id: 'c6Transfig', label: t('Lamp transfigured by', 'Лампа приняла'), kind: 'stacks', max: 3,
  options: [t('Hydro', 'Гидро'), t('Electro', 'Электро'), t('Pyro', 'Пиро')],
  defaultFor: (team, owner) => {
    const i = team.members.findIndex((m, j) => j !== owner && (LAMP_ELEMENTS as readonly string[]).includes(getCharacter(m.key)?.element ?? ''))
    return i < 0 ? 0 : LAMP_ELEMENTS.indexOf(getCharacter(team.members[i].key)!.element as (typeof LAMP_ELEMENTS)[number]) + 1
  },
}
export const TravelerDendro: Kit = extendGeneric(dendroData, {
  buffs: [
    ...shared(dendroData.skillParam as unknown as SkillParam),
    { id: 'a1', label: t('A1: on-field EM +6 per Lamp stack', 'A1: МС активного +6 за стак лампы'), target: 'active', minAsc: 1,
      cond: { id: 'a1Stacks', label: t('Stacks', 'Стаки'), kind: 'stacks', max: 10, default: 10 },
      value: (c) => (asc(c, 1) ? { eleMas: Math.min(10, num(c.cond('a1Stacks'))) * scalar(dendroSp, 'passive1', 0) } : {}) },
    { id: 'a4', label: t('A4: Skill/Burst DMG +0.15%/0.1% per EM', 'A4: урон навыка/взрыва +0,15%/0,1% за МС'), target: 'self', minAsc: 4,
      // (gcsim takes the EM as the hit lands, the Lamp's own A1 stacks included, while the Lamp's other stats are of the
      // cast: a rotation gives the amount gcsim had for the hit as a4Amount)
      value: (c) => {
        if (!asc(c, 4)) return {}
        const amt = c.cond('a4Amount')
        if (typeof amt === 'number') return { skill_dmg_: amt, burst_dmg_: amt }
        return { skill_dmg_: scalar(dendroSp, 'passive2', 0) * ownerTotal(c, 'eleMas'), burst_dmg_: scalar(dendroSp, 'passive2', 1) * ownerTotal(c, 'eleMas') }
      } },
    // (and as much for the element of a Lotuslight Transfiguration: the first Hydro, Electro or Pyro to reach the Lamp,
    // taken as the first teammate of one of those elements)
    { id: 'c6', label: t('C6: on-field Dendro DMG +12% in the Lamp, +12% of the absorbed element', 'C6: дендро урон активного +12% в лампе, +12% урона поглощённого элемента'), target: 'active', minConst: 6,
      cond: { id: 'c6BurstEffect', label: t('In the Lamp field', 'В поле лампы'), kind: 'toggle', default: true },
      conds: [LAMP_TRANSFIG],
      value: (c) => {
        const v = scalar(dendroSp, 'constellation6', 0)
        const e = LAMP_ELEMENTS[Math.round(num(c.cond('c6Transfig'))) - 1]
        return e ? { dendro_dmg_: v, [`${e}_dmg_`]: v } : { dendro_dmg_: v }
      } },
  ],
})

// Hydro: GO skill[5] Suffusion — Dewdrop DMG + this × Max HP; passive2 — Torrent Surge DMG + 45% of the HP consumed by
// Suffusion (max 5000)
const hydroSp = hydroData.skillParam as unknown as SkillParam
const hydroSkillLv = (c: BuffCtx) => hitTalentLevel(c.member(c.owner), { c3: 'skill', c5: 'burst' }, 'skill', c.total[c.owner])
export const TravelerHydro: Kit = extendGeneric(hydroData, {
  drop: ['skill0', 'skill1'],
  hits: [
    { id: 'surge', label: t('Torrent Surge DMG', 'Урон потока'), talent: 'skill', element: 'hydro', move: 'skill',
      kind: { type: 'talent', scaling: { atk: hydroSp.skill[1] } },
      extra: (c) => {
        if (!asc(c, 4)) return {}
        const consumed = Math.min(6, Math.max(0, num(c.cond('a4HpConsumedPercent')))) * scalar(hydroSp, 'skill', 4) * ownerTotal(c, 'hp')
        return { skill_dmgInc: Math.min(scalar(hydroSp, 'passive2', 1), scalar(hydroSp, 'passive2', 0) * consumed) }
      } },
    { id: 'dewdrop', label: t('Dewdrop DMG', 'Урон капли росы'), talent: 'skill', element: 'hydro', move: 'skill',
      kind: { type: 'talent', scaling: { atk: hydroSp.skill[0] } },
      extra: (c) => (num(c.cond('skillSuffusion')) ? { skill_dmgInc: at(hydroSp.skill[5], hydroSkillLv(c)) * ownerTotal(c, 'hp') } : {}) },
  ],
  buffs: [
    ...shared(hydroData.skillParam as unknown as SkillParam),
    { id: 'suffusion', label: t('Suffusion: Dewdrop DMG + % Max HP (costs HP)', 'Насыщение: урон капли + % макс. HP (тратит HP)'), target: 'self',
      cond: { id: 'skillSuffusion', label: t('Suffusion active', 'Насыщение активно'), kind: 'toggle', default: false }, value: () => ({}) },
    { id: 'a4', label: t('A4: Torrent Surge DMG + 45% of HP consumed by Suffusion', 'A4: урон потока + 45% HP, потраченного насыщением'), target: 'self', minAsc: 4,
      cond: { id: 'a4HpConsumedPercent', label: t('Suffusion ticks (HP cost each)', 'Тиков насыщения'), kind: 'stacks', max: 6, default: 0 }, value: () => ({}) },
  ],
})

// Pyro: GO constants — C1 on-field DMG +6% while the Skill is active (+9% more in Nightsoul's Blessing); C4 Pyro DMG +20%
// after the Burst; C6 Normal/Charged/Plunging CRIT DMG +40% and Pyro infusion in Nightsoul's Blessing
const pyroC6 = (c: BuffCtx) => cons(c) >= 6 && !!num(c.cond('c6InNs'))
export const TravelerPyro: Kit = extendGeneric(pyroData, {
  infusion: { element: 'pyro', when: pyroC6 },
  buffs: [
    ...shared(pyroData.skillParam as unknown as SkillParam),
    { id: 'c1', label: t('C1: on-field DMG +6% (+9% in Nightsoul)', 'C1: урон активного +6% (+9% в Благословении Ночного духа)'), target: 'active', minConst: 1,
      cond: { id: 'c1SkillActive', label: t('Skill active', 'Навык активен'), kind: 'toggle', default: true },
      // (the extra 9% is for an active character who is in Nightsoul's Blessing: the Traveler with the Skill up, or
      // another member in that state of their own)
      // (a rotation gives what gcsim had on the hit, c1Amount: it reads who is on the field as the hit lands)
      value: (c) => ({ dmg_: typeof c.cond('c1Amount') === 'number' ? c.cond('c1Amount') as number : 0.06 + (c.target === c.owner || num(c.cond('c1Ns')) ? 0.09 : 0) }) },
    { id: 'c1ns', label: t('C1: active character in Nightsoul’s Blessing', 'C1: активный персонаж в Благословении Ночного духа'), target: 'self', minConst: 1,
      cond: { id: 'c1Ns', label: t('Another active character in Nightsoul’s Blessing', 'Другой активный персонаж в благословении'), kind: 'toggle', default: false }, value: () => ({}) },
    { id: 'c4', label: t('C4: Pyro DMG +20% after the Burst', 'C4: пиро урон +20% после взрыва'), target: 'self', minConst: 4,
      cond: { id: 'c4AfterBurst', label: t('After the Burst (9s)', 'После взрыва (9 с)'), kind: 'toggle', default: true }, value: () => ({ pyro_dmg_: 0.2 }) },
    { id: 'c6', label: t('C6: Normal/Charged/Plunging CRIT DMG +40%, Pyro infusion', 'C6: крит. урон обычных/заряженных/в падении +40%, пиро наделение'), target: 'self', minConst: 6,
      cond: { id: 'c6InNs', label: t('In Nightsoul’s Blessing', 'В благословении'), kind: 'toggle', default: true },
      value: (c) => (pyroC6(c) ? { normal_critDMG_: 0.4, charged_critDMG_: 0.4, plunging_critDMG_: 0.4 } : {}) },
  ],
})

// Cryo: talent hits; of her passives, Stellar Jubilee (party Stellar-Conduct / Stellar Swirl Base DMG +0.35% per 100
// ATK, max 7%, as gcsim traveler/common/cryo/stellar.go) and Lucent Ice (EM +8% of ATK, max 160). Not yet: Ever-Keen
// Frost's infusion in Radiance: Stellar-Conduct, Frostglow, C1/C2/C6.
const cryoSp = cryoData.skillParam as unknown as SkillParam
export const TravelerCryo: Kit = extendGeneric(cryoData, { buffs: [
  ...shared(cryoSp),
  { id: 'a0Stellar', label: t('Stellar Jubilee: party Stellar Base DMG +0.35% per 100 ATK (max 7%)', 'Звёздное торжество: базовый звёздный урон отряда +0,35% за 100 атаки (макс. 7%)'), target: 'team',
    value: (c) => { const v = Math.min(scalar(cryoSp, 'passive3', 1), scalar(cryoSp, 'passive3', 0) * ownerTotal(c, 'atk')); return { stellarconduct_baseDmg_: v, stellarswirl_baseDmg_: v } } },
  { id: 'a4Em', label: t('Lucent Ice: EM +8% of ATK (max 160)', 'Сияющий лёд: МС +8% от атаки (макс. 160)'), target: 'self', minAsc: 4,
    value: (c) => ({ eleMas: Math.min(scalar(cryoSp, 'passive2', 1), scalar(cryoSp, 'passive2', 0) * ownerTotal(c, 'atk')) }) },
] })
