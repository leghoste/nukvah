// Russian for the headings KQM's guides repeat (weapon and set groups, builds, team archetypes, teammate groups,
// template slots). Reactions and mechanics use the game's Russian names, the same as the glossary; the roles and team
// names are the Russian community's words, as Max gave them (Флекс, Хилер, Энейблер apart from Аппликатор, Тайзер...). A heading is translated only when every part of it is known; anything else stays in English
// as KQM wrote it (kqmRu returns undefined).

const ELEMENT: Record<string, string> = { pyro: 'Пиро', hydro: 'Гидро', anemo: 'Анемо', electro: 'Электро', dendro: 'Дендро', cryo: 'Крио', geo: 'Гео', physical: 'Физический' }

/** whole headings and the pieces they are built from, lower-cased */
const WORDS: Record<string, string> = {
  ...ELEMENT,
  // reactions and mechanics: the game's own names
  vaporize: 'Пар', vape: 'Пар', melt: 'Таяние', freeze: 'Заморозка', quicken: 'Стимуляция', aggravate: 'Обострение', spread: 'Разрастание',
  bloom: 'Бутонизация', burgeon: 'Цветение', overloaded: 'Перегрузка', overload: 'Перегрузка', 'electro-charged': 'Заряжен',
  superconduct: 'Сверхпроводник', swirl: 'Рассеивание', burning: 'Горение', crystallize: 'Кристалл',
  'lunar-charged': 'Лунный заряд', 'lunar-bloom': 'Лунная бутонизация', 'lunar-crystallize': 'Лунный кристалл',
  'stellar-conduct': 'Звёздный проводник', 'stellar swirl': 'Звёздное рассеивание', hexerei: 'Ведьмовство', moonsign: 'Лунное знамение',
  'transformative reaction': 'Трансформирующие реакции', reaction: 'Реакции',
  // archetypes as the community calls them
  'reverse melt': 'Обратное таяние', 'forward melt': 'Прямое таяние', 'reverse vaporize': 'Обратный пар', 'reverse vape': 'Обратный пар',
  'pure bloom': 'Чистая бутонизация', hypercarry: 'Гиперкерри', 'mono element': 'Один элемент',
  // the community's own names, as Russian players say them (Max, 2026-12-01): transliterated, not translated
  hyperbloom: 'Гиперблум', overvape: 'Овервейп', quickbloom: 'Квикблум', quickburn: 'Квикбёрн', sunfire: 'Санфайер', phec: 'ПГЭК', 'phec flex': 'ПГЭК флекс', taser: 'Тайзер', international: 'Интернационалка',
  'nilou bloom': 'Нилу Блум', 'bountiful bloom': 'Нилу Блум', national: 'Националка', rational: 'Рационалка', soup: 'Суп',
  // the Traveler by element: 'Дендро ГГ' (DMC, Dendro MC, Dendro Traveler)
  dmc: 'Дендро ГГ', amc: 'Анемо ГГ', gmc: 'Гео ГГ', emc: 'Электро ГГ', hmc: 'Гидро ГГ', pmc: 'Пиро ГГ', cmc: 'Крио ГГ',
  // roles
  dps: 'DPS', support: 'Поддержка', supports: 'Поддержка', healer: 'Хилер', healers: 'Хилеры', 'pure healer': 'Хилер', shielder: 'Щитовик', shielders: 'Щитовики',
  buffer: 'Баффер', buffers: 'Бафферы', 'strong buffers': 'Сильные бафферы', driver: 'Драйвер', enabler: 'Энейблер', applier: 'Аппликатор', trigger: 'Триггер',
  sustain: 'Выживаемость', flex: 'Флекс', 'offensive flex': 'Флекс на урон', 'defensive flex': 'Флекс на защиту', 'elemental flex': 'Флекс по элементу',
  'flex options': 'Флекс', 'flex units': 'Флекс', 'flex characters': 'Флекс', 'other flex': 'Другие флексы', 'flex healer': 'Флекс-хилер', 'flex support': 'Флекс-поддержка',
  'on-field': 'На поле', 'off-field': 'Вне поля', 'general support': 'Универсальная поддержка', 'general healer': 'Универсальный хилер',
  'shield support': 'Поддержка щитом', 'burst support': 'Поддержка взрывом стихии', 'secondary dps units': 'Вторые DPS',
  'reaction dps': 'DPS через реакции', 'normal attack dps': 'DPS обычными атаками', 'plunging attack dps': 'DPS атаками в падении',
  // groups of the equipment lists
  'general recommendations': 'Общие рекомендации', 'recommended set': 'Рекомендуемый сет', 'recommended sets': 'Рекомендуемые сеты', 'reccomended sets': 'Рекомендуемые сеты',
  'other sets': 'Другие сеты', 'niche sets': 'Нишевые сеты', 'support sets': 'Сеты поддержки', 'niche support sets': 'Нишевые сеты поддержки',
  'standard support sets': 'Обычные сеты поддержки', 'damage-focused sets': 'Сеты на урон', 'temporary or niche dps sets': 'Временные и нишевые сеты на урон',
  'other recommended options': 'Другие рекомендуемые варианты', 'highly recommended options': 'Лучшие варианты', 'other options': 'Другие варианты',
  'f2p options': 'Бесплатные варианты', 'notable 4-star options': 'Заметные 4★ варианты', 'strong 4-star & 5-star options': 'Сильные 4★ и 5★ варианты',
  'damage-focused': 'С упором на урон', 'support-focused': 'С упором на поддержку', 'em build': 'Сборка через мастерство стихий',
  'character overview': 'Обзор персонажа', 'healing support': 'Поддержка лечением',
  other: 'Другое', others: 'Другие', miscellaneous: 'Разное', notable: 'Важные',
}
const WEAPON: Record<string, [string, string]> = {
  sword: ['меч', 'мечи'], swords: ['меч', 'мечи'], claymore: ['двуручный меч', 'двуручные мечи'], claymores: ['двуручный меч', 'двуручные мечи'],
  polearm: ['копьё', 'копья'], polearms: ['копьё', 'копья'], bow: ['лук', 'луки'], bows: ['лук', 'луки'], catalyst: ['катализатор', 'катализаторы'], catalysts: ['катализатор', 'катализаторы'],
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** one part of a heading (no "/", "&" or "and" inside), or undefined */
function part(s0: string): string | undefined {
  const s = s0.trim().replace(/\s+/g, ' ').toLowerCase()
  if (!s) return undefined
  if (WORDS[s]) return WORDS[s]
  let m: RegExpMatchArray | null
  if ((m = s.match(/^(other|other possible|recommended|generally recommended) (\w+)$/)) && WEAPON[m[2]]) return `${m[1].startsWith('other') ? 'Другие' : 'Рекомендуемые'} ${WEAPON[m[2]][1]}`
  if ((m = s.match(/^(general|utility|em) (\w+)$/)) && WEAPON[m[2]]) return `${cap(WEAPON[m[2]][1])}: ${{ general: 'общие', utility: 'для поддержки', em: 'на мастерство стихий' }[m[1]]}`
  if ((m = s.match(/^(\d+)s(\+?) rotation$/))) return `Ротация ${m[1]}${m[2]} с`
  if ((m = s.match(/^(\w+) (?:mc|traveler)$/)) && ELEMENT[m[1]]) return `${ELEMENT[m[1]]} ГГ`
  // a nickname after the name: Electro-Charged (“Taser”), Anemo Overvape (“Soup”)
  if ((m = s.match(/^(.+?) \(?[“"]([^”"]+)[”"]\)?$/))) { const x = part(m[1]), y = part(m[2]); return x && y ? `${x} («${y}»)` : undefined }
  if ((m = s.match(/^[“"]([^”"]+)[”"]$/))) { const y = part(m[1]); return y && `«${y}»` }
  if ((m = s.match(/^mono (\w+)$/)) && ELEMENT[m[1]]) return `Моно ${ELEMENT[m[1]]}`
  if ((m = s.match(/^(?:notable |other )?(\w+)(?: units| characters| options)?$/)) && ELEMENT[m[1]] && s !== m[1]) return ELEMENT[m[1]]
  if ((m = s.match(/^\((\w+)\) flex$/)) && ELEMENT[m[1]]) return `${ELEMENT[m[1]]} флекс`
  if ((m = s.match(/^(on-field|off-field) (.+)$/))) { const x = part(m[2]); return x && `${x} ${m[1] === 'on-field' ? 'на поле' : 'вне поля'}` }
  if ((m = s.match(/^(.+)-only$/))) { const x = part(m[1]); return x && `Только ${x.toLowerCase()}` }
  if ((m = s.match(/^(.+) (dps|support|supports|enabler|applier|trigger|healer|driver|build|units|characters|sets)$/))) {
    const x = part(m[1])
    const tail: Record<string, string> = { dps: 'DPS', support: 'поддержка', supports: 'поддержка', enabler: 'энейблер', applier: 'аппликатор', trigger: 'триггер', healer: 'хилер', driver: 'драйвер', build: '', units: '', characters: '', sets: 'сеты' }
    if (!x) return undefined
    // an element goes in front of its role (Пиро DPS); a reaction or a mechanic comes after it (DPS: Вегетация)
    const first = m[1].replace(/^(on-field|off-field) /, '')
    return ELEMENT[first] || !tail[m[2]] || m[2] === 'sets' ? `${x} ${tail[m[2]]}`.trim() : `${cap(tail[m[2]])}: ${x}`
  }
  // an element in front of something known: Anemo Overvape, Geo Flex, Double Pyro
  if ((m = s.match(/^(double|triple|solo) (\w+)$/)) && ELEMENT[m[2]]) return `${{ double: 'Два', triple: 'Три', solo: 'Один' }[m[1]]} ${ELEMENT[m[2]]}`
  if ((m = s.match(/^(\w+) flex$/)) && ELEMENT[m[1]]) return `${ELEMENT[m[1]]} флекс`
  if ((m = s.match(/^(\w+) (.+)$/)) && ELEMENT[m[1]]) { const x = part(m[2]); return x && `${ELEMENT[m[1]]} ${x}` }
  return undefined
}

/** a KQM heading in Russian, or undefined when a part of it is not in the dictionary */
export function kqmRu(text: string): string | undefined {
  const whole = part(text)
  if (whole) return whole
  // "Vaporize / Melt", "Freeze & Mono Cryo", "Hyperbloom and Burgeon", "Double Anemo + Double Pyro/Hydro/Electro/Cryo"
  const pieces = text.split(/(\s*\/\s*|\s+&\s+|\s+and\s+|\s+\+\s+)/i)
  if (pieces.length < 3) return undefined
  const out: string[] = []
  for (let i = 0; i < pieces.length; i++) {
    if (i % 2) { out.push(/\//.test(pieces[i]) ? (pieces[i] === '/' ? '/' : ' / ') : /\+/.test(pieces[i]) ? ' + ' : ' и '); continue }
    const x = part(pieces[i])
    if (!x) return undefined
    out.push(x)
  }
  return out.join('')
}
