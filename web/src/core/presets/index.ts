import type { Rotation, RotationEvent } from '../engine/rotation'
import type { Conds, TeamCtx, Text } from '../engine/types'
import { loadFixture, rotationFromGcsim, TIMELINES, type GcsimTimeline } from './gcsim'
import { charTimed, gearTimed } from '../gcsim/gearMods'
import { zibaiLunarRotation, zibaiLunarTeam } from './zibaiLunar'
import { editRotation, presetUnits, retimeSample, type Speed, type Unit } from './edit'
import buffWindows from '../../data/buffWindows.json'
import { presetGear } from '../recs'
import { specFor } from '../gcsim/charSpecs'
import { teamVesnaPremium, VESNA_SCRIPT } from '../verify/gcsimTeams'
import vesnaSample from './fixtures/gcsim-vesna.json'
import type { PresetSource, TeamKind } from './kinds'
import { TEAM_SPECS, teamOf, type TeamSpec } from './teams'

export interface Preset {
  id: string
  name: Text
  description: Text
  /** character keys in slot order; the team's carry first (the picker's «По персонажу» lists a preset under each
   * member, its carry's first) */
  members: string[]
  /** what the team plays (the picker's chips): its main reaction or archetype */
  kinds: TeamKind[]
  /** where the rotation comes from (Max, 8 Dec 2026: every rotation names its source) */
  source: PresetSource
  team: () => TeamCtx
  rotation: () => Rotation
  /** buff windows in seconds per condition key: gcsim's status timers, or (other presets) the game-text duration from each start */
  windows?: () => Record<string, { a: number; b: number }[]>
  /** the gcsim timeline spec (status -> condition mapping and the like), to compute fresh gcsim runs of this team */
  timeline?: GcsimTimeline
  /** the gcsim action script of the sample (gcsim presets) */
  script?: string
  /** the sample's actions with their start frames (gcsim presets) */
  units?: () => Unit[]
  /** the rotation rebuilt for an edited action list (indices into units(), new order, repeats allowed); with `speed`,
   * Normal Attacks take the frames of the ATK SPD they now have (edit.ts) */
  edit?: (order: number[], speed?: Speed) => { rotation: Rotation; windows: Record<string, { a: number; b: number }[]>; starts: number[] }
  /** the unedited sample at the ATK SPD the player's team has; undefined where it is the sample's everywhere */
  retime?: (speed: Speed) => { rotation: Rotation; windows: Record<string, { a: number; b: number }[]>; starts: number[] } | undefined
  /** a variant's own: the preset it stands in for, and the member and constellation it takes over from (TeamSpec.variantOf) */
  variantOf?: { of: string; key: string; cons: number }
}

// gcsim runs of the presets' scripts with the KQM guides' gear (written by GEN_KQM=1 in core/gcsim/gcsimRun.test.ts)
const KQM_SAMPLES = import.meta.glob('./fixtures/kqm-*.json', { eager: true, import: 'default' }) as Record<string, unknown>

/** The preset as the site shows it: the KQM guides' gear, and the rotation from gcsim's run with that gear (gear
 * effects per hit from the modifiers gcsim logged, Ocean-Hued Clam's foam from its logged healing). The sample with the
 * test gear (`tl`) stays the reference of the timeline tests. */
function withKqm(name: string, tl0: GcsimTimeline): GcsimTimeline {
  const raw = KQM_SAMPLES[`./fixtures/kqm-${name}.json`]
  if (!raw) return { ...tl0, team: () => { const t = tl0.team(); return { ...t, members: t.members.map(presetGear(name)) } } }
  const team = () => { const t = tl0.team(); return { ...t, members: t.members.map(presetGear(name)) } }
  const t = team(), gear = gearTimed(t), chars = charTimed(t)
  return { ...tl0, team, fixture: loadFixture(raw), timed: (q) => ({ ...tl0.timed?.(q), ...gear(q), ...chars(q) }) }
}

/** A preset of a team KQM has no guide or rotation for yet: its own sample, gear as its team factory has it (gear effects
 * per hit from the modifiers gcsim logged), the mapping from each character's spec (core/gcsim/charSpecs.ts) */
function ownSample(raw: unknown, script: string, team: () => TeamCtx): GcsimTimeline {
  const t = team(), sp = specFor(t), gear = gearTimed(t), chars = charTimed(t)
  return { fixture: loadFixture(raw), script, team, conds: {}, ...sp, status: sp.status ?? [], timed: (q) => ({ ...sp.timed?.(q), ...gear(q), ...chars(q) }) }
}

/** A preset whose rotation is gcsim's sample timeline (built once, on first use). */
function fromGcsim(tl0: GcsimTimeline, name: string, own = false): Pick<Preset, 'members' | 'team' | 'rotation' | 'windows' | 'units' | 'edit' | 'retime' | 'script' | 'timeline'> {
  const tl = own ? tl0 : withKqm(name, tl0)
  let un: Unit[] | undefined
  let rot: Rotation | undefined
  let win: Record<string, { a: number; b: number }[]> | undefined
  return {
    members: tl.team().members.map((m) => m.key),
    team: tl.team,
    rotation: () => (rot ??= rotationFromGcsim(tl).rotation),
    windows: () => (win ??= statusWindows(tl)),
    script: tl.script,
    timeline: tl,
    units: () => (un ??= presetUnits(tl)),
    edit: (order, speed) => editRotation(tl, (rot ??= rotationFromGcsim(tl).rotation), (win ??= statusWindows(tl)), (un ??= presetUnits(tl)), order, speed),
    retime: (speed) => retimeSample(tl, (rot ??= rotationFromGcsim(tl).rotation), (win ??= statusWindows(tl)), (un ??= presetUnits(tl)), speed),
  }
}

