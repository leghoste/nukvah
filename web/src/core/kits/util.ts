import type { BuffCtx, Lunar, Stats, Text } from '../engine/types'

export const t = (en: string, ru: string): Text => ({ en, ru })
export const LUNARS: Lunar[] = ['lunarcharged', 'lunarbloom', 'lunarcrystallize']

/** Same value for every lunar reaction, e.g. { lunarcharged_dmg_: v, lunarbloom_dmg_: v, ... }. */
export const allLunar = (suffix: string, v: number): Stats =>
  Object.fromEntries(LUNARS.map((l) => [`${l}${suffix}`, v]))

export const ownerTotal = (c: BuffCtx, stat: string) => c.total[c.owner][stat] ?? 0
export const isOn = (v: unknown) => v === true || (typeof v === 'number' && v > 0) || (typeof v === 'string' && v !== '')
export const num = (v: unknown) => (typeof v === 'number' ? v : v === true ? 1 : 0)

/** GO skillParam arrays: talents are number[][] (rows × levels), passives number[][] or number[]. */
export type SkillParam = Record<string, number[][]>
export const row = (sp: SkillParam, talent: string, i: number): number[] => sp[talent][i]
export const scalar = (sp: SkillParam, key: string, i: number, j = 0): number => {
  const v = (sp[key] as unknown as (number | number[])[])[i]
  return Array.isArray(v) ? v[j] : v
}

import type { MemberInput, Talent } from '../engine/types'
/** Talent level including +3 from C3/C5. */
export function talentLevelOf(m: MemberInput, boosts: { c3: Talent; c5: Talent }, talent: Talent): number {
  let lv = m.talents[talent]
  if (m.constellation >= 3 && boosts.c3 === talent) lv += 3
  if (m.constellation >= 5 && boosts.c5 === talent) lv += 3
  return lv
}
/** Talent parameter at a level (arrays are 1-based by level). */
export const at = (arr: number[], level: number) => arr[Math.min(level, arr.length) - 1]

import type { TeamCtx as _TeamCtx } from '../engine/types'
/** A stack limit that depends on the owner (a constellation or ascension raises it): one rule for the picker's cap
 * (CondDef.maxFor) and for the buff that reads the count, so the picker never offers a count the buff ignores. */
export function ownerCap(rule: (m: MemberInput) => number) {
  return {
    maxFor: (team: _TeamCtx, owner: number) => rule(team.members[owner]),
    /** the condition's value clamped to the owner's limit (and to 0 from below) */
    read: (c: BuffCtx, id: string) => Math.min(rule(c.member(c.owner)), Math.max(0, num(c.cond(id)))),
  }
}

import type { HitDef as _HitDef, Kit as _Kit, Buff as _Buff } from '../engine/types'
import type { CharacterData as _CharacterData } from '../engine/registry'
import { genericKit as _genericKit } from './generic'
/** element names for Russian row labels (an infused twin: «Обычная атака 1 (пиро)») */
export const ELEMENT_RU: Record<string, string> = { pyro: 'пиро', hydro: 'гидро', anemo: 'анемо', electro: 'электро', dendro: 'дендро', cryo: 'крио', geo: 'гео' }
/** Talent-table hits from the generic kit plus hand-ported extra hits and buffs. */
export function extendGeneric(data: unknown, extra: {
  hits?: _HitDef[]; buffs?: _Buff[]; drop?: string[]; dropTalents?: string[]
  /** elemental infusion: physical auto hits get an infused twin; `when` picks which of the two is shown */
  infusion?: { element: _HitDef['element']; when: (c: BuffCtx) => boolean }
  unverified?: boolean
  /** additions to generic rows by id (a constellation's bonus to one row) */
  patch?: Record<string, Partial<_HitDef>>
  teamInfusion?: _Kit['teamInfusion']
}): _Kit {
  const g = _genericKit(data as _CharacterData)
  let hits = g.hits.filter((h) => !(extra.drop ?? []).includes(h.id) && !(extra.dropTalents ?? []).includes(h.talent))
  const inf = extra.infusion
  if (inf) {
    hits = hits.flatMap((h) => (h.talent !== 'auto' || h.element !== 'physical' ? [h] : [
      { ...h, enabled: (c: BuffCtx) => !inf.when(c) },
      { ...h, id: `${h.id}_${inf.element}`, element: inf.element, label: { en: `${h.label.en} (${inf.element})`, ru: `${h.label.ru} (${ELEMENT_RU[inf.element] ?? inf.element})` }, enabled: (c: BuffCtx) => inf.when(c) },
    ]))
  }
  if (extra.patch) hits = hits.map((h) => (extra.patch![h.id] ? { ...h, ...extra.patch![h.id] } : h))
  return {
    ...g,
    generic: false,
    unverified: extra.unverified,
    hits: [...hits, ...(extra.hits ?? [])],
    buffs: extra.buffs ?? [],
    ...(extra.teamInfusion ? { teamInfusion: extra.teamInfusion } : {}),
  }
}

