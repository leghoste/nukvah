// Moves that take another form depending on what came before, and bows' Charged Attack levels. gcsim has one action
// name per move (`skill`, `burst`, `aim` with a hold level) and picks the form from the character's state: Flins's
// Burst after Northland Spearstorm is his short Burst (Thunderous Symphony, 30 Energy, no cooldown), Varesa's after a
// Fiery Passion Plunge is Volcano Kablam, Skirk's in Seven-Phase Flash is Havoc: Extinction, Tartaglia's follows his
// stance, Durin's his last Transmutation. The editor labels every action with the form it takes (the list followed in
// order; timers and cooldowns are not counted here, gcsim's run is what counts) and offers each form as an entry of
// its own that adds what the form needs first (Flins's sQ adds Spearstorm, and Manifest Flame before it if needed).
// Names are the game's (EN and RU talent texts); checked against gcsim cc50429 (internal/characters/*).
import type { GcsimAction } from './config'

export type Txt = { en: string; ru: string }
/** short: the label on the action's chip; name: the move's name in the game (tooltip, menu); for the timing
 * estimate (core/gcsim/estimate.ts): the gcsim frame table the form uses (data/frames.json) and its cooldown (null:
 * none, as Flins's short Burst; a key of its own, as his Spearstorm's 6 s) */
export interface Form {
  short?: Txt; name?: Txt; table?: string; cd?: { key: string; s: number } | null
  /** frames for moves without a table of their own in gcsim (Neuvillette's Judgment runs until it ends: gcsim's runs) */
  frames?: Record<string, number>
  /** frames fewer before these next actions (Varesa's quick Charged Attack after her Skill: gcsim varesa/charge.go) */
  less?: Record<string, number>
  /** its length is decided as the fight goes, for this reason (Vesna's Windborne Sword waiting for a Sword Essence) */
  variable?: Txt
  /** which of the table's entries (gcsim keeps some as lists: Xianyun's leaps 1..3) */
  idx?: number
  /** frames more before any next action (Sigewinne's Burst at C4 lasts longer) */
  extra?: number
}
/** a form with the frame table / cooldown the estimate needs (no label of its own when `form` is undefined) */
const w = (form: Form | undefined, extra: Pick<Form, 'table' | 'cd' | 'frames' | 'less' | 'idx' | 'extra'>): Form => ({ ...form, ...extra })
/** a field state from the Skill or the Burst in which moves use other frame tables of gcsim's (until the character
 * leaves the field; the state's own timer is not followed): Hu Tao's Paramita, Mavuika's Flamestrider... */
