// Presets added from 8 Dec 2026 (Max: «найти всякие ротации и пати под разных персонажей»): one entry per team, each
// a gcsim run of its script with the gear of its source (fixtures/team-<id>.json, written by GEN_TEAMS in
// teamsGen.test.ts: the looped script's second pass), read by this engine through the per-character mapping
// (core/gcsim/charSpecs.ts) as the Vesna preset is. teams.test.ts checks every one against its gcsim run.
// Members: the team's carry first; level 90, talents 10/10/10 as the other presets; gear from the character's KQM
// quick guide (withRecGear: first weapon R1 at 5★ / R5 below, first set, main stats, KQMS substats), or the guide's
// gear for the role the character has in this team.
import type { Conds, MemberInput, TeamCtx, Text } from '../engine/types'
import { GENERIC_REC, recFor, withGear, withRecGear, type Rec } from '../recs'
import type { PresetSource, TeamKind } from './kinds'

type Role = Parameters<typeof withRecGear>[1]

export interface TeamSpec {
  id: string
  name: Text
  description: Text
  kinds: TeamKind[]
  source: PresetSource
  members: () => MemberInput[]
  /** the gcsim action script of one pass (two where the source alternates Bursts: `rotations`) */
  script: string
  rotations?: number
  conds?: Conds
  /** a nuke: the script once from the fight's start (full Energy), up to its last hit (Fixture.once) */
  once?: true
  /** this team's rotation for a member at a higher constellation, where it changes what the member does (Max, 8 Dec
   * 2026: Mualani's C2 makes room for a fourth Surging Bite): the calculator takes it in place of the preset `of` while
   * the member `key` is at constellation `cons` or above; not listed in the team picker of its own */
  variantOf?: { of: string; key: string; cons: number }
}

/** a member with its guide's gear (or the gear of its role here) */
export function mem(key: string, constellation = 0, role?: Role): MemberInput {
  return withRecGear({
    key, level: 90, constellation, talents: { auto: 10, skill: 10, burst: 10 },
    weapon: { key: 'DullBlade', level: 90, refinement: 1 },
    artifacts: { sets: {}, sands: 'atk_', goblet: 'atk_', circlet: 'critRate_', liquid: {} },
  }, role)
}

/** a member KQM has no guide on, with the gear given here (Mitya: our picks, as the calculator gives him) */
export function memGear(key: string, constellation: number, gear: Pick<Rec, 'weapons' | 'sets' | 'mains' | 'liquid'>): MemberInput {
  return withGear({ ...mem(key, constellation) }, gear)
}

export const teamOf = (s: TeamSpec): TeamCtx => ({ members: s.members(), active: 0, conds: s.conds ?? {}, enemy: { level: 100, res: 0.1 } })

const KQM = 'https://keqingmains.com/q/'