// samples of the presets in teams.ts (GEN_TEAMS in teamsGen.test.ts)
const TEAM_SAMPLES = import.meta.glob('./fixtures/team-*.json', { eager: true, import: 'default' }) as Record<string, unknown>
const GCSIM_NAME = { en: ' (gcsim timeline)', ru: ' (таймлайн gcsim)' }
/** a preset of teams.ts, once its sample is written */
function teamPreset(s: TeamSpec): Preset[] {
  const raw = TEAM_SAMPLES[`./fixtures/team-${s.id}.json`]
  if (!raw) return []
  const tl = { ...ownSample(raw, s.script, () => teamOf(s)), ...(s.rotations ? { rotations: s.rotations } : {}) }
  return [{
    id: s.id, kinds: s.kinds, source: s.source, description: s.description,
    name: { en: s.name.en + GCSIM_NAME.en, ru: s.name.ru + GCSIM_NAME.ru },
    ...(s.variantOf ? { variantOf: s.variantOf } : {}),
    ...fromGcsim(tl, s.id, true),
  }]
}

const DURATION = (buffWindows as { buffs: Record<string, { durationS?: number }> }).buffs

/** Windows by the game rules for a rotation without gcsim timers: a timed on/off buff starts where it first covers a
 * hit and lasts its duration (buffWindows.json); a restart inside a window extends it. Buffs with no duration
 * (states, stacks, conditions) get none and stay as the rotation sets them. */
export function ruleWindows(rot: Rotation): Record<string, { a: number; b: number }[]> {
  const evs = [...rot.events].sort((p, q) => p.t - q.t)
  const out: Record<string, { a: number; b: number }[]> = {}
  const keys = new Set(evs.flatMap((e) => Object.keys(e.conds ?? {})))
  for (const k of keys) {
    const dur = DURATION[k]?.durationS
    if (!dur || evs.some((e) => typeof e.conds?.[k] === 'number')) continue
    const ws: { a: number; b: number }[] = []
    let prevOn = false
    for (const e of evs) {
      const on = e.conds?.[k] === true
      if (on && !prevOn) {
        const last = ws.at(-1)
        if (last && e.t <= last.b) last.b = Math.max(last.b, e.t + dur)
        else ws.push({ a: e.t, b: e.t + dur })
      } else if (on) { const last = ws.at(-1)!; if (e.t > last.b) ws.push({ a: e.t, b: e.t + dur }) }
      if (e.conds && k in e.conds) prevOn = on
    }
    if (ws.length) out[k] = ws
  }
  return out
}

/** Each mapped gcsim status as time windows (union over characters), merged where they touch. */
export function statusWindows(tl: GcsimTimeline): Record<string, { a: number; b: number }[]> {
  const end = Math.max(...tl.fixture.hits.map((h) => h.f), 0) + 60
  const out: Record<string, { a: number; b: number }[]> = {}
  for (const s of tl.status) {
    const rows = tl.fixture.status.filter((x) => x.k === s.key).map((x) => ({ a: x.f / 60, b: (x.x < 0 ? end : x.x) / 60 }))
    const list = (out[s.cond] ??= [])
    list.push(...rows)
  }
  for (const k of Object.keys(out)) {
    const v = out[k].sort((p, q) => p.a - q.a)
    const m: { a: number; b: number }[] = []
    for (const w of v) { const last = m.at(-1); if (last && w.a <= last.b + 1e-6) last.b = Math.max(last.b, w.b); else m.push({ ...w }) }
    out[k] = m
  }
  return out
}

