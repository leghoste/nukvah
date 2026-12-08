// What a preset team is about and where its rotation comes from: the chips and the source mark of the team picker
// (app/TeamPicker.tsx). Reaction names as the glossary has them; archetype words as the site's RU terms (Max, 1 Dec 2026).
import type { Text } from '../engine/types'

export type TeamKind =
  | 'vaporize' | 'melt' | 'freeze' | 'overloaded' | 'electrocharged' | 'superconduct' | 'shattered' | 'swirl' | 'crystallize'
  | 'burning' | 'bloom' | 'burgeon' | 'hyperbloom' | 'aggravate' | 'spread'
  | 'lunarcharged' | 'lunarbloom' | 'lunarcrystallize' | 'stellarswirl' | 'stellarconduct'
  | 'physical' | 'mono' | 'national' | 'hypercarry' | 'plunge' | 'nuke'

export const KIND_LABEL: Record<TeamKind, Text> = {
  vaporize: { en: 'Vaporize', ru: 'Пар' },
  melt: { en: 'Melt', ru: 'Таяние' },
  freeze: { en: 'Freeze', ru: 'Заморозка' },
  overloaded: { en: 'Overloaded', ru: 'Перегрузка' },
  electrocharged: { en: 'Electro-Charged', ru: 'Заряжен' },
  superconduct: { en: 'Superconduct', ru: 'Сверхпроводник' },
  shattered: { en: 'Shattered', ru: 'Разбит' },
  swirl: { en: 'Swirl', ru: 'Рассеивание' },
  crystallize: { en: 'Crystallize', ru: 'Кристалл' },
  burning: { en: 'Burning', ru: 'Горение' },
  bloom: { en: 'Bloom', ru: 'Бутонизация' },
  burgeon: { en: 'Burgeon', ru: 'Цветение' },
  hyperbloom: { en: 'Hyperbloom', ru: 'Вегетация' },
  aggravate: { en: 'Aggravate', ru: 'Обострение' },
  spread: { en: 'Spread', ru: 'Разрастание' },
  lunarcharged: { en: 'Lunar-Charged', ru: 'Лунный заряд' },
  lunarbloom: { en: 'Lunar-Bloom', ru: 'Лунная бутонизация' },
  lunarcrystallize: { en: 'Lunar-Crystallize', ru: 'Лунный кристалл' },
  stellarswirl: { en: 'Stellar Swirl', ru: 'Звёздное рассеивание' },
  stellarconduct: { en: 'Stellar-Conduct', ru: 'Звёздный проводник' },
  physical: { en: 'Physical', ru: 'Физический урон' },
  mono: { en: 'Mono', ru: 'Моно' },
  national: { en: 'National', ru: 'Националка' },
  hypercarry: { en: 'Hypercarry', ru: 'Гиперкерри' },
  plunge: { en: 'Plunge', ru: 'Атаки в падении' },
  // a single burst of damage from the fight's start (Fixture.once): its card shows damage for its window, not DPS
  nuke: { en: 'Nuke', ru: 'Нюк' },
}

/** the glossary article a chip links to (app/glossary.tsx), where there is one */
export const KIND_GLOSSARY: Partial<Record<TeamKind, string>> = {
  vaporize: 'vaporize', melt: 'melt', freeze: 'frozen', overloaded: 'overloaded', electrocharged: 'electro-charged',
  superconduct: 'superconduct', shattered: 'shattered', swirl: 'swirl', crystallize: 'crystallize', burning: 'burning',
  bloom: 'bloom', burgeon: 'burgeon', hyperbloom: 'hyperbloom', aggravate: 'catalyze', spread: 'catalyze',
  lunarcharged: 'lunar-charged', lunarbloom: 'lunar-bloom', lunarcrystallize: 'lunar-crystallize', stellarswirl: 'stellar-swirl', stellarconduct: 'stellar-conduct',
  plunge: 'plunging-attack',
}

/** Where a preset's rotation comes from (Max, 8 Dec 2026), shown on every preset:
 * - nukvah: ours, or a popular one with our own optimisation;
 * - community: any community rotation that really works (no named source unless it is one of the others);
 * - kqm: a KQM guide's rotation, even if we optimised it a little;
 * - gcsim: gcsim's database, the same way;
 * - creator: a big Genshin content creator's. */
export type RotationSource = 'nukvah' | 'community' | 'kqm' | 'gcsim' | 'creator'

export const SOURCE_LABEL: Record<RotationSource, string> = { nukvah: 'Nukvah', community: 'Community', kqm: 'KQM', gcsim: 'gcsim', creator: 'Creator' }

export interface PresetSource {
  kind: RotationSource
  /** who: a guide site, a creator's name (shown next to the mark) */
  name?: string
  /** the guide section, video or database entry */
  url?: string
}