export const TEAM_SPECS: TeamSpec[] = [
  {
    id: 'flins-lunar-charged',
    name: { en: 'Flins / Columbina / Sucrose / Ineffa', ru: 'Флинс / Коломбина / Сахароза / Инеффа' },
    description: {
      en: 'Ineffa E Q → Columbina E → Sucrose Q N1 → Flins E N1 E sQ 2[N4D] N2 E sQ N4D N5, then Ineffa E → Columbina Q E → Sucrose E D N1 → the same combo. Two passes: Ineffa’s and Columbina’s Bursts alternate. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.1%.',
      ru: 'Инеффа E Q → Коломбина E → Сахароза Q N1 → Флинс E N1 E sQ 2[N4D] N2 E sQ N4D N5, затем Инеффа E → Коломбина Q E → Сахароза E D N1 → то же комбо. Два прохода: взрывы стихии Инеффы и Коломбины чередуются. Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,1%.',
    },
    kinds: ['lunarcharged'],
    source: { kind: 'kqm', url: `${KQM}flins-quickguide/#Lunar-Charged-2` },
    // (Ineffa last: gcsim gives Fractured Halo's Lunar-Charged bonus only to the members up to its holder's slot)
    members: () => [mem('Flins'), mem('Columbina'), mem('Sucrose'), mem('Ineffa')],
    script: 'ineffa skill, burst; columbina skill; sucrose burst, attack; flins skill, attack, skill, burst, attack:4, dash, attack:4, dash, attack:2, skill, burst, attack:4, dash, attack:5; ineffa skill; columbina burst, skill; sucrose skill, dash, attack; flins skill, attack, skill, burst, attack:4, dash, attack:4, dash, attack:2, skill, burst, attack:4, dash, attack:5',
    rotations: 2,
  },
  {
    id: 'mavuika-dash-spam',
    name: { en: 'Mavuika / Citlali / Xilonen / Bennett: dash-cancel spam', ru: 'Мавуика / Ситлали / Шилонен / Беннет: спам рывков' },
    description: {
      en: 'Mavuika E → Xilonen E N2 → Bennett E Q → Citlali E Q N1 → Mavuika Q, Flamestrider Charged Attack cut by a dash, then [Charged spin, final hit, dash] ×6, Charged spin, final hit. Rhododo2’s Melt combo for one Cryo support: each dash cuts the spin short and starts the next. Hits, Melts and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.1%.',
      ru: 'Мавуика E → Шилонен E N2 → Беннет E Q → Ситлали E Q N1 → Мавуика Q, заряженная огнехода с отменой рывком, затем [заряженная, завершающий удар, рывок] ×6, заряженная, завершающий удар. Комбо Rhododo2 для Таяния с одним крио-персонажем: каждый рывок обрывает вращение и сразу начинает следующее. Удары, таяние и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,1%.',
    },
    kinds: ['melt'],
    source: { kind: 'creator', name: 'Rhododo2', url: 'https://www.youtube.com/watch?v=86fwxdNynBQ' },
    members: () => [mem('Mavuika'), mem('Citlali'), mem('Xilonen'), mem('Bennett')],
    script: 'mavuika skill; xilonen skill, attack:2; bennett skill, burst; citlali skill, burst, attack; mavuika burst, charge, dash[charge_cancel=1], (charge, charge[final=1], dash[charge_cancel=1]) x6, charge, charge[final=1]',
  },
  {
    id: 'xiao-plunge',
    name: { en: 'Xiao / Faruzan / Xianyun / Furina', ru: 'Сяо / Фарузан / Сянь Юнь / Фурина' },
    description: {
      en: 'Furina E D Q → Xianyun E P Q → Faruzan E Q, aimed shot → Xiao E E Q, [jump, plunge] ×12. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.1%.',
      ru: 'Фурина E, рывок, Q → Сянь Юнь E, удар в падении, Q → Фарузан E Q, прицельный выстрел → Сяо E E Q, [прыжок, удар в падении] ×12. Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,1%.',
    },
    kinds: ['plunge', 'hypercarry'],
    source: { kind: 'kqm', url: `${KQM}xiao-quickguide/#Example_Teams` },
    members: () => [mem('Xiao'), mem('Faruzan'), mem('Xianyun'), mem('Furina')],
    script: 'furina skill, dash, burst; xianyun skill, high_plunge, burst; faruzan skill, burst, aim; xiao skill, skill, burst, (jump, high_plunge) x12',
  },
  {
    id: 'ayato-mono-hydro',
    name: { en: 'Kamisato Ayato / Furina / Yelan / Xilonen', ru: 'Камисато Аято / Фурина / Е Лань / Шилонен' },
    description: {
      en: 'Xilonen Q → Furina E D Q → Yelan Q N1 E N1 → Xilonen E N2 → Ayato E N15 Q → Xilonen N1 E N2 → Yelan N1 E N1 → Ayato E N15. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.1%.',
      ru: 'Шилонен Q → Фурина E, рывок, Q → Е Лань Q N1 E N1 → Шилонен E N2 → Аято E N15 Q → Шилонен N1 E N2 → Е Лань N1 E N1 → Аято E N15. Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,1%.',
    },
    kinds: ['mono', 'hypercarry'],
    source: { kind: 'kqm', url: `${KQM}ayato-quickguide/#Mono_Hydro_Hypercarry` },
    members: () => [mem('KamisatoAyato'), mem('Furina'), mem('Yelan'), mem('Xilonen')],
    script: 'xilonen burst; furina skill, dash, burst; yelan burst, attack, skill, attack; xilonen skill, attack:2; ayato skill, attack:15, burst; xilonen attack, skill, attack:2; yelan attack, skill, attack; ayato skill, attack:15',
  },
  {
    id: 'gaming-melt',
    name: { en: 'Gaming / Citlali / Bennett / Sucrose', ru: 'Ка Мин / Ситлали / Беннет / Сахароза' },
    description: {
      en: 'Bennett E Q → Sucrose E → Citlali E Q → Gaming Q, [E P] ×6. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.1%.',
      ru: 'Беннет E Q → Сахароза E → Ситлали E Q → Ка Мин Q, [E, удар в падении] ×6. Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,1%.',
    },
    kinds: ['melt', 'plunge'],
    source: { kind: 'kqm', url: `${KQM}gaming-quickguide/#Melt` },
    members: () => [mem('Gaming'), mem('Citlali'), mem('Bennett'), mem('Sucrose')],
    script: 'bennett skill, burst; sucrose skill; citlali skill, burst; gaming burst, (skill, high_plunge) x6',
  },
  {
    id: 'mualani-vaporize',
    name: { en: 'Mualani / Mavuika / Xilonen / Sucrose', ru: 'Муалани / Мавуика / Шилонен / Сахароза' },
    description: {
      en: 'Mualani N1 → Xilonen E N2 → Sucrose E → Mavuika E Q → Mualani E, [surf 100 frames, N1] ×3, Q. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.1%.',
      ru: 'Муалани N1 → Шилонен E N2 → Сахароза E → Мавуика E Q → Муалани E, [скольжение 100 кадров, N1] ×3, Q. Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,1%.',
    },
    kinds: ['vaporize'],
    source: { kind: 'kqm', url: `${KQM}mualani-quickguide/#Forward_Vaporize` },
    members: () => [mem('Mualani'), mem('Mavuika'), mem('Xilonen'), mem('Sucrose')],
    script: 'mualani attack; xilonen skill, attack:2; sucrose skill; mavuika skill, burst; mualani skill, walk[f=100], attack, walk[f=100], attack, walk[f=100], attack, burst',
  },
  // C2: she enters the Blessing with 2 Wave Momentum stacks and gains 1 per Puffer, so one collision makes the first
  // Surging Bite and two the next two (a Puffer each); KQM: one more Surging Bite per Skill, 4[3-stacked bite] in single
  // target at C2. Each surf as long as its collisions take (gcsim: one per 0.7 s on an enemy) with the C0 preset's slack
  {
    id: 'mualani-vaporize-c2',
    variantOf: { of: 'mualani-vaporize', key: 'Mualani', cons: 2 },
    name: { en: 'Mualani / Mavuika / Xilonen / Sucrose', ru: 'Муалани / Мавуика / Шилонен / Сахароза' },
    description: {
      en: 'Mualani at C2+: N1 → Xilonen E N2 → Sucrose E → Mavuika E Q → Mualani E, surf 10 frames, N1, [surf 60 frames, N1] ×2, surf 100 frames, N1, Q. Her C2 stacks fit a fourth Sharky’s Surging Bite into one Blessing (KQM: 4[3-stacked bite]). Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.1%.',
      ru: 'Муалани C2+: N1 → Шилонен E N2 → Сахароза E → Мавуика E Q → Муалани E, скольжение 10 кадров, N1, [скольжение 60 кадров, N1] ×2, скольжение 100 кадров, N1, Q. Стаки от C2 позволяют уложить в одно Благословение четвёртый мощный укус акулы (KQM: 4[3-stacked bite]). Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,1%.',
    },
    kinds: ['vaporize'],
    source: { kind: 'kqm', url: `${KQM}mualani-quickguide/#Forward_Vaporize` },
    members: () => [mem('Mualani', 2), mem('Mavuika'), mem('Xilonen'), mem('Sucrose')],
    script: 'mualani attack; xilonen skill, attack:2; sucrose skill; mavuika skill, burst; mualani skill, walk[f=10], attack, walk[f=60], attack, walk[f=60], attack, walk[f=100], attack, burst',
  },
  {
    id: 'nefer-lunar-bloom',
    name: { en: 'Nefer / Lauma / Columbina / Nahida', ru: 'Нефер / Лаума / Коломбина / Нахида' },
    description: {
      en: 'Columbina E Q → Nahida E Q → Lauma hold E, Q → Nefer E, [C D] ×3, E, [C D] ×3, Q. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.1%.',
      ru: 'Коломбина E Q → Нахида E Q → Лаума E (удержание), Q → Нефер E, [C, рывок] ×3, E, [C, рывок] ×3, Q. Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,1%.',
    },
    kinds: ['lunarbloom'],
    source: { kind: 'kqm', url: `${KQM}lauma-quickguide/#Lunar-Bloom` },
    members: () => [mem('Nefer'), mem('Lauma'), mem('Columbina'), mem('Nahida')],
    script: 'columbina skill, burst; nahida skill, burst; lauma skill[hold=1], burst; nefer skill, charge, dash, charge, dash, charge, dash, skill, charge, dash, charge, dash, charge, dash, burst',
  },
  {
    id: 'neuvillette-lunar-charged',
    name: { en: 'Neuvillette / Columbina / Kaedehara Kazuha / Ineffa', ru: 'Нёвиллет / Коломбина / Каэдэхара Кадзуха / Инеффа' },
    description: {
      en: 'Neuvillette E → Columbina Q E → Ineffa E → Kazuha E P Q → Neuvillette C Q E C → Ineffa Q → Kazuha E P → Neuvillette C ×2. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.1%.',
      ru: 'Нёвиллет E → Коломбина Q E → Инеффа E → Кадзуха E с падением, Q → Нёвиллет C Q E C → Инеффа Q → Кадзуха E с падением → Нёвиллет C ×2. Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,1%.',
    },
    kinds: ['lunarcharged'],
    source: { kind: 'kqm', url: `${KQM}columbina-quickguide/#Lunar-Charged` },
    members: () => [mem('Neuvillette'), mem('Columbina'), mem('KaedeharaKazuha'), mem('Ineffa')],
    script: 'neuvillette skill; columbina burst, skill; ineffa skill; kazuha skill, high_plunge, burst; neuvillette charge, burst, skill, charge; ineffa burst; kazuha skill, high_plunge; neuvillette charge, charge',
  },
  {
    id: 'raiden-yae-sara',
    name: { en: 'Raiden Shogun / Yae Miko / Kujou Sara / Xilonen', ru: 'Райдэн / Яэ Мико / Кудзё Сара / Шилонен' },
    description: {
      en: 'Xilonen E Q N2 → Yae E ×3 → Sara E N1 Q → Yae Q, E ×3 → Xilonen E N2 → Sara aimed shot → Raiden Q, (N3 C) ×3, N2 C, E. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.1%.',
      ru: 'Шилонен E Q N2 → Яэ E ×3 → Сара E N1 Q → Яэ Q, E ×3 → Шилонен E N2 → Сара прицельный выстрел → Райдэн Q, (N3 C) ×3, N2 C, E. Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,1%.',
    },
    kinds: ['mono', 'hypercarry'],
    source: { kind: 'kqm', url: `${KQM}raiden-quickguide/#Teams` },
    members: () => [mem('RaidenShogun'), mem('YaeMiko'), mem('KujouSara'), mem('Xilonen')],
    script: 'xilonen skill, burst, attack:2; yae skill, skill, skill; sara skill, attack, burst; yae burst, skill, skill, skill; xilonen skill, attack:2; sara aim; raiden burst, (attack:3, charge) x3, attack:2, charge, skill',
  },
  {
    id: 'keqing-aggravate',
    name: { en: 'Keqing / Fischl / Nahida / Xilonen', ru: 'Кэ Цин / Фишль / Нахида / Шилонен' },
    description: {
      en: 'Xilonen E N2 → Nahida E Q → Fischl E → Keqing E Q E N1 C N1 E (N1 C) ×3 N1 → Xilonen E N2 → Fischl Q → Keqing, the same combo. Fischl’s Skill and Burst alternate. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.1%.',
      ru: 'Шилонен E N2 → Нахида E Q → Фишль E → Кэ Цин E Q E N1 C N1 E (N1 C) ×3 N1 → Шилонен E N2 → Фишль Q → Кэ Цин, то же комбо. Навык и взрыв стихии Фишль чередуются. Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,1%.',
    },
    kinds: ['aggravate'],
    source: { kind: 'kqm', url: `${KQM}keqing-quickguide/#Aggravate` },
    members: () => [mem('Keqing'), mem('Fischl'), mem('Nahida'), mem('Xilonen')],
    script: 'xilonen skill, attack:2; nahida skill, burst; fischl skill; keqing skill, burst, skill, attack, charge, attack, skill, (attack, charge) x3, attack; xilonen skill, attack:2; fischl burst; keqing skill, burst, skill, attack, charge, attack, skill, (attack, charge) x3, attack',
  },
  {
    id: 'wriothesley-stellar-conduct',
    name: { en: 'Wriothesley / Odette / Yae Miko / Escoffier', ru: 'Ризли / Одетта / Яэ Мико / Эскофье' },
    description: {
      en: 'Odette E E → Yae E ×3 → Escoffier E → Wriothesley E, (N5 C D) ×3, N2. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.1%.',
      ru: 'Одетта E E → Яэ E E E → Митя E с удержанием → Валерий Q E, залп в упор → Митя градиентная детонация, Q, градиентная детонация. Навык с удержанием оставляет перегруженное ядро, и пока на поле остальные, реакции Звёздного проводника копят градиентные маяки, которые заряженная атака потом выпускает. Удары и баффы взяты из прогона gcsim (Митя: Звёздный указ, Застывшее в тени разочарование, МС/МС/шанс крит. попадания; Валерий: Кромсатель пиков, Сердце горна, сила атаки во всех трёх; остальные из гайдов KQM); сумма совпадает с ним до 0,1%.',
    },
    kinds: ['stellarconduct', 'hypercarry'],
    source: { kind: 'kqm', url: `${KQM}wriothesley-quickguide/#Example_Teams` },
    members: () => [mem('Wriothesley'), mem('Odette'), mem('YaeMiko'), mem('Escoffier')],
    script: 'odette skill, skill; yae skill, skill, skill; escoffier skill; wriothesley skill, (attack:5, charge, dash) x3, attack:2',
  },
  {
    id: 'sandrone-stellar-conduct',
    name: { en: 'Sandrone / Yae Miko / Odette / Qiqi', ru: 'Сандроне / Яэ Мико / Одетта / Ци Ци' },
    description: {
      en: 'Yae E ×3 → Odette E E → Qiqi E → Sandrone C E C E Q C E. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.1%.',
      ru: 'Яэ E ×3 → Одетта E E → Ци Ци E → Сандроне C E C E Q C E. Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,1%.',
    },
    kinds: ['stellarconduct'],
    source: { kind: 'kqm', url: `${KQM}yae-quickguide/#Example_Teams` },
    members: () => [mem('Sandrone'), mem('YaeMiko'), mem('Odette'), mem('Qiqi')],
    script: 'yae skill, skill, skill; odette skill, skill; qiqi skill; sandrone charge, skill, charge, skill, burst, charge, skill',
  },
  {
    id: 'skirk-mona-freeze',
    name: { en: 'Skirk / Vodyanitsa / Escoffier / Mona C4: Burst combo', ru: 'Скирк / Водяница / Эскофье / Мона C4: комбо со взрывом стихии' },
    description: {
      en: 'Vodyanitsa E → Escoffier E N1 → Mona E Q → Skirk E, 2[N2D] N2Q 2[N2D] N5D N2D N2C 2[N2D] N5, N4 while her Skill comes back: the guide’s hardest Seven-Phase Flash combo, its Burst cast inside Mona’s Omen. Mona C4 adds 15% CRIT Rate against the Omen-marked enemy. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.1%.',
      ru: 'Водяница E → Эскофье E N1 → Мона E Q → Скирк E, 2[N2D] N2Q 2[N2D] N5D N2D N2C 2[N2D] N5, N4, пока перезаряжается навык: самое сложное комбо Семифазной вспышки из гайда, взрыв стихии внутри Омена Моны. Мона C4 даёт +15% к шансу крит. попадания по врагу под Оменом. Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,1%.',
    },
    kinds: ['freeze', 'hypercarry'],
    source: { kind: 'kqm', url: `${KQM}skirk-quickguide/#Example_Teams` },
    members: () => [mem('Skirk'), mem('Vodyanitsa'), mem('Escoffier'), mem('Mona', 4)],
    script: 'vodyanitsa skill; escoffier skill, attack; mona skill, burst; skirk skill, (attack:2, dash) x2, attack:2, burst, (attack:2, dash) x2, attack:5, dash, attack:2, dash, attack:2, charge, (attack:2, dash) x2, attack:5, attack:4',
  },
  {
    id: 'skirk-ruin-nuke',
    name: { en: 'Skirk / Vodyanitsa / Escoffier / Mona C4: Havoc: Ruin nuke', ru: 'Скирк / Водяница / Эскофье / Мона C4: нюк Разрушением' },
    description: {
      en: 'Vodyanitsa E → Escoffier E Q → Mona E Q → Skirk Q: Havoc: Ruin from the fight’s start with full Serpent’s Subtlety (the 12 points over 50 add to every slash), inside Mona’s Illusory Bubble, with 3 Death’s Crossing stacks. A nuke: its damage counts from the first action to the last slash, not as the DPS of a looped rotation. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.1%.',
      ru: 'Водяница E → Эскофье E Q → Мона E Q → Скирк Q: Хаос: Разрушение с начала боя с полным Змеиным коварством (12 очков сверх 50 усиливают каждый удар), под Иллюзорным пузырём Моны, с 3 уровнями Переправы смерти. Нюк: урон считается от первого действия до последнего удара, а не как DPS зацикленной ротации. Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,1%.',
    },
    kinds: ['nuke', 'freeze'],
    source: { kind: 'nukvah' },
    members: () => [mem('Skirk'), mem('Vodyanitsa'), mem('Escoffier'), mem('Mona', 4)],
    script: 'vodyanitsa skill; escoffier skill, burst; mona skill, burst; skirk burst',
    once: true,
  },
  {
    // (Max, 8 Dec: Dendro Traveler C6 in place of Collei, a clearly stronger team; Nahida keeps Deepwood, so the
    // Traveler takes the guide's Elemental Mastery set and an EM sword: blooms on a Hydro aura are the Lamp's)
    id: 'nilou-bloom',
    name: { en: 'Nilou / Nahida / Kokomi / Dendro Traveler C6', ru: 'Нилу / Нахида / Кокоми / Дендро ГГ C6' },
    description: {
      en: 'Nilou E N3 → Nahida E Q → Kokomi E → Traveler E Q → Nilou Q → Nahida N3 ×2. The Lea Lotus Lamp takes in Hydro and keeps applying Dendro, at C6 with +12% Dendro and Hydro DMG for the character inside it. Bountiful Cores, who triggers each one, the Bounty’s EM and buffs follow a gcsim run with the KQM guides’ gear (the Traveler: Freedom-Sworn, Gilded Dreams, EM on all three); the total matches it within 0.1%.',
      ru: 'Нилу E N3 → Нахида E Q → Кокоми E → ГГ E Q → Нилу Q → Нахида N3 ×2. Лампа Лотоса Лиа поглощает Гидро и продолжает накладывать Дендро, а на C6 даёт +12% Дендро и Гидро урона персонажу в своём поле. Пышные ядра, кто запускает каждое, МС от дара золотой чаши и баффы взяты из прогона gcsim с экипировкой из гайдов KQM (у ГГ: Клятва свободы, Позолоченные сны, МС во всех трёх); сумма совпадает с ним до 0,1%.',
    },
    kinds: ['bloom'],
    source: { kind: 'nukvah' },
    members: () => [mem('Nilou'), mem('Nahida'), mem('SangonomiyaKokomi'),
      mem('TravelerDendro', 6, { weapons: ['FreedomSworn'], sets: ['GildedDreams'], mains: { sands: 'eleMas', goblet: 'eleMas', circlet: 'eleMas' } })],
    script: 'nilou skill, attack:3; nahida skill, burst; kokomi skill; luminedendro skill, burst; nilou burst; nahida attack:3, attack:3',
  },
  {
    // (Max, 8 Dec: «добавь ещё отряд Мити». KQM has no Mitya guide yet: the team is timesaver.gg's, built from the kit
    // texts; their order with Mitya's held Skill before Valeriy, so that Valeriy's Electro builds the Beacons (their
    // «swap through»): 140.2k against 129.7k DPS in gcsim with Mitya waiting out his cooldown. Mitya's gear is our pick
    // (recs.ts OWN_PICKS), Valeriy's Icy Veins')
    id: 'mitya-stellar-conduct',
    name: { en: 'Mitya / Odette / Yae Miko / Valeriy', ru: 'Митя / Одетта / Яэ Мико / Валерий' },
    description: {
      en: 'Odette E E → Yae E E E → Mitya held E → Valeriy Q E, Point-Blank Bombardment → Mitya Gradient Detonation, Q, Gradient Detonation. The held Skill leaves an Overloaded Core; while the others are on the field Stellar-Conduct reactions build his Gradient Beacons, which the Charged Attack then fires. Hits and buffs follow a gcsim run (Mitya: Starsealed Edict, Disenchantment in Deep Shadow, EM/EM/CRIT Rate; Valeriy: Summit Shaper, Heart of the Furnace, ATK% on all three; the others from the KQM guides); the total matches it within 0.1%.',
      ru: 'Одетта E E → Яэ E E E → Митя E с удержанием → Валерий Q E, мортира → Митя градиентный подрыв, Q, градиентный подрыв. Навык с удержанием оставляет перегруженное ядро обнаружения; пока на поле остальные, реакции звёздного проводника копят градиентные маяки, которые заряженная атака потом выпускает. Удары и баффы взяты из прогона gcsim (Митя: Звёздная печать, Разочарование в глубокой тени, МС/МС/шанс крит. попадания; Валерий: Скалолом, Сердце горнила, сила атаки во всех трёх; остальные из гайдов KQM); сумма совпадает с ним до 0,1%.',
    },
    kinds: ['stellarconduct'],
    source: { kind: 'community', name: 'timesaver.gg', url: 'https://timesaver.gg/blog/genshin-mitya-team' },
    members: () => [memGear('Mitya', 0, recFor('Mitya')), mem('Odette'), mem('YaeMiko'),
      memGear('Valeriy', 0, { ...GENERIC_REC, weapons: ['SummitShaper'], sets: ['HeartOfTheFurnace'], mains: { sands: 'atk_', goblet: 'atk_', circlet: 'atk_' } })],
    script: 'odette skill, skill; yae skill, skill, skill; mitya skill[hold=1]; valeriy burst, skill, attack; mitya charge, burst, charge',
  },
  {
    // (Max, 8 Dec: teams whose constellations change how they are played, as movement checks for the engine. KQM's
    // Xiao guide: with Faruzan C6 her Skill and aimed shot drop out, her Burst alone keeps Pressurized Collapse going)
    id: 'xiao-faruzan-c6',
    name: { en: 'Xiao / Faruzan C6 / Xianyun / Furina', ru: 'Сяо / Фарузан C6 / Сянь Юнь / Фурина' },
    description: {
      en: 'Faruzan Q → Furina E D Q → Xianyun E P Q → Xiao E E Q, [jump, plunge] ×12. At C6 Faruzan skips her Skill and aimed shot: her Burst alone gives Xiao the Anemo buffs, and each of his Anemo hits sets off a Pressurized Collapse once every 3 s. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.1%.',
      ru: 'Фарузан Q → Фурина E, рывок, Q → Сянь Юнь E, удар в падении, Q → Сяо E E Q, [прыжок, удар в падении] ×12. На C6 Фарузан обходится без навыка и прицельного выстрела: её взрыв стихии сам даёт Сяо Анемо баффы, а его Анемо удары раз в 3 с вызывают Сжатый коллапс. Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,1%.',
    },
    kinds: ['plunge', 'hypercarry'],
    source: { kind: 'kqm', url: `${KQM}xiao-quickguide/#Example_Teams` },
    members: () => [mem('Xiao'), mem('Faruzan', 6), mem('Xianyun'), mem('Furina')],
    script: 'faruzan burst; furina skill, dash, burst; xianyun skill, high_plunge, burst; xiao skill, skill, burst, (jump, high_plunge) x12',
  },
  {
    // (constellation playstyles, as above. KQM's Lynette guide, C6 Hyperbloom Trigger: after Enigma Thrust her C6 turns
    // her attacks Anemo and she swirls Fischl's Electro into the Dendro Cores; gear is the guide's for that role, Energy
    // Recharge from its solo-Anemo on-field row. In gcsim the Electro Swirl sets off Fischl's A4 strike, which pops the
    // cores a frame before the Swirl's AoE (5 f after it): all 15 Hyperblooms are Fischl's, 31.9k DPS)
    id: 'lynette-c6-hyperbloom',
    name: { en: 'Lynette C6 / Fischl / Xingqiu / Nahida', ru: 'Линнетт C6 / Фишль / Син Цю / Нахида' },
    description: {
      en: 'Nahida Q E N1 → Fischl N1 Q → Xingqiu E D Q N1 → Lynette Q E 2[N3 D N2 D] N2 → Nahida E CA → Fischl N1 E → Lynette E N2 J N3 J N2 D N1 CA. At C6 Enigma Thrust gives Lynette an Anemo infusion for 6 s: her attacks swirl Fischl’s Electro and Xingqiu’s Hydro. KQM counts on the swirled Electro to burst the Dendro Cores as her Hyperbloom; in the gcsim run the Electro Swirl also sets off Oz’s strike (Fischl’s A4), which reaches the cores first, so every Hyperbloom there is Fischl’s. Hits and buffs follow that run (Lynette: Freedom-Sworn, Gilded Dreams, EM on all three; the others from the KQM guides); the total matches it within 0.1%.',
      ru: 'Нахида Q E N1 → Фишль N1 Q → Син Цю E, рывок, Q, N1 → Линнетт Q E 2[N3, рывок, N2, рывок] N2 → Нахида E, заряженная → Фишль N1 E → Линнетт E N2, прыжок, N3, прыжок, N2, рывок, N1, заряженная. На C6 выпад даёт Линнетт анемо наделение на 6 с: её атаки рассеивают Электро Фишль и Гидро Син Цю. KQM рассчитывает, что рассеянное Электро взорвёт ядра Дендро и Вегетация будет её; в прогоне gcsim это же рассеивание запускает удар Оза (A4 Фишль), который успевает к ядрам раньше, и вся Вегетация там засчитывается Фишль. Удары и баффы взяты из этого прогона (Линнетт: Клятва свободы, Позолоченные сны, МС во всех трёх; остальные из гайдов KQM); сумма совпадает с ним до 0,1%.',
    },
    kinds: ['hyperbloom'],
    source: { kind: 'kqm', url: `${KQM}lynette-quickguide/#C6_Hyperbloom_Trigger` },
    members: () => [
      mem('Lynette', 6, {
        weapons: ['FreedomSworn', 'XiphosMoonlight', 'IronSting', 'ToukabouShigure', 'SapwoodBlade', 'FavoniusSword'],
        sets: ['GildedDreams', 'FlowerOfParadiseLost'],
        mains: { sands: 'eleMas', goblet: 'eleMas', circlet: 'eleMas' }, priority: ['enerRech_', 'eleMas'], er: 145,
      }),
      mem('Fischl'), mem('Xingqiu'), mem('Nahida')],
    script: 'nahida burst, skill, attack; fischl attack, burst; xingqiu skill, dash, burst, attack; '
      + 'lynette burst, skill, attack:3, dash, attack:2, dash, attack:3, dash, attack:2, dash, attack:2; '
      + 'nahida skill, charge; fischl attack, skill; lynette skill, attack:2, jump, attack:3, jump, attack:2, dash, attack, charge',
  },
  {
    // (constellation playstyles, as above. KQM's Kaeya guide, Forward Melt Support with C6 Kaeya: Bennett's C6 gives
    // Diluc's plunges Pyro without his Burst, Kaeya's C6 an extra Icicle and Energy back)
    id: 'diluc-kaeya-c6-melt',
    name: { en: 'Diluc / Kaeya C6 / Bennett C6 / Xianyun', ru: 'Дилюк / Кэйа C6 / Беннет C6 / Сянь Юнь' },
    description: {
      en: 'Diluc E E E → Bennett E Q → Xianyun E P Q → Kaeya E Q → Diluc 4[J P] 3[J P D] J P. With C6 Bennett’s field infuses the sword, claymore and polearm users in it with Pyro, so Diluc’s plunges melt Kaeya’s Cryo without his Burst; with C6 Kaeya’s Burst has an extra Icicle and gives back Energy. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.1%.',
      ru: 'Дилюк E E E → Беннет E Q → Сянь Юнь E, удар в падении, Q → Кэйа E Q → Дилюк 4[прыжок, удар в падении] 3[прыжок, удар в падении, рывок], прыжок, удар в падении. На C6 поле Беннета даёт пиро наделение персонажам с мечом, двуручным мечом и копьём, так что удары в падении Дилюка растапливают Крио Кэйи без его взрыва стихии; на C6 у взрыва Кэйи есть лишняя сосулька и он возвращает энергию. Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,1%.',
    },
    kinds: ['plunge', 'melt'],
    source: { kind: 'kqm', url: `${KQM}kaeya-quickguide/#Forward_Melt_Support` },
    members: () => [mem('Diluc'), mem('Kaeya', 6), mem('Bennett', 6), mem('Xianyun')],
    script: 'diluc skill, skill, skill; bennett skill, burst; xianyun skill, high_plunge, burst; kaeya skill, burst; '
      + 'diluc (jump, high_plunge) x4, (jump, high_plunge, dash) x3, jump, high_plunge',
  },
  // Varka (Max, 15 Dec 2026: «несколько разных отрядов Варки и ротации»): one team per PHEC element KQM's Varka guide
  // lists (his Sturm und Drang hits take the party's Pyro > Hydro > Electro > Cryo), plus a double Pyro without the 6.6 supports
  {
    id: 'varka-double-pyro',
    name: { en: 'Varka / Prune / Nicole / Durin', ru: 'Варка / Прюн / Николь / Дурин' },
    description: {
      en: 'Durin E E Q → Prune E Q → Nicole E Q → Varka E 2[N5 sE] N2. Double Anemo + double Pyro: Sturm und Drang hits deal ×2.2 and their elemental half is Pyro. KQM calls it his best double Pyro team. Varka’s basic KQM combo: the special Skill (Four Winds’ Ascension) after each N5; his Burst is left out, as KQM advises. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.2%.',
      ru: 'Дурин E E Q → Прюн E Q → Николь E Q → Варка E 2[N5 sE] N2. Два анемо + два пиро: удары «Бури и натиска» наносят ×2,2, а их стихийная часть становится пиро. По KQM это его лучший отряд с двумя пиро. Базовое комбо Варки по KQM: особый навык (Восхождение четырёх ветров) после каждой N5; взрыв стихии не используется, как советует KQM. Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,2%.',
    },
    kinds: ['swirl'],
    source: { kind: 'kqm', url: `${KQM}varka-quickguide/#Double_Anemo_Double_PyroHydroElectroCryo` },
    members: () => [mem('Varka'), mem('Prune'), mem('Nicole'), mem('Durin')],
    script: 'durin skill, skill, burst; prune skill, burst; nicole skill, burst; varka skill, attack:5, skill, attack:5, skill, attack:2',
  },
  {
    id: 'varka-venti-bennett-durin',
    name: { en: 'Varka / Venti / Bennett / Durin', ru: 'Варка / Венти / Беннет / Дурин' },
    description: {
      en: 'Durin E E Q → Bennett E Q → Venti E Q N2 → Varka E 2[N5 sE] N2 → Venti E N1. Double Pyro without the 6.6 supports: Venti’s Burst groups and swirls, Bennett’s field gives ATK. Varka’s basic KQM combo: the special Skill (Four Winds’ Ascension) after each N5; his Burst is left out, as KQM advises. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.2%.',
      ru: 'Дурин E E Q → Беннет E Q → Венти E Q N2 → Варка E 2[N5 sE] N2 → Венти E N1. Два пиро без поддержки из 6.6: взрыв Венти стягивает врагов и рассеивает, поле Беннета даёт силу атаки. Базовое комбо Варки по KQM: особый навык (Восхождение четырёх ветров) после каждой N5; взрыв стихии не используется, как советует KQM. Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,2%.',
    },
    kinds: ['swirl'],
    source: { kind: 'kqm', url: `${KQM}varka-quickguide/#Double_Anemo_Double_PyroHydroElectroCryo` },
    members: () => [mem('Varka'), mem('Venti'), mem('Bennett'), mem('Durin')],
    script: 'durin skill, skill, burst; bennett skill, burst; venti skill, burst, attack:2; varka skill, attack:5, skill, attack:5, skill, attack:2; venti skill, attack',
  },
  {
    id: 'varka-double-hydro',
    name: { en: 'Varka / Prune / Vodyanitsa / Furina', ru: 'Варка / Прюн / Водяница / Фурина' },
    description: {
      en: 'Furina E D Q → Prune E Q → Vodyanitsa E → Varka E 2[N5 sE] N2. Double Hydro: the elemental half of Sturm und Drang is Hydro, Furina’s Fanfare adds DMG. KQM: one of his best Hydro teams. Varka’s basic KQM combo: the special Skill (Four Winds’ Ascension) after each N5; his Burst is left out, as KQM advises. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.2%.',
      ru: 'Фурина E, рывок, Q → Прюн E Q → Водяница E → Варка E 2[N5 sE] N2. Два гидро: стихийная часть «Бури и натиска» становится гидро, торжество Фурины повышает урон. По KQM один из его лучших гидро-отрядов. Базовое комбо Варки по KQM: особый навык (Восхождение четырёх ветров) после каждой N5; взрыв стихии не используется, как советует KQM. Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,2%.',
    },
    kinds: ['swirl'],
    source: { kind: 'kqm', url: `${KQM}varka-quickguide/#Double_Anemo_Double_PyroHydroElectroCryo` },
    members: () => [mem('Varka'), mem('Prune'), mem('Vodyanitsa'), mem('Furina')],
    script: 'furina skill, dash, burst; prune skill, burst; vodyanitsa skill; varka skill, attack:5, skill, attack:5, skill, attack:2',
  },
  {
    id: 'varka-double-cryo',
    name: { en: 'Varka / Prune / Escoffier / Shenhe', ru: 'Варка / Прюн / Эскофье / Шэнь Хэ' },
    description: {
      en: 'Escoffier Q E → Shenhe hold E → Prune E Q → Varka E 2[N5 sE] N2, then Escoffier E → Shenhe hold E, Q → Prune E Q → the same combo. Two passes: Escoffier’s and Shenhe’s Bursts alternate, as KQM advises. Double Cryo: the elemental half is Cryo, Shenhe’s Icy Quill adds to every Cryo hit and both shred Cryo RES. Varka’s basic KQM combo: the special Skill (Four Winds’ Ascension) after each N5; his Burst is left out, as KQM advises. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.1%.',
      ru: 'Эскофье Q E → Шэнь Хэ E (удержание) → Прюн E Q → Варка E 2[N5 sE] N2, затем Эскофье E → Шэнь Хэ E (удержание), Q → Прюн E Q → то же комбо. Два прохода: взрывы стихии Эскофье и Шэнь Хэ чередуются, как советует KQM. Два крио: стихийная часть становится крио, перо Шэнь Хэ усиливает каждый крио-удар, обе снижают крио-сопротивление. Базовое комбо Варки по KQM: особый навык (Восхождение четырёх ветров) после каждой N5; взрыв стихии не используется, как советует KQM. Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,1%.',
    },
    kinds: ['swirl'],
    source: { kind: 'kqm', url: `${KQM}varka-quickguide/#Double_Anemo_Double_PyroHydroElectroCryo` },
    members: () => [mem('Varka'), mem('Prune'), mem('Escoffier'), mem('Shenhe')],
    script: 'escoffier burst, skill; shenhe skill[hold=1]; prune skill, burst; varka skill, attack:5, skill, attack:5, skill, attack:2; escoffier skill; shenhe skill[hold=1], burst; prune skill, burst; varka skill, attack:5, skill, attack:5, skill, attack:2',
    rotations: 2,
  },
  {
    id: 'varka-double-electro',
    name: { en: 'Varka / Venti / Iansan / Fischl', ru: 'Варка / Венти / Иансан / Фишль' },
    description: {
      en: 'Iansan E C Q → Fischl E → Venti Q E N2 → Varka E 2[N5 sE] N2 → Venti E N1, then Fischl Q → Iansan E C Q → Venti Q E N2 → the same combo → Venti E N1. Two passes: Fischl’s Skill and Burst alternate. Double Electro: KQM keeps it for content that favours Electro, not for general use. Varka’s basic KQM combo: the special Skill (Four Winds’ Ascension) after each N5; his Burst is left out, as KQM advises. Hits and buffs follow a gcsim run with the KQM guides’ gear; the total matches it within 0.4%.',
      ru: 'Иансан E C Q → Фишль E → Венти Q E N2 → Варка E 2[N5 sE] N2 → Венти E N1, затем Фишль Q → Иансан E C Q → Венти Q E N2 → то же комбо → Венти E N1. Два прохода: навык и взрыв стихии Фишль чередуются. Два электро: по KQM это отряд под контент, где выгоден электро-урон, а не на каждый день. Базовое комбо Варки по KQM: особый навык (Восхождение четырёх ветров) после каждой N5; взрыв стихии не используется, как советует KQM. Удары и баффы взяты из прогона gcsim с экипировкой из гайдов KQM; сумма совпадает с ним до 0,4%.',
    },
    kinds: ['swirl'],
    source: { kind: 'kqm', url: `${KQM}varka-quickguide/#Double_Anemo_Double_PyroHydroElectroCryo` },
    members: () => [mem('Varka'), mem('Venti'), mem('Iansan'), mem('Fischl')],
    script: 'iansan skill, charge, burst; fischl skill; venti burst, skill, attack:2; varka skill, attack:5, skill, attack:5, skill, attack:2; venti skill, attack; fischl burst; iansan skill, charge, burst; venti burst, skill, attack:2; varka skill, attack:5, skill, attack:5, skill, attack:2; venti skill, attack',
    rotations: 2,
  },
]