export const PRESETS: Preset[] = [
  {
    id: 'zibai-lunar',
    kinds: ['lunarcrystallize'],
    // KQM's long rotation of Zibai's Super Mode Linnea team (Columbina EQ > Linnea E > Illuga Q E > Zibai combo)
    source: { kind: 'kqm', url: 'https://keqingmains.com/q/zibai-quickguide/#Team_Archetypes' },
    name: { en: 'Zibai Lunar-Crystallize', ru: 'Цзы Бай: лунный кристалл' },
    description: {
      en: 'Columbina E (Q) → Linnea E → Illuga Q E → Zibai E, [N4 + Stride] ×4, N1 Q. Two 18s rotations, Columbina Burst every other one.',
      ru: 'Коломбина E (Q) → Линнея E → Иллуги Q E → Цзы Бай E, [N4 + поступь] ×4, N1 Q. Две ротации по 18 с, взрыв стихии Коломбины через одну.',
    },
    members: ['Zibai', 'Linnea', 'Columbina', 'Illuga'],
    team: () => zibaiLunarTeam({ zibaiSig: true, linneaSig: true }),
    rotation: zibaiLunarRotation,
    windows: () => ruleWindows(zibaiLunarRotation()),
    // the rotation as a gcsim script (Linnea is not in gcsim, so the page does not run it: the rotation above is this
    // engine's own); Stride is Zibai's Skill pressed again in her mode
    script: 'columbina skill, burst; linnea skill; illuga burst, skill; zibai skill, (attack:4, skill) x4, attack, burst',
  },
  {
    id: 'vesna-stellar-swirl',
    kinds: ['stellarswirl'],
    source: { kind: 'community', name: 'Prydwen', url: 'https://www.prydwen.gg/genshin-impact/characters/vesna' },
    name: { en: 'Vesna / Faruzan C6 / Odette / Cryo Traveler (gcsim timeline)', ru: 'Весна / Фарузан C6 / Одетта / Крио Путешественник (таймлайн gcsim)' },
    description: {
      en: 'Faruzan E Q → Traveler E N1 C Q → Odette E E → Vesna E, N1C E, N1C E, Q, E, N1C E, N1C E: five Windborne Swords in one Armed for Action, 19s. Vesna’s best team and rotation per Prydwen’s guide (“Vesna Premium”, KQM has only an infographic with the same members), with that guide’s gear. Hits, Stellar Swirls and buffs follow a gcsim sample of our build (Vesna is our implementation: frames from Prydwen’s combo clip).',
      ru: 'Фарузан E Q → Путешественник E N1 C Q → Одетта E E → Весна E, N1C E, N1C E, Q, E, N1C E, N1C E: пять Мечей реющих ветров за одну Боевую готовность, 19 с. Лучший отряд и ротация Весны по гайду Prydwen («Vesna Premium»; у KQM пока только инфографика с теми же персонажами), снаряжение оттуда же. Удары, звёздные рассеивания и баффы взяты из прогона gcsim нашей сборки (Весна в нём наша реализация: кадры из комбо-ролика Prydwen).',
    },
    ...fromGcsim(ownSample(vesnaSample, VESNA_SCRIPT, teamVesnaPremium), 'vesna', true),
  },
  {
    id: 'raiden-national',
    kinds: ['national'],
    source: { kind: 'kqm', url: 'https://keqingmains.com/q/raiden-quickguide/#Teams' },
    name: { en: 'Raiden National (gcsim timeline)', ru: 'Райдэн: Националка (таймлайн gcsim)' },
    description: {
      en: 'Raiden E → Xingqiu Q N1 E → Bennett Q E → Xiangling Q N1 E → Bennett N1 E → Raiden Q, N3C ×3, N2C. Hits, reactions and buff windows follow a gcsim sample; the total matches gcsim within 0.1%. Gear from the KQM guides (each character’s first weapon and set, KQMS substats); with it a fresh gcsim run matches within 3%. Change the gear freely, the rotation stays.',
      ru: 'Райдэн E → Син Цю Q N1 E → Беннет Q E → Сян Лин Q N1 E → Беннет N1 E → Райдэн Q, N3C ×3, N2C. Удары, реакции и окна баффов взяты из примера gcsim; сумма совпадает с gcsim до 0,1%. Снаряжение из гайдов KQM (первое оружие и сет каждого персонажа, сабстаты KQMS); с ним свежий прогон gcsim совпадает до 3%. Снаряжение можно менять, ротация сохранится.',
    },
    ...fromGcsim(TIMELINES.national, 'national'),
  },
  {
    id: 'neuvillette-hydro',
    kinds: ['mono'],
    source: { kind: 'kqm', url: 'https://keqingmains.com/q/neuvillette-quickguide/' },
    name: { en: 'Neuvillette mono-Hydro (gcsim timeline)', ru: 'Нёвиллет: Моно Гидро (таймлайн gcsim)' },
    description: {
      en: 'Furina E Q → Yelan Q E → Kazuha E plunge → Neuvillette Q E, 3 Charged Attacks → Kazuha E plunge → Neuvillette Charged. Fanfare, HP, Yelan’s ramp and Kazuha’s A4 follow a gcsim sample; the total matches gcsim within 0.5%. Gear from the KQM guides (each character’s first weapon and set, KQMS substats); with it a fresh gcsim run matches within 3%. Change the gear freely, the rotation stays.',
      ru: 'Фурина E Q → Е Лань Q E → Кадзуха E с падением → Нёвиллет Q E, 3 заряженные → Кадзуха E с падением → Нёвиллет заряженная. Фанфары, HP, разгон Е Лань и A4 Кадзухи взяты из примера gcsim; сумма совпадает с gcsim до 0,5%. Снаряжение из гайдов KQM (первое оружие и сет каждого персонажа, сабстаты KQMS); с ним свежий прогон gcsim совпадает до 3%. Снаряжение можно менять, ротация сохранится.',
    },
    ...fromGcsim(TIMELINES.hydro, 'hydro'),
  },
  {
    id: 'mavuika-natlan',
    kinds: ['melt'],
    source: { kind: 'kqm', url: 'https://keqingmains.com/q/mavuika-quickguide/#On-Field_DPS' },
    name: { en: 'Mavuika / Citlali / Xilonen / Bennett (gcsim timeline)', ru: 'Мавуика / Ситлали / Шилонен / Беннет (таймлайн gcsim)' },
    description: {
      en: 'Mavuika E → Xilonen E N2 → Bennett E Q → Citlali E Q N1 → Mavuika Q, Flamestrider Charged ×3 and the final hit, dash, the same again. Mavuika’s Melts on the Burst and the first Charged chain, Citlali’s reverse Melts, shreds, Bennett’s field and Mavuika’s decaying A4 follow a gcsim sample; the total matches gcsim within 0.5%. Gear from the KQM guides (each character’s first weapon and set, KQMS substats); with it a fresh gcsim run matches within 3%. Change the gear freely, the rotation stays.',
      ru: 'Мавуика E → Шилонен E N2 → Беннет E Q → Ситлали E Q N1 → Мавуика Q, огнеход: заряженная ×3 и завершающий удар, рывок, то же ещё раз. Таяние Мавуики на взрыве и первой серии заряженных, обратное таяние от Ситлали, снижение сопротивлений, поле Беннета и затухающий A4 Мавуики взяты из примера gcsim; сумма совпадает с gcsim до 0,5%. Снаряжение из гайдов KQM (первое оружие и сет каждого персонажа, сабстаты KQMS); с ним свежий прогон gcsim совпадает до 3%. Снаряжение можно менять, ротация сохранится.',
    },
    ...fromGcsim(TIMELINES.mavuika, 'mavuika'),
  },
  {
    id: 'hutao-vape',
    kinds: ['vaporize'],
    source: { kind: 'kqm', url: 'https://keqingmains.com/q/hu-tao-quickguide/#Example_Teams' },
    name: { en: 'Hu Tao double Hydro vaporize (gcsim timeline)', ru: 'Ху Тао: два Гидро, Пар (таймлайн gcsim)' },
    description: {
      en: 'Xingqiu E Q N1 → Zhongli hold E → Yelan E Q → Hu Tao E, (N1 C) ×8, Q. Vaporizes, Zhongli’s shred, Paramita and Yelan’s ramp follow a gcsim sample; the total matches gcsim within 0.5%. Gear from the KQM guides (each character’s first weapon and set, KQMS substats); with it a fresh gcsim run matches within 3%. Change the gear freely, the rotation stays.',
      ru: 'Син Цю E Q N1 → Чжун Ли E (удержание) → Е Лань E Q → Ху Тао E, (N1 C) ×8, Q. Реакции Пар, снижение сопротивления от Чжун Ли, Парамита и разгон Е Лань взяты из примера gcsim; сумма совпадает с gcsim до 0,5%. Снаряжение из гайдов KQM (первое оружие и сет каждого персонажа, сабстаты KQMS); с ним свежий прогон gcsim совпадает до 3%. Снаряжение можно менять, ротация сохранится.',
    },
    ...fromGcsim(TIMELINES.hutao, 'hutao'),
  },
  {
    id: 'skirk-freeze',
    kinds: ['freeze'],
    source: { kind: 'kqm', url: 'https://keqingmains.com/q/skirk-quickguide/#Example_Teams' },
    name: { en: 'Skirk / Escoffier / Furina / Citlali (gcsim timeline)', ru: 'Скирк / Эскофье / Фурина / Ситлали (таймлайн gcsim)' },
    description: {
      en: 'Furina E, dash, Q → Citlali E N1 → Escoffier E Q → Skirk E, N5, dash, N2, Q, N5, dash, N5, Charged, N5. Shreds, Fanfare, HP and Death’s Crossing stacks follow a gcsim sample (no Void Rifts absorbed); the total matches gcsim within 0.5%. Gear from the KQM guides (each character’s first weapon and set, KQMS substats); with it a fresh gcsim run matches within 3%. Change the gear freely, the rotation stays.',
      ru: 'Фурина E, рывок, Q → Ситлали E N1 → Эскофье E Q → Скирк E, N5, рывок, N2, Q, N5, рывок, N5, заряженная, N5. Снижение сопротивлений, фанфары, HP и уровни Переправы смерти взяты из примера gcsim (без поглощённых разломов); сумма совпадает с gcsim до 0,5%. Снаряжение из гайдов KQM (первое оружие и сет каждого персонажа, сабстаты KQMS); с ним свежий прогон gcsim совпадает до 3%. Снаряжение можно менять, ротация сохранится.',
    },
    ...fromGcsim(TIMELINES.skirk, 'skirk'),
  },
  {
    id: 'chasca-furina',
    kinds: ['melt', 'vaporize'],
    source: { kind: 'kqm', url: 'https://keqingmains.com/q/chasca-quickguide/#Freeze_and_Vapemelt' },
    name: { en: 'Chasca / Bennett / Furina / Citlali (gcsim timeline)', ru: 'Часка / Беннет / Фурина / Ситлали (таймлайн gcsim)' },
    description: {
      en: 'Furina E Q → Citlali E → Bennett Q E → Chasca E, three multitarget Charged shots, Q. Shells, reactions, Fanfare and Bennett’s field follow a gcsim sample; the total matches gcsim within 0.1%. Gear from the KQM guides (each character’s first weapon and set, KQMS substats); with it a fresh gcsim run matches within 3%. Change the gear freely, the rotation stays.',
      ru: 'Фурина E Q → Ситлали E → Беннет Q E → Часка E, три заряженных выстрела по нескольким целям, Q. Снаряды, реакции, фанфары и поле Беннета взяты из примера gcsim; сумма совпадает с gcsim до 0,1%. Снаряжение из гайдов KQM (первое оружие и сет каждого персонажа, сабстаты KQMS); с ним свежий прогон gcsim совпадает до 3%. Снаряжение можно менять, ротация сохранится.',
    },
    ...fromGcsim(TIMELINES.chasca, 'chasca'),
  },
  {
    id: 'arlecchino-overload',
    kinds: ['overloaded'],
    source: { kind: 'kqm', url: 'https://keqingmains.com/q/arlecchino-quickguide/#Overloaded' },
    name: { en: 'Arlecchino / Chevreuse / Bennett / Fischl (gcsim timeline)', ru: 'Арлекино / Шеврёз / Беннет / Фишль (таймлайн gcsim)' },
    description: {
      en: 'Fischl E → Chevreuse E Q → Bennett Q E → Arlecchino E, Charged Attack (absorbs the Directive), N5 ×2, N3, Q. Bond of Life after every Masque hit, Chevreuse’s shred, Overloaded and Bennett’s field follow a gcsim sample; the total matches gcsim within 0.1%. Gear from the KQM guides (each character’s first weapon and set, KQMS substats); with it a fresh gcsim run matches within 3%. Change the gear freely, the rotation stays.',
      ru: 'Фишль E → Шеврёз E Q → Беннет Q E → Арлекино E, заряженная атака (поглощает метку), N5 ×2, N3, Q. Долг жизни после каждого удара Маски, снижение сопротивления от Шеврёз, перегрузки и поле Беннета взяты из примера gcsim; сумма совпадает с gcsim до 0,1%. Снаряжение из гайдов KQM (первое оружие и сет каждого персонажа, сабстаты KQMS); с ним свежий прогон gcsim совпадает до 3%. Снаряжение можно менять, ротация сохранится.',
    },
    ...fromGcsim(TIMELINES.arle, 'arle'),
  },
  {
    id: 'alhaitham-hyperbloom',
    kinds: ['hyperbloom', 'spread'],
    source: { kind: 'gcsim', name: 'KQM gcsim DB' },
    name: { en: 'Alhaitham / Nahida / Xingqiu / Kuki Shinobu (gcsim timeline)', ru: 'Аль-Хайтам / Нахида / Син Цю / Куки Синобу (таймлайн gcsim)' },
    description: {
      en: 'Xingqiu E, dash, Q, N1 → Nahida E N1 → Alhaitham Q with no mirrors (3 come 2s later) → Kuki N1 E → Alhaitham N3D ×2, N1 E, N3D, N3C, N3D ×3, N3 C. The rotation of the KQM gcsim database for this team, 22s, in the order of KQM’s Alhaitham hyperbloom guide. Hyperbloom, Spread, Dendro Resonance EM and Alhaitham’s mirrors follow a gcsim sample; the total matches gcsim within 1%. Gear from the KQM guides (each character’s first weapon and set, KQMS substats), Xingqiu and Kuki at C6. Change the gear freely, the rotation stays.',
      ru: 'Син Цю E, рывок, Q, N1 → Нахида E N1 → Аль-Хайтам Q без зеркал (3 зеркала через 2 с) → Куки N1 E → Аль-Хайтам N3D ×2, N1 E, N3D, N3C, N3D ×3, N3 C. Ротация из базы gcsim KQM для этого отряда, 22 с, в порядке гайда KQM по гипербутонизации Аль-Хайтама. Гипербутонизация, разрастания, МС от дендро-резонанса и зеркала Аль-Хайтама взяты из примера gcsim; сумма совпадает с gcsim до 1%. Снаряжение из гайдов KQM (первое оружие и сет каждого персонажа, сабстаты KQMS), Син Цю и Куки C6. Снаряжение можно менять, ротация сохранится.',
    },
    ...fromGcsim(TIMELINES.haitham, 'haitham'),
  },
  {
    id: 'ayaka-freeze',
    kinds: ['freeze'],
    source: { kind: 'kqm', url: 'https://keqingmains.com/q/ayaka-quickguide/#Freeze' },
    name: { en: 'Kamisato Ayaka / Shenhe / Kazuha / Kokomi (gcsim timeline)', ru: 'Камисато Аяка / Шэнь Хэ / Кадзуха / Кокоми (таймлайн gcsim)' },
    description: {
      en: 'Kokomi E → Shenhe E Q → Kazuha E, plunge, Q → Ayaka sprint, E, Q, N2 C ×2. Quills, Cryo Resonance, Kazuha’s absorbed element and A4, Shenhe’s buffs and gcsim’s snapshots follow a gcsim sample; the total matches gcsim within 0.1%. Gear from the KQM guides (each character’s first weapon and set, KQMS substats); with it a fresh gcsim run matches within 3%. Change the gear freely, the rotation stays.',
      ru: 'Кокоми E → Шэнь Хэ E Q → Кадзуха E, удар в падении, Q → Аяка спринт, E, Q, N2 C ×2. Перья, крио-резонанс, поглощённый элемент и A4 Кадзухи, баффы Шэнь Хэ и снапшоты gcsim взяты из примера gcsim; сумма совпадает с gcsim до 0,1%. Снаряжение из гайдов KQM (первое оружие и сет каждого персонажа, сабстаты KQMS); с ним свежий прогон gcsim совпадает до 3%. Снаряжение можно менять, ротация сохранится.',
    },
    ...fromGcsim(TIMELINES.ayaka, 'ayaka'),
  },
  {
    id: 'nahida-hyperbloom',
    kinds: ['hyperbloom'],
    source: { kind: 'kqm', url: 'https://keqingmains.com/q/nahida-quickguide/#Hyperbloom_Quickbloom' },
    name: { en: 'Nahida / Xingqiu / Yelan / Kuki Shinobu (gcsim timeline)', ru: 'Нахида / Син Цю / Е Лань / Куки Синобу (таймлайн gcsim)' },
    description: {
      en: 'Nahida E Q → Xingqiu E Q → Yelan E Q → Kuki E → Nahida N4 ×3. Hyperbloom and Electro-Charged with who triggers them and who is on field, Nahida’s A1 and Yelan’s A4 follow a gcsim sample; the total matches gcsim within 0.5%. Gear from the KQM guides (each character’s first weapon and set, KQMS substats); with it a fresh gcsim run matches within 3%. Change the gear freely, the rotation stays.',
      ru: 'Нахида E Q → Син Цю E Q → Е Лань E Q → Куки E → Нахида N4 ×3. Вегетация и Заряжен (кто запускает и кто на поле), A1 Нахиды и A4 Е Лань взяты из примера gcsim; сумма совпадает с gcsim до 0,5%. Снаряжение из гайдов KQM (первое оружие и сет каждого персонажа, сабстаты KQMS); с ним свежий прогон gcsim совпадает до 3%. Снаряжение можно менять, ротация сохранится.',
    },
    ...fromGcsim(TIMELINES.hyper, 'hyper'),
  },
  {
    id: 'clorinde-aggravate',
    kinds: ['aggravate'],
    source: { kind: 'kqm', url: 'https://keqingmains.com/q/clorinde-quickguide/' },
    name: { en: 'Clorinde / Fischl / Nahida / Kuki Shinobu (gcsim timeline)', ru: 'Клоринда / Фишль / Нахида / Куки Синобу (таймлайн gcsim)' },
    description: {
      en: 'Nahida E Q → Fischl E → Kuki E → Clorinde E, N3 ×3, Q, E, N3 ×2. Aggravate and Spread, Clorinde’s A1 and A4 stacks and Nahida’s A1 follow a gcsim sample; the total matches gcsim within 0.1%. Gear from the KQM guides (each character’s first weapon and set, Kuki Shinobu’s for Quicken, KQMS substats); with it a fresh gcsim run matches within 3%. Change the gear freely, the rotation stays.',
      ru: 'Нахида E Q → Фишль E → Куки E → Клоринда E, N3 ×3, Q, E, N3 ×2. Обострения и разрастания, стаки A1 и A4 Клоринды и A1 Нахиды взяты из примера gcsim; сумма совпадает с gcsim до 0,1%. Снаряжение из гайдов KQM (первое оружие и сет каждого персонажа, у Куки Синобу под Стимуляцию, сабстаты KQMS); с ним свежий прогон gcsim совпадает до 3%. Снаряжение можно менять, ротация сохранится.',
    },
    ...fromGcsim(TIMELINES.clorinde, 'clorinde'),
  },
  {
    id: 'navia-crystallize',
    kinds: ['crystallize', 'vaporize'],
    source: { kind: 'kqm', url: 'https://keqingmains.com/q/navia-quickguide/' },
    name: { en: 'Navia / Xiangling / Bennett / Xingqiu (gcsim timeline)', ru: 'Навия / Сян Лин / Беннет / Син Цю (таймлайн gcsim)' },
    description: {
      en: 'Xingqiu E Q → Bennett Q E → Xiangling Q E → Navia Q, hold E, N3 ×2, hold E. Crystal Shrapnel and pellets hit for each Shardshot, Navia’s A1 window, vaporizes and Bennett’s field follow a gcsim sample; the total matches gcsim within 0.1%. Gear from the KQM guides (each character’s first weapon and set, KQMS substats); with it a fresh gcsim run matches within 3%. Change the gear freely, the rotation stays.',
      ru: 'Син Цю E Q → Беннет Q E → Сян Лин Q E → Навия Q, удержание E, N3 ×2, удержание E. Кристальная шрапнель и попавшие осколки каждого выстрела, окно A1 Навии, реакции Пар и поле Беннета взяты из примера gcsim; сумма совпадает с gcsim до 0,1%. Снаряжение из гайдов KQM (первое оружие и сет каждого персонажа, сабстаты KQMS); с ним свежий прогон gcsim совпадает до 3%. Снаряжение можно менять, ротация сохранится.',
    },
    ...fromGcsim(TIMELINES.navia, 'navia'),
  },
  {
    id: 'lyney-pyro',
    kinds: ['mono'],
    source: { kind: 'kqm', url: 'https://keqingmains.com/q/lyney-quickguide/' },
    name: { en: 'Lyney / Bennett / Kazuha / Xiangling (gcsim timeline)', ru: 'Лини / Беннет / Кадзуха / Сян Лин (таймлайн gcsim)' },
    description: {
      en: 'Bennett Q E → Xiangling Q E → Kazuha E, plunge, Q → Lyney Q, Prop Arrow ×2, E, Prop Arrow ×3. HP-draining Prop Arrows, Prop Surplus stacks, Grin-Malkin Hat snapshots, Kazuha’s Pyro A4 and Bennett’s field follow a gcsim sample; the total matches gcsim within 0.1%. Gear from the KQM guides (each character’s first weapon and set, KQMS substats); with it a fresh gcsim run matches within 3%. Change the gear freely, the rotation stays.',
      ru: 'Беннет Q E → Сян Лин Q E → Кадзуха E, удар в падении, Q → Лини Q, стрела реквизита ×2, E, стрела реквизита ×3. Стрелы, забирающие HP, стаки избытка реквизита, снапшоты шляпы, пиро A4 Кадзухи и поле Беннета взяты из примера gcsim; сумма совпадает с gcsim до 0,1%. Снаряжение из гайдов KQM (первое оружие и сет каждого персонажа, сабстаты KQMS); с ним свежий прогон gcsim совпадает до 3%. Снаряжение можно менять, ротация сохранится.',
    },
    ...fromGcsim(TIMELINES.lyney, 'lyney'),
  },
  {
    id: 'wanderer-faruzan',
    kinds: ['hypercarry'],
    source: { kind: 'kqm', url: 'https://keqingmains.com/q/wanderer-quickguide/#Hypercarry' },
    name: { en: 'Wanderer / Faruzan / Bennett / Furina (gcsim timeline)', ru: 'Странник / Фарузан / Беннет / Фурина (таймлайн gcsim)' },
    description: {
      en: 'Furina E Q → Bennett Q E → Faruzan E, aimed shot, Q → Wanderer E, N3 ×3, Q. Faruzan’s shred, Benefit and Hurricane Guard per hit, Wanderer’s Pyro absorption, Fanfare, HP and Bennett’s field follow a gcsim sample; the total matches gcsim within 0.1%. Gear from the KQM guides (each character’s first weapon and set, KQMS substats); with it a fresh gcsim run matches within 3%. Change the gear freely, the rotation stays.',
      ru: 'Фурина E Q → Беннет Q E → Фарузан E, прицельный выстрел, Q → Странник E, N3 ×3, Q. Снижение сопротивления, благословение и защита урагана Фарузан по каждому удару, поглощённое пиро у Странника, фанфары, HP и поле Беннета взяты из примера gcsim; сумма совпадает с gcsim до 0,1%. Снаряжение из гайдов KQM (первое оружие и сет каждого персонажа, сабстаты KQMS); с ним свежий прогон gcsim совпадает до 3%. Снаряжение можно менять, ротация сохранится.',
    },
    ...fromGcsim(TIMELINES.wanderer, 'wanderer'),
  },
  {
    id: 'ganyu-melt',
    kinds: ['melt'],
    source: { kind: 'kqm', url: 'https://keqingmains.com/q/xiangling-quickguide/#Reverse_Melt' },
    name: { en: 'Ganyu / Bennett / Xiangling / Zhongli (gcsim timeline)', ru: 'Гань Юй / Беннет / Сян Лин / Чжун Ли (таймлайн gcsim)' },
    description: {
      en: 'Zhongli hold E → Bennett Q E → Xiangling Q E → Ganyu E Q, Frostflake Arrow ×4. Melts, Ganyu’s A1 and A4, Zhongli’s shred, Bennett’s field and gcsim’s snapshots follow a gcsim sample; the total matches gcsim within 0.1%. Gear from the KQM guides (each character’s first weapon and set, Ganyu’s for Melt, KQMS substats); with it a fresh gcsim run matches within 3%. Change the gear freely, the rotation stays.',
      ru: 'Чжун Ли удержание E → Беннет Q E → Сян Лин Q E → Гань Юй E Q, ледяная стрела ×4. Таяния, A1 и A4 Гань Юй, снижение сопротивления от Чжун Ли, поле Беннета и снапшоты gcsim взяты из примера gcsim; сумма совпадает с gcsim до 0,1%. Снаряжение из гайдов KQM (первое оружие и сет каждого персонажа, у Гань Юй под таяние, сабстаты KQMS); с ним свежий прогон gcsim совпадает до 3%. Снаряжение можно менять, ротация сохранится.',
    },
    ...fromGcsim(TIMELINES.ganyu, 'ganyu'),
  },
  {
    id: 'eula-physical',
    kinds: ['physical'],
    source: { kind: 'kqm', url: 'https://keqingmains.com/q/eula-quickguide/#Example_Teams' },
    name: { en: 'Eula / Raiden Shogun / Rosaria / Zhongli (gcsim timeline)', ru: 'Эола / Райдэн / Розария / Чжун Ли (таймлайн gcsim)' },
    description: {
      en: 'Zhongli hold E → Raiden E → Rosaria E Q → Eula E Q, N4, hold E, N4 ×2. Lightfall Sword and Grimheart stacks, Superconduct and Icewhirl shreds, Rosaria’s CRIT share, Raiden’s Eye and gcsim’s snapshots follow a gcsim sample; the total matches gcsim within 0.5%. Gear from the KQM guides (each character’s first weapon and set, Rosaria’s for a support, KQMS substats); with it a fresh gcsim run matches within 3%. Change the gear freely, the rotation stays.',
      ru: 'Чжун Ли удержание E → Райдэн E → Розария E Q → Эола E Q, N4, удержание E, N4 ×2. Стаки светового меча и мрачного сердца, снижение сопротивления от сверхпроводника и клейма, крит Розарии отряду, Око Райдэн и снапшоты gcsim взяты из примера gcsim; сумма совпадает с gcsim до 0,5%. Снаряжение из гайдов KQM (первое оружие и сет каждого персонажа, у Розарии под поддержку, сабстаты KQMS); с ним свежий прогон gcsim совпадает до 3%. Снаряжение можно менять, ротация сохранится.',
    },
    ...fromGcsim(TIMELINES.eula, 'eula'),
  },
  {
    id: 'yoimiya-yunjin',
    kinds: ['vaporize'],
    source: { kind: 'kqm', url: 'https://keqingmains.com/q/yoimiya-quickguide/#Vaporize' },
    name: { en: 'Yoimiya / Yun Jin / Zhongli / Yelan (gcsim timeline)', ru: 'Ёимия / Юнь Цзинь / Чжун Ли / Е Лань (таймлайн gcsim)' },
    description: {
      en: 'Zhongli hold E → Yelan E Q → Yun Jin E Q → Yoimiya E, N5 ×3, Q. Vaporizes, Yun Jin’s flat bonus, Yoimiya’s A1 stacks, Yelan’s A4, Zhongli’s shred and Geo Resonance follow a gcsim sample; the total matches gcsim within 0.5%. Gear from the KQM guides (each character’s first weapon and set, KQMS substats); with it a fresh gcsim run matches within 3%. Change the gear freely, the rotation stays.',
      ru: 'Чжун Ли удержание E → Е Лань E Q → Юнь Цзинь E Q → Ёимия E, N5 ×3, Q. Реакции Пар, бонус Юнь Цзинь, стаки A1 Ёимии, A4 Е Лань, снижение сопротивления от Чжун Ли и гео-резонанс взяты из примера gcsim; сумма совпадает с gcsim до 0,5%. Снаряжение из гайдов KQM (первое оружие и сет каждого персонажа, сабстаты KQMS); с ним свежий прогон gcsim совпадает до 3%. Снаряжение можно менять, ротация сохранится.',
    },
    ...fromGcsim(TIMELINES.yoimiya, 'yoimiya'),
  },
  ...TEAM_SPECS.filter((s) => !s.variantOf).flatMap(teamPreset),
]

