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
/** short: the label on the action's chip; name: the move's name in the game (tooltip, menu) */
export interface Form { short: Txt; name: Txt }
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
  durinPurityE: f('E: Purity', 'E: чистота', 'Transmutation: Confirmation of Purity', 'Трансмутация: Утверждение чистоты'),
  durinDarkE: f('E: Darkness', 'E: тьма', 'Transmutation: Denial of Darkness (Normal Attack in the Skill window)', 'Трансмутация: Отрицание тьмы (обычная атака в окне навыка)'),
  durinPurityQ: f('Q: Purity', 'Q: чистота', 'Principle of Purity: As the Light Shifts', 'Принцип чистоты: Когда меняется свет'),
  durinDarkQ: f('Q: Darkness', 'Q: тьма', 'Principle of Darkness: As the Stars Smolder', 'Принцип тьмы: Когда тлеют звёзды'),
  tighnariWreath: f('Wreath Arrow', 'стрела-венец', 'Wreath Arrow', 'Стрела-венец'),
  yelanBarb: f('Breakthrough Barb', 'прорывная стрела', 'Breakthrough Barb', 'Прорывная стрела'),
  chascaFire: f('Multitarget Fire', 'огонь по целям', 'Multitarget Fire', 'Огонь по множеству целей'),
}

const RULES: Record<string, Rule> = {
  Flins: {
    init: () => ({ flame: false, sym: false }),
    step: (s, a) => {
      if (isSkill(a)) { if (s.flame) { s.sym = true; return F.flinsStorm } s.flame = true; s.sym = false; return undefined }
      if (isBurst(a) && s.sym) { s.sym = false; return F.flinsSq }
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
    init: () => ({ ns: 0, fp: false, apex: false }),
    step: (s, a, cons) => {
      const apex = s.apex
      s.apex = false
      if (isSkill(a)) { s.ns = Math.min(40, +s.ns + 20); return undefined }
      if (a.startsWith('high_plunge')) {
        if (s.fp) { s.fp = false; s.ns = 0; s.apex = true; return F.varesaFpPlunge }
        s.ns = Math.min(40, +s.ns + 25)
        if (s.ns >= 40) s.fp = true
        s.apex = cons >= 2
        return undefined
      }
      if (isBurst(a)) {
        if (apex) return F.varesaSq
        const form = s.fp ? F.varesaFpQ : undefined
        s.ns = 40; s.fp = true
        return form
      }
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
      if (isBurst(a)) return s.flash ? F.skirkExt : F.skirkRuin
      return undefined
    },
    out: (s) => { s.flash = false },
    options: [{ id: 'burst#ext', label: { en: 'Q: Havoc: Extinction (in Seven-Phase Flash)', ru: 'Q: Хаос: Опустошение (в Семифазной вспышке)' }, add: (s) => (s.flash ? ['burst'] : ['skill', 'burst']) }],
  },
  Tartaglia: {
    init: () => ({ melee: false }),
    step: (s, a) => {
      if (isSkill(a)) { s.melee = !s.melee; return s.melee ? F.tartMelee : F.tartRanged }
      if (isBurst(a)) return s.melee ? F.tartMeleeQ : F.tartRangedQ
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
      if (isSkill(a)) { if (s.win) { s.win = false; s.dark = false; return F.durinPurityE } s.win = true; return undefined }
      if (isAttack(a) && s.win) { s.win = false; s.dark = true; return F.durinDarkE }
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
      if (a.startsWith('aim') && +s.wreaths > 0) { s.wreaths = +s.wreaths - 1; return F.tighnariWreath }
      return undefined
    },
  },
  // Breakthrough: ready at the start, the next fully charged shot is a Breakthrough Barb (the Skill's hits renew it by
  // a 34% chance each in gcsim yelan/skill.go: not followed here)
  Yelan: {
    init: () => ({ ready: true }),
    step: (s, a) => {
      if (/^aim(\[(?!.*hold=[02-9]).*\])?$/.test(a) && s.ready) { s.ready = false; return F.yelanBarb }
      return undefined
    },
  },
  // the Skill toggles her Nightsoul's Blessing, in which her aiming is Multitarget Fire
  Chasca: {
    init: () => ({ on: false }),
    step: (s, a) => {
      if (isSkill(a)) { s.on = !s.on; return undefined }
      if (a.startsWith('aim') && s.on) return F.chascaFire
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
  Lyney: { 2: f('Prop Arrow', 'стрела-реквизит', 'Prop Arrow', 'Стрела-реквизит') },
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
  return all.map(([id, x]) => ({ id, label: x.name, title: x.name }))
}

/** the form each action takes (undefined: the plain move), following every member's state through the list */
export function formsOf(acts: GcsimAction[], keys: string[], cons: number[]): (Form | undefined)[] {
  const st = keys.map((k) => RULES[k]?.init())
  let active = acts[0]?.member ?? 0
  return acts.map((x) => {
    if (x.member !== active) { const r = RULES[keys[active]]; if (r?.out && st[active]) r.out(st[active]!); active = x.member }
    const r = RULES[keys[x.member]]
    return (r && st[x.member] ? r.step(st[x.member]!, x.a, cons[x.member] ?? 0) : undefined) ?? bowForm(keys[x.member], x.a)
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