/** The Normal, Charged and Plunging Attack rows of the talent table, for a kit written out by hand (its own hits
 * cover the Skill and Burst): without them a rotation's plain attacks would have no row to be computed from. */
export const autoRows = (data: unknown): _HitDef[] => _genericKit(data as _CharacterData).hits.filter((h) => h.talent === 'auto')

/** Talent level used for a hit: base + C3/C5 + level boosts from buffs (stat `<talent>Boost`, e.g. Skirk A0). */
export function hitTalentLevel(m: MemberInput, boosts: { c3: Talent; c5: Talent }, talent: Talent, stats: Record<string, number>): number {
  return talentLevelOf(m, boosts, talent) + Math.floor(stats[`${talent}Boost`] ?? 0)
}
/** The owner's talent level inside a buff or a hit's extra: with the level boosts the owner gets from buffs (the
 * previous iteration's stats), as gcsim's TalentLvlSkill: Vodyanitsa's RES shred at Skill level 11 next to Skirk. */
export const ownerTalentLevel = (c: BuffCtx, boosts: { c3: Talent; c5: Talent }, talent: Talent): number =>
  hitTalentLevel(c.member(c.owner), boosts, talent, c.total?.[c.owner] ?? {})

import { getCharacter as _getCharacter } from '../engine/registry'
const _ABSORBABLE = ['pyro', 'hydro', 'electro', 'cryo']
/** Element an Anemo absorption (Sucrose/Venti/Kazuha-style) picks up: the owner's `absorbed` condition when set
 * (1 Pyro, 2 Hydro, 3 Electro, 4 Cryo; see ABSORB_COND), else the first teammate in party order with Pyro/Hydro/Electro/Cryo. */
export function absorbedElement(c: BuffCtx): 'pyro' | 'hydro' | 'electro' | 'cryo' | undefined {
  const pick = Math.round(Number(c.cond('absorbed') ?? 0))
  if (pick >= 1 && pick <= 4) return _ABSORBABLE[pick - 1] as 'pyro' | 'hydro' | 'electro' | 'cryo'
  for (let i = 0; i < c.team.members.length; i++) {
    if (i === c.owner) continue
    const e = _getCharacter(c.team.members[i].key)?.element
    if (e && _ABSORBABLE.includes(e)) return e as 'pyro' | 'hydro' | 'electro' | 'cryo'
  }
  return undefined
}

/** "Hexerei: Secret Rite" is on: 2+ Hexerei in the party and this character's Witch's Homework done (cond lockHomework). */
export const hexereiOn = (c: BuffCtx) => c.tally.hexerei >= 2 && !!num(c.cond('lockHomework'))
/** The toggle every Hexerei kit carries (GO cond lockHomework); its effects are separate buffs that check hexereiOn. */
export const HEXEREI_TOGGLE: _Buff = {
  id: 'lockHomework', label: { en: "Hexerei: Secret Rite (Witch's Homework done, 2+ Hexerei in party)", ru: 'Ведьмовство: Тайный обряд (задание ведьмы пройдено, 2+ Ведьмовских персонажа в отряде)' },
  target: 'self', cond: { id: 'lockHomework', label: { en: "Witch's Homework done", ru: 'Задание ведьмы пройдено' }, kind: 'toggle', default: true }, value: () => ({}),
}
/** Normal/Charged/Plunging/Skill/Burst DMG bonus (GO's five move bonuses used by several Secret Rite effects). */
export const moveDmg = (v: number) => ({ normal_dmg_: v, charged_dmg_: v, plunging_dmg_: v, skill_dmg_: v, burst_dmg_: v })

/** Witch's Revelation (RU «Пророчество ведьмы», Fandom EN/RU): the character's quest done, which unlocks the Witch's
 * Revelation Passive and changes some talents and constellations (Wriothesley, Yae Miko, Cyno, Mizuki, Qiqi, Diona,
 * Beidou; game text in the talents' descriptionBuff). Default on like Witch's Homework. */
export const REVELATION_TOGGLE: _Buff = {
  id: 'lockRevelation', label: { en: "Witch's Revelation (quest done)", ru: 'Пророчество ведьмы (задание пройдено)' },
  target: 'self', cond: { id: 'lockRevelation', label: { en: "Witch's Revelation unlocked", ru: 'Пророчество ведьмы открыто' }, kind: 'toggle', default: true }, value: () => ({}),
}
/** Radiance: Stellar-Conduct for a Revelation character: unlocked, inside a Polestar Field (party with Cryo and Electro), toggle on. */
export const radianceScOn = (c: BuffCtx) => !!num(c.cond('lockRevelation')) && !!num(c.cond('lockStellarRadianceSc'))
  && (c.tally.element.cryo ?? 0) >= 1 && (c.tally.element.electro ?? 0) >= 1