function stateRule(from: 'skill' | 'burst', tables: Record<string, string>, toggle = false): Rule {
  return {
    init: () => ({ on: false }),
    step: (s, a) => {
      const b = a.replace(/[:[].*$/, '')
      // (the move again inside the state is the state's own, without the cooldown: Clorinde's Hunter's Vigil dashes)
      if (b === from) { const was = s.on; s.on = toggle ? !s.on : true; return was && tables[b] ? w(undefined, { table: tables[b], ...(toggle ? {} : { cd: null }) }) : undefined }
      if (!s.on) return undefined
      const t = (b === 'charge' && /final=1/.test(a) && tables.chargeFinal) || tables[b]
      return t ? w(undefined, { table: t }) : undefined
    },
    out: (s) => { s.on = false },
  }
}
type St = Record<string, number | boolean>
export interface FormOption { id: string; label: Txt; title?: Txt }
interface Rule {
  init: () => St
  /** the form action `a` takes in state `s` (undefined: the plain move); updates `s` */
  step: (s: St, a: string, cons: number) => Form | undefined
  /** the character left the field */
  out?: (s: St) => void
  /** entries of the add menu: the actions each adds in the current state */
  options?: (FormOption & { add: (s: St, cons: number) => string[] })[]
}

const f = (en: string, ru: string, nameEn: string, nameRu: string): Form => ({ short: { en, ru }, name: { en: nameEn, ru: nameRu } })
const isSkill = (a: string) => a === 'skill' || a.startsWith('skill[')
const isHold = (a: string) => /^skill\[.*hold=[1-9]/.test(a)
const isBurst = (a: string) => a === 'burst' || a.startsWith('burst[')
const isAttack = (a: string) => a === 'attack' || a.startsWith('attack:') || a.startsWith('attack[')

const SQ = { en: 'sQ', ru: 'Q (мини)' }
const F = {
  flinsStorm: f('E: Spearstorm', 'E: Шторм копий', 'Northland Spearstorm', 'Шторм северных копий'),
  flinsSq: f(SQ.en, SQ.ru, 'Thunderous Symphony (short Burst, 30 Energy)', 'Громогласная симфония (малый взрыв стихии, 30 энергии)'),
  varesaSq: f(SQ.en, SQ.ru, 'Guardian Vent: Volcano Kablam (short Burst, 30 Energy)', 'Ослепительное сошествие: Обрушение вулкана (малый взрыв стихии, 30 энергии)'),
  varesaFpQ: f('Q (Fiery Passion)', 'Q (воодушевление)', 'Fiery Passion Flying Kick', 'Удар в полёте Пылающего воодушевления'),
  varesaFpPlunge: f('plunge (Fiery Passion)', 'падение (воодушевление)', 'Fiery Passion Plunge', 'Атака Пылающего воодушевления в падении'),
  skirkExt: f('Q: Extinction', 'Q: Опустошение', 'Havoc: Extinction', 'Хаос: Опустошение'),
  skirkRuin: f('Q: Ruin', 'Q: Разрушение', 'Havoc: Ruin', 'Хаос: Разрушение'),
  tartMelee: f('E: melee', 'E: ближняя', 'Foul Legacy: Raging Tide (Melee Stance)', 'Форма духа: Бушующие волны (ближняя стойка)'),
  tartRanged: f('E: ranged', 'E: дальняя', 'Back to Ranged Stance', 'Возврат в дальнюю стойку'),
  tartMeleeQ: f('Q (melee)', 'Q (ближняя)', 'Melee Stance: Light of Obliteration', 'Ближняя стойка - Свет погибели'),
  tartRangedQ: f('Q (ranged)', 'Q (дальняя)', 'Ranged Stance: Flash of Havoc', 'Дальняя стойка - Вспышка хаоса'),
  varkaWinds: f('sE: Four Winds', 'sE: Четыре ветра', 'Four Winds’ Ascension (special Skill in Sturm und Drang)', 'Восхождение четырёх ветров (особый навык в «Буре и натиске»)'),
  varkaAzure: f('C: Azure Devour', 'C: Лазурное поглощение', 'Azure Devour (special Charged Attack in Sturm und Drang)', 'Лазурное поглощение (особая заряженная атака в «Буре и натиске»)'),
  durinPurityE: f('E: Purity', 'E: чистота', 'Transmutation: Confirmation of Purity', 'Трансмутация: Утверждение чистоты'),
  durinDarkE: f('E: Darkness', 'E: тьма', 'Transmutation: Denial of Darkness (Normal Attack in the Skill window)', 'Трансмутация: Отрицание тьмы (обычная атака в окне навыка)'),
  durinPurityQ: f('Q: Purity', 'Q: чистота', 'Principle of Purity: As the Light Shifts', 'Принцип чистоты: Когда меняется свет'),
  durinDarkQ: f('Q: Darkness', 'Q: тьма', 'Principle of Darkness: As the Stars Smolder', 'Принцип тьмы: Когда тлеют звёзды'),
  tighnariWreath: f('Wreath Arrow', 'стрела-венец', 'Wreath Arrow', 'Стрела-венец'),
  neferPhantasm: f('CA: Phantasm Performance', 'заряж.: Игра химер', 'Phantasm Performance (Charged Attack in Shadow Dance, with Verdant Dew)', 'Игра химер (заряженная атака в Танце теней, при запасе росы)'),
  vodyanitsaSongQ: f('Q (Song of Ages Past)', 'Q (Песнь былых веков)', 'Koda: Sink With Thee in Song of Ages Past (more DMG)', 'Кода: Вместе в пучину в Песни былых веков (больше урона)'),
  vesnaSword: (lv: number) => f(`E: Windborne Lv${lv}`, `E: Меч ветров ${lv} ур.`, `Windborne Sword Lv. ${lv} (a Sword Essence)`, `Меч реющих ветров ${lv} ур. (1 Сущность клинка)`),
  lohenEtch: f('E: Etched Into Bone and Soul', 'E: Врезано в кость', 'Etched Into Bone and Soul (at 100 Joy in Masterstroke)', 'Врезано в кость и сердце (при 100 радости в Мастерском ходе)'),
  linneaCrush: f('E: Million Ton Crush', 'E: Мегатонный молот', 'Lumi Million Ton Crush (the fourth press in a row)', 'Мегатонный молот Луми (четвёртое нажатие подряд)'),
  linneaRecast: (n: number) => f(`E: press ${n}`, `E: нажатие ${n}`, 'Pressed again within 0.6 s: the fourth press in a row is Lumi’s Million Ton Crush', 'Повторное нажатие в пределах 0,6 с: четвёртое подряд даёт Мегатонный молот Луми'),
  kachinaAlone: f('E: Twirly alone', 'E: Турбовихрь сам', 'Turbo Twirly on its own (Independent)', 'Турбовихрь отдельно'),
  kachinaRide: f('E: riding', 'E: верхом', 'Kachina rides Turbo Twirly (Mounted)', 'Качина верхом на Турбовихре'),
  kachinaOff: f('E: dismount', 'E: спешиться', 'Off Turbo Twirly: it goes on alone', 'Слезть с Турбовихря: он продолжает сам'),
  yelanBarb: f('Breakthrough Barb', 'прорывная стрела', 'Breakthrough Barb', 'Прорывная стрела'),
  chascaFire: f('Multitarget Fire', 'огонь по целям', 'Multitarget Fire', 'Огонь по множеству целей'),
  freminetPressure: f('E: Shattering Pressure', 'E: Дробящее давление', 'Shattering Pressure (the Skill again after Upward Thrust, no cooldown)', 'Дробящее давление (навык повторно после подброса, без отката)'),
  dilucSlash: (n: number) => f(`E${n}`, `E${n}`, `Searing Onslaught, slash ${n} of 3 (no cooldown)`, `Огненный натиск, ${n}-й удар из 3 (без отката)`),
  lanyanRings: f('E: rings', 'E: кольца', 'Feathermoon Rings (the Skill again after its hit, no cooldown)', 'Кольца лунного пера (навык повторно после попадания, без отката)'),
  xianyunLeap: (n: number) => f(`E: leap ${n}`, `E: прыжок ${n}`, `Skyladder, leap ${n} of one Cloud Transmogrification (no cooldown)`, `Небесная лестница, ${n}-й прыжок одного Превращения облаков (без отката)`),
  anastasyaTap: f('E: Love', 'E: Любовь', 'Polestar’s Divine Judgment, tap: Blessing of Love (Palestar Crown)', 'Божественный суд Полярной звезды, нажатие: Благословение любви (Венец Бледной звезды)'),
  anastasyaHold: f('E: Honor', 'E: Честь', 'Polestar’s Divine Judgment, hold: Blessing of Honor (Blessed Spear)', 'Божественный суд Полярной звезды, удержание: Благословение чести (Священное копьё)'),
  anastasyaNewWorld: f('Q: New World', 'Q: Новый мир', 'To the New World (Love): she Seals herself on leaving the field', 'За новый мир (Любовь): уходя с поля, она запечатывает себя'),
  anastasyaEvernight: f('Q: Evernight', 'Q: Вечная ночь', 'The Evernight Yields to Dawn (Honor): the other members are Sealed', 'Вечная ночь уступает рассвету (Честь): остальные запечатаны'),
  anastasyaTriumph: f('E: Triumph', 'E: Триумф', 'Palestar Edict: Triumph (after her Seal ends)', 'Указ Бледной звезды: Триумф (после снятия её Печати)'),
  anastasyaDoom: (n: number) => f(`E: Doom ${n}`, `E: Рок ${n}`, `Palestar Edict: Doom, attack ${n} of 3 (after the others’ Seal ends)`, `Указ Бледной звезды: Рок, атака ${n} из 3 (после снятия Печати с остальных)`),
  danicaPurge: f('E: Will to Purge', 'E: Искоренение', 'Will to Purge (full Will to Cleanse, on the field): Maid: Cleaner', 'Стремление искоренять (полное Стремление очищать, на поле): Чистильщица'),
  xianyunWave: (n: number) => f(`Driftcloud Wave (${n})`, `волна (${n})`, `Driftcloud Wave after ${n} leap${n > 1 ? 's' : ''}`, `Волна плывущих облаков после прыжков: ${n}`),
}

/** a Skill pressed again soon after is its recast, without the cooldown (Keqing's Stiletto, Odette's, Vesna's
 * Windborne): `times` recasts per press (Infinity: until the character leaves the field) */
function recastRule(times = 1, table?: string): Rule {
  return {
    init: () => ({ left: 0 }),
    step: (s, a) => {
      if (!isSkill(a)) return undefined
      if (+s.left > 0) { s.left = +s.left - 1; return w(undefined, { cd: null, ...(table ? { table } : {}) }) }
      s.left = times
      return undefined
    },
    out: (s) => { s.left = 0 },
  }
}

/** Linnea's Skill frames in our gcsim patch (0002: skillFrames and skillRecastFrames; the Skill again 16 frames on) */
const LINNEA_SKILL = { default: 44, Attack: 33, Aim: 44, Burst: 15, Jump: 14, Walk: 32, Dash: 14, Swap: 13, Skill: 16 }

const RULES: Record<string, Rule> = {
  Keqing: recastRule(1, 'skillRecastFrames'),
  Odette: recastRule(1, 'skillRecastFrames'),
  Dehya: recastRule(1, 'skillRecastFrames'),
  // (Chiori's Tailoring window is timed: estimate.ts CD_RULES)
  // Pers Time after Upward Thrust: the Skill again is Shattering Pressure, without a cooldown (gcsim freminet/skill.go)
  Freminet: {
    init: () => ({ pers: false }),
    step: (s, a) => {
      if (!isSkill(a)) return undefined
      if (s.pers) { s.pers = false; return w(F.freminetPressure, { table: 'skillPressureFrames', cd: null }) }
      s.pers = true
      return w(undefined, { table: 'skillThrustFrames' })
    },
  },
  // Searing Onslaught: three slashes on one cooldown, each within 4 s of the one before (gcsim diluc/skill.go)
  Diluc: {
    init: () => ({ n: 0 }),
    step: (s, a) => {
      if (!isSkill(a)) return undefined
      const n = +s.n
      s.n = (n + 1) % 3
      return w(n ? F.dilucSlash(n + 1) : undefined, { table: 'skillFrames', idx: n, ...(n ? { cd: null } : {}) })
    },
    out: (s) => { s.n = 0 },
  },
  HuTao: stateRule('skill', { attack: 'ppAttackFrames', charge: 'ppChargeFrames' }),
  Mavuika: stateRule('burst', { attack: 'bikeAttackFrames', charge: 'bikeChargeFrames', chargeFinal: 'bikeChargeFinalFrames' }),
  Clorinde: stateRule('skill', { attack: 'skillAttackFrames', burst: 'burstSkillStateFrames', skill: 'skillDashFrames' }),
  RaidenShogun: stateRule('burst', { attack: 'swordFrames', charge: 'swordCAFrames' }),
  Cyno: stateRule('burst', { attack: 'attackBFrames', charge: 'chargeBFrames', skill: 'skillBFrames' }),
  Wanderer: stateRule('skill', { attack: 'attackFramesE', charge: 'chargeFramesE', burst: 'burstFramesE', dash: 'dashFramesE' }, true),
  Kinich: stateRule('skill', { attack: 'skillAttackFrames', skill: 'scalespikerFrames' }),
  Mualani: stateRule('skill', { attack: 'sharkBiteFrames', skill: 'skillCancelFrames' }, true),
  Xilonen: stateRule('skill', { attack: 'rollerFrames' }),
  Ifa: stateRule('skill', { attack: 'skillAttackTapFrames', charge: 'skillAttackHoldFrames', skill: 'skillCancelFrames' }, true),
  // Xiao's plunges in his Burst: gcsim's tables for a plunge in the Burst with Xianyun's Starwicker up (XYX), as his
  // plunge teams play him; without her it has others (X), a few frames apart before the next jump
  Xiao: stateRule('burst', { high_plunge: 'highPlungeFramesXYX', low_plunge: 'lowPlungeFramesXYX' }),
  // Spirit Steed's Stride: the Skill again in her state, for 70 Radiance (the estimate counts the Radiance from time
  // and her hits; Lunar-Crystallize reactions bring more, gcsim's run counts them) (gcsim zibai/skill.go)
  Zibai: {
    init: () => ({ on: false }),
    step: (s, a) => {
      if (!isSkill(a)) return undefined
      if (!s.on) { s.on = true; return undefined }
      return { ...w(undefined, { table: 'skillSkillFrames', cd: null }), variable: { en: 'waits for 70 Radiance (Lunar-Crystallize reactions bring it sooner)', ru: 'ждёт 70 Сияния (реакции лунной кристаллизации дают его быстрее)' } }
    },
    out: (s) => { s.on = false },
  },
  // Nilou's dance after her Skill: three steps, each a Whirling Steps (the Skill again, no cooldown) or a Sword Dance
  // (a Normal Attack) (gcsim nilou/skill.go)
  Nilou: {
    init: () => ({ on: false, steps: 0 }),
    step: (s, a) => {
      const b = a.replace(/[:[].*$/, '')
      if (isSkill(a)) {
        if (s.on && +s.steps < 3) { s.steps = +s.steps + 1; if (+s.steps >= 3) s.on = false; return w(undefined, { table: 'whirlingStepsFrames', cd: null }) }
        s.on = true; s.steps = 0
        return undefined
      }
      if (b === 'attack' && s.on) {
        s.steps = +s.steps + Math.max(1, +(a.match(/^attack:(\d+)/)?.[1] ?? 1))
        if (+s.steps >= 3) s.on = false
        return w(undefined, { table: 'swordDanceFrames' })
      }
      return undefined
    },
    out: (s) => { s.on = false },
  },
  // the Skill's hit lets her leap back: the Skill right after is Feathermoon Rings, without a cooldown (gcsim
  // lanyan/skill.go; the hit frames, as it lands)
  LanYan: {
    init: () => ({ rings: false }),
    step: (s, a) => {
      if (!isSkill(a)) { s.rings = false; return undefined }
      if (s.rings) { s.rings = false; return w(F.lanyanRings, { table: 'ringsFrames', cd: null }) }
      s.rings = true
      return w(undefined, { table: 'skillHitFrames' })
    },
  },
  // C4: her Burst's beam lasts up to 425 frames instead of about 242 (gcsim sigewinne.go burstMaxDuration)
  Sigewinne: { init: () => ({}), step: (_s, a, cons) => (isBurst(a) && cons >= 4 ? w(undefined, { extra: 184 }) : undefined) },
  // Shadow Pursuit: the Skill again ends it (estimate.ts: the cooldown runs from then) (gcsim jahoda/skill.go)
  Jahoda: {
    init: () => ({ on: false }),
    step: (s, a) => {
      if (!isSkill(a)) return undefined
      s.on = !s.on
      return s.on ? undefined : w(undefined, { table: 'skillCancelFrames' })
    },
  },
  // Judgment runs until it ends (no table in gcsim: about 3.5 s in its runs)
  Neuvillette: { init: () => ({}), step: (_s, a) => (a.startsWith('charge') ? w(undefined, { frames: { default: 210 } }) : undefined) },
  // Sturm und Drang (gcsim varka/skill.go): the Skill again in it is Four Winds' Ascension, the Charged Attack Azure
  // Devour; both on two charges of their own that the Skill puts on an 11 s cooldown and every Sturm hit shortens (1 s
  // with 2+ Hexerei), so the KQM combo E 2[N5 sE] never waits on them: no cooldown counted here. Leaving the field ends it
  Varka: {
    init: () => ({ on: false }),
    step: (s, a) => {
      if (isSkill(a)) { if (s.on) return w(F.varkaWinds, { table: 'specialSkillFrames', cd: null }); s.on = true; return undefined }
      if (s.on && (a === 'charge' || a.startsWith('charge['))) return w(F.varkaAzure, { table: 'azureDevourFrames', cd: null })
      return undefined
    },
    out: (s) => { s.on = false },
  },
  Flins: {
    init: () => ({ flame: false, sym: false }),
    step: (s, a, cons) => {
      if (isSkill(a)) { if (s.flame) { s.sym = true; return w(F.flinsStorm, { table: 'spearStormFrames', cd: { key: 'storm', s: cons >= 1 ? 4 : 6 } }) } s.flame = true; s.sym = false; return undefined }
      if (isBurst(a) && s.sym) { s.sym = false; return w(F.flinsSq, { table: 'symphonyFrames', cd: null }) }
      return undefined
    },
    out: (s) => { s.flame = false; s.sym = false },
    options: [
      { id: 'skill#storm', label: { en: 'E: Northland Spearstorm', ru: 'E: Шторм северных копий' }, add: (s) => (s.flame ? ['skill'] : ['skill', 'skill']) },
      { id: 'burst#short', label: { en: 'sQ: Thunderous Symphony', ru: 'Q (мини): Громогласная симфония' }, title: F.flinsSq.name, add: (s) => (s.sym ? ['burst'] : s.flame ? ['skill', 'burst'] : ['skill', 'skill', 'burst']) },
    ],
  },
  // Nightsoul points 40: Skill +20, a Plunge out of Fiery Passion +25 (at 40 she enters Fiery Passion), a Fiery Passion
  // Plunge spends them all and gives Apex Drive (C2: every Plunge does), in which the Burst is Volcano Kablam
  Varesa: {
    // (entering Fiery Passion gives a free Skill: gcsim varesa freeSkill, no cooldown)
    init: () => ({ ns: 0, fp: false, apex: false, free: false, quick: false }),
    step: (s, a, cons) => {
      const apex = s.apex, quick = s.quick
      s.apex = false; s.quick = false
      if (isSkill(a)) {
        const free = s.free
        s.free = false
        s.quick = true
        const form = w(undefined, { table: s.fp ? 'fierySkillFrames' : 'skillFrames', ...(free ? { cd: null } : {}) })
        s.ns = Math.min(40, +s.ns + 20)
        return form
      }
      if (a.startsWith('high_plunge')) {
        if (s.fp) { s.fp = false; s.ns = 0; s.apex = true; return w(F.varesaFpPlunge, { table: 'fieryHighPlungeFrames' }) }
        s.ns = Math.min(40, +s.ns + 25)
        if (s.ns >= 40) { s.fp = true; s.free = true }
        s.apex = cons >= 2
        return undefined
      }
      if (isBurst(a)) {
        if (apex) return w(F.varesaSq, { table: 'volcanicFrames', cd: null })
        const form = s.fp ? F.varesaFpQ : undefined
        if (!s.fp) s.free = true
        s.ns = 40; s.fp = true
        return form
      }
      // (her Skill turns the next attack into a quick Charged Attack into the air)
      if (quick && (a.startsWith('charge') || isAttack(a))) return w(undefined, { table: s.fp ? 'fieryChargeFrames' : 'chargeFrames', less: { HighPlunge: s.fp ? 58 : 57 } })
      if (s.fp && isAttack(a)) return w(undefined, { table: 'fieryAttackFrames' })
      if (s.fp && a.startsWith('charge')) return w(undefined, { table: 'fieryChargeFrames' })
      return undefined
    },
    options: [
      { id: 'skill#ecp', label: { en: 'E C P: Rush, Charged Attack, Plunge', ru: 'E C P: выпад, заряженная, падение' }, add: () => ['skill', 'charge', 'high_plunge'] },
      { id: 'burst#short', label: { en: 'sQ: Volcano Kablam', ru: 'Q (мини): Обрушение вулкана' }, title: F.varesaSq.name,
        add: (s, cons) => (s.apex ? ['burst'] : s.fp || cons >= 2 ? ['skill', 'charge', 'high_plunge', 'burst'] : ['skill', 'charge', 'high_plunge', 'skill', 'charge', 'high_plunge', 'burst']) },
    ],
  },
  Skirk: {
    init: () => ({ flash: false }),
    step: (s, a) => {
      if (isSkill(a) && !isHold(a)) { s.flash = true; return undefined }
      if (isBurst(a)) return s.flash ? w(F.skirkExt, { table: 'burstSkillFrames' }) : F.skirkRuin
      if (s.flash && isAttack(a)) return w(undefined, { table: 'attackSkillFrames' })
      if (s.flash && a.startsWith('charge')) return w(undefined, { table: 'chargeSkillFrames' })
      return undefined
    },
    out: (s) => { s.flash = false },
    options: [{ id: 'burst#ext', label: { en: 'Q: Havoc: Extinction (in Seven-Phase Flash)', ru: 'Q: Хаос: Опустошение (в Семифазной вспышке)' }, add: (s) => (s.flash ? ['burst'] : ['skill', 'burst']) }],
  },
  Tartaglia: {
    init: () => ({ melee: false }),
    step: (s, a) => {
      // (entering Melee Stance puts the Skill on a 1 s cooldown, leaving it on 6 s: gcsim tartaglia/skill.go)
      if (isSkill(a)) { s.melee = !s.melee; return s.melee ? w(F.tartMelee, { table: 'skillRangedFrames', cd: { key: 'skill', s: 1 } }) : w(F.tartRanged, { table: 'skillMeleeFrames', cd: { key: 'skill', s: 6 } }) }
      if (isBurst(a)) return s.melee ? w(F.tartMeleeQ, { table: 'burstMeleeFrames' }) : w(F.tartRangedQ, { table: 'burstRangedFrames' })
      if (s.melee && isAttack(a)) return w(undefined, { table: 'meleeFrames' })
      return undefined
    },
    out: (s) => { s.melee = false },
    options: [
      { id: 'burst#melee', label: { en: 'Q: Melee Stance: Light of Obliteration', ru: 'Q: Ближняя стойка - Свет погибели' }, add: (s) => (s.melee ? ['burst'] : ['skill', 'burst']) },
      { id: 'burst#ranged', label: { en: 'Q: Ranged Stance: Flash of Havoc', ru: 'Q: Дальняя стойка - Вспышка хаоса' }, add: (s) => (s.melee ? ['skill', 'burst'] : ['burst']) },
    ],
  },
  // the Skill opens a 6 s window: the Skill again is Confirmation of Purity, a Normal Attack Denial of Darkness; the
  // Burst takes the form of the last one (Purity before either)
  Durin: {
    init: () => ({ win: false, dark: false }),
    step: (s, a) => {
      if (isSkill(a)) { if (s.win) { s.win = false; s.dark = false; return w(F.durinPurityE, { table: 'skillRecastWhiteFrames', cd: null }) } s.win = true; return undefined }
      if (isAttack(a) && s.win) { s.win = false; s.dark = true; return w(F.durinDarkE, { table: 'skillRecastBlackFrames', cd: null }) }
      if (isBurst(a)) return s.dark ? F.durinDarkQ : F.durinPurityQ
      return undefined
    },
    out: (s) => { s.win = false },
    options: [
      { id: 'skill#purity', label: { en: 'E: Confirmation of Purity', ru: 'E: Утверждение чистоты' }, add: (s) => (s.win ? ['skill'] : ['skill', 'skill']) },
      { id: 'attack#dark', label: { en: 'E: Denial of Darkness', ru: 'E: Отрицание тьмы' }, add: (s) => (s.win ? ['attack'] : ['skill', 'attack']) },
      { id: 'burst#purity', label: { en: 'Q: Principle of Purity', ru: 'Q: Принцип чистоты' }, title: F.durinPurityQ.name, add: (s) => (!s.dark && !s.win ? ['burst'] : s.win ? ['skill', 'burst'] : ['skill', 'skill', 'burst']) },
      { id: 'burst#dark', label: { en: 'Q: Principle of Darkness', ru: 'Q: Принцип тьмы' }, title: F.durinDarkQ.name, add: (s) => (s.dark && !s.win ? ['burst'] : s.win ? ['attack', 'burst'] : ['skill', 'attack', 'burst']) },
    ],
  },
  // Vijnana Suffusion: three Wreath Arrows after the Skill, whatever the hold level
  Tighnari: {
    init: () => ({ wreaths: 0 }),
    step: (s, a) => {
      if (isSkill(a)) { s.wreaths = 3; return undefined }
      if (a.startsWith('aim') && +s.wreaths > 0) { s.wreaths = +s.wreaths - 1; return w(F.tighnariWreath, { table: 'aimedWreathFrames' }) }
      return undefined
    },
  },
  // Shadow Dance after her Skill: three Charged Attacks are Phantasm Performance while the party has Verdant Dew
  // (gcsim nefer canTriggerPhantasm; the Dew from Lunar-Bloom is not followed here)
  Nefer: {
    init: () => ({ dance: false, left: 0 }),
    step: (s, a) => {
      if (isSkill(a)) { s.dance = true; s.left = 3; return undefined }
      if (a.startsWith('charge') && s.dance && +s.left > 0) { s.left = +s.left - 1; return F.neferPhantasm }
      return undefined
    },
    out: (s) => { s.dance = false },
  },
  // Blessing by tap (Love) or hold (Honor); the Burst by Blessing; in Honor the Blessed Spear's frames. The Edicts after a
  // Seal (gcsim patch 0013-anastasya-danica, assumption there: a Seal ends after 5 Stellar Glimmer hits): Doom's three
  // attacks after five Spear attacks following Evernight; Triumph once she has left the field after To the New World
  Anastasya: {
    init: () => ({ bless: 0, sealing: false, hits: 0, doom: 0, newWorld: false, triumph: false }),
    step: (s, a) => {
      const b = a.replace(/[:[].*$/, '')
      if (isSkill(a)) {
        const hold = /hold=1/.test(a)
        if (!hold && +s.doom > 0) { const n = 4 - +s.doom; s.doom = +s.doom - 1; return w(F.anastasyaDoom(n), { table: 'doomFrames', cd: null }) }
        if (!hold && s.triumph) { s.triumph = false; return w(F.anastasyaTriumph, { table: 'triumphFrames', cd: null }) }
        s.bless = hold ? 2 : 1
        return w(hold ? F.anastasyaHold : F.anastasyaTap, { table: hold ? 'holdFrames' : 'tapFrames' })
      }
      if (isBurst(a)) {
        if (s.bless === 2) { s.sealing = true; s.hits = 0; return F.anastasyaEvernight }
        s.newWorld = true
        return F.anastasyaNewWorld
      }
      if (b === 'attack' && s.bless === 2) {
        if (s.sealing) { s.hits = +s.hits + Math.max(1, +(a.match(/^attack:(\d+)/)?.[1] ?? 1)); if (+s.hits >= 5) { s.sealing = false; s.doom = 3 } }
        return w(undefined, { table: 'spearFrames' })
      }
      if (b === 'aim') return w(undefined, { table: /hold=1|level=/.test(a) ? 'aimedFullFrames' : 'aimedFrames' })
      return undefined
    },
    out: (s) => { if (s.newWorld) { s.newWorld = false; s.triumph = true } },
  },
  // the Storm Anchor's Normal Attacks while it is out; her Skill again then is Will to Purge (when Will to Cleanse is
  // full: gcsim patch 0013, its gains an assumption there)
  Danica: {
    init: () => ({ anchor: false }),
    step: (s, a) => {
      const b = a.replace(/[:[].*$/, '')
      if (isSkill(a)) {
        if (s.anchor) return { ...w(F.danicaPurge, { table: 'purgeFrames', cd: null }), variable: { en: 'waits for a full Will to Cleanse', ru: 'ждёт полного Стремления очищать' } }
        s.anchor = true
        return undefined
      }
      if (b === 'attack' && s.anchor) return w(undefined, { table: 'anchorFrames' })
      return undefined
    },
  },
  // her Burst in Song of Ages Past (her Skill's state) deals more (gcsim vodyanitsa burstBonus)
  Vodyanitsa: {
    init: () => ({ song: false }),
    step: (s, a) => {
      if (isSkill(a)) { s.song = true; return undefined }
      if (isBurst(a) && s.song) return F.vodyanitsaSongQ
      return undefined
    },
  },
  // Armed for Action after The Art of Victory (2 Sword Essence): each Skill then is a Windborne Sword, Lv1, Lv2,
  // then Lv3 (three times, C1 four; the first Lv3 at C1 free), each for an Essence; Wind Pinions from her attacks while
  // Armed (N3, N6, Charged Attacks and plunges 2, other hits 1; 6 make an Essence), the Burst +1 Essence
  // (gcsim patch tools/gcsim-patches/0006-vesna.patch)
  Vesna: {
    init: () => ({ armed: false, ess: 0, pin: 0, uses: 0, lv3: 0, free: false, hit: 0 }),
    step: (s, a, cons) => {
      const b = a.replace(/[:[].*$/, '')
      const gain = (n: number) => { if (!s.armed) return; s.pin = +s.pin + n; while (+s.pin >= 6) { s.pin = +s.pin - 6; s.ess = +s.ess + 1 } }
      if (b !== 'attack') s.hit = 0
      if (isSkill(a)) {
        if (!s.armed) { s.armed = true; s.ess = 2; s.pin = 0; s.uses = 0; s.lv3 = 0; s.free = cons >= 1; return undefined }
        const lv = Math.min(3, +s.uses + 1)
        if (lv === 3 && s.free) s.free = false; else s.ess = +s.ess - 1
        s.uses = +s.uses + 1
        if (lv === 3) { s.lv3 = +s.lv3 + 1; if (+s.lv3 >= (cons >= 1 ? 4 : 3)) s.armed = false }
        return { ...w(F.vesnaSword(lv), { cd: null }), ...(+s.ess < 0 ? { variable: { en: 'waits for a Sword Essence from her attacks (Wind Pinions)', ru: 'ждёт Сущность клинка от её атак (Ветряные перья)' } } : {}) }
      }
      if (b === 'attack') {
        const n = Math.max(1, +(a.match(/^attack:(\d+)/)?.[1] ?? 1))
        for (let k = 0; k < n; k++) { const h = +s.hit % 6; gain(h === 2 || h === 5 ? 2 : 1); s.hit = h + 1 }
        return undefined
      }
      if (b === 'charge' || b === 'high_plunge' || b === 'low_plunge') { gain(2); return undefined }
      if (isBurst(a) && s.armed) s.ess = +s.ess + 1
      return undefined
    },
  },
  // Masterstroke after Unforeseen Strike: her Normal and Charged Attacks bring Joy (100 after six hits); a Skill at 100
  // Joy is Etched Into Bone and Soul, three per Masterstroke (C6 four), no cooldown (gcsim patch 0007-lohen.patch)
  Lohen: {
    init: () => ({ master: false, joy: 0, etches: 0 }),
    step: (s, a, cons) => {
      const b = a.replace(/[:[].*$/, '')
      if (isSkill(a)) {
        if (s.master && +s.joy >= 6 && +s.etches < (cons >= 6 ? 4 : 3)) { s.joy = 0; s.etches = +s.etches + 1; return w(F.lohenEtch, { cd: null }) }
        s.master = true; s.joy = 0; s.etches = 0
        return undefined
      }
      if (s.master && (b === 'attack' || b === 'charge')) s.joy = +s.joy + (b === 'attack' ? Math.max(1, +(a.match(/^attack:(\d+)/)?.[1] ?? 1)) : 1)
      return undefined
    },
  },
  // the Skill pressed again within 0.6 s three times: the fourth press is Lumi's Million Ton Crush (one press alone
  // keeps Lumi's Super Power Form); presses after the first have no cooldown (gcsim linnea/skill.go)
  Linnea: {
    init: () => ({ presses: 0 }),
    step: (s, a) => {
      if (!isSkill(a)) { s.presses = 0; return undefined }
      s.presses = +s.presses + 1
      if (+s.presses === 4) { s.presses = 0; return w(F.linneaCrush, { cd: null, frames: LINNEA_SKILL }) }
      return +s.presses > 1 ? w(F.linneaRecast(+s.presses), { cd: null, frames: LINNEA_SKILL }) : w(undefined, { frames: LINNEA_SKILL })
    },
    out: (s) => { s.presses = 0 },
    options: [{ id: 'skill#crush', label: { en: 'E: Million Ton Crush (four presses)', ru: 'E: Мегатонный молот (четыре нажатия)' }, add: (s) => Array(4 - +s.presses).fill('skill') }],
  },
  // Turbo Twirly: a tap sends it alone, a hold rides it; a Skill while it is out gets on or off it (a hold: on), no
  // cooldown; her Normal Attacks while riding are its attacks (gcsim patch 0003-kachina.patch)
  Kachina: {
    init: () => ({ out: false, riding: false }),
    step: (s, a) => {
      const hold = isHold(a)
      if (isSkill(a)) {
        if (!s.out) { s.out = true; s.riding = hold; return hold ? F.kachinaRide : F.kachinaAlone }
        s.riding = hold ? true : !s.riding
        return w(s.riding ? F.kachinaRide : F.kachinaOff, { cd: null })
      }
      if (isAttack(a) && s.riding) { const n = a.match(/^attack:(\d+)/)?.[1] ?? '1'; return { short: { en: `N${n} riding`, ru: `N${n} верхом` }, name: { en: 'Turbo Twirly’s attacks (Mounted)', ru: 'Атаки Турбовихря с наездницей' } } }
      return undefined
    },
    out: (s) => { s.riding = false },
  },
  // Breakthrough: ready at the start, the next fully charged shot is a Breakthrough Barb (the Skill's hits renew it by
  // a 34% chance each in gcsim yelan/skill.go: not followed here)
  Yelan: {
    init: () => ({ ready: true }),
    step: (s, a) => {
      if (/^aim(\[(?!.*hold=[02-9]).*\])?$/.test(a) && s.ready) { s.ready = false; return w(F.yelanBarb, { table: 'aimedBarbFrames' }) }
      return undefined
    },
  },
  // Cloud Transmogrification: up to three Skyladder leaps on one cooldown, each with frames of its own; a Plunge in it is
  // Driftcloud Wave (stronger after more leaps); no Normal or Charged Attacks in it. The state's timers are the
  // estimate's (estimate.ts CD_RULES: 3 s off the next cooldown when it ends without a Wave; C6) (gcsim xianyun)
  Xianyun: {
    init: () => ({ leaps: 0 }),
    step: (s, a) => {
      const b = a.replace(/[:[].*$/, '')
      if (isSkill(a)) {
        const n = +s.leaps < 3 ? +s.leaps : 0
        s.leaps = n + 1
        return w(n ? F.xianyunLeap(n + 1) : undefined, { table: 'skillLeapFrames', idx: n, ...(n ? { cd: null } : {}) })
      }
      if (b === 'high_plunge' || b === 'low_plunge') {
        const n = +s.leaps
        s.leaps = 0
        return n ? w(F.xianyunWave(n), { table: 'driftcloudFrames', idx: n - 1 }) : undefined
      }
      if (b === 'attack' || b === 'charge') s.leaps = 0
      return undefined
    },
    out: (s) => { s.leaps = 0 },
    options: [{ id: 'high_plunge#wave', label: { en: 'E E E P: three leaps, Driftcloud Wave', ru: 'E E E P: три прыжка и Волна плывущих облаков' }, add: (s) => [...Array(Math.max(0, 3 - +s.leaps)).fill('skill'), 'high_plunge'] }],
  },
  // the Skill toggles her Nightsoul's Blessing, in which her aiming is Multitarget Fire
  Chasca: {
    init: () => ({ on: false }),
    step: (s, a) => {
      if (isSkill(a)) { s.on = !s.on; return s.on ? undefined : w(undefined, { table: 'skillCancelFrames' }) }
      // (Multitarget Fire's hold, six shells: about 2.1 s in gcsim's runs)
      if (a.startsWith('aim') && s.on) return w(F.chascaFire, { frames: { default: 126 } })
      if (isAttack(a) && s.on) return w(undefined, { table: 'attackSkillTapFrames' })
      return undefined
    },
    out: (s) => { s.on = false },
  },
}

// bows: `aim[hold=0]` is the quick (Physical) Aimed Shot, 1 the fully charged one; 2 and up are the characters' own
// shots (gcsim internal/characters/*/aimed.go). gcsim's `aim` without a level is 1, or 2 for Ganyu, Lyney and Sethos.
const AIMED = f('aimed shot', 'прицельный', 'Aimed Shot (quick, Physical)', 'Прицельный выстрел (быстрый, физический)')
const CHARGED = f('charged shot', 'заряж. выстрел', 'Fully-Charged Aimed Shot', 'Заряженный выстрел')
const LEVEL1 = f('charge lv 1', 'заряд ур. 1', 'Aimed Shot Charge Level 1', 'Уровень заряда 1')
const kindling = (n: number) => f(`kindling ×${n}`, `зажигат. ×${n}`, `Fully-Charged Aimed Shot and ${n} Kindling Arrow${n > 1 ? 's' : ''}`, `Заряженный выстрел и ${n} ${n > 1 ? 'зажигательные стрелы' : 'зажигательная стрела'}`)
const BOW_SPECIAL: Record<string, Record<number, Form>> = {
  Ganyu: { 2: f('Frostflake', 'стрела-снежинка', 'Frostflake Arrow', 'Стрела-снежинка') },
  Lyney: { 2: { ...f('Prop Arrow', 'стрела-реквизит', 'Prop Arrow', 'Стрела-реквизит'), table: 'aimedPropFrames' } },
  Tighnari: { 2: F.tighnariWreath },
  Sethos: { 2: f('Shadowpiercing', 'пронзающий тени', 'Shadowpiercing Shot', 'Пронзающий тени выстрел') },
  Yoimiya: { 2: kindling(1), 3: kindling(2), 4: kindling(3) },
}
const BOW_DEFAULT: Record<string, number> = { Ganyu: 2, Lyney: 2, Sethos: 2 }
/** bows whose talent table names level 1 "Charge Level 1" (a stronger shot above it), not "Fully-Charged" */
const LV1_NAMED = new Set(['Ganyu', 'Lyney', 'Tighnari', 'Sethos'])

/** the form of a bow's `aim` by its hold level (undefined for other actions) */
export function bowForm(key: string, a: string): Form | undefined {
  if (!a.startsWith('aim')) return undefined
  const h = a.match(/hold=(\d)/)?.[1]
  const lv = h !== undefined ? +h : BOW_DEFAULT[key] ?? 1
  if (lv === 0) return AIMED
  if (lv === 1) return LV1_NAMED.has(key) ? LEVEL1 : CHARGED
  return BOW_SPECIAL[key]?.[lv]
}

/** a bow's Charged Attack entries for the add menu (in place of the bare `aim`) */
export function bowOptions(key: string): FormOption[] {
  const sp = BOW_SPECIAL[key] ?? {}
  const all: [string, Form][] = [['aim[hold=0]', AIMED], ['aim[hold=1]', LV1_NAMED.has(key) ? LEVEL1 : CHARGED], ...Object.entries(sp).map(([lv, x]): [string, Form] => [`aim[hold=${lv}]`, x])]
  return all.map(([id, x]) => ({ id, label: x.name!, title: x.name }))
}

/** the form each action takes (undefined: the plain move), following every member's state through the list */
export function formsOf(acts: GcsimAction[], keys: string[], cons: number[]): (Form | undefined)[] {
  const st = keys.map((k) => RULES[k]?.init())
  let active = acts[0]?.member ?? 0
  return acts.map((x) => {
    if (x.member !== active) { const r = RULES[keys[active]]; if (r?.out && st[active]) r.out(st[active]!); active = x.member }
    const r = RULES[keys[x.member]]
    const own = r && st[x.member] ? r.step(st[x.member]!, x.a, cons[x.member] ?? 0) : undefined
    const bow = bowForm(keys[x.member], x.a)
    return own?.short ? own : own || bow ? { ...bow, ...own } : undefined
  })
}

/** the add menu's form entries for a character (beyond E, Q, Normal and Charged Attacks) */
export const formOptions = (key: string): FormOption[] => (RULES[key]?.options ?? []).map(({ id, label, title }) => ({ id, label, title }))
export const isFormOption = (id: string) => id.includes('#')

/** the actions a form entry adds for `member` at the end of the list (what the form needs first included) */
export function expandForm(acts: GcsimAction[], keys: string[], cons: number[], member: number, id: string): string[] {
  const r = RULES[keys[member]]
  const o = r?.options?.find((x) => x.id === id)
  if (!r || !o) return [id.replace(/#.*$/, '')]
  // the member's state at the end of the list, after a swap to them if someone else acts last
  const s = r.init()
  let active = acts[0]?.member ?? member
  for (const x of acts) {
    if (x.member !== active) { if (active === member) r.out?.(s); active = x.member }
    if (x.member === member) r.step(s, x.a, cons[member] ?? 0)
  }
  if (active !== member) r.out?.(s)
  return o.add(s, cons[member] ?? 0)
}