/** Presets that take a team's place at a member's higher constellation (TeamSpec.variantOf): not in PRESETS (the team
 * picker lists the team once), picked by presetFor from the members' constellations */
export const PRESET_VARIANTS: Preset[] = TEAM_SPECS.filter((s) => s.variantOf).flatMap(teamPreset)

const averages = new Map<string, Conds>()
/**
 * Average of every condition over the preset rotation's events (Max, 2026-11-29: buffs default to their average uptime,
 * as rotation calcs usually do): a toggle becomes the share of hits it was on for (0..1), a stack count its mean.
 */
export function presetAverages(p: Preset): Conds {
  const hit = averages.get(p.id)
  if (hit) return hit
  const out = rotationAverages(p.rotation())
  averages.set(p.id, out)
  return out
}

/** Each condition's average over a rotation, over the hits of the members that ever get it (a buff for Ayaka is not
 * diluted by Kokomi's hits, which never could have it). */
export function rotationAverages(rot: Rotation): Conds {
  const events = rot.events
  const who = (e: RotationEvent) => ('member' in e ? e.member : e.owner)
  const gets = new Map<string, Set<number>>()
  for (const e of events)
    for (const [k, v] of Object.entries(e.conds ?? {}))
      if (v === true || (typeof v === 'number' && v > 0)) (gets.get(k) ?? gets.set(k, new Set()).get(k)!).add(who(e))
  const sum = new Map<string, { v: number; n: number }>()
  for (const e of events) {
    for (const [k, v] of Object.entries(e.conds ?? {})) {
      if (typeof v !== 'boolean' && typeof v !== 'number') continue
      if (gets.has(k) && !gets.get(k)!.has(who(e))) continue
      const a = sum.get(k) ?? { v: 0, n: 0 }
      a.v += typeof v === 'boolean' ? (v ? 1 : 0) : v; a.n++
      sum.set(k, a)
    }
  }
  const out: Conds = {}
  for (const [k, a] of sum) out[k] = a.v / a.n
  return out
}