/** Radiance: Stellar Swirl (8s after a party member triggers Stellar Swirl); Stellar-Conduct takes priority. Default off. */
export const radianceSsOn = (c: BuffCtx) => !!num(c.cond('lockRevelation')) && !!num(c.cond('lockStellarRadianceSs')) && !radianceScOn(c)
/** The holder's Radiance for gear that asks for it (GO's flags.radiance): a Revelation character's, or the state a
 * Stellar character's own passive gives (Odette and Sandrone: 1 Stellar-Conduct, 2 Stellar Swirl; Mitya, Valeriy,
 * Alyosha: Stellar-Conduct in a Polestar Field; Vesna: Stellar Swirl after one). Without this, gear such as Mitya's
 * Starsealed Edict never saw his Radiance. */
export function radianceOf(c: BuffCtx): 'sc' | 'ss' | undefined {
  if (radianceScOn(c)) return 'sc'
  if (radianceSsOn(c)) return 'ss'
  const key = c.member(c.owner).key
  const cryoElectro = (c.tally.element.cryo ?? 0) >= 1 && (c.tally.element.electro ?? 0) >= 1
  if (key === 'Odette' || key === 'Sandrone') { const v = num(c.cond('a0StellarRadiance')); return v === 1 ? 'sc' : v === 2 ? 'ss' : undefined }
  if (key === 'Vesna') return num(c.cond('a0StellarRadiance')) ? 'ss' : undefined
  if (key === 'Anastasya') { const v = num(c.cond('a0StellarRadiance')); return v === 1 && cryoElectro ? 'sc' : v === 2 ? 'ss' : undefined }
  if (key === 'Danica') return num(c.cond('a0StellarRadianceSc')) && cryoElectro ? 'sc' : undefined
  if (key === 'Mitya' || key === 'Valeriy' || key === 'Alyosha') return num(c.cond('a0StellarRadianceSc')) && cryoElectro ? 'sc' : undefined
  return undefined
}
/** Radiance: Stellar Glimmer: either Radiance state (game text: "Radiance: Stellar Glimmer: Qiqi's ATK is increased by 50%") */
export const radianceAnyOn = (c: BuffCtx) => radianceScOn(c) || radianceSsOn(c)
export const RADIANCE_SS_TOGGLE: _Buff = {
  id: 'lockStellarRadianceSs', label: { en: 'Radiance: Stellar Swirl (after a Stellar Swirl)', ru: 'Сияние: Звёздное рассеивание (после Звёздного рассеивания)' },
  target: 'self', cond: { id: 'lockStellarRadianceSs', label: { en: 'Stellar Swirl triggered in the last 8s', ru: 'Звёздное рассеивание за последние 8 с' }, kind: 'toggle', default: false }, value: () => ({}),
}
export const RADIANCE_SC_TOGGLE: _Buff = {
  id: 'lockStellarRadianceSc', label: { en: 'Radiance: Stellar-Conduct (in a Polestar Field)', ru: 'Сияние: Звёздный проводник (в Пределе путеводной звезды)' },
  // a Polestar Field needs Stellar-Conduct, i.e. a party member whose locked passive turns Superconduct into it (game
  // text: Mitya, Odette, Sandrone, Cryo Traveler), so the toggle starts on only with one (see engine/resonance.ts)
  target: 'self', cond: { id: 'lockStellarRadianceSc', label: { en: 'In a Polestar Field', ru: 'В Пределе путеводной звезды' }, kind: 'toggle', default: true,
    defaultFor: (team) => team.members.some((m) => ['Mitya', 'Odette', 'Sandrone', 'TravelerCryo', 'Anastasya', 'Danica'].includes(m.key)) }, value: () => ({}),
}

/** A no-op buff that declares the `absorbed` condition read by absorbedElement (0 = first absorbable teammate) */
export const ABSORB_COND: _Buff = {
  id: 'absorbed', label: { en: 'Absorbed element', ru: 'Поглощённый элемент' }, target: 'self',
  cond: { id: 'absorbed', label: { en: 'Absorbed: 0 first teammate, 1 Pyro, 2 Hydro, 3 Electro, 4 Cryo', ru: 'Поглощено: 0 первый союзник, 1 пиро, 2 гидро, 3 электро, 4 крио' }, kind: 'stacks', max: 4, default: 0 },
  value: () => ({}),
}
