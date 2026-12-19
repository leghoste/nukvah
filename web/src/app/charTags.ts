// Character tags (Max, 2026-12-02): the groups a character's kit puts them in, shown as a game icon on the Atlas card
// and on the picker's tiles, and as a filter in the picker. Each group comes from the kit itself: Moonsign Benediction
// (charMeta.moonsign), Stellar Jubilee and Night Realm's Gift (third passive), Hexerei (the engine's HEXEREI set),
// Witch's Revelation (the kits with its toggle) and the Arkhe of Fontaine's characters (Fandom, Arkhe).
// charTags.test.ts checks the lists against the characters' data.
// Icons: white glyphs like the element ones. The game's Hexerei and Witch's Revelation icons, the
// moon glyph from Max (whole for the characters whose Benediction turns a reaction Lunar, without its centre for the
// others), and the game's Vision icons (Fandom: Vision_Fontaine_*, Vision_Natlan_*, Vision_Stellar_*) as a white frame
// around a plain gem.
// Lore tags (the Vision-like objects, Fandom: Moon Wheel, Stellar Linchpin) only name the object on the Atlas card.
import type { Lang } from '../core/engine/types'
import { HEXEREI } from '../core/engine/aggregate'
import metaJson from '../data/charMeta.json'
import { glossTerm } from './glossary'

type L10n = Record<Lang, string>
export type TagId = 'moonsign' | 'stellar' | 'nightsoul' | 'hexerei' | 'revelation' | 'pneuma' | 'ousia'

const BASE = `${import.meta.env.BASE_URL}img/tag/`

/** the groups, in the filter's order, with the article each one opens and the icon the filter shows */
export const TAGS: Record<TagId, { name: L10n; gloss: string; icon: string }> = {
  moonsign: { name: { en: 'Moonsign', ru: 'Лунное знамение' }, gloss: 'moonsign', icon: 'Moon_Full' },
  stellar: { name: { en: 'Stellar Jubilee', ru: 'Звёздное торжество' }, gloss: 'stellar-jubilee', icon: 'Stellar' },
  nightsoul: { name: { en: 'Nightsoul', ru: 'Ночной дух' }, gloss: 'nightsoul', icon: 'Natlan' },
  hexerei: { name: { en: 'Hexerei', ru: 'Ведьмовство' }, gloss: 'hexerei', icon: 'Icon_Hexerei' },
  revelation: { name: { en: "Witch's Revelation", ru: 'Пророчество ведьмы' }, gloss: 'witch-revelation', icon: 'Icon_Witch_Revelation' },
  pneuma: { name: { en: 'Pneuma', ru: 'Пневма' }, gloss: 'arkhe', icon: 'Pneuma' },
  ousia: { name: { en: 'Ousia', ru: 'Усия' }, gloss: 'arkhe', icon: 'Ousia' },
}
export const TAG_IDS = Object.keys(TAGS) as TagId[]
export const tagIcon = (file: string) => `${BASE}${file}.webp`

/** the Lunar reactions a Moonsign Benediction converts (its passive's text); the others only raise the Moonsign */
export const LUNAR: Record<string, string[]> = {
  Ineffa: ['lunar-charged'], Flins: ['lunar-charged'],
  Lauma: ['lunar-bloom'], Nefer: ['lunar-bloom'],
  Zibai: ['lunar-crystallize'], Linnea: ['lunar-crystallize'],
  Columbina: ['lunar-charged', 'lunar-bloom', 'lunar-crystallize'],
}
/** Stellar Jubilee (the passive of Snezhnaya's characters and the Cryo Traveler) */
export const STELLAR = ['Sandrone', 'Odette', 'Vesna', 'Mitya', 'TravelerCryo', 'Anastasya', 'Danica']
/** Night Realm's Gift (Natlan) */
export const NIGHTSOUL = ['Chasca', 'Citlali', 'Iansan', 'Ifa', 'Kachina', 'Kinich', 'Mavuika', 'Mualani', 'Ororon', 'Varesa', 'Xilonen']
/** Witch's Revelation (Fandom; the kits carry REVELATION_TOGGLE) */
export const REVELATION = ['Wriothesley', 'YaeMiko', 'Cyno', 'YumemizukiMizuki', 'Qiqi', 'Diona', 'Beidou']
/** Arkhe alignment (Fandom, Arkhe); Furina has both */
export const ARKHE: Record<string, ('pneuma' | 'ousia')[]> = {
  Charlotte: ['pneuma'], Emilie: ['pneuma'], Freminet: ['pneuma'], Lyney: ['pneuma'], Neuvillette: ['pneuma'], TravelerHydro: ['pneuma'],
  Chevreuse: ['ousia'], Clorinde: ['ousia'], Escoffier: ['ousia'], Lynette: ['ousia'], Navia: ['ousia'], Sigewinne: ['ousia'], Wriothesley: ['ousia'],
  Furina: ['pneuma', 'ousia'],
}
/** the Vision-like objects (Fandom: Moon Wheel, Stellar Linchpin): lore, no effect of their own */
export const LORE = {
  'moon-wheel': { name: { en: 'Moon Wheel', ru: 'Лунное колесо' }, keys: ['Flins', 'Ineffa', 'Lauma', 'Linnea', 'Nefer', 'Zibai'] },
  'stellar-linchpin': { name: { en: 'Stellar Linchpin', ru: 'Звёздный клин' }, keys: ['Sandrone', 'Odette', 'Vesna', 'Mitya', 'Anastasya', 'Danica'] },
} satisfies Record<string, { name: L10n; keys: string[] }>

const META = metaJson as Record<string, { moonsign?: boolean }>

export interface CharTag { id: TagId; icon: string; name: L10n; gloss: string }

const tag = (id: TagId, icon = TAGS[id].icon, name = TAGS[id].name): CharTag => ({ id, icon: tagIcon(icon), gloss: TAGS[id].gloss, name })

/** the tags of one character, each with its icon */
export function charTags(key: string): CharTag[] {
  const out: CharTag[] = []
  if (META[key]?.moonsign) {
    const lunar = LUNAR[key] ?? []
    const via = lunar.map((id) => glossTerm(id)?.name).filter(Boolean) as L10n[]
    const n = TAGS.moonsign.name
    // the reaction it turns Lunar after the name (Columbina turns all three)
    out.push(tag('moonsign', lunar.length ? 'Moon_Full' : 'Moon_Hollow', via.length > 1 ? { en: `${n.en} · all Lunar reactions`, ru: `${n.ru} · все Лунные реакции` }
      : via.length ? { en: `${n.en} · ${via[0].en}`, ru: `${n.ru} · ${via[0].ru}` } : n))
  }
  // one glyph for the Jubilee, the Linchpin's, the Cryo Traveler's too (Max, 2026-12-03), though the Traveler carries no Linchpin
  if (STELLAR.includes(key)) out.push(tag('stellar'))
  if (NIGHTSOUL.includes(key)) out.push(tag('nightsoul'))
  if (HEXEREI.has(key)) out.push(tag('hexerei'))
  if (REVELATION.includes(key)) out.push(tag('revelation'))
  for (const a of ARKHE[key] ?? []) out.push(tag(a))
  return out
}

/** the lore objects a character holds, each with the article it opens */
export const charLore = (key: string) =>
  (Object.entries(LORE) as [keyof typeof LORE, (typeof LORE)[keyof typeof LORE]][]).filter(([, l]) => l.keys.includes(key)).map(([gloss, l]) => ({ gloss, name: l.name }))

export const hasTag = (key: string, id: TagId) => charTags(key).some((t) => t.id === id)