/** A preset whose members are exactly the team's (any order is not supported: slots matter). Several presets can have
 * the same members (a variant's other rotation): the team's own preset id picks among them, else the first. With the
 * members' constellations, the variant for the highest one a member has reached; `pick`, the rotation the player chose
 * among the preset's own (presetRotations), wins where the team's constellations allow it. */
export function presetFor(keys: string[], id?: string, cons?: number[], pick?: string): Preset | undefined {
  const rots = presetRotations(keys, id, cons)
  if (!rots.length) return undefined
  const ok = rots.filter((r) => r.ok)
  return (pick ? ok.find((r) => r.preset.id === pick)?.preset : undefined) ?? ok[ok.length - 1].preset
}

/** A preset's rotations for the team (Max, 8 Dec 2026: a rotation that changes on its own with a constellation must let
 * the player switch back): the base, then its variants by the constellation they need. `key`/`cons`: the member and
 * constellation a variant needs (the base: none); `ok`: the team's member has it. Without constellations only the base
 * counts as reached. */
export function presetRotations(keys: string[], id?: string, cons?: number[]): { preset: Preset; key?: string; cons: number; ok: boolean }[] {
  const fits = (p: Preset) => p.members.length === keys.length && p.members.every((k, i) => k === keys[i])
  const own = id ? PRESETS.find((p) => p.id === id) : undefined
  const base = own && fits(own) ? own : PRESETS.find(fits)
  if (!base) return []
  const vars = PRESET_VARIANTS.filter((v) => v.variantOf!.of === base.id && fits(v)).sort((a, b) => a.variantOf!.cons - b.variantOf!.cons)
  return [
    { preset: base, cons: 0, ok: true },
    ...vars.map((v) => ({ preset: v, key: v.variantOf!.key, cons: v.variantOf!.cons, ok: !!cons && (cons[keys.indexOf(v.variantOf!.key)] ?? 0) >= v.variantOf!.cons })),
  ]
}
